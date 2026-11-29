/**
 * @module @ruiz/operaciones/catalogo/publico
 * Proyección pública de desarrollos y disponibilidad comercial de lotes para el portal,
 * mapeando estados internos mediante `estadoPublicoLote` sin exponer datos de clientes ni staff.
 */

import { type Db, esquema } from '@ruiz/db'
import { type EstadoLotePublico, estadoPublicoLote } from '@ruiz/dominio'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { id } from './esquemas'
import { type MedioPublicoVisible, urlMedioPublico } from './medios'

const { desarrollos, lotes, mediosPublicos } = esquema

/**
 * Catálogo PÚBLICO: lo que ve un visitante sin sesión.
 *
 * No hay actor ni permisos: la protección es que cada consulta nombra sus columnas una
 * por una (A-07). Aquí no entran propietarios, comentarios internos, motivos de bloqueo,
 * desarrollos en borrador/inactivos ni medios archivados. Para publicar un dato nuevo se
 * agrega aquí Y a la prueba que fija la lista exacta de campos (`test/catalogo-publico.test.ts`).
 */

export interface DesarrolloPublico {
  id: number
  nombre: string
  descripcion: string | null
  tipo: string | null
  ubicacion: string | null
  mapsUrl: string | null
  montoApartadoCentavos: number
  ordenCatalogo: number
  destacado: boolean
  editorial: esquema.EditorialDesarrolloDb | null
  simuladorConfig: esquema.SimuladorConfigDesarrollo | null
  medios: MedioPublicoVisible[]
  lotesDisponibles: number
  precioDesdeCentavos: number | null
}

export interface LotePublico {
  id: number
  clave: string
  manzana: string
  numero: string
  tipo: string
  superficieM2: string
  precioM2Centavos: number
  precioCentavos: number
  estado: EstadoLotePublico
  mapaPathId: string | null
}

const disponibleAhora = () => sql`${lotes.estado} = 'disponible'`

async function cargarMediosActivosDesarrollos(db: Db, ids: number[]): Promise<Map<number, MedioPublicoVisible[]>> {
  const mapa = new Map<number, MedioPublicoVisible[]>()
  if (ids.length === 0) return mapa
  const filas = await db
    .select({
      id: mediosPublicos.id,
      entidadId: mediosPublicos.entidadId,
      rol: mediosPublicos.rol,
      orden: mediosPublicos.orden,
      titulo: mediosPublicos.titulo,
      subtitulo: mediosPublicos.subtitulo,
      altText: mediosPublicos.altText,
    })
    .from(mediosPublicos)
    .where(and(eq(mediosPublicos.entidad, 'desarrollo'), inArray(mediosPublicos.entidadId, ids), eq(mediosPublicos.estado, 'activo')))
    .orderBy(asc(mediosPublicos.orden), asc(mediosPublicos.id))

  for (const f of filas) {
    if (f.entidadId === null) continue
    const lista = mapa.get(f.entidadId) ?? []
    lista.push({
      id: f.id,
      rol: f.rol,
      orden: f.orden,
      titulo: f.titulo,
      subtitulo: f.subtitulo,
      altText: f.altText,
      url: urlMedioPublico(f.id),
    })
    mapa.set(f.entidadId, lista)
  }
  return mapa
}

/** Lista desarrollos activos visibles en el portal público con disponibilidad al instante `ahora`. */
export async function listarDesarrollosPublicos(db: Db, _ahora: Date): Promise<DesarrolloPublico[]> {
  const filas = await db
    .select({
      id: desarrollos.id,
      nombre: desarrollos.nombre,
      descripcion: desarrollos.descripcion,
      tipo: desarrollos.tipo,
      ubicacion: desarrollos.ubicacion,
      mapsUrl: desarrollos.mapsUrl,
      montoApartadoCentavos: desarrollos.montoApartadoCentavos,
      ordenCatalogo: desarrollos.ordenCatalogo,
      destacado: desarrollos.destacado,
      editorial: desarrollos.editorial,
      simuladorConfig: desarrollos.simuladorConfig,
      lotesDisponibles: sql<number>`count(${lotes.id}) FILTER (WHERE ${disponibleAhora()})::int`,
      precioDesdeCentavos: sql<number | null>`(min(${lotes.precioCentavos}) FILTER (WHERE ${disponibleAhora()}))::float8`,
    })
    .from(desarrollos)
    .leftJoin(lotes, eq(lotes.desarrolloId, desarrollos.id))
    .where(eq(desarrollos.estado, 'activo'))
    .groupBy(desarrollos.id)
    .orderBy(asc(desarrollos.ordenCatalogo), asc(desarrollos.nombre))

  const mediosPorDesarrollo = await cargarMediosActivosDesarrollos(
    db,
    filas.map((f) => f.id),
  )

  return filas.map((f) => ({
    ...f,
    medios: mediosPorDesarrollo.get(f.id) ?? [],
  }))
}

export interface CatalogoPublico {
  desarrollo: Omit<DesarrolloPublico, 'lotesDisponibles' | 'precioDesdeCentavos'>
  mapa: esquema.MapaDesarrollo | null
  lotes: LotePublico[]
}

/** Devuelve `null` si el desarrollo no existe o no está activo (el visitante no distingue borrador/inactivo/inexistente). */
export async function obtenerCatalogoPublico(db: Db, entrada: unknown, ahora: Date): Promise<CatalogoPublico | null> {
  const r = id.safeParse(entrada)
  if (!r.success) return null

  const [desarrollo] = await db
    .select({
      id: desarrollos.id,
      nombre: desarrollos.nombre,
      descripcion: desarrollos.descripcion,
      tipo: desarrollos.tipo,
      ubicacion: desarrollos.ubicacion,
      mapsUrl: desarrollos.mapsUrl,
      montoApartadoCentavos: desarrollos.montoApartadoCentavos,
      ordenCatalogo: desarrollos.ordenCatalogo,
      destacado: desarrollos.destacado,
      editorial: desarrollos.editorial,
      simuladorConfig: desarrollos.simuladorConfig,
      mapa: desarrollos.mapa,
    })
    .from(desarrollos)
    .where(and(eq(desarrollos.id, r.data), eq(desarrollos.estado, 'activo')))
  if (!desarrollo) return null

  const [filas, mediosPorDesarrollo] = await Promise.all([
    db
      .select({
        id: lotes.id,
        clave: lotes.clave,
        manzana: lotes.manzana,
        numero: lotes.numero,
        tipo: lotes.tipo,
        superficieM2: lotes.superficieM2,
        precioM2Centavos: lotes.precioM2Centavos,
        precioCentavos: lotes.precioCentavos,
        estado: lotes.estado,
        bloqueadoHasta: lotes.bloqueadoHasta,
        mapaPathId: lotes.mapaPathId,
      })
      .from(lotes)
      .where(eq(lotes.desarrolloId, desarrollo.id))
      .orderBy(asc(sql`length(${lotes.manzana})`), asc(lotes.manzana), asc(sql`length(${lotes.numero})`), asc(lotes.numero)),
    cargarMediosActivosDesarrollos(db, [desarrollo.id]),
  ])

  const { mapa, ...publico } = desarrollo
  return {
    desarrollo: {
      ...publico,
      medios: mediosPorDesarrollo.get(desarrollo.id) ?? [],
    },
    mapa,
    // `bloqueadoHasta` se usa para calcular el estado y NO sale de aquí.
    lotes: filas.map(({ bloqueadoHasta, ...l }) => ({ ...l, estado: estadoPublicoLote({ estado: l.estado, bloqueadoHasta }, ahora) })),
  }
}

/** Verifica si un lote específico pertenece a un desarrollo activo y está disponible para apartado o interés. */
export async function obtenerLotePublicoDisponible(
  db: Db,
  entrada: unknown,
  ahora = new Date(),
): Promise<{ loteId: number; clave: string; desarrolloNombre: string } | null> {
  const r = id.safeParse(entrada)
  if (!r.success) return null
  const [fila] = await db
    .select({
      loteId: lotes.id,
      clave: lotes.clave,
      desarrolloNombre: desarrollos.nombre,
      estado: lotes.estado,
      bloqueadoHasta: lotes.bloqueadoHasta,
    })
    .from(lotes)
    .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
    .where(and(eq(lotes.id, r.data), eq(desarrollos.estado, 'activo')))
  if (!fila) return null
  if (estadoPublicoLote({ estado: fila.estado, bloqueadoHasta: fila.bloqueadoHasta }, ahora) !== 'disponible') return null
  return { loteId: fila.loteId, clave: fila.clave, desarrolloNombre: fila.desarrolloNombre }
}
