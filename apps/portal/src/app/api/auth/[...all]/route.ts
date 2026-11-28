/**
 * @module portal/api/auth/[...all]
 * Adaptador Better Auth para sesiones, inicio de sesión, recuperación de contraseña y 2FA
 * TOTP opcional del cliente titular en `apps/portal`.
 */

import { esStaffActivo, extraerIpDeHeaders, infra } from '@ruiz/operaciones'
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

export const GET = async (peticion: Request) => toNextJsHandler(auth()).GET(await normalizarRequestAuth(peticion))
export const POST = async (peticion: Request) => {
  const reqNorm = await normalizarRequestAuth(peticion)
  if (new URL(reqNorm.url).pathname.endsWith('/two-factor/disable')) {
    const sesion = await auth().api.getSession({ headers: reqNorm.headers })
    if (sesion?.user?.id && (await esStaffActivo(infra().db, sesion.user.id))) {
      return Response.json({ message: 'El segundo factor es obligatorio para el personal.' }, { status: 403 })
    }
  }
  return toNextJsHandler(auth()).POST(reqNorm)
}
