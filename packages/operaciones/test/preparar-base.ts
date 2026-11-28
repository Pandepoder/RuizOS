import { prepararBaseDePrueba } from '@ruiz/db/pruebas'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext {
    urlBase: string
  }
}

/** Una base real, migrada desde cero, para toda la corrida. */
export default async function preparar(proyecto: TestProject) {
  try {
    const { url, detener } = await prepararBaseDePrueba()
    proyecto.provide('urlBase', url)
    return detener
  } catch (error) {
    if (process.env.CI) throw error
    console.warn('[pruebas @ruiz/operaciones] PostgreSQL/Docker no disponible; se omiten pruebas de integración con BD.')
    proyecto.provide('urlBase', '')
    return async () => {}
  }
}
