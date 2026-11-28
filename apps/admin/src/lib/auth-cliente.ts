'use client'
import { twoFactorClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
import { useSyncExternalStore } from 'react'

/** Cliente del navegador: habla solo con /api/auth/* de este mismo origen (ahí aplica el límite de peticiones). */
export const authCliente = createAuthClient({ plugins: [twoFactorClient()] })

/** Mensajes genéricos: no revelan si el correo existe ni el detalle del fallo (M-05). */
export function mensajeDeError(error: { status?: number } | null | undefined, porDefecto: string): string {
  if (error?.status === 429) return 'Demasiados intentos. Espera un minuto y vuelve a intentar.'
  return porDefecto
}

/**
 * `true` cuando React ya tomó el control del formulario. Antes de eso los botones de envío
 * quedan deshabilitados: un envío nativo mandaría las credenciales sin pasar por nuestro código.
 */
export function useHidratado(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
}
