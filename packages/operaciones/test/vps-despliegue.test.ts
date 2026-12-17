import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

const BASH_BIN =
  process.platform === 'win32'
    ? existsSync('C:\\Program Files\\Git\\bin\\bash.exe')
      ? 'C:\\Program Files\\Git\\bin\\bash.exe'
      : null
    : 'bash'

function parsearDotenv(texto: string): Record<string, string> {
  const mapa: Record<string, string> = {}
  for (const linea of texto.split(/\r?\n/)) {
    const limpia = linea.trim()
    if (!limpia || limpia.startsWith('#')) continue
    const idx = limpia.indexOf('=')
    if (idx <= 0) continue
    mapa[limpia.slice(0, idx).trim()] = limpia.slice(idx + 1).trim()
  }
  return mapa
}

describe('Despliegue VPS y Ubuntu Server (deploy/ubuntu/*)', () => {
  it('1. todos los scripts de deploy/ tienen saltos LF puros y sintaxis bash -n válida', async () => {
    const scripts = [
      'deploy/ubuntu/instalar.sh',
      'deploy/ubuntu/ruizos',
      'deploy/endurecer-servidor-linux.sh',
      'deploy/sincronizar-respaldos-externos.sh',
    ]
    for (const rel of scripts) {
      const abs = path.join(RAIZ, rel)
      const buf = await readFile(abs)
      expect(buf.includes(0x0d), `${rel} no debe contener bytes CR (CRLF)`).toBe(false)

      if (BASH_BIN) {
        const res = spawnSync(BASH_BIN, ['-n', abs], { encoding: 'utf8' })
        expect(res.status, `bash -n falló en ${rel}: ${res.stderr}`).toBe(0)
      }
    }
  })

  it('2. instalar.sh --vps --solo-configuracion genera .env.produccion seguro, sin bloqueo de red local y con 0 FALLOS en prod:check pre-vuelo', async () => {
    const instalarSrc = await readFile(path.join(RAIZ, 'deploy/ubuntu/instalar.sh'), 'utf8')
    expect(instalarSrc).toContain('--vps)')
    expect(instalarSrc).toContain('asegurar_swap_vps')
    expect(instalarSrc).toContain('detectar_puerto_ssh')
    expect(instalarSrc).toContain('PENDIENTE_SSH_LLAVE')
    expect(instalarSrc).toContain('RUIZOS_MODO')

    if (!BASH_BIN) return

    const dirTmp = await mkdtemp(path.join(tmpdir(), 'ruiz-vps-env-'))
    const rutaSalida = path.join(dirTmp, '.env.produccion')
    const rutaSalidaPosix = rutaSalida.replace(/\\/g, '/')
    const scriptPosix = path.join(RAIZ, 'deploy/ubuntu/instalar.sh').replace(/\\/g, '/')
    try {
      const res = spawnSync(
        BASH_BIN,
        [
          scriptPosix,
          '--solo-configuracion',
          '--vps',
          '--dominio-portal',
          'clientes.ruiz.example',
          '--dominio-admin',
          'admin.ruiz.example',
          '--salida-env',
          rutaSalidaPosix,
        ],
        { encoding: 'utf8' },
      )
      expect(res.status, `instalar.sh falló: ${res.stderr}\n${res.stdout}`).toBe(0)

      const contenido = await readFile(rutaSalida, 'utf8')
      const envMap = parsearDotenv(contenido)
      expect(envMap.NODE_ENV).toBe('production')
      expect(envMap.RUIZ_ENV_FILE).toBe('.env.produccion')
      expect(envMap.PORTAL_DOMAIN).toBe('clientes.ruiz.example')
      expect(envMap.PORTAL_WWW_DOMAIN).toBe('')
      expect(envMap.ADMIN_DOMAIN).toBe('admin.ruiz.example')
      expect(envMap.ADMIN_URL).toBe('https://admin.ruiz.example')
      expect(envMap.PORTAL_URL).toBe('https://clientes.ruiz.example')
      expect(envMap.ADMIN_REDES_PERMITIDAS).toBe('')
      expect(envMap.DATABASE_URL).toContain('postgres://ruiz_app:')
      expect(envMap.APP_DB_PASSWORD?.length).toBeGreaterThanOrEqual(16)
      expect(envMap.BACKUP_AUTO_EXPORT).toBe('true')
      expect(envMap.BACKUP_EXPORT_PASSPHRASE?.length).toBeGreaterThanOrEqual(16)

      const mod = (await import(pathToFileURL(path.join(RAIZ, 'scripts/verificar-pre-salida.mjs')).href)) as {
        evaluarEntornoProduccion: (
          env: Record<string, string>,
          opts?: { estricto?: boolean },
        ) => Array<{ estado: string; codigo: string; mensaje: string }>
      }
      const hallazgos = mod.evaluarEntornoProduccion(envMap, { estricto: false })
      const fallos = hallazgos.filter((h) => h.estado === 'FALLO')
      expect(fallos, `Hallazgos FALLO inesperados: ${JSON.stringify(fallos)}`).toEqual([])

      // Con --panel-redes restringe ADMIN_REDES_PERMITIDAS y agrega loopback local
      const rutaRedes = path.join(dirTmp, '.env.redes')
      const resRedes = spawnSync(
        BASH_BIN,
        [
          scriptPosix,
          '--solo-configuracion',
          '--vps',
          '--dominio-portal',
          'clientes.ruiz.example',
          '--dominio-admin',
          'admin.ruiz.example',
          '--panel-redes',
          '100.64.0.0/10',
          '--salida-env',
          rutaRedes.replace(/\\/g, '/'),
        ],
        { encoding: 'utf8' },
      )
      expect(resRedes.status, `instalar.sh --panel-redes falló: ${resRedes.stderr}`).toBe(0)
      const envRedes = parsearDotenv(await readFile(rutaRedes, 'utf8'))
      expect(envRedes.ADMIN_REDES_PERMITIDAS).toBe('100.64.0.0/10 127.0.0.1/8')

      // Con dominio raíz (apex) genera automáticamente PORTAL_WWW_DOMAIN=www.<dominio>
      const rutaApex = path.join(dirTmp, '.env.apex')
      const resApex = spawnSync(
        BASH_BIN,
        [
          scriptPosix,
          '--solo-configuracion',
          '--vps',
          '--dominio-portal',
          'ruiz.example',
          '--dominio-admin',
          'admin.ruiz.example',
          '--salida-env',
          rutaApex.replace(/\\/g, '/'),
        ],
        { encoding: 'utf8' },
      )
      expect(resApex.status, `instalar.sh apex falló: ${resApex.stderr}`).toBe(0)
      const envApex = parsearDotenv(await readFile(rutaApex, 'utf8'))
      expect(envApex.PORTAL_DOMAIN).toBe('ruiz.example')
      expect(envApex.PORTAL_WWW_DOMAIN).toBe('www.ruiz.example')
    } finally {
      await rm(dirTmp, { recursive: true, force: true })
    }
  })

  it('3. comando ruizos soporta modo VPS (dns, respaldos, sin USB/Cockpit forzoso) y verificar-pre-salida respeta RUIZ_ENV_FILE', async () => {
    const [ruizosSrc, verifSrc, guiaVps] = await Promise.all([
      readFile(path.join(RAIZ, 'deploy/ubuntu/ruizos'), 'utf8'),
      readFile(path.join(RAIZ, 'scripts/verificar-pre-salida.mjs'), 'utf8'),
      readFile(path.join(RAIZ, 'docs/despliegue-vps.md'), 'utf8'),
    ])

    expect(ruizosSrc).toContain('RUIZOS_MODO')
    expect(ruizosSrc).toContain('cmd_dns()')
    expect(ruizosSrc).toContain('cmd_respaldos()')
    expect(ruizosSrc).toContain('dns) cmd_dns ;;')
    expect(ruizosSrc).toContain('respaldos) cmd_respaldos ;;')
    expect(verifSrc).toContain('RUIZ_ENV_FILE')
    expect(guiaVps).toContain('instalar.sh --vps')
    expect(guiaVps).toContain('sudo ruizos dns')
    expect(guiaVps).toContain('sudo ruizos actualizar')

    const higiene = (await import(pathToFileURL(path.join(RAIZ, 'scripts/verificar-higiene-git.mjs')).href)) as {
      auditarContenidoArchivoGit: (p: { ruta: string; contenidoBytes: Buffer }) => { tipo: string; ruta: string }[]
    }
    for (const rutaLinux of ['deploy/ubuntu/ruizos', 'deploy/ubuntu/ruizos.service']) {
      const conCrlf = higiene.auditarContenidoArchivoGit({
        ruta: rutaLinux,
        contenidoBytes: Buffer.from('#!/usr/bin/env bash\r\necho ok\r\n', 'utf8'),
      })
      expect(conCrlf.some((h) => h.tipo === 'crlf_prohibido')).toBe(true)

      const conLf = higiene.auditarContenidoArchivoGit({
        ruta: rutaLinux,
        contenidoBytes: Buffer.from('#!/usr/bin/env bash\necho ok\n', 'utf8'),
      })
      expect(conLf).toEqual([])
    }
  })
})
