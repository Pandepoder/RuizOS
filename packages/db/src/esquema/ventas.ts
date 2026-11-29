/**
 * @module @ruiz/db/esquema/ventas
 * Operaciones de venta (`ventas`), reestructuras (`convenios`) y calendario (`cuotas`).
 * El índice parcial `ventas_un_lote_vigente` impide en base de datos vender un mismo lote dos veces.
 */
import { sql } from 'drizzle-orm'
import { bigint, check, date, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'
import { lotes, type PoliticaFinancieraSnapshot } from './catalogo'
import { clientes } from './personas'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const centavos = (nombre: string) => bigint(nombre, { mode: 'number' })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

/** Debe coincidir con ESTADOS_VENTA de @ruiz/dominio (lo verifica una prueba). */
export const estadoVenta = pgEnum('estado_venta', ['apartada', 'en_enganche', 'activa', 'liquidada', 'cancelada'])
export const origenVenta = pgEnum('origen_venta', ['portal', 'staff', 'vendedor_externo'])

/**
 * Una venta nace como apartado. Sus TÉRMINOS (enganche, plazo, política de recargo…) se
 * fijan al formalizar y son copias: cambiar después el lote o el desarrollo no la altera.
 */
export const ventas = pgTable(
  'ventas',
  {
    id: id(),
    loteId: bigint('lote_id', { mode: 'number' })
      .notNull()
      .references(() => lotes.id, { onDelete: 'restrict' }),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    estado: estadoVenta('estado').notNull().default('apartada'),
    origen: origenVenta('origen').notNull(),
    /** Quién la vendió. Define el alcance "propios" del vendedor externo. */
    vendedorUsuarioId: usuario('vendedor_usuario_id'),

    // Precio: copia del precio de lista al apartar; el descuento se autoriza al formalizar.
    precioListaCentavos: centavos('precio_lista_centavos').notNull(),
    descuentoCentavos: centavos('descuento_centavos').notNull().default(0),
    descuentoMotivo: text('descuento_motivo'),
    descuentoAutorizadoPor: usuario('descuento_autorizado_por'),
    precioCentavos: centavos('precio_centavos').notNull(),
    apartadoCentavos: centavos('apartado_centavos').notNull(),
    apartadoVenceAt: momento('apartado_vence_at').notNull(),

    // Términos: nulos hasta formalizar.
    engancheCentavos: centavos('enganche_centavos'),
    engancheVenceFecha: date('enganche_vence_fecha'),
    plazoMeses: integer('plazo_meses'),
    fechaPrimeraCuota: date('fecha_primera_cuota'),
    /** Tasa anual. Hoy solo 0: el plan con interés no está definido por negocio. */
    tasaInteres: numeric('tasa_interes', { precision: 7, scale: 4 }).notNull().default('0'),
    diasTolerancia: integer('dias_tolerancia'),
    recargoTarifaCentavos: centavos('recargo_tarifa_centavos'),
    recargoPeriodoDias: integer('recargo_periodo_dias'),
    fechaContrato: date('fecha_contrato'),
    enganchePropuestoCentavos: centavos('enganche_propuesto_centavos'),
    plazoMesesPropuesto: integer('plazo_meses_propuesto'),
    formalizadaAt: momento('formalizada_at'),
    formalizadaPor: usuario('formalizada_por'),
    /** Copia inmutable de la política comercial/financiera vigente al formalizar la venta. */
    politicaSnapshot: jsonb('politica_snapshot').$type<PoliticaFinancieraSnapshot>(),

    // Las ventas no se borran: se cancelan con motivo (A-09).
    canceladaAt: momento('cancelada_at'),
    motivoCancelacion: text('motivo_cancelacion'),
    canceladaPor: usuario('cancelada_por'),

    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: usuario('created_by'),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    // Un lote no puede estar en dos ventas vigentes o liquidadas (C-06, A-08): lo impide la base.
    uniqueIndex('ventas_un_lote_vigente').on(t.loteId).where(sql`${t.estado} IN ('apartada', 'en_enganche', 'activa', 'liquidada')`),
    index('ventas_cliente_idx').on(t.clienteId),
    index('ventas_vendedor_idx').on(t.vendedorUsuarioId),
    index('ventas_estado_idx').on(t.estado),
    check('ventas_precio_coherente', sql`${t.precioListaCentavos} > 0 AND ${t.descuentoCentavos} >= 0 AND ${t.precioCentavos} = ${t.precioListaCentavos} - ${t.descuentoCentavos} AND ${t.precioCentavos} > 0`),
    check('ventas_descuento_autorizado', sql`(${t.descuentoCentavos} = 0) = (${t.descuentoAutorizadoPor} IS NULL) AND (${t.descuentoCentavos} = 0) = (${t.descuentoMotivo} IS NULL)`),
    check('ventas_apartado_positivo', sql`${t.apartadoCentavos} > 0`),
    check('ventas_sin_interes', sql`${t.tasaInteres} = 0`),
    // Formalizada = todos los términos presentes y coherentes; sin formalizar = ninguno.
    check(
      'ventas_terminos_completos',
      sql`(${t.formalizadaAt} IS NULL AND ${t.engancheCentavos} IS NULL AND ${t.plazoMeses} IS NULL AND ${t.fechaPrimeraCuota} IS NULL AND ${t.diasTolerancia} IS NULL AND ${t.recargoTarifaCentavos} IS NULL AND ${t.recargoPeriodoDias} IS NULL AND ${t.formalizadaPor} IS NULL)
        OR (${t.formalizadaAt} IS NOT NULL AND ${t.formalizadaPor} IS NOT NULL AND ${t.engancheCentavos} >= ${t.apartadoCentavos} AND ${t.engancheCentavos} < ${t.precioCentavos} AND ${t.plazoMeses} BETWEEN 1 AND 360 AND ${t.fechaPrimeraCuota} IS NOT NULL AND ${t.diasTolerancia} >= 0 AND ${t.recargoTarifaCentavos} >= 0 AND ${t.recargoPeriodoDias} > 0)`,
    ),
    check('ventas_cancelacion_coherente', sql`(${t.estado} = 'cancelada') = (${t.canceladaAt} IS NOT NULL) AND (${t.estado} = 'cancelada') = (${t.motivoCancelacion} IS NOT NULL)`),
    check(
      'ventas_propuesta_valida',
      sql`(${t.plazoMesesPropuesto} IS NULL OR (${t.plazoMesesPropuesto} BETWEEN 1 AND 360)) AND (${t.enganchePropuestoCentavos} IS NULL OR ${t.enganchePropuestoCentavos} > 0)`,
    ),
  ],
)

export const tipoCuota = pgEnum('tipo_cuota', ['apartado', 'enganche', 'mensualidad', 'convenio'])
export const estadoCuota = pgEnum('estado_cuota', ['vigente', 'reemplazada', 'cancelada'])
export const estadoConvenio = pgEnum('estado_convenio', ['vigente', 'cumplido', 'incumplido', 'cancelado'])

/** Convenios de pago para regularizar cuotas vencidas (A-15, A-16). */
export const convenios = pgTable(
  'convenios',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    estado: estadoConvenio('estado').notNull().default('vigente'),
    fechaInicio: date('fecha_inicio').notNull(),
    meses: integer('meses').notNull(),
    deudaCuotasCentavos: centavos('deuda_cuotas_centavos').notNull(),
    recargoOriginalCentavos: centavos('recargo_original_centavos').notNull(),
    recargoAcordadoCentavos: centavos('recargo_acordado_centavos').notNull(),
    montoMensualCentavos: centavos('monto_mensual_centavos').notNull(),
    fechaFinEstimada: date('fecha_fin_estimada').notNull(),
    motivo: text('motivo').notNull(),
    autorizadoPor: usuario('autorizado_por').notNull(),
    canceladoMotivo: text('cancelado_motivo'),
    canceladoPor: usuario('cancelado_por'),
    canceladoAt: momento('cancelado_at'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('convenios_venta_idx').on(t.ventaId),
    index('convenios_estado_idx').on(t.estado),
    check('convenios_meses_validos', sql`${t.meses} BETWEEN 1 AND 60`),
    check(
      'convenios_montos_validos',
      sql`${t.deudaCuotasCentavos} > 0 AND ${t.recargoOriginalCentavos} >= 0 AND ${t.recargoAcordadoCentavos} >= 0 AND ${t.recargoAcordadoCentavos} <= ${t.recargoOriginalCentavos} AND ${t.montoMensualCentavos} > 0`,
    ),
    check('convenios_cancelacion_coherente', sql`(${t.estado} = 'cancelado') = (${t.canceladoAt} IS NOT NULL) AND (${t.estado} = 'cancelado') = (${t.canceladoMotivo} IS NOT NULL)`),
  ],
)

/**
 * Lo que la venta obliga a pagar y cuándo. Si está pagada, parcial o vencida NO se guarda:
 * se deriva de las aplicaciones de pago, para que nunca se desincronice.
 */
export const cuotas = pgTable(
  'cuotas',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    convenioId: bigint('convenio_id', { mode: 'number' }).references(() => convenios.id, { onDelete: 'restrict' }),
    tipo: tipoCuota('tipo').notNull(),
    numero: integer('numero').notNull(),
    fechaVencimiento: date('fecha_vencimiento').notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    estado: estadoCuota('estado').notNull().default('vigente'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cuotas_numero_unico').on(t.ventaId, t.tipo, t.numero).where(sql`${t.estado} = 'vigente' AND ${t.convenioId} IS NULL`),
    uniqueIndex('cuotas_convenio_numero_unico').on(t.convenioId, t.numero).where(sql`${t.convenioId} IS NOT NULL AND ${t.estado} = 'vigente'`),
    index('cuotas_venta_idx').on(t.ventaId),
    index('cuotas_convenio_idx').on(t.convenioId),
    index('cuotas_vencimiento_idx').on(t.fechaVencimiento).where(sql`${t.estado} = 'vigente'`),
    check('cuotas_monto_positivo', sql`${t.montoCentavos} > 0`),
    check('cuotas_numero_valido', sql`${t.numero} >= 1`),
  ],
)
