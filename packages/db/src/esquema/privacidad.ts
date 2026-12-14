/**
 * @module @ruiz/db/esquema/privacidad
 * Cumplimiento LFPDPPP: invitaciones de un solo uso (`invitaciones_portal`),
 * consentimientos inmutables (`consentimientos`) y gestión de derechos ARCO (`solicitudes_arco`).
 */
import { bigint, boolean, date, index, inet, integer, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'
import { clientes } from './personas'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

export const invitacionesPortal = pgTable(
  'invitaciones_portal',
  {
    id: id(),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    email: text('email').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiraAt: momento('expira_at').notNull(),
    usadaAt: momento('usada_at'),
    revocadaAt: momento('revocada_at'),
    intentosFallidos: integer('intentos_fallidos').notNull().default(0),
    creadaPor: usuario('creada_por'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('invitaciones_portal_token_unico').on(t.tokenHash), index('invitaciones_portal_cliente_idx').on(t.clienteId)],
)

export const origenConsentimiento = pgEnum('origen_consentimiento', ['invitacion', 'actualizacion_aviso', 'papel'])

/** Solo inserción (un trigger rechaza UPDATE, DELETE y TRUNCATE: N-06). */
export const consentimientos = pgTable(
  'consentimientos',
  {
    id: id(),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    usuarioId: usuario('usuario_id'),
    avisoVersion: text('aviso_version').notNull(),
    avisoHash: text('aviso_hash'),
    aceptaFinalidadesSecundarias: boolean('acepta_finalidades_secundarias').notNull(),
    origen: origenConsentimiento('origen').notNull(),
    ip: inet('ip'),
    userAgent: text('user_agent'),
    aceptadoAt: momento('aceptado_at').notNull().defaultNow(),
  },
  (t) => [index('consentimientos_cliente_idx').on(t.clienteId, t.aceptadoAt)],
)

export const tipoArco = pgEnum('tipo_arco', ['acceso', 'rectificacion', 'cancelacion', 'oposicion', 'revocacion'])
export const estadoArco = pgEnum('estado_arco', ['pendiente', 'en_proceso', 'atendida', 'rechazada'])

export const solicitudesArco = pgTable(
  'solicitudes_arco',
  {
    id: id(),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    tipo: tipoArco('tipo').notNull(),
    descripcion: text('descripcion').notNull(),
    recibidaAt: momento('recibida_at').notNull().defaultNow(),
    venceAt: date('vence_at').notNull(),
    estado: estadoArco('estado').notNull().default('pendiente'),
    respuesta: text('respuesta'),
    atendidaPor: usuario('atendida_por'),
    atendidaAt: momento('atendida_at'),
    createdBy: usuario('created_by'),
  },
  (t) => [index('solicitudes_arco_cliente_idx').on(t.clienteId), index('solicitudes_arco_estado_idx').on(t.estado)],
)
