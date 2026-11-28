/**
 * @module @ruiz/operaciones/contexto
 * Definición del contexto de ejecución (`Contexto`), resolución de actor (`idDelActor`,
 * `etiquetaDelActor`) y extracción segura de IP cliente (`normalizarIp`) recorriendo
 * `X-Forwarded-For` de derecha a izquierda para mitigar spoofing hacia `audit_log`.
 */

import { isIP } from 'node:net'
import type { Actor } from '@ruiz/auth'
import type { Db } from '@ruiz/db'
import type { Cifrador } from './privacidad/cifrado'

function extraerCandidatoIp(segmento: string): string | undefined {
  const limpio = segmento.trim()
  if (!limpio) return undefined
  if (isIP(limpio) !== 0) return limpio
  const sinPuerto = limpio.startsWith('[') ? /^\[([^\]]+)\](?::\d+)?$/.exec(limpio)?.[1] : /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(limpio)?.[1]
  if (sinPuerto && isIP(sinPuerto) !== 0) return sinPuerto
  return undefined
}

function esIpPrivadaOLoopback(ip: string): boolean {
  const norm = ip.toLowerCase()
  const v4 = norm.startsWith('::ffff:') ? norm.slice(7) : norm
  if (v4.includes('.')) {
    const partes = v4.split('.').map(Number)
    if (partes.length !== 4 || partes.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
    const [a, b] = partes as [number, number, number, number]
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 192 && b === 168) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    return false
  }
  return norm === '::1' || norm === '::' || norm.startsWith('fc') || norm.startsWith('fd') || /^fe[89ab][0-9a-f]:/i.test(norm)
}

/**
 * Valida y extrae la IP del cliente para columnas PostgreSQL `inet`.
 * Recorre la lista de derecha a izquierda para mitigar falsificación de `X-Forwarded-For` por clientes.
 */
export function normalizarIp(raw: string | null | undefined, opciones?: { proxiesConfiables?: number }): string | undefined {
  if (!raw) return undefined
  const validas = raw.split(',').map(extraerCandidatoIp).filter((v): v is string => v !== undefined)
  if (validas.length === 0) return undefined

  if (opciones?.proxiesConfiables !== undefined) {
    const saltos = Math.max(1, Math.trunc(opciones.proxiesConfiables))
    return validas[Math.max(0, validas.length - saltos)]
  }

  for (let i = validas.length - 1; i >= 0; i--) {
    if (!esIpPrivadaOLoopback(validas[i]!)) return validas[i]
  }
  return validas[validas.length - 1]
}

/**
 * Resuelve la IP real del cliente desde cabeceras HTTP de forma consistente entre apps,
 * webhooks y Better Auth (`cf-connecting-ip` solo si `confiarCloudflare` es explícito).
 */
export function extraerIpDeHeaders(
  headers: { get(nombre: string): string | null },
  opciones?: { confiarCloudflare?: boolean; proxiesConfiables?: number },
): string | undefined {
  const confiarCloudflare = opciones?.confiarCloudflare ?? process.env.TRUST_CLOUDFLARE === 'true'
  if (confiarCloudflare) {
    const cf = normalizarIp(headers.get('cf-connecting-ip'))
    if (cf) return cf
  }
  const realIp = normalizarIp(headers.get('x-real-ip'))
  if (realIp) return realIp
  return normalizarIp(headers.get('x-forwarded-for'), { proxiesConfiables: opciones?.proxiesConfiables })
}

/** Lo que recibe toda operación. Nada de esto viene del navegador sin verificar. */
export interface Contexto {
  db: Db
  /** Quién ejecuta: sale de la sesión del servidor, nunca de la entrada. */
  actor: Actor
  /** El instante de la operación. Las pruebas lo fijan; nadie llama `new Date()` adentro. */
  ahora: Date
  /** Cifrado de datos restringidos. Las llaves viven en el entorno, nunca en la base. */
  cifrado: Cifrador
  ip?: string
}

export function idDelActor(actor: Actor): string | null {
  return actor.tipo === 'sistema' ? null : actor.usuarioId
}

export function etiquetaDelActor(actor: Actor): string {
  return actor.tipo === 'sistema' ? `sistema:${actor.proceso}` : actor.tipo
}
