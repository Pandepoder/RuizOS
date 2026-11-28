/**
 * @module @ruiz/db/esquema/posventa
 * Flujos posteriores a la venta: `devoluciones`, `devolucion_parcialidades` y `traspasos` de titularidad.
 */
import { sql } from 'drizzle-orm'
import { bigint, check, date, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'
import { clientes } from './personas'
import { ventas } from './ventas'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const centavos = (nombre: string) => bigint(nombre, { mode: 'number' })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

export const estadoDevolucion = pgEnum('estado_devolucion', ['pendiente', 'parcial', 'pagada', 'cancelada'])
export const estadoParcialidadDevolucion = pgEnum('estado_parcialidad_devolucion', ['pendiente', 'pagada', 'cancelada'])

export const devoluciones = pgTable(
  'devoluciones',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    montoTotalCentavos: centavos('monto_total_centavos').notNull(),
    reglaAplicada: text('regla_aplicada').notNull(),
    estado: estadoDevolucion('estado').notNull().default('pendiente'),
    motivo: text('motivo').notNull(),
    autorizadoPor: usuario('autorizado_por').notNull(),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('devoluciones_venta_unica').on(t.ventaId), check('devoluciones_monto_positivo', sql`${t.montoTotalCentavos} > 0`)],
)

export const devolucionParcialidades = pgTable(
  'devolucion_parcialidades',
  {
    id: id(),
    devolucionId: bigint('devolucion_id', { mode: 'number' })
      .notNull()
      .references(() => devoluciones.id, { onDelete: 'restrict' }),
    numero: integer('numero').notNull(),
    montoCentavos: centavos('monto_centavos').notNull(),
    fechaProgramada: date('fecha_programada').notNull(),
    estado: estadoParcialidadDevolucion('estado').notNull().default('pendiente'),
    pagadaAt: momento('pagada_at'),
    fechaPago: date('fecha_pago'),
    pagadaPor: usuario('pagada_por'),
    referencia: text('referencia'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('devolucion_parcialidades_numero_unico').on(t.devolucionId, t.numero),
    index('devolucion_parcialidades_dev_idx').on(t.devolucionId),
    check('devolucion_parcialidades_monto_positivo', sql`${t.montoCentavos} > 0`),
    check('devolucion_parcialidades_pago_coherente', sql`(${t.estado} = 'pagada') = (${t.pagadaAt} IS NOT NULL)`),
  ],
)

export const traspasos = pgTable(
  'traspasos',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    clienteAnteriorId: bigint('cliente_anterior_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    clienteNuevoId: bigint('cliente_nuevo_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    fecha: date('fecha').notNull(),
    notas: text('notas').notNull(),
    registradoPor: usuario('registrado_por').notNull(),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('traspasos_venta_idx').on(t.ventaId),
    check('traspasos_clientes_distintos', sql`${t.clienteAnteriorId} <> ${t.clienteNuevoId}`),
  ],
)
