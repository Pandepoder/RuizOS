/**
 * @module @ruiz/db/esquema/auth
 * Tablas de identidad y autenticación compartidas por Better Auth (Admin y Portal).
 * Excluidas de triggers hacia `audit_log` para no copiar hashes ni secretos TOTP.
 */
import { boolean, index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/**
 * Tablas de Better Auth (núcleo + plugin twoFactor), v1.7.
 * Los nombres de PROPIEDAD los dicta la librería (inglés); los de tabla y columna son nuestros.
 * Si se actualiza Better Auth o se agrega un plugin, compara contra `getAuthTables()`.
 *
 * Aquí viven hashes de contraseña y secretos TOTP: estas tablas NO llevan trigger de
 * bitácora (copiaría los secretos a audit_log) y nunca se exponen en consultas de la app.
 */

const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })

export const usuarios = pgTable('usuarios', {
  id: text('id').primaryKey(),
  name: text('nombre').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verificado').notNull().default(false),
  image: text('imagen'),
  twoFactorEnabled: boolean('dos_factores_activo').default(false),
  createdAt: momento('created_at').notNull().defaultNow(),
  updatedAt: momento('updated_at').notNull().defaultNow(),
})

export const sesiones = pgTable(
  'sesiones',
  {
    id: text('id').primaryKey(),
    userId: text('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: momento('expira_at').notNull(),
    ipAddress: text('ip'),
    userAgent: text('user_agent'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('sesiones_usuario_idx').on(t.userId), index('sesiones_expira_idx').on(t.expiresAt)],
)

export const cuentas = pgTable(
  'cuentas',
  {
    id: text('id').primaryKey(),
    userId: text('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    accountId: text('cuenta_id').notNull(),
    providerId: text('proveedor_id').notNull(),
    password: text('password_hash'),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: momento('access_token_expira_at'),
    refreshTokenExpiresAt: momento('refresh_token_expira_at'),
    scope: text('scope'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('cuentas_usuario_idx').on(t.userId)],
)

export const verificaciones = pgTable(
  'verificaciones',
  {
    id: text('id').primaryKey(),
    identifier: text('identificador').notNull(),
    value: text('valor').notNull(),
    expiresAt: momento('expira_at').notNull(),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('verificaciones_identificador_idx').on(t.identifier), index('verificaciones_expira_idx').on(t.expiresAt)],
)

export const dosFactores = pgTable(
  'dos_factores',
  {
    id: text('id').primaryKey(),
    userId: text('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    secret: text('secreto').notNull(),
    backupCodes: text('codigos_respaldo').notNull(),
    verified: boolean('verificado').default(false),
    failedVerificationCount: integer('intentos_fallidos').default(0),
    lockedUntil: momento('bloqueado_hasta'),
  },
  (t) => [index('dos_factores_usuario_idx').on(t.userId)],
)
