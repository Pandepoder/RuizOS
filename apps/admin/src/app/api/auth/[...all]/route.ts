/**
 * @module admin/api/auth/[...all]
 * Adaptador Better Auth de `apps/admin`. Bloquea en servidor `POST /two-factor/disable`
 * para garantizar 2FA obligatorio en cuentas de personal administrativo (`M-02`/`staff`).
 */

import { extraerIpDeHeaders } from '@ruiz/operaciones'
import { toNextJsHandler } from 'better-auth/next-js'
import { auth } from '@/servidor/auth'

export const dynamic = 'force-dynamic'

async function normalizarRequestAuth(peticion: Request): Promise<Request> {
  const headers = new Headers(peticion.headers)
  if (process.env.TRUST_CLOUDFLARE !== 'true') {
    headers.delete('cf-connecting-ip')
  }
  const ip = extraerIpDeHeaders(headers)
  if (ip) {
    headers.set('x-real-ip', ip)
  }
  if (peticion.method === 'GET' || peticion.method === 'HEAD') {
    return new Request(peticion.url, { method: peticion.method, headers })
  }
  const body = await peticion.arrayBuffer()
  return new Request(peticion.url, { method: peticion.method, headers, body })
}

// La instancia se crea en la primera petición (no al compilar): así el build no necesita secretos.
export const GET = async (peticion: Request) => toNextJsHandler(auth()).GET(await normalizarRequestAuth(peticion))
export const POST = async (peticion: Request) => {
  if (new URL(peticion.url).pathname.endsWith('/two-factor/disable')) {
    return Response.json({ message: 'El segundo factor es obligatorio para el personal.' }, { status: 403 })
  }
  return toNextJsHandler(auth()).POST(await normalizarRequestAuth(peticion))
}
