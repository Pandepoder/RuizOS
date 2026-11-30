/**
 * @module portal/instrumentation
 * Valida fail-fast las variables de entorno críticas al arrancar el servidor Next.js en producción,
 * limpia la salida de errores de Next.js y registra los errores de página con su folio (F-13).
 */
import { env } from '@ruiz/config/env'
import type { Instrumentation } from 'next'

export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NEXT_PHASE !== 'phase-production-build' &&
    process.env.NODE_ENV === 'production'
  ) {
    env()
    // F-13: Next.js imprime los errores de página con el mensaje crudo (parámetros SQL incluidos).
    const { protegerConsolaDeErrores } = await import('@ruiz/operaciones')
    protegerConsolaDeErrores()
  }
}

/**
 * F-13 y folio de error: un error al atender una página o una ruta queda en el log con su `digest`,
 * el mismo folio que ve el usuario en la pantalla de error. Se registra la ruta como patrón
 * (`/desarrollos/[id]`), nunca la URL real, que puede traer datos capturados.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, peticion, contexto) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { crearFolioError, logger } = await import('@ruiz/operaciones')
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? (error as { digest?: unknown }).digest : undefined
  const folio = typeof digest === 'string' && digest.length > 0 ? digest : crearFolioError()
  logger.error(
    { app: 'portal', origen: 'pagina', folio, ruta: contexto.routePath, tipoRuta: contexto.routeType, metodo: peticion.method, err: error },
    'Error al atender la página',
  )
}
