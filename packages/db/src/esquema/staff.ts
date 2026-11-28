/**
 * @module @ruiz/db/esquema/staff
 * Perfiles autorizados de colaboradores internos y externos (`perfiles_staff`).
 * Incluye control de desactivación lógica y bandera `requiere_cambio_password`.
 */
import { bigint, boolean, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'

/** Debe coincidir con ROLES_STAFF de @ruiz/auth (lo verifica una prueba de integración). */
export const rolStaff = pgEnum('rol_staff', ['admin', 'finanzas', 'vendedor', 'vendedor_externo', 'contratos', 'cobranza_caja', 'desarrollo_ri'])

/**
 * Rol del staff. Solo lo modifica un admin mediante una operación; nada que el usuario
 * pueda editar sobre sí mismo participa en la autorización (C-03).
 */
export const perfilesStaff = pgTable('perfiles_staff', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  usuarioId: text('usuario_id')
    .notNull()
    .unique()
    .references(() => usuarios.id, { onDelete: 'restrict' }),
  rol: rolStaff('rol').notNull(),
  activo: boolean('activo').notNull().default(true),
  requiereCambioPassword: boolean('requiere_cambio_password').notNull().default(false),
  desactivadoAt: timestamp('desactivado_at', { withTimezone: true }),
  desactivadoPor: text('desactivado_por').references(() => usuarios.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: text('created_by').references(() => usuarios.id, { onDelete: 'restrict' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
