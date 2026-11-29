/**
 * @module @ruiz/operaciones/catalogo/medios
 * Gestión segura de medios públicos del portal (`medios_publicos`), completamente aislada
 * del repositorio documental privado (`documentos`). Valida magic bytes, elimina metadatos
 * EXIF/XMP/comentarios en memoria, verifica integridad SHA-256 y nunca borra físicamente.
 */

import { createHash, randomUUID } from 'node:crypto'
import { autorizar } from '@ruiz/auth'
import { type Db, esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, asc, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { type Contexto, idDelActor } from '../contexto'
import {
  type MimePermitido,
  type ServicioAlmacenamiento,
  validarArchivoSubido,
  verificarIntegridadBytes,
} from '../infra/almacenamiento'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { id, opcional, texto } from './esquemas'

const { desarrollos, mediosPublicos } = esquema

export type MedioPublico = typeof mediosPublicos.$inferSelect
export type EntidadMedioPublico = MedioPublico['entidad']
export type RolMedioPublico = MedioPublico['rol']

export const LIMITE_BYTES_MEDIO_PUBLICO = 5 * 1024 * 1024 // 5 MB
export const MIMES_MEDIO_PUBLICO = ['image/jpeg', 'image/png', 'image/webp'] as const satisfies readonly MimePermitido[]
type MimeImagenPublica = (typeof MIMES_MEDIO_PUBLICO)[number]

export interface MedioPublicoConUrl extends MedioPublico {
  url: string
}

export interface MedioPublicoVisible {
  id: number
  rol: RolMedioPublico
  orden: number
  titulo: string | null
  subtitulo: string | null
  altText: string
  url: string
}

export function urlMedioPublico(medioId: number): string {
  return `/api/medios/${medioId}`
}

function concatenarBuffers(partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((acc, p) => acc + p.byteLength, 0)
  const salida = new Uint8Array(total)
  let offset = 0
  for (const parte of partes) {
    salida.set(parte, offset)
    offset += parte.byteLength
  }
  return salida
}

/**
 * Elimina segmentos de metadatos EXIF/XMP/IPTC/comentarios en JPEG (`APP1..APP15`, `COM`),
 * chunks de metadatos en PNG (`eXIf`, `tEXt`, `iTXt`, `zTXt`, `tIME`) y chunks `EXIF`/`XMP ` en WEBP.
 * Evita exponer coordenadas GPS, modelo de cámara o autor al publicar fotografías en el portal.
 */
export function limpiarMetadatosImagen(bytes: Uint8Array, mime: MimeImagenPublica): Uint8Array {
  if (mime === 'image/jpeg') {
    if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      throw new ErrorDeNegocio('archivo_corrupto', 'La imagen JPEG está corrupta o incompleta.')
    }
    const partes: Uint8Array[] = [bytes.subarray(0, 2)]
    let pos = 2
    while (pos < bytes.byteLength) {
      if (bytes[pos] !== 0xff) {
        partes.push(bytes.subarray(pos))
        break
      }
      // Saltar relleno 0xFF consecutivo
      while (pos < bytes.byteLength && bytes[pos] === 0xff) pos++
      if (pos >= bytes.byteLength) break
      const marcador = bytes[pos]!
      pos++
      // EOI
      if (marcador === 0xd9) {
        partes.push(new Uint8Array([0xff, 0xd9]))
        break
      }
      // SOS (Start of Scan): el resto es flujo de imagen hasta EOI
      if (marcador === 0xda) {
        partes.push(new Uint8Array([0xff, 0xda]))
        partes.push(bytes.subarray(pos))
        break
      }
      // Marcadores sin payload (RST0..RST7, TEM, SOI)
      if ((marcador >= 0xd0 && marcador <= 0xd8) || marcador === 0x01) {
        partes.push(new Uint8Array([0xff, marcador]))
        continue
      }
      if (pos + 2 > bytes.byteLength) {
        break
      }
      const longitud = (bytes[pos]! << 8) | bytes[pos + 1]!
      if (longitud < 2 || pos + longitud > bytes.byteLength) {
        // Segmento truncado en imagen sintética/incompleta: detener de forma segura sin copiar metadatos
        if (marcador >= 0xe1 && marcador <= 0xef) break
        if (marcador === 0xfe) break
        partes.push(new Uint8Array([0xff, marcador]))
        partes.push(bytes.subarray(pos))
        break
      }
      const esMetadato = (marcador >= 0xe1 && marcador <= 0xef) || marcador === 0xfe
      if (!esMetadato) {
        partes.push(new Uint8Array([0xff, marcador]))
        partes.push(bytes.subarray(pos, pos + longitud))
      }
      pos += longitud
    }
    return concatenarBuffers(partes)
  }

  if (mime === 'image/png') {
    if (bytes.byteLength < 8) {
      throw new ErrorDeNegocio('archivo_corrupto', 'La imagen PNG está corrupta o incompleta.')
    }
    const partes: Uint8Array[] = [bytes.subarray(0, 8)]
    const CHUNKS_BLOQUEADOS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'])
    let pos = 8
    while (pos + 12 <= bytes.byteLength) {
      const len =
        ((bytes[pos]! << 24) >>> 0) +
        (bytes[pos + 1]! << 16) +
        (bytes[pos + 2]! << 8) +
        bytes[pos + 3]!
      const totalChunk = 12 + len
      if (pos + totalChunk > bytes.byteLength) {
        partes.push(bytes.subarray(pos))
        break
      }
      const tipo = String.fromCharCode(bytes[pos + 4]!, bytes[pos + 5]!, bytes[pos + 6]!, bytes[pos + 7]!)
      if (!CHUNKS_BLOQUEADOS.has(tipo)) {
        partes.push(bytes.subarray(pos, pos + totalChunk))
      }
      pos += totalChunk
      if (tipo === 'IEND') break
    }
    return concatenarBuffers(partes)
  }

  // image/webp (contenedor RIFF)
  if (bytes.byteLength < 12) {
    throw new ErrorDeNegocio('archivo_corrupto', 'La imagen WEBP está corrupta o incompleta.')
  }
  const encabezado = new Uint8Array(bytes.subarray(0, 12))
  const partes: Uint8Array[] = [encabezado]
  const CHUNKS_WEBP_BLOQUEADOS = new Set(['EXIF', 'XMP '])
  let pos = 12
  while (pos + 8 <= bytes.byteLength) {
    const fourCc = String.fromCharCode(bytes[pos]!, bytes[pos + 1]!, bytes[pos + 2]!, bytes[pos + 3]!)
    const len =
      bytes[pos + 4]! |
      (bytes[pos + 5]! << 8) |
      (bytes[pos + 6]! << 16) |
      ((bytes[pos + 7]! << 24) >>> 0)
    const paddedLen = len + (len % 2)
    const totalChunk = 8 + paddedLen
    if (pos + totalChunk > bytes.byteLength) {
      partes.push(bytes.subarray(pos))
      break
    }
    if (!CHUNKS_WEBP_BLOQUEADOS.has(fourCc)) {
      const copia = Uint8Array.from(bytes.subarray(pos, pos + totalChunk))
      // En VP8X limpiar banderas de EXIF (bit 3 = 0x08) y XMP (bit 2 = 0x04)
      if (fourCc === 'VP8X' && len >= 10) {
        copia[8] = copia[8]! & ~(0x08 | 0x04)
      }
      partes.push(copia)
    }
    pos += totalChunk
  }
  const resultado = concatenarBuffers(partes)
  const riffSize = Math.max(4, resultado.byteLength - 8)
  resultado[4] = riffSize & 0xff
  resultado[5] = (riffSize >>> 8) & 0xff
  resultado[6] = (riffSize >>> 16) & 0xff
  resultado[7] = (riffSize >>> 24) & 0xff
  return resultado
}

const EntradaSubirMedio = z.strictObject({
  entidad: z.enum(esquema.entidadMedioPublico.enumValues),
  entidadId: opcional(id),
  rol: z.enum(esquema.rolMedioPublico.enumValues).default('galeria'),
  orden: z.coerce.number().int().min(0).max(9999).default(0),
  titulo: opcional(texto(140)),
  subtitulo: opcional(texto(240)),
  altText: texto(200).min(3, 'Escribe una descripción alternativa (alt) para accesibilidad.'),
  nombreOriginal: texto(180).min(1),
})

/**
 * Sube una imagen pública (JPEG/PNG/WEBP ≤ 5 MB), elimina metadatos EXIF/XMP/comentarios,
 * calcula SHA-256 sobre los bytes saneados y la registra en `medios_publicos` bajo `publico/`.
 */
export async function subirMedioPublico(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
  bytes: Uint8Array,
): Promise<MedioPublicoConUrl> {
  const datos = EntradaSubirMedio.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')

  if (datos.entidad === 'desarrollo') {
    if (!datos.entidadId) {
      throw new ErrorDeNegocio('desarrollo_requerido', 'Indica el desarrollo al que pertenece la imagen.')
    }
    const [d] = await ctx.db.select({ id: desarrollos.id }).from(desarrollos).where(eq(desarrollos.id, datos.entidadId))
    if (!d) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
  }

  const archivo = validarArchivoSubido({
    bytes,
    nombreOriginal: datos.nombreOriginal,
    mimesPermitidos: MIMES_MEDIO_PUBLICO,
    maxBytes: LIMITE_BYTES_MEDIO_PUBLICO,
  })
  const mimePublico = archivo.mime as MimeImagenPublica
  const bytesLimpios = limpiarMetadatosImagen(bytes, mimePublico)
  if (bytesLimpios.byteLength === 0) {
    throw new ErrorDeNegocio('archivo_corrupto', 'La imagen quedó vacía tras limpiar metadatos.')
  }
  const sha256Limpio = createHash('sha256').update(bytesLimpios).digest('hex')
  const storageKey = `publico/${datos.entidad}/${randomUUID()}.${archivo.extension}`

  await almacenamiento.guardar({ clave: storageKey, bytes: bytesLimpios, mime: mimePublico })

  try {
    const creado = await enTransaccion(ctx, async (tx) => {
      const [row] = await tx
        .insert(mediosPublicos)
        .values({
          entidad: datos.entidad,
          entidadId: datos.entidadId,
          rol: datos.rol,
          orden: datos.orden,
          titulo: datos.titulo,
          subtitulo: datos.subtitulo,
          altText: datos.altText,
          storageKey,
          nombreOriginal: archivo.nombreSeguro,
          mime: mimePublico,
          tamanoBytes: bytesLimpios.byteLength,
          sha256: sha256Limpio,
          estado: 'activo',
          subidoPor: idDelActor(ctx.actor),
          createdAt: ctx.ahora,
        })
        .returning()
      return row!
    })
    return { ...creado, url: urlMedioPublico(creado.id) }
  } catch (e) {
    await almacenamiento.eliminar(storageKey).catch(() => {})
    throw e
  }
}

const FiltroMedios = z
  .strictObject({
    entidad: z.enum(esquema.entidadMedioPublico.enumValues).optional(),
    entidadId: opcional(id).optional(),
    incluirArchivados: z.boolean().default(false),
  })
  .default({ incluirArchivados: false })

/** Lista medios públicos para gestión interna en el panel administrativo. */
export async function listarMediosPublicos(ctx: Contexto, filtro?: unknown): Promise<MedioPublicoConUrl[]> {
  autorizar(ctx.actor, 'ver_desarrollos')
  const f = FiltroMedios.parse(filtro ?? {})
  const condiciones = []
  if (f.entidad) condiciones.push(eq(mediosPublicos.entidad, f.entidad))
  if (f.entidadId !== undefined) {
    condiciones.push(f.entidadId === null ? isNull(mediosPublicos.entidadId) : eq(mediosPublicos.entidadId, f.entidadId))
  }
  if (!f.incluirArchivados) condiciones.push(eq(mediosPublicos.estado, 'activo'))

  const filas = await ctx.db
    .select()
    .from(mediosPublicos)
    .where(condiciones.length > 0 ? and(...condiciones) : undefined)
    .orderBy(asc(mediosPublicos.orden), asc(mediosPublicos.id))

  return filas.map((m) => ({ ...m, url: urlMedioPublico(m.id) }))
}

/** Proyección pública estricta de medios activos (sin `storageKey`, `subidoPor` ni `sha256`). */
export async function listarMediosPublicosActivosPorEntidad(
  db: Db,
  entidad: EntidadMedioPublico,
  entidadId?: number | null,
): Promise<MedioPublicoVisible[]> {
  const condiciones = [eq(mediosPublicos.entidad, entidad), eq(mediosPublicos.estado, 'activo')]
  if (entidadId !== undefined) {
    condiciones.push(entidadId === null ? isNull(mediosPublicos.entidadId) : eq(mediosPublicos.entidadId, entidadId))
  }
  const filas = await db
    .select({
      id: mediosPublicos.id,
      rol: mediosPublicos.rol,
      orden: mediosPublicos.orden,
      titulo: mediosPublicos.titulo,
      subtitulo: mediosPublicos.subtitulo,
      altText: mediosPublicos.altText,
    })
    .from(mediosPublicos)
    .where(and(...condiciones))
    .orderBy(asc(mediosPublicos.orden), asc(mediosPublicos.id))

  return filas.map((m) => ({ ...m, url: urlMedioPublico(m.id) }))
}

const EntradaActualizarMedio = z.strictObject({
  medioId: id,
  rol: z.enum(esquema.rolMedioPublico.enumValues).optional(),
  orden: z.coerce.number().int().min(0).max(9999).optional(),
  titulo: opcional(texto(140)).optional(),
  subtitulo: opcional(texto(240)).optional(),
  altText: texto(200).min(3).optional(),
})

/** Actualiza metadatos visibles y orden de un medio público existente. */
export async function actualizarMedioPublico(ctx: Contexto, entrada: unknown): Promise<MedioPublicoConUrl> {
  const datos = EntradaActualizarMedio.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  const actualizado = await enTransaccion(ctx, async (tx) => {
    const patch: Partial<typeof mediosPublicos.$inferInsert> = {}
    if (datos.rol !== undefined) patch.rol = datos.rol
    if (datos.orden !== undefined) patch.orden = datos.orden
    if (datos.titulo !== undefined) patch.titulo = datos.titulo
    if (datos.subtitulo !== undefined) patch.subtitulo = datos.subtitulo
    if (datos.altText !== undefined) patch.altText = datos.altText
    const [row] = await tx.update(mediosPublicos).set(patch).where(eq(mediosPublicos.id, datos.medioId)).returning()
    if (!row) throw new ErrorDeNegocio('medio_no_encontrado', 'La imagen pública no existe.')
    return row
  })
  return { ...actualizado, url: urlMedioPublico(actualizado.id) }
}

const EntradaArchivarMedio = z.strictObject({
  medioId: id,
  motivo: opcional(texto(240)),
})

/** Archiva un medio público sin borrarlo físicamente; deja de servirse en `/api/medios/[id]`. */
export async function archivarMedioPublico(ctx: Contexto, entrada: unknown): Promise<MedioPublicoConUrl> {
  const datos = EntradaArchivarMedio.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  const archivado = await enTransaccion(ctx, async (tx) => {
    const [row] = await tx
      .update(mediosPublicos)
      .set({ estado: 'archivado' })
      .where(eq(mediosPublicos.id, datos.medioId))
      .returning()
    if (!row) throw new ErrorDeNegocio('medio_no_encontrado', 'La imagen pública no existe.')
    await registrarBitacora(tx, ctx, {
      accion: 'medio_publico_archivado',
      tabla: 'medios_publicos',
      registroId: String(row.id),
      detalle: { entidad: row.entidad, entidadId: row.entidadId, motivo: datos.motivo ?? 'Archivado desde panel' },
    })
    return row
  })
  return { ...archivado, url: urlMedioPublico(archivado.id) }
}

export interface ArchivoMedioPublico {
  bytes: Uint8Array
  mime: string
  sha256: string
  nombreOriginal: string
}

/**
 * Lee los bytes de un medio público ACTIVO y valida su huella SHA-256 antes de entregarlo al navegador.
 * Nunca lee ni sirve filas de la tabla privada `documentos`.
 */
export async function obtenerMedioPublicoArchivo(
  db: Db,
  almacenamiento: ServicioAlmacenamiento,
  entradaId: unknown,
): Promise<ArchivoMedioPublico | null> {
  const parsed = id.safeParse(entradaId)
  if (!parsed.success) return null

  const [medio] = await db
    .select({
      storageKey: mediosPublicos.storageKey,
      mime: mediosPublicos.mime,
      sha256: mediosPublicos.sha256,
      nombreOriginal: mediosPublicos.nombreOriginal,
      estado: mediosPublicos.estado,
    })
    .from(mediosPublicos)
    .where(and(eq(mediosPublicos.id, parsed.data), eq(mediosPublicos.estado, 'activo')))

  if (!medio || !medio.storageKey.startsWith('publico/')) return null

  const bytes = await almacenamiento.leer(medio.storageKey)
  if (!verificarIntegridadBytes(bytes, medio.sha256)) {
    throw new ErrorDeNegocio('medio_corrupto', 'La integridad de la imagen pública no coincide con su huella SHA-256.')
  }
  return {
    bytes,
    mime: medio.mime,
    sha256: medio.sha256,
    nombreOriginal: medio.nombreOriginal,
  }
}
