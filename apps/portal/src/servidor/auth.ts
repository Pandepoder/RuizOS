/**
 * @module portal/servidor/auth
 * Guardias de sesión de cliente para `apps/portal` (`requerirCliente`, `clienteOpcional`,
 * `contextoPortal` con resolución segura de IP), aislando cada titular a su `clienteId`.
 */

import 'server-only'
import type { Actor } from '@ruiz/auth'
import { type Auth, type ResultadoActorCliente, crearAuth, resolverActorCliente } from '@ruiz/auth/servidor'
import { type Contexto, extraerIpDeHeaders, infra, obtenerAvisoPrivacidadVigente } from '@ruiz/operaciones'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

const global = globalThis as typeof globalThis & { __ruizAuthPortal?: Auth }

export function auth(): Auth {
  const { db, env, correo } = infra()
  return (global.__ruizAuthPortal ??= crearAuth({
    db,
    app: 'portal',
    urlBase: env.PORTAL_URL,
    secreto: env.BETTER_AUTH_SECRET,
    confiarCloudflare: process.env.TRUST_CLOUDFLARE === 'true',
    enviarRecuperacionPassword: async ({ email, nombre, url }) => {
      await correo.enviar({
        para: email,
        asunto: 'Recuperación de contraseña · Portal Ruiz Inmobiliaria',
        texto: `Hola ${nombre},\n\nAbre este enlace para restablecer tu contraseña del Portal:\n${url}\n\nSi no lo solicitaste, puedes ignorar este correo.`,
      })
    },
  }))
}

export async function actorCliente(): Promise<ResultadoActorCliente> {
  const { db, env } = infra()
  const aviso = await obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION)
  return resolverActorCliente(auth(), db, await headers(), aviso.version, aviso.contenidoHash)
}

export interface SesionCliente {
  actor: Extract<Actor, { tipo: 'cliente' }>
  nombre: string
}

export async function requerirCliente(): Promise<SesionCliente> {
  const r = await actorCliente()
  if (r.estado === 'ok') return { actor: r.actor, nombre: r.nombre }
  if (r.estado === 'falta_consentimiento') redirect('/consentimiento')
  redirect(r.estado === 'sin_cliente' ? '/login?motivo=sin-acceso' : '/login')
}

export async function contextoDe(actor: Actor): Promise<Contexto> {
  const h = await headers()
  const ip = extraerIpDeHeaders(h)
  return { db: infra().db, cifrado: infra().cifrado, actor, ahora: new Date(), ip }
}
