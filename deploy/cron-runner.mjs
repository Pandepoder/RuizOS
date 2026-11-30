/* global AbortSignal, clearInterval, console, fetch, process, setInterval */

/**
 * @module deploy/cron-runner
 * Planificador interno autónomo para despliegue 100 % autoalojado (Opción A):
 * invoca las 9 rutas `/api/cron/*` contra el contenedor `admin` sin depender de terceros
 * y, cuando `BACKUP_AUTO_ENABLED=true`, ejecuta el respaldo lógico diario verificado con retención.
 */

import { execFile } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const CLAVE_ESTADO_RESPALDO = 'respaldo_diario'

export const CRONS_PROGRAMADOS = [
  { nombre: 'vencer_apartados', ruta: '/api/cron/vencer-apartados', cadaMinutos: 15 },
  { nombre: 'reprocesar_eventos', ruta: '/api/cron/reprocesar-eventos', cadaMinutos: 15 },
  { nombre: 'actualizar_cobros_vencidos', ruta: '/api/cron/actualizar-cobros-vencidos', cadaMinutos: 60 },
  { nombre: 'preparar_cobros', ruta: '/api/cron/preparar-cobros', horaUtc: 12, minutoUtc: 0 },
  { nombre: 'sincronizar_convenios', ruta: '/api/cron/sincronizar-convenios', horaUtc: 12, minutoUtc: 5 },
  { nombre: 'expirar_enganches', ruta: '/api/cron/expirar-enganches', horaUtc: 12, minutoUtc: 10 },
  { nombre: 'conciliar_quentli', ruta: '/api/cron/conciliar-quentli', horaUtc: 12, minutoUtc: 15 },
  { nombre: 'retencion_datos', ruta: '/api/cron/retencion-datos', horaUtc: 12, minutoUtc: 20 },
  { nombre: 'mantenimiento', ruta: '/api/cron/mantenimiento', horaUtc: 12, minutoUtc: 30 },
]

/**
 * Determina qué tareas programadas deben ejecutarse en el instante `ahora`
 * dado el mapa de últimas ejecuciones (`nombre -> Date | number`).
 */
export function evaluarCronsPendientes(ahora, ultimoEjecutado = new Map()) {
  const pendientes = []
  const tsAhora = ahora.getTime()
  const claveDiaUtc = ahora.toISOString().slice(0, 10)
  const minutoDelDiaUtc = ahora.getUTCHours() * 60 + ahora.getUTCMinutes()

  for (const job of CRONS_PROGRAMADOS) {
    const prevRaw = ultimoEjecutado instanceof Map ? ultimoEjecutado.get(job.nombre) : ultimoEjecutado?.[job.nombre]
    const prevMs = prevRaw instanceof Date ? prevRaw.getTime() : typeof prevRaw === 'number' ? prevRaw : null

    if (typeof job.cadaMinutos === 'number') {
      if (prevMs === null || tsAhora - prevMs >= job.cadaMinutos * 60_000) {
        pendientes.push(job)
      }
      continue
    }

    const objetivoMin = job.horaUtc * 60 + job.minutoUtc
    if (minutoDelDiaUtc >= objetivoMin) {
      const prevDia = prevMs !== null ? new Date(prevMs).toISOString().slice(0, 10) : null
      if (prevDia !== claveDiaUtc) {
        pendientes.push(job)
      }
    }
  }
  return pendientes
}

/**
 * Determina si corresponde ejecutar el respaldo lógico diario en UTC (por defecto 09:00 UTC ≈ 03:00 CDMX)
 * evitando repetir más de una corrida por día UTC.
 */
export function debeEjecutarRespaldoDiario(ahora, ultimoMs = null, horaUtc = 9, minutoUtc = 0) {
  const minutoDelDiaUtc = ahora.getUTCHours() * 60 + ahora.getUTCMinutes()
  const objetivoMin = horaUtc * 60 + minutoUtc
  if (minutoDelDiaUtc < objetivoMin) return false
  if (ultimoMs === null || ultimoMs === undefined) return true
  const prevMs = ultimoMs instanceof Date ? ultimoMs.getTime() : typeof ultimoMs === 'number' ? ultimoMs : null
  if (prevMs === null || !Number.isFinite(prevMs)) return true
  const diaActual = ahora.toISOString().slice(0, 10)
  const diaPrevio = new Date(prevMs).toISOString().slice(0, 10)
  return diaPrevio !== diaActual
}

function leerHoraBackupUtc() {
  const parsed = Number.parseInt(process.env.BACKUP_HORA_UTC ?? '9', 10)
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 23 ? parsed : 9
}

function leerRetencionDias() {
  const parsed = Number.parseInt(process.env.BACKUP_RETENCION_DIAS ?? '14', 10)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 14
}

function cargarEstadoCron(rutaEstado) {
  const mapa = new Map()
  if (rutaEstado && existsSync(rutaEstado)) {
    try {
      const crudo = JSON.parse(readFileSync(rutaEstado, 'utf8'))
      if (crudo && typeof crudo === 'object') {
        for (const [k, v] of Object.entries(crudo)) {
          if (typeof v === 'number' && Number.isFinite(v)) mapa.set(k, v)
        }
        return mapa
      }
    } catch {
      // Si el archivo de estado está corrupto, reconstruir estado inicial seguro.
    }
  }
  // En arranque limpio tras reiniciar contenedor después de la ventana UTC diaria,
  // evitar disparar en ráfaga las tareas diarias ya vencidas salvo CRON_RUN_MISSED_ON_START=true.
  if (process.env.CRON_RUN_MISSED_ON_START !== 'true') {
    const ahora = new Date()
    const minutoActual = ahora.getUTCHours() * 60 + ahora.getUTCMinutes()
    const msAhora = ahora.getTime()
    for (const job of CRONS_PROGRAMADOS) {
      if (typeof job.horaUtc === 'number' && minutoActual >= job.horaUtc * 60 + job.minutoUtc + 15) {
        mapa.set(job.nombre, msAhora)
      }
    }
    if (process.env.BACKUP_AUTO_ENABLED === 'true') {
      const horaBackup = leerHoraBackupUtc()
      if (minutoActual >= horaBackup * 60 + 15) {
        mapa.set(CLAVE_ESTADO_RESPALDO, msAhora)
      }
    }
  }
  return mapa
}

function guardarEstadoCron(rutaEstado, ultimoEjecutado) {
  if (!rutaEstado) return
  try {
    writeFileSync(rutaEstado, `${JSON.stringify(Object.fromEntries(ultimoEjecutado.entries()), null, 2)}\n`, 'utf8')
  } catch {
    // No abortar el ciclo si el volumen de backups aún no es escribible.
  }
}

let cicloEnEjecucion = false

/**
 * P5: el `fetch` se cortó por tiempo, pero el servidor ya recibió la petición y la tarea sigue corriendo
 * allá (su resultado queda en `job_runs`). No es un fallo de conexión.
 */
export function esTiempoAgotado(error) {
  return typeof error === 'object' && error !== null && 'name' in error && (error.name === 'TimeoutError' || error.name === 'AbortError')
}

async function ejecutarCiclo(baseUrl, cronSecret, ultimoEjecutado, rutaEstado = null) {
  if (cicloEnEjecucion) return
  cicloEnEjecucion = true
  try {
    const ahora = new Date()
    const pendientes = evaluarCronsPendientes(ahora, ultimoEjecutado)
    for (const job of pendientes) {
      try {
        const res = await fetch(`${baseUrl}${job.ruta}`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${cronSecret}` },
          signal: AbortSignal.timeout(60_000),
        })
        const texto = await res.text().catch(() => '')
        if (res.status === 409) {
          // F-15: la corrida anterior de este job sigue en el servidor; se reintenta en el siguiente ciclo.
          console.info(`[cron-runner] ${job.nombre} sigue en ejecución (HTTP 409); se reintenta en el siguiente ciclo`)
        } else if (!res.ok) {
          console.error(`[cron-runner] ${job.nombre} respondió HTTP ${res.status}: ${texto.slice(0, 200)}`)
        } else {
          ultimoEjecutado.set(job.nombre, Date.now())
          guardarEstadoCron(rutaEstado, ultimoEjecutado)
          console.info(`[cron-runner] ${job.nombre} OK (${res.status})`)
        }
      } catch (e) {
        if (esTiempoAgotado(e)) {
          // P5: la tarea pasó de 60 s y sigue en el servidor. Se da por iniciada para no volver a lanzarla
          // completa en cuanto termine; la siguiente corrida es la de su horario normal.
          ultimoEjecutado.set(job.nombre, Date.now())
          guardarEstadoCron(rutaEstado, ultimoEjecutado)
          console.info(`[cron-runner] ${job.nombre} sigue en el servidor después de 60 s; su resultado queda en job_runs`)
        } else {
          console.error(`[cron-runner] Error ejecutando ${job.nombre}:`, e instanceof Error ? e.message : e)
        }
      }
    }

    if (process.env.BACKUP_AUTO_ENABLED === 'true') {
      const horaBackup = leerHoraBackupUtc()
      const ultimoBackup = ultimoEjecutado.get(CLAVE_ESTADO_RESPALDO) ?? null
      if (debeEjecutarRespaldoDiario(new Date(), ultimoBackup, horaBackup, 0)) {
        const retencionDias = leerRetencionDias()
        const scriptRespaldo = path.resolve(process.cwd(), 'scripts', 'respaldo-sistema.mjs')
        try {
          await execFileAsync(
            process.execPath,
            [scriptRespaldo, '--verificar', '--retener-dias', String(retencionDias)],
            {
              cwd: process.cwd(),
              env: process.env,
              timeout: 10 * 60_000,
              maxBuffer: 16 * 1024 * 1024,
            },
          )

          const claveArchivo = (process.env.BACKUP_EXPORT_PASSPHRASE_FILE ?? '').trim()
          const tieneClaveExport =
            claveArchivo.length > 0 || (process.env.BACKUP_EXPORT_PASSPHRASE ?? '').trim().length >= 16
          if (process.env.BACKUP_AUTO_EXPORT === 'true' && tieneClaveExport) {
            const argsExport = [scriptRespaldo, '--exportar', ...(claveArchivo ? ['--clave-archivo', claveArchivo] : [])]
            await execFileAsync(process.execPath, argsExport, {
              cwd: process.cwd(),
              env: process.env,
              timeout: 10 * 60_000,
              maxBuffer: 16 * 1024 * 1024,
            })
            await execFileAsync(
              process.execPath,
              [scriptRespaldo, '--aplicar-retencion', '--retener-dias', String(retencionDias), '--retener-exportados'],
              {
                cwd: process.cwd(),
                env: process.env,
                timeout: 2 * 60_000,
                maxBuffer: 4 * 1024 * 1024,
              },
            )
            console.info(`[cron-runner] ${CLAVE_ESTADO_RESPALDO} exportación cifrada portátil OK`)
          }

          ultimoEjecutado.set(CLAVE_ESTADO_RESPALDO, Date.now())
          guardarEstadoCron(rutaEstado, ultimoEjecutado)
          console.info(`[cron-runner] ${CLAVE_ESTADO_RESPALDO} OK (retención ${retencionDias} días)`)
        } catch (e) {
          console.error(`[cron-runner] Error ejecutando ${CLAVE_ESTADO_RESPALDO}:`, e instanceof Error ? e.message : e)
        }
      }
    }
  } finally {
    cicloEnEjecucion = false
  }
}

async function main() {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret || cronSecret.length < 32) {
    throw new Error('Falta CRON_SECRET válido (mínimo 32 caracteres) para el planificador cron.')
  }
  const baseUrl = (process.env.ADMIN_INTERNAL_URL ?? 'http://admin:3000').replace(/\/+$/, '')
  const intervaloSeg = Math.max(15, Number(process.env.CRON_POLL_SECONDS ?? '60') || 60)
  const dirBackups = process.env.BACKUP_DIR ? path.resolve(process.cwd(), process.env.BACKUP_DIR) : null
  const rutaEstado = dirBackups && existsSync(dirBackups) ? path.join(dirBackups, '.cron-estado.json') : null
  const ultimoEjecutado = cargarEstadoCron(rutaEstado)

  console.info(`[cron-runner] Iniciado cada ${intervaloSeg}s hacia ${baseUrl} (${CRONS_PROGRAMADOS.length} tareas).`)
  await ejecutarCiclo(baseUrl, cronSecret, ultimoEjecutado, rutaEstado)
  const timer = setInterval(() => {
    void ejecutarCiclo(baseUrl, cronSecret, ultimoEjecutado, rutaEstado)
  }, intervaloSeg * 1000)

  const detener = (senal) => {
    clearInterval(timer)
    console.info(`[cron-runner] Señal ${senal} recibida, cerrando limpiamente.`)
    process.exit(0)
  }
  process.on('SIGTERM', () => detener('SIGTERM'))
  process.on('SIGINT', () => detener('SIGINT'))
}

const esEntradaCli =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (esEntradaCli) {
  main().catch((err) => {
    console.error('[cron-runner] Error fatal:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
