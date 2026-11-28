'use client'
import { Alerta, Boton, Campo, Entrada, MedidorPassword } from '@ruiz/ui'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { authCliente, useHidratado } from '@/lib/auth-cliente'

export function FormularioRestablecer({ token }: { token: string }) {
  const router = useRouter()
  const listo = useHidratado()
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [passwordActual, setPasswordActual] = useState('')

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const datos = new FormData(e.currentTarget)
    const password = String(datos.get('password') ?? '')
    const confirmar = String(datos.get('confirmar') ?? '')
    if (password.length < 12) {
      setError('La contraseña debe tener al menos 12 caracteres.')
      return
    }
    if (password !== confirmar) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setEnviando(true)
    const { error: err } = await authCliente.resetPassword({ newPassword: password, token })
    setEnviando(false)
    if (err) {
      setError('El enlace no es válido o expiró. Solicita uno nuevo.')
      return
    }
    router.push('/login')
    router.refresh()
  }

  return (
    <form method="post" onSubmit={enviar} className="grid gap-4">
      {error ? <Alerta>{error}</Alerta> : null}
      <Campo etiqueta="Nueva contraseña" htmlFor="password">
        <Entrada
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          value={passwordActual}
          onChange={(e) => setPasswordActual(e.target.value)}
        />
      </Campo>
      <MedidorPassword password={passwordActual} />
      <Campo etiqueta="Confirmar contraseña" htmlFor="confirmar">
        <Entrada id="confirmar" name="confirmar" type="password" autoComplete="new-password" minLength={12} required />
      </Campo>
      <Boton type="submit" disabled={!listo} cargando={enviando}>
        {enviando ? 'Guardando…' : 'Guardar contraseña'}
      </Boton>
    </form>
  )
}
