/**
 * @module @ruiz/operaciones/infra
 * Singleton perezoso de infraestructura de servidor (`infra`, `exigirQuentli`) y sonda de salud
 * (`verificarSaludSistema`): base Drizzle PostgreSQL, cifrado AES-GCM, correo, almacenamiento
 * local/S3 y cliente Quentli. Solo ejecutable en entorno server.
 */

import 'server-only'
import { type Env, env } from '@ruiz/config/env'
import { type Db, crearDb } from '@ruiz/db'
import { type ClienteQuentli, ErrorDePasarela, crearClienteQuentli } from '@ruiz/quentli'
import { sql } from 'drizzle-orm'
import { type ServicioAlmacenamiento, crearServicioAlmacenamiento } from './infra/almacenamiento'
import { type ServicioCorreo, crearServicioCorreo } from './infra/correo'
import { logger } from './infra/logger'
import { type Cifrador, crearCifrador } from './privacidad/cifrado'

interface Infra {
  env: Env
  db: Db
  cifrado: Cifrador
  correo: ServicioCorreo
  almacenamiento: ServicioAlmacenamiento
  quentli: ClienteQuentli | null
}

const global = globalThis as typeof globalThis & { __ruizInfra?: Infra }

/**
 * Conexión y configuración del proceso, creadas una sola vez (también entre recargas de
 * `next dev`). Es el único lugar donde las apps obtienen la base y servicios externos.
 */
export function infra(): Infra {
  return (global.__ruizInfra ??= (() => {
    const e = env()
    const cifrado = crearCifrador({ llaves: e.LLAVES_CIFRADO, llaveHmac: e.LLAVE_HMAC })
    return {
      env: e,
      db: crearDb(e.DATABASE_URL, { max: e.DB_MAX_CONNECTIONS, prepare: e.DB_PREPARE !== 'false' }).db,
      cifrado,
      correo: crearServicioCorreo(e),
      almacenamiento: crearServicioAlmacenamiento(e, { cifrado }),
      quentli: e.QUENTLI_API_URL && e.QUENTLI_API_KEY ? crearClienteQuentli({ apiUrl: e.QUENTLI_API_URL, apiKey: e.QUENTLI_API_KEY }) : null,
    }
  })())
}

export function exigirQuentli(cliente = infra().quentli): ClienteQuentli {
  if (!cliente) throw new ErrorDePasarela('quentli_no_configurado', 'La pasarela de pagos no está configurada en este entorno.')
  return cliente
}

export interface EjecutorSqlSalud {
  execute(query: ReturnType<typeof sql>): Promise<unknown>
}

export interface ReporteSaludSistema {
  ok: boolean
  servicio: 'portal' | 'admin'
  db: 'ok' | 'error'
  latenciaDbMs: number
  almacenamiento: 'local' | 's3'
  pasarelaConfigurada: boolean
  timestamp: string
}

/**
 * Sonda operativa para monitoreo y debugging: verifica conectividad real contra PostgreSQL
 * sin exponer credenciales ni detalles internos de configuración.
 */
export async function verificarSaludSistema(p: {
  db: EjecutorSqlSalud
  almacenamientoTipo: 'local' | 's3'
  pasarelaConfigurada: boolean
  servicio: 'portal' | 'admin'
}): Promise<ReporteSaludSistema> {
  const inicio = Date.now()
  let dbEstado: 'ok' | 'error' = 'ok'
  try {
    await p.db.execute(sql`SELECT 1`)
  } catch (e) {
    dbEstado = 'error'
    logger.error(
      { servicio: p.servicio, err: e instanceof Error ? e.message : 'error db' },
      'Fallo de conectividad a PostgreSQL en /api/salud',
    )
  }
  const latenciaDbMs = Math.max(0, Date.now() - inicio)
  return {
    ok: dbEstado === 'ok',
    servicio: p.servicio,
    db: dbEstado,
    latenciaDbMs,
    almacenamiento: p.almacenamientoTipo,
    pasarelaConfigurada: p.pasarelaConfigurada,
    timestamp: new Date().toISOString(),
  }
}
