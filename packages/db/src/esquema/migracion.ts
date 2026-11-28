/**
 * @module @ruiz/db/esquema/migracion
 * Control de idempotencia (`migracion_ids`) y cuarentena de anomalías (`migracion_incidencias`)
 * durante la carga desde el sistema legado.
 */
import { bigint, boolean, index, jsonb, pgEnum, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })

export const migracionIds = pgTable(
  'migracion_ids',
  {
    tabla: text('tabla').notNull(),
    idViejo: text('id_viejo').notNull(),
    idNuevo: bigint('id_nuevo', { mode: 'number' }).notNull(),
    corridaId: text('corrida_id').notNull(),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.tabla, t.idViejo] }), index('migracion_ids_nuevo_idx').on(t.tabla, t.idNuevo)],
)

export const severidadIncidencia = pgEnum('severidad_incidencia', ['advertencia', 'cuarentena'])

export const migracionIncidencias = pgTable(
  'migracion_incidencias',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    corridaId: text('corrida_id').notNull(),
    tabla: text('tabla').notNull(),
    idViejo: text('id_viejo').notNull(),
    severidad: severidadIncidencia('severidad').notNull(),
    motivo: text('motivo').notNull(),
    detalle: jsonb('detalle').$type<Record<string, unknown>>().notNull(),
    resuelta: boolean('resuelta').notNull().default(false),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [index('migracion_incidencias_corrida_idx').on(t.corridaId), index('migracion_incidencias_tabla_idx').on(t.tabla, t.severidad)],
)
