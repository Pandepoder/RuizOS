/**
 * @module @ruiz/db/cliente
 * Fábrica del pool de conexiones PostgreSQL (`postgres-js` + Drizzle ORM).
 * Soporta poolers en modo transacción (`prepare: false`) para entornos serverless.
 */
import 'server-only'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as esquema from './esquema/index'

export interface OpcionesDb {
  /** Conexiones del pool. En serverless usa pocas y un pooler (PgBouncer) delante. */
  max?: number
  /**
   * `false` cuando la URL pasa por un pooler en modo transacción (Supabase 6543, Neon -pooler):
   * ahí las sentencias preparadas no sobreviven entre transacciones.
   */
  prepare?: boolean
}

export function crearDb(url: string, opciones: OpcionesDb = {}) {
  const sql = postgres(url, { max: opciones.max ?? 5, prepare: opciones.prepare ?? true, onnotice: () => {} })
  const db = drizzle(sql, { schema: esquema })
  return { db, cerrar: () => sql.end({ timeout: 5 }) }
}

export type Db = ReturnType<typeof crearDb>['db']
/** Transacción abierta: lo que reciben las operaciones para escribir. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
