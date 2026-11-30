/**
 * @module admin/servidor/respuestas
 * Traductor estándar de excepciones de dominio, permisos y Zod a códigos HTTP JSON
 * (403, 400, 422, 500 sin fugas de stack) para Route Handlers de `apps/admin`.
 */

import 'server-only'
import { ErrorDePermiso } from '@ruiz/auth'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { registrarErrorInesperado } from '@ruiz/operaciones'

const HEADERS_API_ERROR = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

export function respuestaDescarga(bytes: Uint8Array, nombreArchivo: string, mime: string, inline = false): Response {
  const limpio = nombreArchivo.replace(/[^\w.-]/g, '_') || 'archivo'
  return new Response(new Blob([Uint8Array.from(bytes)], { type: mime }), {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${limpio}"`,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'no-store',
    },
  })
}

export function respuestaErrorApi(e: unknown): Response {
  if (e instanceof ErrorDePermiso) return Response.json({ error: e.message }, { status: 403, headers: HEADERS_API_ERROR })
  if (e instanceof ErrorDeNegocio) {
    const status = e.codigo === 'limite_peticiones' ? 429 : 404
    return Response.json({ error: e.message }, { status, headers: HEADERS_API_ERROR })
  }
  if (e instanceof Error && e.name === 'ZodError') return Response.json({ error: 'Solicitud inválida.' }, { status: 400, headers: HEADERS_API_ERROR })
  const folio = registrarErrorInesperado(e, { app: 'admin', origen: 'api' }, 'Error inesperado en ruta API')
  return Response.json({ error: `No se pudo generar la descarga. Folio del error: ${folio}`, folio }, { status: 500, headers: HEADERS_API_ERROR })
}
