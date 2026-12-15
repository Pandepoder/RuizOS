/**
 * @module @ruiz/db/esquema/catalogo
 * Catálogo inmobiliario: `desarrollos`, `propietarios` (confidenciales) y `lotes` con planos sanitizados.
 */
import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const centavos = (nombre: string) => bigint(nombre, { mode: 'number' })

/** Imagen base de plano maestro almacenada en `medios_publicos` (`entidad = 'etapa'`) para trazar lotes encima. */
export interface FondoMapaDesarrollo {
  medioId: number
  ancho: number
  alto: number
  opacidad?: number
}

/** Mapa de un desarrollo ya saneado: solo geometría, textos y opcionalmente una imagen base interna (ver operaciones/catalogo/mapa-svg). */
export interface MapaDesarrollo {
  viewBox: [number, number, number, number]
  figuras: { id: string; d: string; transform?: string }[]
  textos: { x: number; y: number; texto: string; tamano: number; transform?: string }[]
  fondo?: FondoMapaDesarrollo
}

export interface AmenidadEditorialDb {
  titulo: string
  detalle: string
  imagen?: string | null
  medioId?: number | null
}

export interface PilarEditorialDb {
  titulo: string
  detalle: string
}

/** Contenido editorial estructurado editable desde Admin para mostrar el desarrollo en el portal. */
export interface EditorialDesarrolloDb {
  zona?: string | null
  etiqueta?: string | null
  eslogan?: string | null
  resumen?: string | null
  resumenCierre?: string | null
  rangoSuperficie?: string | null
  precioDesdeTexto?: string | null
  horarioVisitas?: string | null
  whatsapp?: string | null
  imagenHeroFallback?: string | null
  destacados?: string[]
  pilares?: PilarEditorialDb[]
  amenidades?: AmenidadEditorialDb[]
}

/** Configuración comercial por desarrollo para el simulador público de financiamiento. */
export interface SimuladorConfigDesarrollo {
  engancheMinimoPct: number
  engancheDefaultPct: number
  plazosMeses: number[]
  plazoDefaultMeses: number
  descuentoContadoPct?: number
  nota?: string | null
}

/** Copia inmutable de la política financiera vigente al momento de formalizar una venta. */
export interface PoliticaFinancieraSnapshot {
  version: string
  recargoEnAbonosParciales: 'recalcular_sobre_saldo' | 'congelar_en_primer_abono'
  ordenAplicacion: 'recargo_cargos_capital' | 'capital_primero'
  excedentePago: 'aplicar_siguientes_cuotas' | 'saldo_a_favor'
  diasPorVencer: number
  devolucion: {
    version: string
    umbralPctSobrePrecio: number
    porcentajeDevolucionSobrePrecio: number
    base: 'precio' | 'pagado'
    devolverApartadoVencido: boolean
    devolverEngancheVencido: boolean
  }
  convenios: {
    maxConveniosEnVentana: number
    ventanaMesesMoviles: number
    contarCancelados: boolean
  }
}

/** Ajustes opcionales por desarrollo sobre la política financiera global (solo aplican a nuevas formalizaciones). */
export interface PoliticaDesarrolloOverride {
  diasPorVencer?: number
  devolucionUmbralPctSobrePrecio?: number
  devolucionPorcentajeSobrePrecio?: number
  devolucionBase?: 'precio' | 'pagado'
  maxConveniosEnVentana?: number
  ventanaMesesMoviles?: number
}

export interface Lindero {
  metros?: string | null
  colinda?: string | null
}
export type Linderos = Partial<Record<'norte' | 'sur' | 'oriente' | 'poniente', Lindero>>

export const estadoDesarrollo = pgEnum('estado_desarrollo', ['borrador', 'activo', 'vendido', 'inactivo'])
export const estadoLote = pgEnum('estado_lote', ['disponible', 'apartado', 'vendido', 'bloqueado', 'no_disponible'])

export const desarrollos = pgTable(
  'desarrollos',
  {
    id: id(),
    clave: text('clave').notNull().unique(),
    nombre: text('nombre').notNull(),
    descripcion: text('descripcion'),
    tipo: text('tipo'),
    estado: estadoDesarrollo('estado').notNull().default('activo'),
    ordenCatalogo: integer('orden_catalogo').notNull().default(100),
    destacado: boolean('destacado').notNull().default(false),
    // Sin valores por defecto inventados (M-02): el monto se captura al crear el desarrollo.
    montoApartadoCentavos: centavos('monto_apartado_centavos').notNull(),
    engancheMinimoCentavos: centavos('enganche_minimo_centavos').notNull(),
    diasToleranciaDefault: integer('dias_tolerancia_default').notNull().default(0),
    // Política de recargo por mora. La venta guarda su copia al formalizar: cambiarla aquí
    // no altera ventas ya firmadas. Los valores iniciales son la regla vigente del negocio.
    recargoTarifaCentavos: centavos('recargo_tarifa_centavos').notNull().default(15_000),
    recargoPeriodoDias: integer('recargo_periodo_dias').notNull().default(7),
    /** Horas que dura un apartado sin pagar, y días para cubrir el enganche. */
    horasApartado: integer('horas_apartado').notNull().default(24),
    diasEnganche: integer('dias_enganche').notNull().default(15),
    ubicacion: text('ubicacion'),
    mapsUrl: text('maps_url'),
    mapa: jsonb('mapa').$type<MapaDesarrollo>(),
    editorial: jsonb('editorial').$type<EditorialDesarrolloDb>(),
    simuladorConfig: jsonb('simulador_config').$type<SimuladorConfigDesarrollo>(),
    politicaOverride: jsonb('politica_override').$type<PoliticaDesarrolloOverride>(),
    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: text('created_by').references(() => usuarios.id, { onDelete: 'restrict' }),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    check('desarrollos_apartado_positivo', sql`${t.montoApartadoCentavos} > 0`),
    check('desarrollos_enganche_no_negativo', sql`${t.engancheMinimoCentavos} >= 0`),
    check('desarrollos_tolerancia_no_negativa', sql`${t.diasToleranciaDefault} >= 0`),
    check('desarrollos_recargo_valido', sql`${t.recargoTarifaCentavos} >= 0 AND ${t.recargoPeriodoDias} > 0`),
    check('desarrollos_plazos_validos', sql`${t.horasApartado} > 0 AND ${t.diasEnganche} > 0`),
  ],
)

/** Dueño del terreno. Nunca se muestra al público ni al vendedor externo (A-07). */
export const propietarios = pgTable(
  'propietarios',
  {
    id: id(),
    nombre: text('nombre').notNull(),
    contacto: text('contacto'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('propietarios_nombre_unico').on(sql`lower(${t.nombre})`)],
)

export const lotes = pgTable(
  'lotes',
  {
    id: id(),
    desarrolloId: bigint('desarrollo_id', { mode: 'number' })
      .notNull()
      .references(() => desarrollos.id, { onDelete: 'restrict' }),
    propietarioId: bigint('propietario_id', { mode: 'number' }).references(() => propietarios.id, { onDelete: 'restrict' }),
    coto: text('coto'),
    manzana: text('manzana').notNull(),
    numero: text('numero').notNull(),
    clave: text('clave').notNull(),
    tipo: text('tipo').notNull().default('Habitacional'),
    superficieM2: numeric('superficie_m2', { precision: 10, scale: 2 }).notNull(),
    precioM2Centavos: centavos('precio_m2_centavos').notNull(),
    precioCentavos: centavos('precio_centavos').notNull(),
    estado: estadoLote('estado').notNull().default('disponible'),
    bloqueadoPor: text('bloqueado_por').references(() => usuarios.id, { onDelete: 'restrict' }),
    bloqueadoHasta: momento('bloqueado_hasta'),
    motivoBloqueo: text('motivo_bloqueo'),
    linderos: jsonb('linderos').$type<Linderos>(),
    comentariosInternos: text('comentarios_internos'),
    mapaPathId: text('mapa_path_id'),
    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: text('created_by').references(() => usuarios.id, { onDelete: 'restrict' }),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    unique('lotes_clave_unica').on(t.desarrolloId, t.clave),
    unique('lotes_figura_unica').on(t.desarrolloId, t.mapaPathId),
    index('lotes_desarrollo_estado_idx').on(t.desarrolloId, t.estado),
    index('lotes_propietario_idx').on(t.propietarioId),
    check('lotes_superficie_positiva', sql`${t.superficieM2} > 0`),
    check('lotes_precio_m2_positivo', sql`${t.precioM2Centavos} > 0`),
    check('lotes_precio_positivo', sql`${t.precioCentavos} > 0`),
    // Un bloqueo siempre tiene responsable y motivo; y solo un lote bloqueado los tiene (C-09).
    check(
      'lotes_bloqueo_coherente',
      sql`(${t.estado} = 'bloqueado') = (${t.bloqueadoPor} IS NOT NULL) AND (${t.estado} = 'bloqueado') = (${t.motivoBloqueo} IS NOT NULL) AND (${t.estado} = 'bloqueado' OR ${t.bloqueadoHasta} IS NULL)`,
    ),
  ],
)
