'use client'
import { authCliente } from '@/lib/auth-cliente'

export function BotonSalir() {
  return (
    <button
      type="button"
      onClick={() => authCliente.signOut().finally(() => window.location.assign('/login'))}
      className="boton-animado liquid-glass-oscuro inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-xl text-xs font-semibold tracking-wide text-sobre-marca/90 hover:text-acento"
    >
      Salir
    </button>
  )
}
