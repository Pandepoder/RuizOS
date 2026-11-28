/* global console, process */

/**
 * @module scripts/respaldo-repo-git
 * Respaldo soberano offline del repositorio Git completo (`git bundle create --all`)
 * con verificación automática (`git bundle verify`) y huella criptográfica `.sha256`.
 * Permite conservar una copia íntegra de todas las ramas, etiquetas e historial en
 * USB, NAS o servidor de oficina sin depender de ningún proveedor Git externo.
 *
 * Uso:
 *   pnpm git:bundle                        # genera .backups/git-bundles/ruizos-<timestamp>.bundle + .sha256
 *   pnpm git:bundle -- --salida <archivo>  # escribe en una ruta específica
 */

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = process.cwd()

function ejecutarGit(args) {
  const res = spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
  if (res.error) throw res.error
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} falló (${res.status}): ${res.stderr || res.stdout}`)
  }
  return res.stdout.trim()
}

function leerArg(args, bandera) {
  const idx = args.indexOf(bandera)
  return idx >= 0 ? args[idx + 1] : undefined
}

export function generarBundleGit({ rutaSalida } = {}) {
  const marca = new Date().toISOString().replace(/[:.]/g, '-')
  const destino = rutaSalida
    ? path.resolve(RAIZ, rutaSalida)
    : path.resolve(RAIZ, process.env.BACKUP_DIR ?? '.backups', 'git-bundles', `ruizos-repo-${marca}.bundle`)

  mkdirSync(path.dirname(destino), { recursive: true })
  ejecutarGit(['bundle', 'create', destino, '--all'])
  ejecutarGit(['bundle', 'verify', destino])

  const bytes = statSync(destino).size
  const sha256 = createHash('sha256').update(readFileSync(destino)).digest('hex')
  const archivoSha = `${destino}.sha256`
  writeFileSync(archivoSha, `${sha256}  ${path.basename(destino)}\n`, 'utf8')

  return {
    ok: true,
    archivoBundle: destino,
    archivoSha256: archivoSha,
    bytes,
    sha256,
    comoClonarDesdeBundle: `git clone "${path.basename(destino)}" ruizos-restaurado`,
  }
}

const esEntradaCli =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (esEntradaCli) {
  const args = process.argv.slice(2).filter((a) => a !== '--')
  const salida = leerArg(args, '--salida')
  console.log(JSON.stringify(generarBundleGit({ rutaSalida: salida }), null, 2))
}
