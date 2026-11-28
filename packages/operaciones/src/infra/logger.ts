/**
 * @module @ruiz/operaciones/infra/logger
 * Logger estructurado Pino (`logger`, `servicio: 'ruiz-v2'`) para eventos operativos e incidentes
 * de seguridad, con censura automática (`[REDACTADO]`) sobre secretos y datos personales (PII).
 */

import 'server-only'
import pino from 'pino'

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
  }
}

/**
 * Logger estructurado con limpieza de datos personales (privacidad-datos-ruiz regla 8).
 * Nunca se registran CURP, RFC, clave de elector, correos, teléfonos, contraseñas ni tokens.
 */
export const logger = pino(crearOpcionesLogger())
