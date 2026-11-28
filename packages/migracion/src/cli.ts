/**
 * @module @ruiz/migracion/cli
 * CLI seguro para ejecutar perfilado, simulación (`--simular`, por defecto) o carga real
 * (`--ejecutar`) desde PostgreSQL legado en modo solo lectura hacia `ruiz-v2`.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { leerEnv } from '@ruiz/config/env'
import { crearDb, esquema } from '@ruiz/db'
import { crearCifrador } from '@ruiz/operaciones'
import { and, eq } from 'drizzle-orm'
import { extraerFuenteDesdePostgres } from './extraer-pg'
import { ejecutarMigracion } from './migrar'
import { perfilarFuenteVieja } from './perfilado'

export interface OpcionesCliMigracion {
  ayuda: boolean
  perfilarSolo: boolean
  simular: boolean
  ejecutar: boolean
  confirmarProduccion: boolean
  json: boolean
  origen?: string
  corridaId: string
  responsableId?: string
}

export function parsearArgsCliMigracion(argv: string[]): OpcionesCliMigracion {
  const flags = new Set<string>()
  const valores = new Map<string, string>()

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (!arg.startsWith('--')) continue
    if (arg.includes('=')) {
      const idx = arg.indexOf('=')
      valores.set(arg.slice(0, idx), arg.slice(idx + 1))
    } else if (['--origen', '--corrida-id', '--responsable-id'].includes(arg) && argv[i + 1] && !argv[i + 1]!.startsWith('--')) {
      valores.set(arg, argv[++i]!)
    } else {
      flags.add(arg)
    }
  }

  const ejecutar = flags.has('--ejecutar')
  const perfilarSolo = flags.has('--perfilar-solo')
  const simular = !ejecutar

  const ahoraTxt = new Date().toISOString().replace(/\D/g, '').slice(0, 14)

  return {
    ayuda: flags.has('--ayuda') || argv.includes('-h'),
    perfilarSolo,
    simular,
    ejecutar,
    confirmarProduccion: flags.has('--confirmar-produccion'),
    json: flags.has('--json'),
    origen: valores.get('--origen'),
    corridaId: valores.get('--corrida-id') ?? `cli-${ahoraTxt}`,
    responsableId: valores.get('--responsable-id'),
  }
}

export function textoAyudaCliMigracion(): string {
  return [
    'Uso: pnpm migrate:legacy -- [opciones]',
    '',
    'Opciones:',
    '  --ayuda, -h               Muestra esta ayuda y termina sin tocar bases de datos.',
    '  --origen <url>            URL PostgreSQL legado de solo lectura (por defecto LEGACY_DATABASE_URL).',
    '  --perfilar-solo           Solo extrae y genera diagnóstico de calidad (sin escribir en destino).',
    '  --simular                 Dry-run transaccional en destino con SET CONSTRAINTS ALL IMMEDIATE y rollback (por defecto).',
    '  --ejecutar                Aplica la migración de forma persistente en DATABASE_URL.',
    '  --confirmar-produccion    Requerido junto con --ejecutar cuando NODE_ENV=production.',
    '  --corrida-id <id>         Identificador de corrida en migracion_ids / migracion_incidencias.',
    '  --responsable-id <id>     UUID/ID del usuario admin responsable de formalizaciones/convenios.',
    '  --json                    Imprime salida estructurada JSON.',
  ].join('\n')
}

export function validarEntornoCliMigracion(
  envFuente: Record<string, string | undefined>,
  opciones: OpcionesCliMigracion,
): { origenUrl: string; esProduccion: boolean } {
  const origenUrl = (opciones.origen ?? envFuente.LEGACY_DATABASE_URL ?? '').trim()
  if (!origenUrl) {
    throw new Error('Define --origen <url> o LEGACY_DATABASE_URL para leer la base legada.')
  }
  if (!/^postgres(ql)?:\/\//i.test(origenUrl)) {
    throw new Error('La URL de origen legado debe iniciar con postgres:// o postgresql://.')
  }
  const esProduccion = envFuente.NODE_ENV === 'production'
  if (esProduccion && opciones.ejecutar && !opciones.confirmarProduccion) {
    throw new Error('En NODE_ENV=production debes pasar --confirmar-produccion explícitamente junto con --ejecutar.')
  }
  if (!opciones.perfilarSolo) {
    leerEnv(envFuente)
  }
  return { origenUrl, esProduccion }
}

export async function ejecutarCliMigracion(argv: string[], envFuente: Record<string, string | undefined> = process.env): Promise<number> {
  const opciones = parsearArgsCliMigracion(argv)
  if (opciones.ayuda) {
    process.stdout.write(`${textoAyudaCliMigracion()}\n`)
    return 0
  }

  const { origenUrl } = validarEntornoCliMigracion(envFuente, opciones)
  const fuente = await extraerFuenteDesdePostgres(origenUrl)
  const perfil = perfilarFuenteVieja(fuente)

  if (opciones.perfilarSolo) {
    process.stdout.write(`${JSON.stringify({ modo: 'perfilado', perfil }, null, 2)}\n`)
    return 0
  }

  const cfg = leerEnv(envFuente)
  const cifrado = crearCifrador({ llaves: cfg.LLAVES_CIFRADO, llaveHmac: cfg.LLAVE_HMAC })
  const { db, cerrar } = crearDb(cfg.DATABASE_URL)

  try {
    let responsableId = opciones.responsableId
    if (!responsableId) {
      const [admin] = await db
        .select({ usuarioId: esquema.perfilesStaff.usuarioId })
        .from(esquema.perfilesStaff)
        .where(and(eq(esquema.perfilesStaff.rol, 'admin'), eq(esquema.perfilesStaff.activo, true)))
        .limit(1)
      responsableId = admin?.usuarioId
    }

    const resultado = await ejecutarMigracion(
      {
        db,
        cifrado,
        corridaId: opciones.corridaId,
        responsableSistemaId: responsableId ?? null,
        simular: opciones.simular,
      },
      fuente,
    )

    if (opciones.json) {
      process.stdout.write(`${JSON.stringify({ modo: resultado.simulado ? 'simulacion' : 'ejecucion', perfil, resultado }, null, 2)}\n`)
    } else {
      process.stdout.write(
        `Migración (${resultado.simulado ? 'SIMULACIÓN - ROLLBACK' : 'APLICADA'}) · corrida=${resultado.corridaId} · cuadraAlCentavo=${String(resultado.validacion.cuadraAlCentavo)}\n`,
      )
      for (const t of resultado.tablas) {
        process.stdout.write(
          `  - ${t.tabla}: leidos=${t.leidos} migrados=${t.migrados} omitidos=${t.omitidosYaMigrados} advertencias=${t.advertencias} cuarentena=${t.cuarentena}\n`,
        )
      }
    }
    return resultado.validacion.cuadraAlCentavo ? 0 : 2
  } finally {
    await cerrar()
  }
}

const esModuloPrincipal =
  Boolean(process.argv[1]) && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]!)
if (esModuloPrincipal) {
  ejecutarCliMigracion(process.argv.slice(2))
    .then((codigo) => {
      process.exitCode = codigo
    })
    .catch((err) => {
      process.stderr.write(`Error en migrate:legacy: ${err instanceof Error ? err.message : String(err)}\n`)
      process.exitCode = 1
    })
}
