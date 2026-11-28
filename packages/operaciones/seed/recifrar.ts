/**
 * @module @ruiz/operaciones/recifrar
 * CLI operativo idempotente para cifrar archivos legados en reposo (`RUIZDOC1`) y rotar
 * versiones de `LLAVES_CIFRADO` en expedientes PII y almacenamiento (`.storage` / MinIO).
 *
 * Uso:
 *   pnpm privacidad:recifrar               # recifra PII + documentos/contratos desactualizados
 *   pnpm privacidad:recifrar -- --dry-run  # solo audita pendientes sin escribir cambios
 *   pnpm privacidad:recifrar -- --solo-pii # solo identificaciones PII en PostgreSQL
 *   pnpm docs:recifrar                     # equivale a `--solo-docs` (solo .storage / MinIO)
 */

import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { leerEnv } from '@ruiz/config/env'
import { crearDb } from '@ruiz/db'
import {
  crearCifrador,
  crearServicioAlmacenamiento,
  inspeccionarRecifradoPendiente,
  recifrarDocumentosEnReposo,
  recifrarExpedientesDesactualizados,
} from '../src'

export interface OpcionesRecifradoCli {
  dryRun: boolean
  soloPii: boolean
  soloDocs: boolean
}

export function parsearArgsRecifrado(argv: readonly string[]): OpcionesRecifradoCli {
  const flags = new Set(argv.filter((a) => a.startsWith('--')))
  const dryRun = flags.has('--dry-run')
  const soloPii = flags.has('--solo-pii')
  const soloDocs = flags.has('--solo-docs')
  if (soloPii && soloDocs) {
    throw new Error('No puedes combinar --solo-pii y --solo-docs al mismo tiempo.')
  }
  return { dryRun, soloPii, soloDocs }
}

async function main() {
  const opciones = parsearArgsRecifrado(process.argv.slice(2))
  const e = leerEnv()

  if (opciones.soloDocs && e.STORAGE_ENCRYPT_AT_REST === 'false') {
    throw new Error('STORAGE_ENCRYPT_AT_REST está en "false": habilítalo para cifrar documentos en reposo.')
  }

  const { db, cerrar } = crearDb(e.DATABASE_URL, { max: 2, prepare: e.DB_PREPARE !== 'false' })
  try {
    const cifrado = crearCifrador({ llaves: e.LLAVES_CIFRADO, llaveHmac: e.LLAVE_HMAC })
    const versionVigente = e.LLAVES_CIFRADO.at(-1)?.[0] ?? 'desconocida'
    const almacenamiento = crearServicioAlmacenamiento(e, { cifrado })
    const ctx = {
      db,
      cifrado,
      actor: { tipo: 'sistema', proceso: 'migracion' } as const,
      ahora: new Date(),
    }

    if (opciones.dryRun) {
      const inspeccion = await inspeccionarRecifradoPendiente(ctx, almacenamiento)
      console.log(
        JSON.stringify(
          {
            ok: true,
            modo: 'dry-run',
            versionVigente,
            cifradoDocumentosActivo: e.STORAGE_ENCRYPT_AT_REST !== 'false',
            ...inspeccion,
          },
          null,
          2,
        ),
      )
      return
    }

    const pii = opciones.soloDocs ? null : await recifrarExpedientesDesactualizados(ctx)
    const docs =
      opciones.soloPii || e.STORAGE_ENCRYPT_AT_REST === 'false'
        ? null
        : await recifrarDocumentosEnReposo(ctx, almacenamiento)

    console.log(
      JSON.stringify(
        {
          ok: true,
          modo: 'aplicado',
          versionVigente,
          cifradoDocumentosActivo: e.STORAGE_ENCRYPT_AT_REST !== 'false',
          pii,
          documentos: docs,
        },
        null,
        2,
      ),
    )
  } finally {
    await cerrar()
  }
}

const esEjecucionDirecta =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1]!)).href

if (esEjecucionDirecta) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
