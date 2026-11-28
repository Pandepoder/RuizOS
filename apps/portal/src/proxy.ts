/**
 * @module portal/proxy
 * Proxy HTTP/middleware de seguridad para Next.js en el portal público y de clientes (`apps/portal`):
 * inyecta nonce por petición, CSP estricta sin orígenes externos y cabeceras de endurecimiento.
 */

import { type NextRequest, NextResponse } from 'next/server'

/**
 * CSP con nonce por petición (C-08, M-01): solo corren los scripts que Next marca con el
 * nonce. Sin orígenes de terceros: fuentes e imágenes son propias.
 */
export function proxy(peticion: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const dev = process.env.NODE_ENV !== 'production'
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ')

  const headers = new Headers(peticion.headers)
  headers.set('x-nonce', nonce)
  headers.set('Content-Security-Policy', csp)

  const respuesta = NextResponse.next({ request: { headers } })
  respuesta.headers.set('Content-Security-Policy', csp)
  respuesta.headers.set('X-Content-Type-Options', 'nosniff')
  respuesta.headers.set('X-Frame-Options', 'DENY')
  respuesta.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  respuesta.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  respuesta.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  return respuesta
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|_next/hmr|_next/webpack-hmr|favicon.ico).*)'],
}
