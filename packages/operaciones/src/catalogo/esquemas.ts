/**
 * @module @ruiz/operaciones/catalogo/esquemas
 * Esquemas de validación Zod y normalización monetaria/geométrica para desarrollos,
 * etapas y lotes del catálogo inmobiliario.
 */

import { ESTADOS_LOTE, pesosACentavos, superficieACentesimas } from '@ruiz/dominio'
import { z } from 'zod'

/** Texto de una línea capturado por una persona: sin caracteres de control ni < > (C-08), recortado. */
export const texto = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^<>\u0000-\u001f\u007f]*$/, 'No se permiten los caracteres < > ni saltos de línea.')

/** Texto libre de varias líneas (comentarios, descripciones). */
export const textoLargo = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[^<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/, 'No se permiten los caracteres < >.')

/** Campo opcional de formulario: '' y ausente se guardan como null. */
export const opcional = <T extends z.ZodType>(esquema: T) => z.preprocess((v) => (v === '' || v === undefined || v === null ? null : v), esquema.nullable())

export const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER)

const conversion = (fn: (t: string) => number) => (valor: string, ctx: z.RefinementCtx) => {
  try {
    return fn(valor)
  } catch (e) {
    ctx.addIssue({ code: 'custom', message: e instanceof Error ? e.message : 'Valor inválido.' })
    return z.NEVER
  }
}

/** "1,250.50" → centavos, sin punto flotante. */
export const pesos = z.string().trim().min(1, 'Captura un monto.').max(20).transform(conversion(pesosACentavos))
/** "120.50" → centésimas de m². */
export const superficie = z.string().trim().min(1, 'Captura la superficie.').max(15).transform(conversion(superficieACentesimas))

export const clave = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,19}$/, 'La clave lleva solo letras, números, guion y guion bajo (máximo 20).')

const lindero = z.strictObject({ metros: opcional(texto(20)), colinda: opcional(texto(160)) })
export const linderos = z.strictObject({ norte: lindero, sur: lindero, oriente: lindero, poniente: lindero }).partial()

export const figuraMapa = z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,64}$/, 'El identificador de la figura del mapa no es válido.')

/** Ruta interna segura (`/imagenes/...` o `/api/medios/...`) para imágenes en el portal sin orígenes externos. */
export const rutaImagenSegura = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) =>
      (/^\/imagenes\/[A-Za-z0-9/_-]+\.(?:png|jpe?g|webp)$/i.test(v) || /^\/api\/medios\/\d+$/.test(v)) &&
      !v.includes('..') &&
      !v.includes('//'),
    'Solo se permiten rutas locales seguras (/imagenes/... o /api/medios/<id>).',
  )

/** URL segura para enlaces del portal: ruta interna `/...` o enlace externo `https://...` (nunca `javascript:` ni `data:`). */
export const urlPublicaSegura = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    if (v.startsWith('/')) {
      return !v.startsWith('//') && !v.includes('..') && /^\/[A-Za-z0-9/_\-?#=&.%]*$/.test(v)
    }
    try {
      const parsed = new URL(v)
      return parsed.protocol === 'https:'
    } catch {
      return false
    }
  }, 'Solo se permiten rutas internas (/...) o enlaces HTTPS válidos.')

export const ESTADOS_EDITABLES = ['disponible', 'no_disponible'] as const satisfies readonly (typeof ESTADOS_LOTE)[number][]
