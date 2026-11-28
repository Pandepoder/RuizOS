'use client'
import { Alerta, Boton, Campo, Entrada, MedidorPassword } from '@ruiz/ui'
import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { authCliente, useHidratado } from '@/lib/auth-cliente'

export function FormularioRestablecer({ token }: { token: string }) {
  const router = useRouter()
  const listo = useHidratado()
  const [password, setPassword] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const datos = new FormData(e.currentTarget)
    const clave = String(datos.get('password') ?? '')
    const confirmar = String(datos.get('confirmar') ?? '')
    if (clave.length < 12) {
      setError('La contraseña debe tener al menos 12 caracteres.')
      return
    }
    if (clave !== confirmar) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setEnviando(true)
    const { error: err } = await authCliente.resetPassword({ newPassword: clave, token })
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
        <div className="relative flex items-center">
          <Entrada
            id="password"
            name="password"
            type={mostrar ? 'text' : 'password'}
            autoComplete="new-password"
            minLength={12}
            required
            className="pr-24"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            onClick={() => setMostrar((v) => !v)}
            aria-pressed={mostrar}
            className="absolute right-2 rounded-xs px-2 py-1 text-[11px] font-semibold tracking-wider text-editorial uppercase hover:bg-fondo"
          >
            {mostrar ? 'Ocultar' : 'Mostrar'}
          </button>
        </div>
      </Campo>
      <MedidorPassword password={password} minimo={12} />
      <Campo etiqueta="Confirmar contraseña" htmlFor="confirmar">
        <Entrada id="confirmar" name="confirmar" type={mostrar ? 'text' : 'password'} autoComplete="new-password" minLength={12} required />
      </Campo>
      <Boton type="submit" disabled={!listo || enviando} cargando={enviando}>
        {enviando ? 'Guardando…' : 'Guardar contraseña'}
      </Boton>
    </form>
  )
}
