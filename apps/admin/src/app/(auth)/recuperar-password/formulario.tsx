'use client'
import { Alerta, Boton, Campo, Entrada } from '@ruiz/ui'
import { type FormEvent, useState } from 'react'
import { authCliente, useHidratado } from '@/lib/auth-cliente'

export function FormularioRecuperar() {
  const listo = useHidratado()
  const [enviado, setEnviado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    const email = String(new FormData(e.currentTarget).get('email') ?? '')
    const { error: err } = await authCliente.requestPasswordReset({
      email,
      redirectTo: '/restablecer-password',
    })
    setEnviando(false)
    if (err && err.status === 429) {
      setError('Demasiados intentos. Espera un minuto e intenta de nuevo.')
      return
    }
    // M-05: siempre responde igual sin revelar si el correo existe.
    setEnviado(true)
  }

  if (enviado) {
    return (
      <Alerta tono="exito">
        Si el correo está registrado y activo, enviamos un enlace para restablecer tu contraseña.
      </Alerta>
    )
  }

  return (
    <form method="post" onSubmit={enviar} className="grid gap-4">
      {error ? <Alerta>{error}</Alerta> : null}
      <Campo etiqueta="Correo" htmlFor="email">
        <Entrada id="email" name="email" type="email" autoComplete="email" required />
      </Campo>
      <Boton type="submit" disabled={!listo || enviando}>
        {enviando ? 'Enviando…' : 'Enviar enlace'}
      </Boton>
    </form>
  )
}
