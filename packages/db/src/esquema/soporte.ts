/**
 * @module @ruiz/db/esquema/soporte
 * Mesa de ayuda (`tickets_soporte`, `mensajes_soporte`), pipeline CRM (`prospectos`)
 * y cotizaciones comerciales congeladas al centavo (`cotizaciones`).
 */
import { sql } from 'drizzle-orm'
import { bigint, check, date, index, integer, pgEnum, pgTable, text, timestamp } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'
import { lotes } from './catalogo'
import { clientes } from './personas'
import { ventas } from './ventas'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

export const categoriaTicketSoporte = pgEnum('categoria_ticket_soporte', ['pagos', 'escrituracion', 'lote', 'portal', 'otro'])
export const estadoTicketSoporte = pgEnum('estado_ticket_soporte', ['abierto', 'en_revision', 'resuelto', 'cerrado'])
export const autorMensajeSoporte = pgEnum('autor_mensaje_soporte', ['cliente', 'staff', 'visitante'])

export const ticketsSoporte = pgTable(
  'tickets_soporte',
  {
    id: id(),
    clienteId: bigint('cliente_id', { mode: 'number' }).references(() => clientes.id, { onDelete: 'restrict' }),
    loteId: bigint('lote_id', { mode: 'number' }).references(() => lotes.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    email: text('email').notNull(),
    asunto: text('asunto').notNull(),
    categoria: categoriaTicketSoporte('categoria').notNull().default('otro'),
    estado: estadoTicketSoporte('estado').notNull().default('abierto'),
    asignadoA: usuario('asignado_a'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('tickets_soporte_cliente_idx').on(t.clienteId), index('tickets_soporte_estado_idx').on(t.estado, t.createdAt)],
)

export const mensajesSoporte = pgTable(
  'mensajes_soporte',
  {
    id: id(),
    ticketId: bigint('ticket_id', { mode: 'number' })
      .notNull()
      .references(() => ticketsSoporte.id, { onDelete: 'cascade' }),
    autorTipo: autorMensajeSoporte('autor_tipo').notNull(),
    autorUsuarioId: usuario('autor_usuario_id'),
    autorNombre: text('autor_nombre').notNull(),
    cuerpo: text('cuerpo').notNull(),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [index('mensajes_soporte_ticket_idx').on(t.ticketId, t.createdAt)],
)

export const etapaProspecto = pgEnum('etapa_prospecto', ['nuevo', 'contactado', 'recorrido', 'cotizado', 'ganado', 'descartado'])
export const origenProspecto = pgEnum('origen_prospecto', ['mapa_lote', 'simulador', 'soporte', 'contacto_web', 'manual'])

export const prospectos = pgTable(
  'prospectos',
  {
    id: id(),
    nombre: text('nombre').notNull(),
    email: text('email').notNull(),
    telefono: text('telefono'),
    etapa: etapaProspecto('etapa').notNull().default('nuevo'),
    origen: origenProspecto('origen').notNull().default('contacto_web'),
    loteInteresId: bigint('lote_interes_id', { mode: 'number' }).references(() => lotes.id, { onDelete: 'restrict' }),
    asignadoA: usuario('asignado_a'),
    clienteConvertidoId: bigint('cliente_convertido_id', { mode: 'number' }).references(() => clientes.id, { onDelete: 'restrict' }),
    ticketOrigenId: bigint('ticket_origen_id', { mode: 'number' }).references(() => ticketsSoporte.id, { onDelete: 'set null' }),
    notas: text('notas'),
    motivoDescarte: text('motivo_descarte'),
    proximoSeguimientoAt: momento('proximo_seguimiento_at'),
    createdBy: usuario('created_by'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [index('prospectos_etapa_idx').on(t.etapa, t.updatedAt), index('prospectos_asignado_idx').on(t.asignadoA)],
)

export const estadoCotizacion = pgEnum('estado_cotizacion', ['vigente', 'convertida_apartado', 'vencida', 'descartada'])

export const cotizaciones = pgTable(
  'cotizaciones',
  {
    id: id(),
    vendedorUsuarioId: usuario('vendedor_usuario_id').notNull(),
    prospectoId: bigint('prospecto_id', { mode: 'number' }).references(() => prospectos.id, { onDelete: 'set null' }),
    clienteId: bigint('cliente_id', { mode: 'number' }).references(() => clientes.id, { onDelete: 'set null' }),
    loteId: bigint('lote_id', { mode: 'number' })
      .notNull()
      .references(() => lotes.id, { onDelete: 'restrict' }),
    nombreCliente: text('nombre_cliente').notNull(),
    apellidoPaternoCliente: text('apellido_paterno_cliente').notNull(),
    apellidoMaternoCliente: text('apellido_materno_cliente'),
    emailCliente: text('email_cliente'),
    telefonoCliente: text('telefono_cliente').notNull(),
    notas: text('notas'),
    precioListaCentavos: bigint('precio_lista_centavos', { mode: 'number' }).notNull(),
    descuentoCentavos: bigint('descuento_centavos', { mode: 'number' }).notNull().default(0),
    precioFinalCentavos: bigint('precio_final_centavos', { mode: 'number' }).notNull(),
    apartadoCentavos: bigint('apartado_centavos', { mode: 'number' }).notNull(),
    engancheCentavos: bigint('enganche_centavos', { mode: 'number' }).notNull(),
    saldoFinanciadoCentavos: bigint('saldo_financiado_centavos', { mode: 'number' }).notNull(),
    plazoMeses: integer('plazo_meses').notNull(),
    mensualidadBaseCentavos: bigint('mensualidad_base_centavos', { mode: 'number' }).notNull(),
    ultimaMensualidadCentavos: bigint('ultima_mensualidad_centavos', { mode: 'number' }).notNull(),
    fechaPrimeraCuota: date('fecha_primera_cuota').notNull(),
    vigenciaHasta: date('vigencia_hasta').notNull(),
    estado: estadoCotizacion('estado').notNull().default('vigente'),
    ventaConvertidaId: bigint('venta_convertida_id', { mode: 'number' }).references(() => ventas.id, { onDelete: 'set null' }),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('cotizaciones_vendedor_idx').on(t.vendedorUsuarioId, t.createdAt),
    index('cotizaciones_lote_idx').on(t.loteId),
    index('cotizaciones_estado_idx').on(t.estado, t.vigenciaHasta),
    check(
      'cotizaciones_montos_coherentes',
      sql`${t.precioListaCentavos} > 0 AND ${t.descuentoCentavos} >= 0 AND ${t.precioFinalCentavos} = ${t.precioListaCentavos} - ${t.descuentoCentavos} AND ${t.apartadoCentavos} > 0 AND ${t.engancheCentavos} >= ${t.apartadoCentavos} AND ${t.engancheCentavos} < ${t.precioFinalCentavos} AND ${t.saldoFinanciadoCentavos} = ${t.precioFinalCentavos} - ${t.engancheCentavos} AND ${t.plazoMeses} BETWEEN 1 AND 360 AND ${t.mensualidadBaseCentavos} > 0 AND ${t.ultimaMensualidadCentavos} > 0`,
    ),
  ],
)
