'use client'
import { Alerta, Boton, Campo, Entrada } from '@ruiz/ui'
import Link from 'next/link'
import { type FormEvent, useState } from 'react'
import { authCliente, mensajeDeError, useHidratado } from '@/lib/auth-cliente'

export interface CredencialesDemoStaff {
  email: string
  password: string
}

/**
 * Formulario de inicio de sesión administrativo.
 * La ayuda de credenciales demo solo existe cuando el Server Component la inyecta fuera de producción.
 */
export function FormularioLogin({ demo }: { demo?: CredencialesDemoStaff }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mostrarPassword, setMostrarPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const listo = useHidratado()

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    setEnviando(true)
    setError(null)
    const r = await authCliente.signIn.email({
      email: String(datos.get('email') ?? '').trim(),
      password: String(datos.get('password') ?? ''),
    })
    if (r.error) {
      setError(mensajeDeError(r.error, 'Correo o contraseña incorrectos.'))
      setEnviando(false)
      return
    }
    // Navegación completa: el servidor decide a dónde va cada quien.
    const pideCodigo = 'twoFactorRedirect' in r.data && r.data.twoFactorRedirect === true
    window.location.assign(pideCodigo ? '/login/2fa' : '/')
  }

  function llenarDemo() {
    if (!demo) return
    setError(null)
    setEmail(demo.email)
    setPassword(demo.password)
  }

  return (
    <div className="grid gap-5">
      <form method="post" onSubmit={enviar} className="grid gap-4">
        {error ? <Alerta>{error}</Alerta> : null}
        <Campo etiqueta="Correo" htmlFor="email">
          <Entrada
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            placeholder="admin@ruiz.test"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Contraseña" htmlFor="password">
          <div className="relative flex items-center">
            <Entrada
              id="password"
              name="password"
              type={mostrarPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              placeholder="Contraseña institucional"
              className="pr-24"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              onClick={() => setMostrarPassword((v) => !v)}
              aria-pressed={mostrarPassword}
              className="absolute right-2 rounded-xs px-2 py-1 text-[11px] font-semibold tracking-wider text-editorial uppercase hover:bg-fondo"
            >
              {mostrarPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </Campo>
        <Boton type="submit" disabled={!listo || enviando} cargando={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </Boton>
        <p className="text-center text-sm">
          <Link href="/recuperar-password" className="font-medium text-editorial underline-offset-4 hover:underline">
            ¿Olvidaste tu contraseña?
          </Link>
        </p>
      </form>

      {demo ? (
        <div className="border border-borde bg-fondo/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">Acceso rápido de demostración (Staff)</p>
              <p className="mt-1 text-xs text-tenue">
                Usuario: <code className="font-mono text-texto">{demo.email}</code> · Clave:{' '}
                <code className="font-mono text-texto">{demo.password}</code>
              </p>
            </div>
            <Boton type="button" variante="secundario" tamano="chico" disabled={!listo || enviando} onClick={llenarDemo}>
              Autocompletar admin demo
            </Boton>
          </div>
        </div>
      ) : null}
    </div>
  )
}
