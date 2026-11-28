'use client'
import { Boton } from '@ruiz/ui'
import { authCliente } from '@/lib/auth-cliente'

export function BotonSalir() {
  return (
    <Boton variante="secundario" tamano="chico" onClick={() => authCliente.signOut().finally(() => window.location.assign('/login'))}>
      Salir
    </Boton>
  )
}
