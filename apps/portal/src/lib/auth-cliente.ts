'use client'
import { twoFactorClient } from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
import { useSyncExternalStore } from 'react'

export const authCliente = createAuthClient({ plugins: [twoFactorClient()] })

export function mensajeDeError(error: { status?: number } | null | undefined, porDefecto: string): string {
  if (error?.status === 429) return 'Demasiados intentos. Espera un minuto e intenta de nuevo.'
  return porDefecto
}

export function useHidratado(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
}
