/* global console, process */

/**
 * @module scripts/verificar-higiene-git
 * Guardrail sin dependencias externas para proteger el repositorio Git contra:
 *   1. Archivos prohibidos (`.env` reales, llaves privadas, respaldos `.ruizbackup.enc`, `.storage`, `.backups`, reportes E2E).
 *   2. Secretos filtrados en texto plano (claves privadas PEM, tokens AWS/GitHub/Resend/Stripe, llaves AES/HMAC no-demo).
 *   3. Finales de línea CRLF en scripts shell y archivos sensibles a Linux (`*.sh`, `Caddyfile`, `Dockerfile`, `.githooks/*`).
 *   4. Archivos binarios sobredimensionados (> 5 MB) que inflan el historial Git al escalar el equipo.
 *
 * Uso:
 *   node scripts/verificar-higiene-git.mjs           # audita todos los archivos rastreados (`git ls-files`)
 *   node scripts/verificar-higiene-git.mjs --staged  # audita únicamente el índice (`pre-commit`)
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = process.cwd()
const LIMITE_BYTES_ARCHIVO = 5 * 1024 * 1024
const LLAVE_CIFRADO_DEMO = 'cnVpei1kZW1vLWxvY2FsLWNpcGhlci1rZXktMDAwMDE='
const LLAVE_HMAC_DEMO = 'cnVpei1kZW1vLWxvY2FsLWhtYWMta2V5LTAwMDAwMDI='

const REGLAS_RUTA_PROHIBIDA = [
  { patron: /(^|\/)\.env($|\.(?!example$))/, motivo: 'Archivo de entorno (.env) con secretos reales' },
  { patron: /(^|\/)\.storage(\/|$)/, motivo: 'Bóveda privada de documentos (.storage)' },
  { patron: /(^|\/)\.backups(\/|$)/, motivo: 'Carpeta de respaldos (.backups)' },
  { patron: /\.ruizbackup\.enc(\.sha256)?$/i, motivo: 'Paquete cifrado de respaldo (.ruizbackup.enc)' },
  { patron: /\.bundle(\.sha256)?$/i, motivo: 'Respaldo Git bundle (.bundle) fuera de control de versiones' },
  { patron: /\.(key|pem|p12|pfx|jks)$/i, motivo: 'Archivo de llave privada o certificado con clave' },
  { patron: /(^|\/)(id_rsa|id_ed25519|id_ecdsa)(\.pub)?$/i, motivo: 'Llave SSH' },
  { patron: /\.dump$|\.sql\.gz$/i, motivo: 'Volcado de base de datos' },
  { patron: /(^|\/)(e2e\/\.estado|test-results|playwright-report)(\/|$)/, motivo: 'Artefacto temporal de pruebas E2E' },
]

const REGLAS_SECRETO_CONTENIDO = [
  { nombre: 'llave_privada_pem', patron: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { nombre: 'aws_access_key', patron: /\bAKIA[0-9A-Z]{16}\b/ },
  { nombre: 'github_token', patron: /\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/ },
  { nombre: 'resend_api_key', patron: /\bre_[A-Za-z0-9_]{24,}\b/ },
  { nombre: 'stripe_live_key', patron: /\bsk_live_[A-Za-z0-9]{20,}\b/ },
]

const PATRON_LLAVE_CIFRADO_LINEA = /^\s*LLAVES_CIFRADO\s*=\s*(.+)$/m
const PATRON_LLAVE_HMAC_LINEA = /^\s*LLAVE_HMAC\s*=\s*([A-Za-z0-9+/]{43}=)\s*$/m

const EXTENSIONES_SOLO_LF =
  /(?:^|\/)(?:Dockerfile|Caddyfile|deploy\/ubuntu\/ruizos|\.githooks\/[^/]+)$|\.(?:sh|yml|yaml|service|rules)$/i
const EXTENSIONES_BINARIAS = /\.(?:png|jpe?g|webp|gif|ico|pdf|woff2?|ttf|eot|zip|gz|tar|mp4|mov)$/i

export function validarRutaArchivoGit(rutaRelativa) {
  const norm = rutaRelativa.replace(/\\/g, '/')
  for (const regla of REGLAS_RUTA_PROHIBIDA) {
    if (regla.patron.test(norm)) {
      return regla.motivo
    }
  }
  return null
}

export function auditarContenidoArchivoGit({ ruta, contenidoBytes }) {
  const hallazgos = []
  const norm = ruta.replace(/\\/g, '/')

  const rutaProhibida = validarRutaArchivoGit(norm)
  if (rutaProhibida) {
    hallazgos.push({ tipo: 'ruta_prohibida', ruta: norm, detalle: rutaProhibida })
  }

  if (contenidoBytes.byteLength > LIMITE_BYTES_ARCHIVO) {
    const mb = (contenidoBytes.byteLength / (1024 * 1024)).toFixed(2)
    hallazgos.push({
      tipo: 'archivo_grande',
      ruta: norm,
      detalle: `Excede el límite recomendado de 5 MB (${mb} MB). Evita inflar el historial Git.`,
    })
  }

  if (EXTENSIONES_SOLO_LF.test(norm) && contenidoBytes.includes(0x0d)) {
    hallazgos.push({
      tipo: 'crlf_prohibido',
      ruta: norm,
      detalle: 'Contiene saltos CRLF (\\r\\n); convierte a LF (\\n) para compatibilidad Linux/Docker.',
    })
  }

  if (EXTENSIONES_BINARIAS.test(norm) || contenidoBytes.includes(0x00)) {
    return hallazgos
  }

  const texto = contenidoBytes.toString('utf8')
  const esArchivoDeReglas = norm === 'scripts/verificar-higiene-git.mjs' || norm.includes('/test/')

  if (!esArchivoDeReglas) {
    for (const regla of REGLAS_SECRETO_CONTENIDO) {
      if (regla.patron.test(texto)) {
        hallazgos.push({
          tipo: 'secreto_detectado',
          ruta: norm,
          detalle: `Coincide con patrón sensible (${regla.nombre}). Nunca versiones llaves ni tokens reales.`,
        })
      }
    }

    const mCif = PATRON_LLAVE_CIFRADO_LINEA.exec(texto)
    if (mCif?.[1] && !mCif[1].includes(LLAVE_CIFRADO_DEMO) && /v\d+:[A-Za-z0-9+/]{43}=/.test(mCif[1])) {
      hallazgos.push({
        tipo: 'secreto_detectado',
        ruta: norm,
        detalle: 'LLAVES_CIFRADO real detectada fuera de .env (usa solo la llave demo en .env.example).',
      })
    }

    const mHmac = PATRON_LLAVE_HMAC_LINEA.exec(texto)
    if (mHmac?.[1] && mHmac[1] !== LLAVE_HMAC_DEMO) {
      hallazgos.push({
        tipo: 'secreto_detectado',
        ruta: norm,
        detalle: 'LLAVE_HMAC real detectada fuera de .env (usa solo la llave demo en .env.example).',
      })
    }
  }

  return hallazgos
}

function listarArchivosGit(soloStaged) {
  const args = soloStaged
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    : ['ls-files', '-z']
  const res = spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
  if (res.error) throw res.error
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} falló (${res.status}): ${res.stderr}`)
  }
  return res.stdout.split('\0').filter(Boolean)
}

function main() {
  const args = process.argv.slice(2)
  const soloStaged = args.includes('--staged')
  const archivos = listarArchivosGit(soloStaged)
  const hallazgos = []

  for (const rel of archivos) {
    const abs = path.join(RAIZ, rel)
    if (!existsSync(abs)) continue
    if (!statSync(abs).isFile()) continue
    const contenidoBytes = readFileSync(abs)
    hallazgos.push(...auditarContenidoArchivoGit({ ruta: rel, contenidoBytes }))
  }

  if (hallazgos.length > 0) {
    console.error(`[git-higiene] FALLO: ${hallazgos.length} problema(s) encontrado(s):`)
    for (const h of hallazgos) {
      console.error(`  - [${h.tipo}] ${h.ruta}: ${h.detalle}`)
    }
    process.exit(1)
  }

  console.log(
    JSON.stringify({
      ok: true,
      modo: soloStaged ? 'staged' : 'rastreados',
      archivosAuditados: archivos.length,
      hallazgos: 0,
    }),
  )
}

const esEntradaCli =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (esEntradaCli) {
  main()
}
