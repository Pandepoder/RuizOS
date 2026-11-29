/**
 * @module @ruiz/operaciones/configuracion/cms
 * CMS tipado y seguro para el portal público (`noticias_portal` y `bloques_portal`):
 * banners, preguntas frecuentes, etapas consolidadas, tipologías y noticias sin HTML crudo.
 */

import { autorizar } from '@ruiz/auth'
import { type Db, esquema } from '@ruiz/db'
import { ErrorDeNegocio, esFechaISO } from '@ruiz/dominio'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, rutaImagenSegura, texto, textoLargo, urlPublicaSegura } from '../catalogo/esquemas'
import { urlMedioPublico } from '../catalogo/medios'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion } from '../transaccion'

const { bloquesPortal, mediosPublicos, noticiasPortal } = esquema

export type NoticiaPortal = typeof noticiasPortal.$inferSelect
export type BloquePortal = typeof bloquesPortal.$inferSelect
export type TipoBloquePortal = BloquePortal['tipo']

export interface NoticiaPortalPublica {
  id: number
  slug: string
  categoria: string
  medio: string
  fechaPublicacion: string
  titulo: string
  resumen: string
  contenido: string[]
  imagenUrl: string | null
  destacada: boolean
}

export interface BloquePortalPublico {
  id: number
  tipo: TipoBloquePortal
  clave: string
  orden: number
  datos: Record<string, unknown>
  imagenUrl: string | null
}

async function resolverMapaMediosActivos(db: Db, medioIds: (number | null)[]): Promise<Map<number, string>> {
  const unicos = [...new Set(medioIds.filter((v): v is number => v !== null))]
  const mapa = new Map<number, string>()
  if (unicos.length === 0) return mapa
  const filas = await db
    .select({ id: mediosPublicos.id })
    .from(mediosPublicos)
    .where(and(inArray(mediosPublicos.id, unicos), eq(mediosPublicos.estado, 'activo')))
  for (const f of filas) mapa.set(f.id, urlMedioPublico(f.id))
  return mapa
}

/** Lista noticias publicadas para el portal público. */
export async function listarNoticiasPublicas(db: Db): Promise<NoticiaPortalPublica[]> {
  const filas = await db
    .select()
    .from(noticiasPortal)
    .where(eq(noticiasPortal.estado, 'publicada'))
    .orderBy(desc(noticiasPortal.destacada), desc(noticiasPortal.fechaPublicacion), desc(noticiasPortal.id))

  const mediosMap = await resolverMapaMediosActivos(
    db,
    filas.map((f) => f.medioId),
  )

  return filas.map((f) => ({
    id: f.id,
    slug: f.slug,
    categoria: f.categoria,
    medio: f.medio,
    fechaPublicacion: f.fechaPublicacion,
    titulo: f.titulo,
    resumen: f.resumen,
    contenido: f.contenido,
    imagenUrl: (f.medioId ? mediosMap.get(f.medioId) : null) ?? f.imagenFallback ?? null,
    destacada: f.destacada,
  }))
}

/** Lista noticias para administración en el panel (incluye borradores y archivadas). */
export async function listarNoticiasAdmin(ctx: Contexto): Promise<(NoticiaPortal & { imagenUrl: string | null })[]> {
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  const filas = await ctx.db
    .select()
    .from(noticiasPortal)
    .orderBy(desc(noticiasPortal.fechaPublicacion), desc(noticiasPortal.id))

  const mediosMap = await resolverMapaMediosActivos(
    ctx.db,
    filas.map((f) => f.medioId),
  )
  return filas.map((f) => ({
    ...f,
    imagenUrl: (f.medioId ? mediosMap.get(f.medioId) : null) ?? f.imagenFallback ?? null,
  }))
}

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'El slug solo lleva letras minúsculas, números y guiones.')
  .min(3)
  .max(100)

const EntradaGuardarNoticia = z.strictObject({
  id: opcional(id).optional(),
  slug: slugSchema,
  categoria: texto(60).min(2),
  medio: texto(100).min(2),
  fechaPublicacion: z.string().refine(esFechaISO, 'La fecha debe tener formato AAAA-MM-DD.'),
  titulo: texto(180).min(4),
  resumen: textoLargo(500).min(10),
  contenido: z.array(textoLargo(1500).min(4)).min(1).max(20),
  medioId: opcional(id).default(null),
  imagenFallback: opcional(rutaImagenSegura).default(null),
  estado: z.enum(esquema.estadoNoticiaPortal.enumValues).default('borrador'),
  destacada: z.boolean().default(false),
})

/** Crea o actualiza una noticia editorial del portal bajo permiso `gestionar_contenido_portal`. */
export async function guardarNoticiaPortal(ctx: Contexto, entrada: unknown): Promise<NoticiaPortal> {
  const datos = EntradaGuardarNoticia.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')

  const [duplicado] = await ctx.db
    .select({ id: noticiasPortal.id })
    .from(noticiasPortal)
    .where(eq(noticiasPortal.slug, datos.slug))
  if (duplicado && duplicado.id !== datos.id) {
    throw new ErrorDeNegocio('slug_en_uso', `Ya existe una noticia con el identificador "${datos.slug}".`)
  }

  return enTransaccion(ctx, async (tx) => {
    if (datos.id) {
      const [actualizada] = await tx
        .update(noticiasPortal)
        .set({
          slug: datos.slug,
          categoria: datos.categoria,
          medio: datos.medio,
          fechaPublicacion: datos.fechaPublicacion,
          titulo: datos.titulo,
          resumen: datos.resumen,
          contenido: datos.contenido,
          medioId: datos.medioId,
          imagenFallback: datos.imagenFallback,
          estado: datos.estado,
          destacada: datos.destacada,
          updatedAt: ctx.ahora,
        })
        .where(eq(noticiasPortal.id, datos.id))
        .returning()
      if (!actualizada) throw new ErrorDeNegocio('noticia_no_encontrada', 'La noticia no existe.')
      return actualizada
    }

    const [creada] = await tx
      .insert(noticiasPortal)
      .values({
        slug: datos.slug,
        categoria: datos.categoria,
        medio: datos.medio,
        fechaPublicacion: datos.fechaPublicacion,
        titulo: datos.titulo,
        resumen: datos.resumen,
        contenido: datos.contenido,
        medioId: datos.medioId,
        imagenFallback: datos.imagenFallback,
        estado: datos.estado,
        destacada: datos.destacada,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
      .returning()
    return creada!
  })
}

const EntradaEstadoNoticia = z.strictObject({
  id,
  estado: z.enum(esquema.estadoNoticiaPortal.enumValues),
})

/** Cambia el estado (`borrador`, `publicada`, `archivada`) de una noticia sin borrarla. */
export async function cambiarEstadoNoticiaPortal(ctx: Contexto, entrada: unknown): Promise<NoticiaPortal> {
  const datos = EntradaEstadoNoticia.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  return enTransaccion(ctx, async (tx) => {
    const [actualizada] = await tx
      .update(noticiasPortal)
      .set({ estado: datos.estado, updatedAt: ctx.ahora })
      .where(eq(noticiasPortal.id, datos.id))
      .returning()
    if (!actualizada) throw new ErrorDeNegocio('noticia_no_encontrada', 'La noticia no existe.')
    return actualizada
  })
}

// --- Bloques estructurados (`bloques_portal`) ---

const EsquemaDatosBanner = z.strictObject({
  etiqueta: texto(60).min(2),
  titulo: texto(160).min(3),
  detalle: textoLargo(400).min(5),
  ctaTexto: texto(60).min(2),
  ctaHref: urlPublicaSegura,
  imagenFallback: opcional(rutaImagenSegura).optional(),
})

const EsquemaDatosFaq = z.strictObject({
  categoria: opcional(texto(60)).optional(),
  pregunta: texto(240).min(5),
  respuesta: textoLargo(1200).min(8),
})

const EsquemaDatosEtapa = z.strictObject({
  nombre: texto(120).min(2),
  zona: texto(120).min(2),
  anio: texto(20).min(4),
  descripcion: textoLargo(500).min(8),
  hitos: z.array(texto(160).min(2)).max(8).default([]),
  imagenFallback: opcional(rutaImagenSegura).optional(),
})

const EsquemaDatosTipologia = z.strictObject({
  nombre: texto(120).min(2),
  subtitulo: texto(180).min(2),
  superficie: texto(80).min(2),
  descripcion: textoLargo(600).min(8),
  caracteristicas: z.array(texto(160).min(2)).max(10).default([]),
  imagenFallback: opcional(rutaImagenSegura).optional(),
})

const EsquemaDatosHeroSlide = z.strictObject({
  titulo: texto(180).min(3),
  subtitulo: textoLargo(350).min(5),
  ctaTexto: opcional(texto(60)).optional(),
  ctaHref: opcional(urlPublicaSegura).optional(),
  imagenFallback: opcional(rutaImagenSegura).optional(),
})

const ESQUEMA_BLOQUE: Record<TipoBloquePortal, z.ZodType> = {
  banner: EsquemaDatosBanner,
  faq: EsquemaDatosFaq,
  etapa_consolidada: EsquemaDatosEtapa,
  tipologia: EsquemaDatosTipologia,
  hero_slide: EsquemaDatosHeroSlide,
}

/** Lista bloques activos para el portal público, opcionalmente filtrados por tipo. */
export async function listarBloquesPublicos(db: Db, tipo?: TipoBloquePortal): Promise<BloquePortalPublico[]> {
  const filas = await db
    .select()
    .from(bloquesPortal)
    .where(and(eq(bloquesPortal.activo, true), tipo ? eq(bloquesPortal.tipo, tipo) : undefined))
    .orderBy(asc(bloquesPortal.orden), asc(bloquesPortal.id))

  const mediosMap = await resolverMapaMediosActivos(
    db,
    filas.map((f) => f.medioId),
  )

  return filas.map((f) => {
    const fallback = typeof f.datos.imagenFallback === 'string' ? f.datos.imagenFallback : null
    return {
      id: f.id,
      tipo: f.tipo,
      clave: f.clave,
      orden: f.orden,
      datos: f.datos,
      imagenUrl: (f.medioId ? mediosMap.get(f.medioId) : null) ?? fallback,
    }
  })
}

/** Lista bloques para administración (activos e inactivos). */
export async function listarBloquesAdmin(
  ctx: Contexto,
  tipo?: TipoBloquePortal,
): Promise<(BloquePortal & { imagenUrl: string | null })[]> {
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  const filas = await ctx.db
    .select()
    .from(bloquesPortal)
    .where(tipo ? eq(bloquesPortal.tipo, tipo) : undefined)
    .orderBy(asc(bloquesPortal.tipo), asc(bloquesPortal.orden), asc(bloquesPortal.id))

  const mediosMap = await resolverMapaMediosActivos(
    ctx.db,
    filas.map((f) => f.medioId),
  )

  return filas.map((f) => {
    const fallback = typeof f.datos.imagenFallback === 'string' ? f.datos.imagenFallback : null
    return {
      ...f,
      imagenUrl: (f.medioId ? mediosMap.get(f.medioId) : null) ?? fallback,
    }
  })
}

const EntradaGuardarBloque = z.strictObject({
  id: opcional(id).optional(),
  tipo: z.enum(esquema.tipoBloquePortal.enumValues),
  clave: slugSchema,
  orden: z.coerce.number().int().min(0).max(9999).default(0),
  activo: z.boolean().default(true),
  medioId: opcional(id).default(null),
  datos: z.record(z.string(), z.unknown()),
})

/** Crea o actualiza un bloque estructurado del portal validando el esquema específico de su tipo. */
export async function guardarBloquePortal(ctx: Contexto, entrada: unknown): Promise<BloquePortal> {
  const parsed = EntradaGuardarBloque.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  const datosValidados = ESQUEMA_BLOQUE[parsed.tipo].parse(parsed.datos) as Record<string, unknown>

  const [duplicado] = await ctx.db
    .select({ id: bloquesPortal.id })
    .from(bloquesPortal)
    .where(and(eq(bloquesPortal.tipo, parsed.tipo), eq(bloquesPortal.clave, parsed.clave)))
  if (duplicado && duplicado.id !== parsed.id) {
    throw new ErrorDeNegocio('clave_bloque_en_uso', `Ya existe un bloque "${parsed.clave}" de tipo ${parsed.tipo}.`)
  }

  return enTransaccion(ctx, async (tx) => {
    if (parsed.id) {
      const [actualizado] = await tx
        .update(bloquesPortal)
        .set({
          tipo: parsed.tipo,
          clave: parsed.clave,
          orden: parsed.orden,
          activo: parsed.activo,
          medioId: parsed.medioId,
          datos: datosValidados,
          updatedAt: ctx.ahora,
        })
        .where(eq(bloquesPortal.id, parsed.id))
        .returning()
      if (!actualizado) throw new ErrorDeNegocio('bloque_no_encontrado', 'El bloque no existe.')
      return actualizado
    }

    const [creado] = await tx
      .insert(bloquesPortal)
      .values({
        tipo: parsed.tipo,
        clave: parsed.clave,
        orden: parsed.orden,
        activo: parsed.activo,
        medioId: parsed.medioId,
        datos: datosValidados,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
      .returning()
    return creado!
  })
}

const EntradaAlternarBloque = z.strictObject({
  id,
  activo: z.boolean(),
})

/** Activa o archiva un bloque del portal sin borrarlo físicamente. */
export async function alternarBloquePortal(ctx: Contexto, entrada: unknown): Promise<BloquePortal> {
  const datos = EntradaAlternarBloque.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  return enTransaccion(ctx, async (tx) => {
    const [actualizado] = await tx
      .update(bloquesPortal)
      .set({ activo: datos.activo, updatedAt: ctx.ahora })
      .where(eq(bloquesPortal.id, datos.id))
      .returning()
    if (!actualizado) throw new ErrorDeNegocio('bloque_no_encontrado', 'El bloque no existe.')
    return actualizado
  })
}
