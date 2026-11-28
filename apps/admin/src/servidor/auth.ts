/**
 * @module admin/servidor/auth
 * Guardias de sesión de staff para Server Components, Server Actions y API Routes
 * de `apps/admin` (`requerirStaff`, `contextoDe` con validación anti-spoofing de IP).
 */

import 'server-only'
import type { Actor } from '@ruiz/auth'
import { type Auth, type ResultadoActorStaff, crearAuth, resolverActorStaff } from '@ruiz/auth/servidor'
import { type Contexto, extraerIpDeHeaders, infra } from '@ruiz/operaciones'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

const global = globalThis as typeof globalThis & { __ruizAuthAdmin?: Auth }

export function auth(): Auth {
  const { db, env, correo } = infra()
  return (global.__ruizAuthAdmin ??= crearAuth({
    db,
    app: 'admin',
    urlBase: env.ADMIN_URL,
    secreto: env.BETTER_AUTH_SECRET,
    confiarCloudflare: process.env.TRUST_CLOUDFLARE === 'true',
    enviarRecuperacionPassword: async ({ email, nombre, url }) => {
      await correo.enviar({
        para: email,
        asunto: 'Recuperación de contraseña · Ruiz Administración',
        texto: `Hola ${nombre},\n\nAbre el siguiente enlace para restablecer tu contraseña:\n${url}\n\nSi no lo solicitaste, ignora este correo.`,
      })
    },
  }))
}

/** Sesión → actor del staff (rol leído de la base en cada petición). */
export async function actorStaff(): Promise<ResultadoActorStaff> {
  return resolverActorStaff(auth(), infra().db, await headers())
}

export interface SesionStaff {
  actor: Extract<Actor, { tipo: 'staff' }>
  nombre: string
  email: string
  requiereCambioPassword?: boolean
}

/**
 * Para páginas y acciones del panel: devuelve el actor o redirige.
 * Sesión válida + staff activo + 2FA activo (+ contraseña inicial cambiada), o no se entra.
 */
export async function requerirStaff(opciones?: { permitirCambioPasswordPendiente?: boolean }): Promise<SesionStaff> {
  const r = await actorStaff()
  if (r.estado === 'ok') {
    if (r.requiereCambioPassword && !opciones?.permitirCambioPasswordPendiente) {
      redirect('/mi-cuenta?forzarCambioPassword=1')
    }
    return {
      actor: r.actor,
      nombre: r.nombre,
      email: r.email,
      ...(r.requiereCambioPassword ? { requiereCambioPassword: true } : {}),
    }
  }
  if (r.estado === 'falta_2fa') redirect('/activar-2fa')
  redirect(r.estado === 'sin_perfil' ? '/login?motivo=sin-acceso' : '/login')
}

export async function verificarAccesoApiStaff(): Promise<
  { ok: true; sesion: SesionStaff } | { ok: false; respuesta: Response }
> {
  const r = await actorStaff()
  if (r.estado !== 'ok') {
    return { ok: false, respuesta: new Response('No autorizado', { status: 401 }) }
  }
  if (r.requiereCambioPassword) {
    return { ok: false, respuesta: new Response('Debes cambiar tu contraseña inicial.', { status: 403 }) }
  }
  return {
    ok: true,
    sesion: { actor: r.actor, nombre: r.nombre, email: r.email },
  }
}

export async function contextoDe(actor: Actor): Promise<Contexto> {
  const h = await headers()
  const ip = extraerIpDeHeaders(h)
  return { db: infra().db, cifrado: infra().cifrado, actor, ahora: new Date(), ip }
}
