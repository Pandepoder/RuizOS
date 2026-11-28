/**
 * @module admin/servidor/paginas
 * Helper `oNoEncontrado` para Server Components de detalle que unifica 403/negocio/Zod
 * en 404 para prevenir enumeración de recursos por ID.
 */

import 'server-only'
import { ErrorDePermiso } from '@ruiz/auth'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { notFound } from 'next/navigation'

/**
 * Para lecturas en páginas: "no existe" y "no tienes permiso" se ven igual (404),
 * así una URL adivinada no confirma que el registro existe.
 */
export async function oNoEncontrado<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ErrorDePermiso || e instanceof ErrorDeNegocio || (e instanceof Error && e.name === 'ZodError')) notFound()
    throw e
  }
}
