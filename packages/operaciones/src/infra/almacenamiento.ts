/**
 * @module @ruiz/operaciones/infra/almacenamiento
 * Adaptador de almacenamiento seguro de binarios (contratos, recibos, identificaciones,
 * mapas y estados de cuenta) con firma HMAC temporal de descarga e integridad SHA-256.
 */

import 'server-only'
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Env } from '@ruiz/config/env'
import { ErrorDeNegocio } from '@ruiz/dominio'
import type { Cifrador } from '../privacidad/cifrado'

export const LIMITE_BYTES_DOCUMENTO = 10 * 1024 * 1024 // 10 MB

export type MimePermitido = 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp'

const EXTENSION_POR_MIME: Record<MimePermitido, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

function detectarMimeReal(bytes: Uint8Array): MimePermitido | null {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) {
    return 'application/pdf'
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return 'image/png'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

export function limpiarNombreArchivo(nombre: string): string {
  const base = nombre.split(/[\\/]/).pop() ?? 'archivo'
  return base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').trim().slice(0, 140) || 'archivo'
}

export function validarArchivoSubido(p: {
  bytes: Uint8Array
  nombreOriginal: string
  mimesPermitidos?: readonly MimePermitido[]
  maxBytes?: number
}): { mime: MimePermitido; extension: string; sha256: string; nombreSeguro: string; tamanoBytes: number } {
  const limite = p.maxBytes ?? LIMITE_BYTES_DOCUMENTO
  if (p.bytes.byteLength === 0) throw new ErrorDeNegocio('archivo_vacio', 'El archivo está vacío.')
  if (p.bytes.byteLength > limite) throw new ErrorDeNegocio('archivo_grande', `El archivo supera el máximo permitido (${Math.round(limite / 1024 / 1024)} MB).`)

  const mime = detectarMimeReal(p.bytes)
  const permitidos = p.mimesPermitidos ?? (['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const)
  if (!mime || !permitidos.includes(mime)) {
    throw new ErrorDeNegocio('archivo_tipo_invalido', 'El formato real del archivo no está permitido (solo PDF, PNG, JPEG o WEBP).')
  }

  return {
    mime,
    extension: EXTENSION_POR_MIME[mime],
    sha256: createHash('sha256').update(p.bytes).digest('hex'),
    nombreSeguro: limpiarNombreArchivo(p.nombreOriginal),
    tamanoBytes: p.bytes.byteLength,
  }
}

export function generarClaveStorage(carpeta: string, extension: string): string {
  const limpia = carpeta.replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'docs'
  return `${limpia}/${randomUUID()}.${extension}`
}

export interface ServicioAlmacenamiento {
  guardar(p: { clave: string; bytes: Uint8Array; mime: string }): Promise<void>
  leer(clave: string): Promise<Uint8Array>
  /** Lee bytes crudos sin descifrar (usado por rotación de llaves en reposo). */
  leerCrudo?(clave: string): Promise<Uint8Array>
  eliminar(clave: string): Promise<void>
  urlFirmada(p: { clave: string; nombreDescarga: string; mime: string; ahora: Date; vigenciaSegundos?: number; sujeto?: string; sha256?: string }): Promise<string>
  verificarTokenLocal?(token: string, ahora: Date, sujetoEsperado?: string): { clave: string; nombreDescarga: string; mime: string; sha256?: string } | null
}

const RE_CLAVE = /^[a-z0-9_-]+(?:\/[a-z0-9._-]+)+$/i

function validarClave(clave: string): string {
  if (!RE_CLAVE.test(clave) || clave.includes('..')) {
    throw new ErrorDeNegocio('clave_storage_invalida', 'Referencia de almacenamiento inválida.')
  }
  return clave
}

export function crearAlmacenamientoLocal(directorioBase: string, secretoFirma: string): ServicioAlmacenamiento {
  const baseAbs = path.resolve(directorioBase)

  const rutaSegura = (clave: string) => {
    const k = validarClave(clave)
    const destino = path.resolve(baseAbs, k)
    if (!destino.startsWith(`${baseAbs}${path.sep}`)) throw new ErrorDeNegocio('clave_storage_invalida', 'Ruta fuera del directorio permitido.')
    return destino
  }

  const firmar = (payloadB64: string) => createHmac('sha256', secretoFirma).update(payloadB64).digest('base64url')

  return {
    async guardar({ clave, bytes }) {
      const destino = rutaSegura(clave)
      await mkdir(path.dirname(destino), { recursive: true })
      await writeFile(destino, bytes)
    },
    async leer(clave) {
      return new Uint8Array(await readFile(rutaSegura(clave)))
    },
    async eliminar(clave) {
      await rm(rutaSegura(clave), { force: true })
    },
    async urlFirmada({ clave, nombreDescarga, mime, ahora, vigenciaSegundos = 300, sujeto, sha256 }) {
      validarClave(clave)
      const exp = ahora.getTime() + vigenciaSegundos * 1000
      const payload = Buffer.from(
        JSON.stringify({
          c: clave,
          n: limpiarNombreArchivo(nombreDescarga),
          m: mime,
          e: exp,
          ...(sujeto ? { s: sujeto } : {}),
          ...(sha256 ? { h: sha256 } : {}),
        }),
      ).toString('base64url')
      const sig = firmar(payload)
      return `/api/documentos/${payload}.${sig}`
    },
    verificarTokenLocal(token, ahora, sujetoEsperado) {
      const [payload, sig] = token.split('.')
      if (!payload || !sig) return null
      const esperada = firmar(payload)
      const a = Buffer.from(sig)
      const b = Buffer.from(esperada)
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null
      try {
        const datos = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
          c?: string
          n?: string
          m?: string
          e?: number
          s?: string
          h?: string
        }
        if (!datos.c || !datos.n || !datos.m || !datos.e || datos.e < ahora.getTime()) return null
        if (!Object.hasOwn(EXTENSION_POR_MIME, datos.m)) return null
        if (sujetoEsperado !== undefined && datos.s !== sujetoEsperado) return null
        return {
          clave: validarClave(datos.c),
          nombreDescarga: limpiarNombreArchivo(datos.n),
          mime: datos.m,
          ...(datos.h ? { sha256: datos.h } : {}),
        }
      } catch {
        return null
      }
    },
  }
}

export function calcularSha256Hex(datos: string | Uint8Array): string {
  return createHash('sha256').update(datos).digest('hex')
}

export function verificarIntegridadBytes(bytes: Uint8Array, sha256Esperado: string | null | undefined): boolean {
  if (!sha256Esperado) return false
  const limpio = sha256Esperado.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(limpio)) return false
  const actual = Buffer.from(calcularSha256Hex(bytes), 'ascii')
  const esperado = Buffer.from(limpio, 'ascii')
  return actual.length === esperado.length && timingSafeEqual(actual, esperado)
}

const sha256Hex = calcularSha256Hex

function hmac(llave: Buffer | string, datos: string): Buffer {
  return createHmac('sha256', llave).update(datos).digest()
}

function claveFirmaSigV4(secret: string, fechaCorta: string, region: string): Buffer {
  const kDate = hmac(`AWS4${secret}`, fechaCorta)
  const kRegion = hmac(kDate, region)
  const kService = hmac(kRegion, 's3')
  return hmac(kService, 'aws4_request')
}

/** Codificación estricta RFC 3986 requerida por AWS SigV4 (escapa `!`, `'`, `(`, `)`, `*`). */
export function codificarRfc3986(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

function codificarRuta(s: string): string {
  return s.split('/').map((seg) => codificarRfc3986(seg)).join('/')
}

function nombreAsciiDescarga(nombre: string): string {
  return (
    limpiarNombreArchivo(nombre)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\;]/g, '_')
      .trim() || 'archivo'
  )
}

export function crearAlmacenamientoS3(cfg: {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}): ServicioAlmacenamiento {
  const base = new URL(cfg.endpoint)
  const prefixPath = base.pathname.replace(/\/+$/, '')

  function prepararUrl(clave: string): { url: URL; canonicalUri: string } {
    const k = validarClave(clave)
    const canonicalUri = `${prefixPath}/${codificarRfc3986(cfg.bucket)}/${codificarRuta(k)}`
    const url = new URL(`${base.origin}${canonicalUri}`)
    return { url, canonicalUri }
  }

  function firmarPeticion(metodo: 'PUT' | 'GET' | 'DELETE', clave: string, payloadHash: string, ahora: Date, extraHeaders: Record<string, string> = {}) {
    const { url, canonicalUri } = prepararUrl(clave)
    const amzDate = ahora.toISOString().replace(/[:-]|\.\d{3}/g, '')
    const fechaCorta = amzDate.slice(0, 8)
    const headers: Record<string, string> = {
      host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      ...extraHeaders,
    }
    const sortedKeys = Object.keys(headers).map((k) => k.toLowerCase()).sort()
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]!.trim()}\n`).join('')
    const signedHeaders = sortedKeys.join(';')
    const canonicalRequest = [metodo, canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n')
    const scope = `${fechaCorta}/${cfg.region}/s3/aws4_request`
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n')
    const firma = createHmac('sha256', claveFirmaSigV4(cfg.secretAccessKey, fechaCorta, cfg.region)).update(stringToSign).digest('hex')
    return {
      url: url.toString(),
      headers: {
        ...headers,
        Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${firma}`,
      },
    }
  }

  return {
    async guardar({ clave, bytes, mime }) {
      const { url, headers } = firmarPeticion('PUT', clave, sha256Hex(bytes), new Date(), { 'content-type': mime })
      const res = await fetch(url, { method: 'PUT', headers, body: Buffer.from(bytes), signal: AbortSignal.timeout(30_000) })
      if (!res.ok) throw new Error(`Error al subir objeto a S3 (${res.status})`)
    },
    async leer(clave) {
      const { url, headers } = firmarPeticion('GET', clave, sha256Hex(''), new Date())
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) })
      if (!res.ok) throw new Error(`Error al leer objeto de S3 (${res.status})`)
      return new Uint8Array(await res.arrayBuffer())
    },
    async eliminar(clave) {
      const { url, headers } = firmarPeticion('DELETE', clave, sha256Hex(''), new Date())
      const res = await fetch(url, { method: 'DELETE', headers, signal: AbortSignal.timeout(30_000) })
      if (!res.ok && res.status !== 404) throw new Error(`Error al eliminar objeto de S3 (${res.status})`)
    },
    async urlFirmada({ clave, nombreDescarga, ahora, vigenciaSegundos = 300 }) {
      const { url, canonicalUri } = prepararUrl(clave)
      const amzDate = ahora.toISOString().replace(/[:-]|\.\d{3}/g, '')
      const fechaCorta = amzDate.slice(0, 8)
      const scope = `${fechaCorta}/${cfg.region}/s3/aws4_request`
      const nombreLimpio = limpiarNombreArchivo(nombreDescarga)
      const nombreAscii = nombreAsciiDescarga(nombreLimpio)
      const params = new URLSearchParams({
        'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
        'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`,
        'X-Amz-Date': amzDate,
        'X-Amz-Expires': String(vigenciaSegundos),
        'X-Amz-SignedHeaders': 'host',
        'response-content-disposition': `attachment; filename="${nombreAscii}"; filename*=UTF-8''${codificarRfc3986(nombreLimpio)}`,
      })
      const sorted = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      const canonicalQuery = sorted.map(([k, v]) => `${codificarRfc3986(k)}=${codificarRfc3986(v)}`).join('&')
      const canonicalRequest = ['GET', canonicalUri, canonicalQuery, `host:${url.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
      const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n')
      const firma = createHmac('sha256', claveFirmaSigV4(cfg.secretAccessKey, fechaCorta, cfg.region)).update(stringToSign).digest('hex')
      return `${url.origin}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${firma}`
    },
  }
}

/**
 * Carpeta del almacenamiento local. Una ruta relativa se resuelve desde la raíz del monorepo
 * (la carpeta más cercana hacia arriba que tiene `pnpm-workspace.yaml`), no desde la carpeta de
 * cada app: cada app corre en su propia carpeta y, con `path.resolve`, el admin guardaba en
 * `apps/admin/.storage` y el portal buscaba en `apps/portal/.storage`. Una ruta absoluta se
 * respeta. Fuera de un monorepo se resuelve desde `desde`, igual que `path.resolve`.
 */
export function resolverDirectorioAlmacenamiento(directorio: string, desde: string = process.cwd()): string {
  if (path.isAbsolute(directorio)) return path.resolve(directorio)
  return path.resolve(buscarRaizMonorepo(desde) ?? desde, directorio)
}

function buscarRaizMonorepo(desde: string): string | null {
  for (let dir = path.resolve(desde); ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir
    if (path.dirname(dir) === dir) return null
  }
}

function crearFirmadorTokenLocal(secretoFirma: string) {
  const firmar = (payloadB64: string) => createHmac('sha256', secretoFirma).update(payloadB64).digest('base64url')
  return {
    async urlFirmada({
      clave,
      nombreDescarga,
      mime,
      ahora,
      vigenciaSegundos = 300,
      sujeto,
      sha256,
    }: {
      clave: string
      nombreDescarga: string
      mime: string
      ahora: Date
      vigenciaSegundos?: number
      sujeto?: string
      sha256?: string
    }) {
      validarClave(clave)
      const exp = ahora.getTime() + vigenciaSegundos * 1000
      const payload = Buffer.from(
        JSON.stringify({
          c: clave,
          n: limpiarNombreArchivo(nombreDescarga),
          m: mime,
          e: exp,
          ...(sujeto ? { s: sujeto } : {}),
          ...(sha256 ? { h: sha256 } : {}),
        }),
      ).toString('base64url')
      const sig = firmar(payload)
      return `/api/documentos/${payload}.${sig}`
    },
    verificarTokenLocal(token: string, ahora: Date, sujetoEsperado?: string) {
      const [payload, sig] = token.split('.')
      if (!payload || !sig) return null
      const esperada = firmar(payload)
      const a = Buffer.from(sig)
      const b = Buffer.from(esperada)
      if (a.length !== b.length || !timingSafeEqual(a, b)) return null
      try {
        const datos = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
          c?: string
          n?: string
          m?: string
          e?: number
          s?: string
          h?: string
        }
        if (!datos.c || !datos.n || !datos.m || !datos.e || datos.e < ahora.getTime()) return null
        if (!Object.hasOwn(EXTENSION_POR_MIME, datos.m)) return null
        if (sujetoEsperado !== undefined && datos.s !== sujetoEsperado) return null
        return {
          clave: validarClave(datos.c),
          nombreDescarga: limpiarNombreArchivo(datos.n),
          mime: datos.m,
          ...(datos.h ? { sha256: datos.h } : {}),
        }
      } catch {
        return null
      }
    },
  }
}

/**
 * Envuelve cualquier adaptador (`local` o `s3`/MinIO) con cifrado autenticado en reposo AES-256-GCM
 * (`RUIZDOC1` con AAD ligado a la clave de almacenamiento). Lee de forma transparente archivos
 * previos sin cifrar para compatibilidad hacia atrás y sirve descargas mediante token HMAC local
 * para descifrar y verificar SHA-256 siempre en el servidor.
 */
export function envolverAlmacenamientoCifrado(
  base: ServicioAlmacenamiento,
  cifrado: Cifrador,
  secretoTokenLocal: string,
): ServicioAlmacenamiento {
  const tokens = crearFirmadorTokenLocal(secretoTokenLocal)
  return {
    async guardar({ clave, bytes, mime }) {
      const k = validarClave(clave)
      const cifrados = cifrado.cifrarBinario(bytes, k)
      await base.guardar({ clave: k, bytes: cifrados, mime })
    },
    async leer(clave) {
      const k = validarClave(clave)
      const crudos = await base.leer(k)
      if (cifrado.esBinarioCifrado(crudos)) {
        return cifrado.descifrarBinario(crudos, k)
      }
      return crudos
    },
    async leerCrudo(clave) {
      const k = validarClave(clave)
      return base.leerCrudo ? base.leerCrudo(k) : base.leer(k)
    },
    async eliminar(clave) {
      await base.eliminar(clave)
    },
    urlFirmada: tokens.urlFirmada,
    verificarTokenLocal: tokens.verificarTokenLocal,
  }
}

export function crearServicioAlmacenamiento(
  env: Pick<
    Env,
    | 'STORAGE_PROVIDER'
    | 'STORAGE_LOCAL_DIR'
    | 'STORAGE_ENCRYPT_AT_REST'
    | 'STORAGE_URL_SECRET'
    | 'BETTER_AUTH_SECRET'
    | 'STORAGE_S3_ENDPOINT'
    | 'STORAGE_S3_REGION'
    | 'STORAGE_S3_BUCKET'
    | 'STORAGE_S3_ACCESS_KEY_ID'
    | 'STORAGE_S3_SECRET_ACCESS_KEY'
  >,
  /** `desde`: carpeta donde empieza la búsqueda de la raíz del monorepo (por defecto, la de trabajo). */
  opciones: { desde?: string; cifrado?: Cifrador } = {},
): ServicioAlmacenamiento {
  const secreto = env.STORAGE_URL_SECRET ?? createHash('sha256').update(`storage:${env.BETTER_AUTH_SECRET}`).digest('hex')
  const base =
    env.STORAGE_PROVIDER === 's3'
      ? crearAlmacenamientoS3({
          endpoint: env.STORAGE_S3_ENDPOINT!,
          region: env.STORAGE_S3_REGION!,
          bucket: env.STORAGE_S3_BUCKET!,
          accessKeyId: env.STORAGE_S3_ACCESS_KEY_ID!,
          secretAccessKey: env.STORAGE_S3_SECRET_ACCESS_KEY!,
        })
      : crearAlmacenamientoLocal(resolverDirectorioAlmacenamiento(env.STORAGE_LOCAL_DIR, opciones.desde), secreto)

  if (opciones.cifrado && env.STORAGE_ENCRYPT_AT_REST !== 'false') {
    return envolverAlmacenamientoCifrado(base, opciones.cifrado, secreto)
  }
  return base
}
