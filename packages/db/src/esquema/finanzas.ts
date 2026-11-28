/**
 * @module @ruiz/db/esquema/finanzas
 * Cuentas concentradoras, cargos extra, cobros e idempotencia Quentli (`cobros`, `eventos_pasarela`),
 * pagos (`pagos` protegidos contra DELETE), `aplicaciones_pago` y `ajustes`.
 */
import { sql } from 'drizzle-orm'
import { bigint, boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'
import { desarrollos, lotes } from './catalogo'
import { clientes } from './personas'
import { convenios, cuotas, ventas } from './ventas'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const centavos = (nombre: string) => bigint(nombre, { mode: 'number' })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

export interface DesgloseCobro {
  capital: number
  recargo: number
  cargosExtra: number
  /** Opcional para cargos extra individuales al registrar pago de pasarela. */
  cargosDetalle?: { cargoExtraId: number | null; montoCentavos: number }[]
}

export const cuentasBancarias = pgTable(
  'cuentas_bancarias',
  {
    id: id(),
    nombre: text('nombre').notNull(),
    banco: text('banco').notNull(),
    clabe: text('clabe').notNull(),
    numeroCuenta: text('numero_cuenta'),
    desarrolloId: bigint('desarrollo_id', { mode: 'number' }).references(() => desarrollos.id, { onDelete: 'restrict' }),
    activa: boolean('activa').notNull().default(true),
    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: usuario('created_by'),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cuentas_bancarias_clabe_unica').on(t.clabe),
    index('cuentas_bancarias_desarrollo_idx').on(t.desarrolloId),
    check('cuentas_bancarias_clabe_valida', sql`${t.clabe} ~ '^[0-9]{18}$'`),
  ],
)

export const estadoCargoExtra = pgEnum('estado_cargo_extra', ['activo', 'cancelado'])

export const cargosExtra = pgTable(
  'cargos_extra',
  {
    id: id(),
    loteId: bigint('lote_id', { mode: 'number' })
      .notNull()
      .references(() => lotes.id, { onDelete: 'restrict' }),
    ventaId: bigint('venta_id', { mode: 'number' }).references(() => ventas.id, { onDelete: 'restrict' }),
    concepto: text('concepto').notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    fechaInicio: date('fecha_inicio').notNull(),
    fechaFin: date('fecha_fin'),
    estado: estadoCargoExtra('estado').notNull().default('activo'),
    motivoCancelacion: text('motivo_cancelacion'),
    canceladoPor: usuario('cancelado_por'),
    canceladoAt: momento('cancelado_at'),
    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: usuario('created_by'),
  },
  (t) => [
    index('cargos_extra_lote_idx').on(t.loteId),
    index('cargos_extra_venta_idx').on(t.ventaId),
    check('cargos_extra_monto_positivo', sql`${t.montoCentavos} > 0`),
    check('cargos_extra_fechas_validas', sql`${t.fechaFin} IS NULL OR ${t.fechaFin} >= ${t.fechaInicio}`),
  ],
)

export const tipoCobro = pgEnum('tipo_cobro', ['apartado', 'enganche', 'cuota'])
export const estadoCobro = pgEnum('estado_cobro', ['pendiente', 'pagado', 'vencido', 'cancelado', 'reembolsado', 'en_revision'])

/** Registro propio de cada cobro antes de ir a la pasarela Quentli (D8). */
export const cobros = pgTable(
  'cobros',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    tipo: tipoCobro('tipo').notNull(),
    cuotaId: bigint('cuota_id', { mode: 'number' }).references(() => cuotas.id, { onDelete: 'restrict' }),
    montoCentavos: centavos('monto_centavos').notNull(),
    desglose: jsonb('desglose').$type<DesgloseCobro>().notNull(),
    estado: estadoCobro('estado').notNull().default('pendiente'),
    revisarReembolso: boolean('revisar_reembolso').notNull().default(false),
    motivoRevision: text('motivo_revision'),
    pasarela: text('pasarela').notNull().default('quentli'),
    pasarelaObjetoId: text('pasarela_objeto_id'),
    urlPago: text('url_pago'),
    venceAt: momento('vence_at'),
    pagadoAt: momento('pagado_at'),
    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: usuario('created_by'),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('cobros_objeto_unico').on(t.pasarela, t.pasarelaObjetoId).where(sql`${t.pasarelaObjetoId} IS NOT NULL`),
    index('cobros_venta_idx').on(t.ventaId),
    index('cobros_cuota_idx').on(t.cuotaId),
    index('cobros_cliente_idx').on(t.clienteId),
    index('cobros_estado_idx').on(t.estado),
    check('cobros_monto_positivo', sql`${t.montoCentavos} > 0`),
  ],
)

export const eventosPasarela = pgTable(
  'eventos_pasarela',
  {
    id: id(),
    pasarela: text('pasarela').notNull().default('quentli'),
    eventoId: text('evento_id').notNull(),
    tipo: text('tipo').notNull(),
    payload: jsonb('payload').notNull(),
    firmaValida: boolean('firma_valida').notNull(),
    recibidoAt: momento('recibido_at').notNull().defaultNow(),
    procesadoAt: momento('procesado_at'),
    intentos: integer('intentos').notNull().default(0),
    resultado: text('resultado'),
    error: text('error'),
  },
  (t) => [uniqueIndex('eventos_unicos').on(t.pasarela, t.eventoId), index('eventos_pendientes_idx').on(t.procesadoAt)],
)

export const formaPago = pgEnum('forma_pago', ['efectivo', 'transferencia', 'cheque', 'tarjeta', 'deposito', 'ruta_cobranza'])
export const origenPago = pgEnum('origen_pago', ['caja', 'pasarela', 'migracion'])
export const estadoPago = pgEnum('estado_pago', ['vigente', 'cancelado'])

export const pagos = pgTable(
  'pagos',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    fechaPago: date('fecha_pago').notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    formaPago: formaPago('forma_pago').notNull(),
    origen: origenPago('origen').notNull(),
    cobroId: bigint('cobro_id', { mode: 'number' }).references(() => cobros.id, { onDelete: 'restrict' }),
    cuentaBancariaId: bigint('cuenta_bancaria_id', { mode: 'number' }).references(() => cuentasBancarias.id, { onDelete: 'restrict' }),
    referenciaExterna: text('referencia_externa'),
    llaveIdempotencia: text('llave_idempotencia'),
    cobradorUsuarioId: usuario('cobrador_usuario_id'),
    notas: text('notas'),
    estado: estadoPago('estado').notNull().default('vigente'),
    canceladoMotivo: text('cancelado_motivo'),
    canceladoPor: usuario('cancelado_por'),
    canceladoAt: momento('cancelado_at'),
    registradoPor: usuario('registrado_por'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('pagos_un_cobro').on(t.cobroId).where(sql`${t.cobroId} IS NOT NULL`),
    uniqueIndex('pagos_idempotencia_unica').on(t.llaveIdempotencia).where(sql`${t.llaveIdempotencia} IS NOT NULL`),
    uniqueIndex('pagos_referencia_bancaria_unica')
      .on(t.cuentaBancariaId, sql`lower(trim(${t.referenciaExterna}))`)
      .where(sql`${t.estado} = 'vigente' AND ${t.cuentaBancariaId} IS NOT NULL AND ${t.referenciaExterna} IS NOT NULL`),
    index('pagos_venta_idx').on(t.ventaId),
    index('pagos_cliente_idx').on(t.clienteId),
    index('pagos_fecha_idx').on(t.fechaPago),
    check('pagos_monto_positivo', sql`${t.montoCentavos} > 0`),
    check('pagos_cancelacion_coherente', sql`(${t.estado} = 'cancelado') = (${t.canceladoAt} IS NOT NULL) AND (${t.estado} = 'cancelado') = (${t.canceladoMotivo} IS NOT NULL)`),
  ],
)

export const conceptoAplicacion = pgEnum('concepto_aplicacion', ['recargo', 'cargo_extra', 'capital', 'servicios', 'apartado', 'enganche'])

export const aplicacionesPago = pgTable(
  'aplicaciones_pago',
  {
    id: id(),
    pagoId: bigint('pago_id', { mode: 'number' })
      .notNull()
      .references(() => pagos.id, { onDelete: 'restrict' }),
    cuotaId: bigint('cuota_id', { mode: 'number' }).references(() => cuotas.id, { onDelete: 'restrict' }),
    concepto: conceptoAplicacion('concepto').notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    cargoExtraId: bigint('cargo_extra_id', { mode: 'number' }).references(() => cargosExtra.id, { onDelete: 'restrict' }),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [index('aplicaciones_pago_idx').on(t.pagoId), index('aplicaciones_cuota_idx').on(t.cuotaId), check('aplicaciones_monto_positivo', sql`${t.montoCentavos} > 0`)],
)

export const tipoAjuste = pgEnum('tipo_ajuste', ['condonacion_recargo', 'descuento'])
export const estadoAjuste = pgEnum('estado_ajuste', ['vigente', 'cancelado'])

export const ajustes = pgTable(
  'ajustes',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    cuotaId: bigint('cuota_id', { mode: 'number' }).references(() => cuotas.id, { onDelete: 'restrict' }),
    tipo: tipoAjuste('tipo').notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    motivo: text('motivo').notNull(),
    autorizadoPor: usuario('autorizado_por').notNull(),
    convenioId: bigint('convenio_id', { mode: 'number' }).references(() => convenios.id, { onDelete: 'restrict' }),
    estado: estadoAjuste('estado').notNull().default('vigente'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [index('ajustes_venta_idx').on(t.ventaId), index('ajustes_cuota_idx').on(t.cuotaId), check('ajustes_monto_positivo', sql`${t.montoCentavos} > 0`)],
)
