/* global Buffer, console, process */

/**
 * @module scripts/respaldo-sistema
 * CLI operativa de respaldo lógico (`backup:run`: `pg_dump --format=custom` + copia verificada
 * de `.storage` excluyendo `.env*`, `.key` y `.pem` + `manifiesto-integridad.json` HMAC-SHA256),
 * verificación criptográfica (`backup:verify` / `--verificar-solo`), retención local (`--retener-dias`),
 * exportación/importación portátil cifrada AES-256-GCM (`backup:export` / `backup:import`)
 * y restauración verificada hacia una computadora o servidor nuevo (`backup:restore` / `--restaurar`).
 */

import { spawnSync } from 'node:child_process'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto'
import { closeSync, createReadStream, existsSync, openSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'

const RAIZ = process.cwd()
const DIR_RESPALDOS = path.resolve(RAIZ, process.env.BACKUP_DIR ?? '.backups')
const DIR_STORAGE = path.resolve(RAIZ, process.env.STORAGE_LOCAL_DIR ?? '.storage')
const MAGIC_PORTATIL = Buffer.from('RUIZBK1\0', 'ascii')
const SCRYPT_OPCIONES = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const MAX_BYTES_DESCOMPRIMIDO = 512 * 1024 * 1024
const MINIMO_RESPALDOS_CONSERVADOS = 3

function esHostLocal(databaseUrl) {
  try {
    const { hostname } = new globalThis.URL(databaseUrl)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === 'db'
  } catch {
    return false
  }
}

function argsCompose(databaseUrl) {
  let hostname
  try {
    hostname = databaseUrl ? new globalThis.URL(databaseUrl).hostname : ''
  } catch {
    hostname = ''
  }
  if (hostname === 'db' && existsSync(path.join(RAIZ, 'docker-compose.prod.yml'))) {
    return ['compose', '-f', 'docker-compose.prod.yml']
  }
  return ['compose']
}

function debeUsarFallbackDocker(err, databaseUrl) {
  if (!esHostLocal(databaseUrl)) return false
  if (err?.code === 'ENOENT') return true
  try {
    const { hostname } = new globalThis.URL(databaseUrl)
    if (hostname === 'db' && /could not translate host name|Name or service not known|No such host/i.test(err?.message ?? '')) {
      return true
    }
  } catch {
    // URL inválida
  }
  return false
}

function ejecutarStreaming(cmd, args, { stdoutPath, stdinPath, env, captureStdout } = {}) {
  const fdOut = stdoutPath ? openSync(stdoutPath, 'w') : 'pipe'
  const fdIn = stdinPath ? openSync(stdinPath, 'r') : 'pipe'
  try {
    const res = spawnSync(cmd, args, {
      stdio: [fdIn, captureStdout ? 'pipe' : fdOut, 'pipe'],
      env: env ?? process.env,
      encoding: captureStdout ? 'utf8' : undefined,
      maxBuffer: captureStdout ? 64 * 1024 * 1024 : undefined,
    })
    if (res.error) throw res.error
    if (res.status !== 0) {
      const detalle = Buffer.isBuffer(res.stderr) ? res.stderr.toString('utf8') : String(res.stderr ?? '')
      throw new Error(`${cmd} terminó con código ${res.status}: ${detalle.slice(0, 400)}`)
    }
    return res.stdout ?? ''
  } finally {
    if (typeof fdOut === 'number') closeSync(fdOut)
    if (typeof fdIn === 'number') closeSync(fdIn)
  }
}

async function sha256Archivo(ruta) {
  const info = await stat(ruta)
  const hash = createHash('sha256')
  await new Promise((resolve, reject) => {
    const stream = createReadStream(ruta)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', resolve)
  })
  return { sha256: hash.digest('hex'), bytes: info.size }
}

function firmarManifiesto(cuerpo, llaveHmacB64) {
  const llave = Buffer.from(llaveHmacB64, 'base64')
  if (llave.length !== 32) {
    throw new Error('LLAVE_HMAC debe estar en base64 válido de 32 bytes para firmar o verificar respaldos.')
  }
  return createHmac('sha256', llave).update(JSON.stringify(cuerpo), 'utf8').digest('hex')
}

function verificarFirmaManifiesto(cuerpo, firmaHex, llaveHmacB64) {
  if (!/^[0-9a-f]{64}$/i.test(firmaHex)) return false
  const esperada = Buffer.from(firmarManifiesto(cuerpo, llaveHmacB64), 'hex')
  const recibida = Buffer.from(firmaHex.toLowerCase(), 'hex')
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida)
}

async function listarArchivosRecursivo(base, relActual = '') {
  if (!existsSync(base)) return []
  const entries = await readdir(path.join(base, relActual), { withFileTypes: true })
  const resultado = []
  for (const e of entries) {
    const nombre = e.name
    // Nunca copiar archivos de secretos u ocultos de entorno dentro del respaldo.
    if (nombre.startsWith('.env') || nombre.endsWith('.key') || nombre.endsWith('.pem')) continue
    const rel = relActual ? `${relActual}/${nombre}` : nombre
    if (e.isDirectory()) {
      resultado.push(...(await listarArchivosRecursivo(base, rel)))
    } else if (e.isFile()) {
      resultado.push(rel)
    }
  }
  return resultado.sort()
}

async function ejecutarPgDump(databaseUrl, destinoDump) {
  try {
    ejecutarStreaming('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '-f', destinoDump, databaseUrl])
    return
  } catch (err) {
    await rm(destinoDump, { force: true }).catch(() => { })
    if (!debeUsarFallbackDocker(err, databaseUrl)) {
      throw err
    }
  }

  const parsed = new globalThis.URL(databaseUrl)
  const dbName = parsed.pathname.replace(/^\/+/, '') || 'ruiz'
  const dbUser = decodeURIComponent(parsed.username || 'ruiz')
  const dbPass = decodeURIComponent(parsed.password || '')

  ejecutarStreaming(
    'docker',
    [...argsCompose(databaseUrl), 'exec', '-T', '-e', 'PGPASSWORD', 'db', 'pg_dump', '-U', dbUser, '-d', dbName, '--format=custom', '--no-owner', '--no-privileges'],
    { stdoutPath: destinoDump, env: { ...process.env, PGPASSWORD: dbPass } },
  )
}

async function ejecutarRespaldo({ verificar = false, retenerDias = null } = {}) {
  const databaseUrl = process.env.DATABASE_URL_MIGRACIONES || process.env.DATABASE_URL
  const llaveHmac = process.env.LLAVE_HMAC
  if (!databaseUrl) throw new Error('Falta DATABASE_URL o DATABASE_URL_MIGRACIONES en el entorno.')
  if (!llaveHmac) throw new Error('Falta LLAVE_HMAC en el entorno para firmar el manifiesto de integridad.')

  const storageProvider = (process.env.STORAGE_PROVIDER ?? 'local').trim().toLowerCase()
  const advertencia =
    storageProvider === 's3'
      ? 'STORAGE_PROVIDER=s3 activo; respaldo-sistema respalda almacenamiento local (.storage). Respalda tu bucket S3/R2 de forma separada.'
      : undefined

  const ahora = new Date()
  const marca = ahora.toISOString().replace(/[:.]/g, '-')
  const carpeta = path.join(DIR_RESPALDOS, `respaldo-${marca}`)
  const carpetaStorage = path.join(carpeta, 'storage')
  await mkdir(carpetaStorage, { recursive: true })

  try {
    const rutaDump = path.join(carpeta, 'base-datos.dump')
    await ejecutarPgDump(databaseUrl, rutaDump)
    const infoDump = await stat(rutaDump)
    if (infoDump.size <= 0) {
      throw new Error('El volcado de PostgreSQL resultó vacío (0 bytes).')
    }
    const dumpHash = await sha256Archivo(rutaDump)

    const archivosStorage = await listarArchivosRecursivo(DIR_STORAGE)
    const manifiestoStorage = []
    for (const rel of archivosStorage) {
      const origen = path.join(DIR_STORAGE, ...rel.split('/'))
      const destino = path.join(carpetaStorage, ...rel.split('/'))
      await mkdir(path.dirname(destino), { recursive: true })
      await copyFile(origen, destino)
      const origenHash = await sha256Archivo(origen)
      const destinoHash = await sha256Archivo(destino)
      if (origenHash.sha256 !== destinoHash.sha256 || origenHash.bytes !== destinoHash.bytes) {
        throw new Error(`Fallo de integridad al copiar archivo de almacenamiento: ${rel}`)
      }
      manifiestoStorage.push({ ruta: rel, bytes: destinoHash.bytes, sha256: destinoHash.sha256 })
    }

    const cuerpo = {
      version: 1,
      generadoAt: ahora.toISOString(),
      notaCustodia: 'Este respaldo NO incluye .env, LLAVES_CIFRADO, LLAVE_HMAC ni BETTER_AUTH_SECRET. Conservar llaves en gestor externo.',
      baseDatos: { archivo: 'base-datos.dump', formato: 'pg_dump_custom', bytes: dumpHash.bytes, sha256: dumpHash.sha256 },
      almacenamiento: { totalArchivos: manifiestoStorage.length, archivos: manifiestoStorage },
    }

    const hmacSha256 = firmarManifiesto(cuerpo, llaveHmac)
    await writeFile(path.join(carpeta, 'manifiesto-integridad.json'), `${JSON.stringify({ cuerpo, hmacSha256 }, null, 2)}\n`, 'utf8')

    let verificacionInfo
    if (verificar) {
      const verificado = await verificarRespaldo(carpeta, { silencioso: true })
      verificacionInfo = {
        verificado: true,
        tablasCriticasVerificadas: verificado?.tablasCriticasVerificadas ?? 0,
      }
    }

    let retencionInfo
    if (retenerDias !== null) {
      retencionInfo = await aplicarRetencionRespaldos(retenerDias)
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          carpeta,
          baseDatosBytes: dumpHash.bytes,
          baseDatosSha256: dumpHash.sha256,
          archivosStorageRespaldados: manifiestoStorage.length,
          manifiestoFirmado: true,
          ...(verificacionInfo ?? {}),
          ...(retencionInfo ? { retencion: retencionInfo } : {}),
          ...(advertencia ? { advertencia } : {}),
        },
        null,
        2,
      ),
    )
  } catch (err) {
    await rm(carpeta, { recursive: true, force: true }).catch(() => { })
    throw err
  }
}

const TABLAS_CRITICAS_RESPALDO = [
  'usuarios',
  'clientes',
  'lotes',
  'ventas',
  'cuotas',
  'pagos',
  'aplicaciones_pago',
  'cotizaciones',
  'audit_log',
]

async function verificarCatalogoDump(rutaDump) {
  let catalogo
  try {
    catalogo = ejecutarStreaming('pg_restore', ['--list', rutaDump], { captureStdout: true })
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err
    catalogo = ejecutarStreaming('docker', [...argsCompose(process.env.DATABASE_URL_MIGRACIONES ?? process.env.DATABASE_URL ?? ''), 'exec', '-T', 'db', 'pg_restore', '--list'], {
      stdinPath: rutaDump,
      captureStdout: true,
    })
  }

  for (const tabla of TABLAS_CRITICAS_RESPALDO) {
    if (!new RegExp(`TABLE DATA\\s+\\S+\\s+${tabla}\\b`).test(catalogo)) {
      throw new Error(`El dump de base de datos no contiene el bloque TABLE DATA requerido para "${tabla}".`)
    }
  }
  return TABLAS_CRITICAS_RESPALDO.length
}

async function verificarRespaldo(dirEspecifico, opciones = { silencioso: false }) {
  const llaveHmac = process.env.LLAVE_HMAC
  if (!llaveHmac) throw new Error('Falta LLAVE_HMAC para verificar la firma del manifiesto.')

  let objetivo = dirEspecifico ? path.resolve(RAIZ, dirEspecifico) : null
  if (!objetivo) {
    if (!existsSync(DIR_RESPALDOS)) {
      if (!opciones.silencioso) {
        console.log(JSON.stringify({ ok: false, error: 'No existen respaldos previos en .backups; ejecuta pnpm backup:run para generar el primero.' }))
        process.exitCode = 1
      }
      return null
    }
    const subdirs = (await readdir(DIR_RESPALDOS, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && d.name.startsWith('respaldo-'))
      .map((d) => d.name)
      .sort()
    const ultimo = subdirs.at(-1)
    if (!ultimo) {
      if (!opciones.silencioso) {
        console.log(JSON.stringify({ ok: false, error: 'No existen respaldos previos en .backups; ejecuta pnpm backup:run para generar el primero.' }))
        process.exitCode = 1
      }
      return null
    }
    objetivo = path.join(DIR_RESPALDOS, ultimo)
  }

  const rutaManifiesto = path.join(objetivo, 'manifiesto-integridad.json')
  const json = JSON.parse(await readFile(rutaManifiesto, 'utf8'))
  if (!json?.cuerpo || !json?.hmacSha256 || !verificarFirmaManifiesto(json.cuerpo, json.hmacSha256, llaveHmac)) {
    throw new Error(`Firma HMAC inválida en manifiesto de respaldo: ${rutaManifiesto}`)
  }

  const dumpPath = path.join(objetivo, json.cuerpo.baseDatos.archivo)
  const dumpActual = await sha256Archivo(dumpPath)
  if (dumpActual.sha256 !== json.cuerpo.baseDatos.sha256 || dumpActual.bytes !== json.cuerpo.baseDatos.bytes) {
    throw new Error(`Corrupción o alteración detectada en volcado de base de datos: ${dumpPath}`)
  }

  for (const item of json.cuerpo.almacenamiento.archivos) {
    const filePath = path.join(objetivo, 'storage', ...item.ruta.split('/'))
    const actual = await sha256Archivo(filePath)
    if (actual.sha256 !== item.sha256 || actual.bytes !== item.bytes) {
      throw new Error(`Corrupción o alteración detectada en archivo respaldado: ${item.ruta}`)
    }
  }

  const tablasCriticasVerificadas = await verificarCatalogoDump(dumpPath)

  if (!opciones.silencioso) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          carpetaVerificada: objetivo,
          generadoAt: json.cuerpo.generadoAt,
          baseDatosBytes: dumpActual.bytes,
          catalogoDumpVerificado: true,
          tablasCriticasVerificadas,
          archivosStorageVerificados: json.cuerpo.almacenamiento.archivos.length,
        },
        null,
        2,
      ),
    )
  }

  return {
    carpeta: objetivo,
    dumpPath,
    json,
    dumpActual,
    tablasCriticasVerificadas,
  }
}

async function ejecutarPgRestore(databaseUrl, rutaDump) {
  const sqlLimpieza = 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS drizzle CASCADE;'
  try {
    ejecutarStreaming('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-c', sqlLimpieza])
    ejecutarStreaming('pg_restore', [
      '--single-transaction',
      '--exit-on-error',
      '--no-owner',
      '--no-privileges',
      '-d',
      databaseUrl,
      rutaDump,
    ])
    return
  } catch (err) {
    if (!debeUsarFallbackDocker(err, databaseUrl)) {
      throw err
    }
  }

  const parsed = new globalThis.URL(databaseUrl)
  const dbName = parsed.pathname.replace(/^\/+/, '') || 'ruiz'
  const dbUser = decodeURIComponent(parsed.username || 'ruiz')
  const dbPass = decodeURIComponent(parsed.password || '')
  const compose = argsCompose(databaseUrl)

  ejecutarStreaming(
    'docker',
    [...compose, 'exec', '-T', '-e', 'PGPASSWORD', 'db', 'psql', '-U', dbUser, '-d', dbName, '-v', 'ON_ERROR_STOP=1', '-c', sqlLimpieza],
    { env: { ...process.env, PGPASSWORD: dbPass } },
  )
  ejecutarStreaming(
    'docker',
    [
      ...compose,
      'exec',
      '-T',
      '-e',
      'PGPASSWORD',
      'db',
      'pg_restore',
      '-U',
      dbUser,
      '-d',
      dbName,
      '--single-transaction',
      '--exit-on-error',
      '--no-owner',
      '--no-privileges',
    ],
    { stdinPath: rutaDump, env: { ...process.env, PGPASSWORD: dbPass } },
  )
}

async function ejecutarRestauracion(dirEspecifico) {
  const databaseUrl = process.env.DATABASE_URL_MIGRACIONES || process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('Falta DATABASE_URL o DATABASE_URL_MIGRACIONES en el entorno para restaurar la base de datos.')

  const verificado = await verificarRespaldo(dirEspecifico, { silencioso: true })
  if (!verificado) {
    throw new Error('No existen respaldos en .backups para restaurar. Copia la carpeta respaldo-* o especifica --dir <ruta>.')
  }

  await ejecutarPgRestore(databaseUrl, verificado.dumpPath)

  await mkdir(DIR_STORAGE, { recursive: true })
  for (const item of verificado.json.cuerpo.almacenamiento.archivos) {
    const origen = path.join(verificado.carpeta, 'storage', ...item.ruta.split('/'))
    const destino = path.join(DIR_STORAGE, ...item.ruta.split('/'))
    await mkdir(path.dirname(destino), { recursive: true })
    await copyFile(origen, destino)
    const copiado = await sha256Archivo(destino)
    if (copiado.sha256 !== item.sha256 || copiado.bytes !== item.bytes) {
      throw new Error(`Fallo de integridad al restaurar archivo de almacenamiento: ${item.ruta}`)
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        carpetaRestaurada: verificado.carpeta,
        generadoAt: verificado.json.cuerpo.generadoAt,
        baseDatosBytes: verificado.dumpActual.bytes,
        tablasCriticasVerificadas: verificado.tablasCriticasVerificadas,
        archivosStorageRestaurados: verificado.json.cuerpo.almacenamiento.archivos.length,
      },
      null,
      2,
    ),
  )
}

export function parsearFechaCarpetaRespaldo(nombreCarpeta) {
  const m = /^respaldo-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/.exec(nombreCarpeta)
  if (!m) return null
  const ms = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`)
  return Number.isFinite(ms) ? ms : null
}

export function validarRutaRelativaSegura(rutaRel) {
  if (typeof rutaRel !== 'string' || rutaRel.length === 0 || rutaRel.includes('\0') || rutaRel.includes('\\')) {
    return false
  }
  if (rutaRel.startsWith('/') || /^[a-zA-Z]:/.test(rutaRel)) {
    return false
  }
  const segmentos = rutaRel.split('/')
  if (segmentos.some((s) => s === '' || s === '.' || s === '..')) {
    return false
  }
  return (
    rutaRel === 'manifiesto-integridad.json' ||
    rutaRel === 'base-datos.dump' ||
    (rutaRel.startsWith('storage/') && segmentos.length >= 2)
  )
}

export function cifrarBufferPortatil(planoGzip, passphrase) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const clave = scryptSync(passphrase, salt, 32, SCRYPT_OPCIONES)
  const aad = Buffer.concat([MAGIC_PORTATIL, salt, iv])
  const cipher = createCipheriv('aes-256-gcm', clave, iv)
  cipher.setAAD(aad)
  const cifrado = Buffer.concat([cipher.update(planoGzip), cipher.final()])
  const authTag = cipher.getAuthTag()
  return Buffer.concat([aad, authTag, cifrado])
}

export function descifrarBufferPortatil(contenido, passphrase) {
  if (!Buffer.isBuffer(contenido) || contenido.length < 53 || !contenido.subarray(0, 8).equals(MAGIC_PORTATIL)) {
    throw new Error('Archivo de respaldo portátil inválido: encabezado RUIZBK1 no reconocido.')
  }
  const salt = contenido.subarray(8, 24)
  const iv = contenido.subarray(24, 36)
  const aad = contenido.subarray(0, 36)
  const authTag = contenido.subarray(36, 52)
  const cifrado = contenido.subarray(52)
  const clave = scryptSync(passphrase, salt, 32, SCRYPT_OPCIONES)
  const decipher = createDecipheriv('aes-256-gcm', clave, iv)
  decipher.setAAD(aad)
  decipher.setAuthTag(authTag)
  try {
    return Buffer.concat([decipher.update(cifrado), decipher.final()])
  } catch {
    throw new Error('No se pudo descifrar el respaldo portátil: frase de paso incorrecta o archivo alterado.')
  }
}

async function leerFrasePasoExportacion(rutaClaveArchivo) {
  const frase = rutaClaveArchivo
    ? (await readFile(path.resolve(RAIZ, rutaClaveArchivo), 'utf8')).trim()
    : (process.env.BACKUP_EXPORT_PASSPHRASE ?? '').trim()
  if (frase.length < 16) {
    throw new Error(
      'Define BACKUP_EXPORT_PASSPHRASE (mínimo 16 caracteres) en el entorno o usa --clave-archivo <ruta> para cifrar/descifrar respaldos portátiles.',
    )
  }
  return frase
}

async function aplicarRetencionRespaldos(
  diasRetencion,
  minimoConservar = MINIMO_RESPALDOS_CONSERVADOS,
  ahoraMs = Date.now(),
  { incluirExportados = false } = {},
) {
  if (!Number.isInteger(diasRetencion) || diasRetencion < 1) {
    throw new Error('--retener-dias debe ser un número entero mayor o igual a 1.')
  }
  if (!existsSync(DIR_RESPALDOS)) {
    return {
      eliminados: [],
      conservados: 0,
      ...(incluirExportados ? { exportadosEliminados: [], exportadosConservados: 0 } : {}),
      diasRetencion,
      minimoConservar,
    }
  }
  const entradas = await readdir(DIR_RESPALDOS, { withFileTypes: true })
  const subdirs = entradas
    .filter((d) => d.isDirectory() && d.name.startsWith('respaldo-'))
    .map((d) => d.name)
    .sort()

  const protegidos = new Set(subdirs.slice(-minimoConservar))
  const limiteMs = ahoraMs - diasRetencion * 86_400_000
  const eliminados = []

  for (const nombre of subdirs) {
    if (protegidos.has(nombre)) continue
    const ruta = path.join(DIR_RESPALDOS, nombre)
    const tsNombre = parsearFechaCarpetaRespaldo(nombre)
    const ts = tsNombre ?? (await stat(ruta)).mtimeMs
    if (ts < limiteMs) {
      await rm(ruta, { recursive: true, force: true })
      eliminados.push(nombre)
    }
  }

  let exportadosResumen
  if (incluirExportados) {
    const paquetes = entradas
      .filter((d) => d.isFile() && d.name.startsWith('respaldo-') && d.name.endsWith('.ruizbackup.enc'))
      .map((d) => d.name)
      .sort()
    const paquetesProtegidos = new Set(paquetes.slice(-minimoConservar))
    const exportadosEliminados = []
    for (const archivo of paquetes) {
      if (paquetesProtegidos.has(archivo)) continue
      const ruta = path.join(DIR_RESPALDOS, archivo)
      const baseCarpeta = archivo.slice(0, -'.ruizbackup.enc'.length)
      const tsNombre = parsearFechaCarpetaRespaldo(baseCarpeta)
      const ts = tsNombre ?? (await stat(ruta)).mtimeMs
      if (ts < limiteMs) {
        await rm(ruta, { force: true })
        await rm(`${ruta}.sha256`, { force: true }).catch(() => { })
        exportadosEliminados.push(archivo)
      }
    }
    exportadosResumen = {
      exportadosEliminados,
      exportadosConservados: paquetes.length - exportadosEliminados.length,
    }
  }

  return {
    eliminados,
    conservados: subdirs.length - eliminados.length,
    ...(exportadosResumen ?? {}),
    diasRetencion,
    minimoConservar,
  }
}

export function empaquetarEntradasPortatil({ nombreCarpeta, entradasConDatos, passphrase }) {
  if (typeof nombreCarpeta !== 'string' || !/^respaldo-[A-Za-z0-9._-]+$/.test(nombreCarpeta) || nombreCarpeta.includes('..')) {
    throw new Error('Nombre de carpeta inválido para exportación portátil.')
  }
  const entradas = []
  const cuerpos = []
  for (const item of entradasConDatos) {
    if (!validarRutaRelativaSegura(item?.ruta)) {
      throw new Error(`Ruta insegura rechazada durante exportación portátil: ${String(item?.ruta)}`)
    }
    const buf = Buffer.isBuffer(item.datos) ? item.datos : Buffer.from(item.datos)
    entradas.push({ ruta: item.ruta, bytes: buf.length })
    cuerpos.push(buf)
  }
  const encabezado = {
    formato: 'ruiz-backup-bundle-v1',
    nombreCarpeta,
    exportadoAt: new Date().toISOString(),
    entradas,
  }
  const encabezadoBuf = Buffer.from(JSON.stringify(encabezado), 'utf8')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(encabezadoBuf.length, 0)
  const empaquetado = Buffer.concat([lenBuf, encabezadoBuf, ...cuerpos])
  const comprimido = gzipSync(empaquetado, { level: 6 })
  return {
    cifrado: cifrarBufferPortatil(comprimido, passphrase),
    archivosIncluidos: entradas.length,
  }
}

export function desempaquetarEntradasPortatil(contenidoCifrado, passphrase) {
  const comprimido = descifrarBufferPortatil(contenidoCifrado, passphrase)
  const empaquetado = gunzipSync(comprimido, { maxOutputLength: MAX_BYTES_DESCOMPRIMIDO })
  if (empaquetado.length < 4) {
    throw new Error('Contenido interno del respaldo portátil truncado.')
  }
  const headerLen = empaquetado.readUInt32BE(0)
  if (headerLen === 0 || 4 + headerLen > empaquetado.length) {
    throw new Error('Encabezado interno del respaldo portátil inválido.')
  }
  const encabezado = JSON.parse(empaquetado.subarray(4, 4 + headerLen).toString('utf8'))
  if (encabezado?.formato !== 'ruiz-backup-bundle-v1' || !Array.isArray(encabezado.entradas)) {
    throw new Error('Formato de paquete portátil no soportado.')
  }
  if (typeof encabezado.nombreCarpeta !== 'string' || !/^respaldo-[A-Za-z0-9._-]+$/.test(encabezado.nombreCarpeta) || encabezado.nombreCarpeta.includes('..')) {
    throw new Error('Nombre de carpeta inválido en paquete portátil.')
  }

  let cursor = 4 + headerLen
  const entradas = []
  for (const entrada of encabezado.entradas) {
    if (!validarRutaRelativaSegura(entrada?.ruta) || !Number.isInteger(entrada?.bytes) || entrada.bytes < 0) {
      throw new Error(`Entrada inválida en paquete portátil: ${String(entrada?.ruta)}`)
    }
    if (cursor + entrada.bytes > empaquetado.length) {
      throw new Error('Longitud inconsistente de archivos dentro del paquete portátil.')
    }
    entradas.push({
      ruta: entrada.ruta,
      datos: empaquetado.subarray(cursor, cursor + entrada.bytes),
    })
    cursor += entrada.bytes
  }
  if (cursor !== empaquetado.length) {
    throw new Error('Longitud inconsistente de archivos dentro del paquete portátil.')
  }
  return {
    nombreCarpeta: encabezado.nombreCarpeta,
    exportadoAt: encabezado.exportadoAt,
    entradas,
  }
}

async function exportarRespaldoCifrado({ dirEspecifico, rutaSalida, rutaClaveArchivo }) {
  const passphrase = await leerFrasePasoExportacion(rutaClaveArchivo)
  const verificado = await verificarRespaldo(dirEspecifico, { silencioso: true })
  if (!verificado) {
    throw new Error('No existen respaldos en .backups para exportar; ejecuta pnpm backup:run primero.')
  }

  const nombreCarpeta = path.basename(verificado.carpeta)
  const rutasRelativas = [
    'manifiesto-integridad.json',
    verificado.json.cuerpo.baseDatos.archivo,
    ...verificado.json.cuerpo.almacenamiento.archivos.map((item) => `storage/${item.ruta}`),
  ]

  const entradasConDatos = []
  for (const rel of rutasRelativas) {
    if (!validarRutaRelativaSegura(rel)) {
      throw new Error(`Ruta insegura rechazada durante exportación portátil: ${rel}`)
    }
    const absoluta = path.join(verificado.carpeta, ...rel.split('/'))
    entradasConDatos.push({ ruta: rel, datos: await readFile(absoluta) })
  }

  const { cifrado, archivosIncluidos } = empaquetarEntradasPortatil({
    nombreCarpeta,
    entradasConDatos,
    passphrase,
  })

  const archivoCifrado = rutaSalida
    ? path.resolve(RAIZ, rutaSalida)
    : path.join(DIR_RESPALDOS, `${nombreCarpeta}.ruizbackup.enc`)
  await mkdir(path.dirname(archivoCifrado), { recursive: true })
  const tmpDestino = `${archivoCifrado}.tmp-${process.pid}`
  try {
    await writeFile(tmpDestino, cifrado, { mode: 0o600 })
    await rename(tmpDestino, archivoCifrado)
  } catch (err) {
    await rm(tmpDestino, { force: true }).catch(() => { })
    throw err
  }

  const sha = await sha256Archivo(archivoCifrado)
  const archivoSha256 = `${archivoCifrado}.sha256`
  await writeFile(archivoSha256, `${sha.sha256}  ${path.basename(archivoCifrado)}\n`, 'utf8')

  console.log(
    JSON.stringify(
      {
        ok: true,
        carpetaOrigen: verificado.carpeta,
        archivoCifrado,
        archivoSha256,
        bytes: sha.bytes,
        sha256: sha.sha256,
        archivosIncluidos,
        algoritmo: 'AES-256-GCM + scrypt (N=32768, r=8, p=1)',
        notaCustodia: 'Paquete cifrado listo para extraer a USB, NAS, SFTP o bucket externo. Conserva BACKUP_EXPORT_PASSPHRASE, LLAVES_CIFRADO y LLAVE_HMAC en un gestor separado.',
      },
      null,
      2,
    ),
  )
}

async function importarRespaldoCifrado({ rutaArchivo, rutaClaveArchivo, sobrescribir = false }) {
  if (!rutaArchivo) {
    throw new Error('Especifica --archivo <ruta.ruizbackup.enc> para importar un respaldo portátil.')
  }
  const archivoResuelto = path.resolve(RAIZ, rutaArchivo)
  const passphrase = await leerFrasePasoExportacion(rutaClaveArchivo)

  const rutaSha = `${archivoResuelto}.sha256`
  if (existsSync(rutaSha)) {
    const linea = (await readFile(rutaSha, 'utf8')).trim()
    const match = /^([0-9a-f]{64})\b/i.exec(linea)
    if (!match) {
      throw new Error(`Archivo de suma de verificación inválido: ${rutaSha}`)
    }
    const esperado = Buffer.from(match[1].toLowerCase(), 'hex')
    const actual = Buffer.from((await sha256Archivo(archivoResuelto)).sha256, 'hex')
    if (esperado.length !== actual.length || !timingSafeEqual(esperado, actual)) {
      throw new Error('El hash SHA-256 del paquete cifrado no coincide con el archivo .sha256 adjunto.')
    }
  }

  const contenido = await readFile(archivoResuelto)
  const paquete = desempaquetarEntradasPortatil(contenido, passphrase)

  await mkdir(DIR_RESPALDOS, { recursive: true })
  const carpetaDestino = path.join(DIR_RESPALDOS, paquete.nombreCarpeta)
  if (existsSync(carpetaDestino) && !sobrescribir) {
    throw new Error(`Ya existe la carpeta destino ${carpetaDestino}. Usa --sobrescribir para reemplazarla.`)
  }

  const carpetaStaging = path.join(DIR_RESPALDOS, `.import-${process.pid}-${randomBytes(4).toString('hex')}`)
  const prefijoStaging = `${path.resolve(carpetaStaging)}${path.sep}`
  await mkdir(carpetaStaging, { recursive: true })

  try {
    for (const entrada of paquete.entradas) {
      const destino = path.resolve(carpetaStaging, ...entrada.ruta.split('/'))
      if (!destino.startsWith(prefijoStaging)) {
        throw new Error(`Intento de path traversal bloqueado al importar: ${entrada.ruta}`)
      }
      await mkdir(path.dirname(destino), { recursive: true })
      await writeFile(destino, entrada.datos)
    }

    const verificado = await verificarRespaldo(carpetaStaging, { silencioso: true })
    if (!verificado) {
      throw new Error('Falló la verificación criptográfica posterior a la importación.')
    }

    if (sobrescribir && existsSync(carpetaDestino)) {
      await rm(carpetaDestino, { recursive: true, force: true })
    }
    await rename(carpetaStaging, carpetaDestino)

    console.log(
      JSON.stringify(
        {
          ok: true,
          archivoOrigen: archivoResuelto,
          carpetaImportada: carpetaDestino,
          generadoAt: verificado.json.cuerpo.generadoAt,
          baseDatosBytes: verificado.dumpActual.bytes,
          tablasCriticasVerificadas: verificado.tablasCriticasVerificadas,
          archivosStorageVerificados: verificado.json.cuerpo.almacenamiento.archivos.length,
          siguientePaso: `pnpm backup:restore -- --dir ${path.relative(RAIZ, carpetaDestino)}`,
        },
        null,
        2,
      ),
    )
  } catch (err) {
    await rm(carpetaStaging, { recursive: true, force: true }).catch(() => { })
    throw err
  }
}

function leerValorArg(args, bandera) {
  const idx = args.indexOf(bandera)
  return idx >= 0 ? args[idx + 1] : undefined
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--')
  if (args.includes('--ayuda') || args.includes('-h')) {
    console.log([
      'Uso: node scripts/respaldo-sistema.mjs [modo] [opciones]',
      '',
      'Modos:',
      '  (por defecto) / respaldar    Genera respaldo lógico (pg_dump + .storage + manifiesto HMAC)',
      '    --verificar                Verifica el respaldo recién creado antes de terminar',
      '    --retener-dias <N>         Purga carpetas respaldo-* mayores a N días (conserva mínimo 3)',
      '  --verificar-solo             Verifica firma HMAC, hashes SHA-256 y pg_restore --list',
      '  --restaurar                  Restaura DB y .storage previa verificación completa',
      '  --exportar                   Empaqueta y cifra un respaldo verificado en .ruizbackup.enc (AES-256-GCM)',
      '    --dir <carpeta>            Carpeta respaldo-* específica (por defecto la más reciente)',
      '    --salida <archivo>         Ruta de salida del paquete cifrado (.ruizbackup.enc)',
      '    --clave-archivo <ruta>     Archivo con frase de paso (>= 16 chars; alternativa a BACKUP_EXPORT_PASSPHRASE)',
      '  --importar                   Descifra, desempaqueta y verifica un .ruizbackup.enc en .backups/',
      '    --archivo <ruta>           Ruta del archivo .ruizbackup.enc a importar',
      '    --clave-archivo <ruta>     Archivo con frase de paso (alternativa a BACKUP_EXPORT_PASSPHRASE)',
      '    --sobrescribir             Reemplaza la carpeta destino si ya existe en .backups/',
      '  --aplicar-retencion          Ejecuta solo la política de retención local (--retener-dias <N>)',
      '    --retener-exportados       Aplica también la retención a paquetes *.ruizbackup.enc (conserva mínimo 3)',
    ].join('\n'))
    return
  }

  const soloVerificar = args.includes('--verificar-solo')
  const restaurar = args.includes('--restaurar')
  const exportar = args.includes('--exportar')
  const importar = args.includes('--importar')
  const aplicarRetencion = args.includes('--aplicar-retencion')
  const modosActivos = [soloVerificar, restaurar, exportar, importar, aplicarRetencion].filter(Boolean).length
  if (modosActivos > 1) {
    throw new Error('Usa un solo modo a la vez (--verificar-solo, --restaurar, --exportar, --importar o --aplicar-retencion).')
  }

  const dirArg = leerValorArg(args, '--dir')
  const salidaArg = leerValorArg(args, '--salida')
  const archivoArg = leerValorArg(args, '--archivo')
  const claveArchivoArg = leerValorArg(args, '--clave-archivo')
  const retenerRaw = leerValorArg(args, '--retener-dias')
  const retenerDias = retenerRaw !== undefined ? Number.parseInt(retenerRaw, 10) : null

  if (restaurar) {
    await ejecutarRestauracion(dirArg)
  } else if (soloVerificar) {
    await verificarRespaldo(dirArg)
  } else if (exportar) {
    await exportarRespaldoCifrado({ dirEspecifico: dirArg, rutaSalida: salidaArg, rutaClaveArchivo: claveArchivoArg })
  } else if (importar) {
    await importarRespaldoCifrado({
      rutaArchivo: archivoArg,
      rutaClaveArchivo: claveArchivoArg,
      sobrescribir: args.includes('--sobrescribir'),
    })
  } else if (aplicarRetencion) {
    const dias = retenerDias ?? Number.parseInt(process.env.BACKUP_RETENCION_DIAS ?? '14', 10)
    const resultado = await aplicarRetencionRespaldos(dias, MINIMO_RESPALDOS_CONSERVADOS, Date.now(), {
      incluirExportados: args.includes('--retener-exportados'),
    })
    console.log(JSON.stringify({ ok: true, ...resultado }, null, 2))
  } else {
    await ejecutarRespaldo({
      verificar: args.includes('--verificar'),
      retenerDias,
    })
  }
}

const esEntradaCli =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (esEntradaCli) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
