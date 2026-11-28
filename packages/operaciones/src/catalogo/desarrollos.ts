/**
 * @module @ruiz/operaciones/catalogo/desarrollos
 * Casos de uso CRUD para desarrollos y etapas inmobiliarias, incluyendo publicación,
 * configuración de planos SVG/imágenes y reglas base del catálogo.
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { asc, count, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion } from '../transaccion'
import { clave, id, opcional, pesos, texto, textoLargo } from './esquemas'
import { LIMITE_BYTES_SVG, mapaDesdeSvg } from './mapa-svg'

const { desarrollos, lotes } = esquema

export type Desarrollo = typeof desarrollos.$inferSelect

const Campos = z.strictObject({
  clave,
  nombre: texto(120).min(2),
  descripcion: opcional(textoLargo(2000)),
  tipo: opcional(texto(60)),
  estado: z.enum(esquema.estadoDesarrollo.enumValues).default('activo'),
  montoApartado: pesos.refine((c) => c > 0, 'El monto del apartado debe ser mayor que cero.'),
  engancheMinimo: pesos,
  diasToleranciaDefault: z.coerce.number().int().min(0).max(60).default(0),
  recargoTarifa: pesos.default(15_000),
  recargoPeriodoDias: z.coerce.number().int().min(1).max(60).default(7),
  horasApartado: z.coerce.number().int().min(1).max(720).default(24),
  diasEnganche: z.coerce.number().int().min(1).max(180).default(15),
  ubicacion: opcional(texto(200)),
  mapsUrl: opcional(z.url({ protocol: /^https$/ }).max(500)),
})

const valores = (d: z.infer<typeof Campos>) => ({
  clave: d.clave,
  nombre: d.nombre,
  descripcion: d.descripcion,
  tipo: d.tipo,
  estado: d.estado,
  montoApartadoCentavos: d.montoApartado,
  engancheMinimoCentavos: d.engancheMinimo,
  diasToleranciaDefault: d.diasToleranciaDefault,
  recargoTarifaCentavos: d.recargoTarifa,
  recargoPeriodoDias: d.recargoPeriodoDias,
  horasApartado: d.horasApartado,
  diasEnganche: d.diasEnganche,
  ubicacion: d.ubicacion,
  mapsUrl: d.mapsUrl,
})

async function exigirClaveLibre(ctx: Contexto, claveNueva: string, exceptoId?: number): Promise<void> {
  const [otro] = await ctx.db.select({ id: desarrollos.id }).from(desarrollos).where(eq(desarrollos.clave, claveNueva))
  if (otro && otro.id !== exceptoId) throw new ErrorDeNegocio('clave_en_uso', `Ya existe un desarrollo con la clave ${claveNueva}.`)
}

/** Registra un nuevo desarrollo inmobiliario verificando clave única y permiso `editar_desarrollos`. */
export async function crearDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = Campos.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  await exigirClaveLibre(ctx, datos.clave)
  return enTransaccion(ctx, async (tx) => {
    const [creado] = await tx
      .insert(desarrollos)
      .values({ ...valores(datos), createdBy: idDelActor(ctx.actor), createdAt: ctx.ahora, updatedAt: ctx.ahora })
      .returning()
    return creado!
  })
}

/** Actualiza configuración comercial/operativa de un desarrollo existente bajo permiso `editar_desarrollos`. */
export async function editarDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = Campos.extend({ id }).parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  await exigirClaveLibre(ctx, datos.clave, datos.id)
  return enTransaccion(ctx, async (tx) => {
    const [actualizado] = await tx
      .update(desarrollos)
      .set({ ...valores(datos), updatedAt: ctx.ahora })
      .where(eq(desarrollos.id, datos.id))
      .returning()
    if (!actualizado) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    return actualizado
  })
}

/** Columnas del desarrollo sin el mapa (pesa decenas de KB y casi nunca se necesita). */
const COLUMNAS_SIN_MAPA = {
  id: desarrollos.id,
  clave: desarrollos.clave,
  nombre: desarrollos.nombre,
  descripcion: desarrollos.descripcion,
  tipo: desarrollos.tipo,
  estado: desarrollos.estado,
  montoApartadoCentavos: desarrollos.montoApartadoCentavos,
  engancheMinimoCentavos: desarrollos.engancheMinimoCentavos,
  diasToleranciaDefault: desarrollos.diasToleranciaDefault,
  recargoTarifaCentavos: desarrollos.recargoTarifaCentavos,
  recargoPeriodoDias: desarrollos.recargoPeriodoDias,
  horasApartado: desarrollos.horasApartado,
  diasEnganche: desarrollos.diasEnganche,
  ubicacion: desarrollos.ubicacion,
  mapsUrl: desarrollos.mapsUrl,
  createdAt: desarrollos.createdAt,
  createdBy: desarrollos.createdBy,
  updatedAt: desarrollos.updatedAt,
}


export interface ResumenDesarrollo extends Omit<Desarrollo, 'mapa'> {
  tieneMapa: boolean
  totalLotes: number
  lotesDisponibles: number
}

/** Lista todos los desarrollos con conteo total y lotes efectivamente disponibles al instante `ctx.ahora`. */
export async function listarDesarrollos(ctx: Contexto): Promise<ResumenDesarrollo[]> {
  autorizar(ctx.actor, 'ver_desarrollos')
  const filas = await ctx.db
    .select({
      desarrollo: COLUMNAS_SIN_MAPA,
      tieneMapa: sql<boolean>`${desarrollos.mapa} IS NOT NULL`,
      totalLotes: count(lotes.id),
      lotesDisponibles: sql<number>`count(*) FILTER (WHERE ${lotes.estado} = 'disponible')::int`,
    })
    .from(desarrollos)
    .leftJoin(lotes, eq(lotes.desarrolloId, desarrollos.id))
    .groupBy(desarrollos.id)
    .orderBy(asc(desarrollos.nombre))
  return filas.map((f) => ({ ...f.desarrollo, tieneMapa: f.tieneMapa, totalLotes: f.totalLotes, lotesDisponibles: f.lotesDisponibles }))
}

export async function obtenerDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const desarrolloId = id.parse(entrada)
  autorizar(ctx.actor, 'ver_desarrollos')
  const [d] = await ctx.db.select().from(desarrollos).where(eq(desarrollos.id, desarrolloId))
  if (!d) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
  return d
}

const EntradaMapa = z.strictObject({ desarrolloId: id, svg: z.string().min(1).max(LIMITE_BYTES_SVG) })

/**
 * Guarda el mapa de un desarrollo a partir de un SVG. Se guarda la geometría saneada,
 * no el archivo. Los lotes ligados a figuras que ya no existen en el mapa nuevo se reportan.
 */
export async function guardarMapaDesarrollo(ctx: Contexto, entrada: unknown): Promise<{ figuras: number; textos: number; lotesSinFigura: string[] }> {
  const datos = EntradaMapa.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  const mapa = mapaDesdeSvg(datos.svg)

  return enTransaccion(ctx, async (tx) => {
    const [actualizado] = await tx.update(desarrollos).set({ mapa, updatedAt: ctx.ahora }).where(eq(desarrollos.id, datos.desarrolloId)).returning({ id: desarrollos.id })
    if (!actualizado) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')

    const ids = new Set(mapa.figuras.map((f) => f.id))
    const ligados = await tx.select({ clave: lotes.clave, figura: lotes.mapaPathId }).from(lotes).where(eq(lotes.desarrolloId, datos.desarrolloId))
    const lotesSinFigura = ligados.filter((l) => l.figura !== null && !ids.has(l.figura)).map((l) => l.clave)
    return { figuras: mapa.figuras.length, textos: mapa.textos.length, lotesSinFigura }
  })
}
