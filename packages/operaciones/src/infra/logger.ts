/**
 * @module @ruiz/operaciones/infra/logger
 * Logger estructurado Pino (`logger`, `servicio: 'ruiz-v2'`) para eventos operativos e incidentes
 * de seguridad, con censura automática (`[REDACTADO]`) sobre secretos y datos personales (PII).
 */

import 'server-only'
import pino from 'pino'
import { crearFolioError, serializarErrorParaLog } from './errores'

export const CAMPOS_REDACTADOS_LOG = [
  'password',
  'passwordInicial',
  'currentPassword',
  'newPassword',
  'token',
  'secreto',
  'curp',
  'rfc',
  'claveElector',
  'email',
  'telefono',
  'authorization',
  'cookie',
] as const

const RUTAS_REDACTADAS = [
  ...CAMPOS_REDACTADOS_LOG.flatMap((campo) => [campo, `*.${campo}`, `*.*.${campo}`]),
  'headers.authorization',
  'headers.cookie',
  'req.headers.authorization',
  'req.headers.cookie',
]

/** Construye la configuración Pino con redacción multinivel de PII y secretos. */
export function crearOpcionesLogger(
  nivel = process.env.NODE_ENV === 'test' ? 'silent' : (process.env.LOG_LEVEL ?? '').trim() || 'info',
): pino.LoggerOptions {
  return {
    level: nivel,
    redact: {
      paths: RUTAS_REDACTADAS,
      censor: '[REDACTADO]',
    },
    base: { servicio: 'ruiz-v2' },
    // F-13: la redacción por nombre de campo no revisa el texto de un error. Un error de base de datos
    // trae los parámetros de la consulta en su mensaje, así que `err` y `error` siempre se limpian.
    serializers: { err: serializarErrorParaLog, error: serializarErrorParaLog },
  }
}

/**
 * Logger estructurado con limpieza de datos personales (privacidad-datos-ruiz regla 8).
 * Nunca se registran CURP, RFC, clave de elector, correos, teléfonos, contraseñas ni tokens.
 */
export const logger = pino(crearOpcionesLogger())

/**
 * Registra un error inesperado con un folio y lo devuelve, para mostrárselo al usuario: con ese
 * folio, en su ticket, se encuentra el error exacto en el log.
 */
export function registrarErrorInesperado(e: unknown, contexto: { app: string; origen: string } & Record<string, unknown>, mensaje = 'Error inesperado'): string {
  const folio = crearFolioError()
  logger.error({ ...contexto, folio, err: e }, mensaje)
  return folio
}
