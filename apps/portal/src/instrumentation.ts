/**
 * @module portal/instrumentation
 * Valida fail-fast las variables de entorno críticas al arrancar el servidor Next.js en producción.
 */
import { env } from '@ruiz/config/env'

export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    process.env.NODE_ENV === 'production'
  ) {
    env()
  }
}
