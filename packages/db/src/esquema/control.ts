/**
 * @module @ruiz/db/esquema/control
 * Tablas de control operativo y forense: `audit_log` (solo inserción) y `job_runs` (crons).
 */
import { bigint, index, inet, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/**
 * Bitácora: solo inserción (un trigger rechaza UPDATE, DELETE y TRUNCATE).
 * La escriben los triggers `auditar()` de las tablas de dinero y datos personales, y
 * `registrarBitacora()` para eventos que no son un cambio de fila (login, lectura sensible).
 * `usuario_id` no es FK a propósito: la bitácora sobrevive a cualquier cambio en usuarios.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    ocurridoAt: timestamp('ocurrido_at', { withTimezone: true }).notNull().defaultNow(),
    usuarioId: text('usuario_id'),
    tipoActor: text('tipo_actor').notNull(),
    accion: text('accion').notNull(),
    tabla: text('tabla'),
    registroId: text('registro_id'),
    antes: jsonb('antes'),
    despues: jsonb('despues'),
    ip: inet('ip'),
  },
  (t) => [
    index('audit_log_registro_idx').on(t.tabla, t.registroId),
    index('audit_log_usuario_idx').on(t.usuarioId, t.ocurridoAt),
    index('audit_log_accion_fecha_idx').on(t.accion, t.ocurridoAt),
  ],
)

/** Cada corrida de una tarea programada (cron). */
export const jobRuns = pgTable(
  'job_runs',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    job: text('job').notNull(),
    iniciadoAt: timestamp('iniciado_at', { withTimezone: true }).notNull().defaultNow(),
    terminadoAt: timestamp('terminado_at', { withTimezone: true }),
    // `parcial` (F-26): terminó, pero con errores o con registros que quedaron para la corrida siguiente.
    estado: text('estado', { enum: ['corriendo', 'ok', 'parcial', 'error'] }).notNull().default('corriendo'),
    resumen: jsonb('resumen'),
    error: text('error'),
  },
  (t) => [index('job_runs_job_idx').on(t.job, t.iniciadoAt)],
)
