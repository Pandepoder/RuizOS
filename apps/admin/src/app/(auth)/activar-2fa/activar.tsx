'use client'
import { Alerta, Boton, Campo, Entrada } from '@ruiz/ui'
import QRCode from 'qrcode'
import { type FormEvent, useState } from 'react'
import { authCliente, mensajeDeError, useHidratado } from '@/lib/auth-cliente'

interface Alta {
  qr: string
  secreto: string
  codigosRespaldo: string[]
}

export function ActivarDosFactores() {
  const [alta, setAlta] = useState<Alta | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const listo = useHidratado()

  async function pedirSecreto(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    const r = await authCliente.twoFactor.enable({ password: String(new FormData(e.currentTarget).get('password')) })
    setEnviando(false)
    if (r.error) return setError(mensajeDeError(r.error, 'Contraseña incorrecta.'))
    if (r.data.method !== 'totp') return setError('No se pudo iniciar la activación. Intenta de nuevo.')
    setAlta({
      qr: await QRCode.toDataURL(r.data.totpURI, { margin: 1, width: 220 }),
      secreto: new URL(r.data.totpURI).searchParams.get('secret') ?? '',
      codigosRespaldo: r.data.backupCodes,
    })
  }

  async function confirmar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setEnviando(true)
    setError(null)
    const r = await authCliente.twoFactor.verifyTotp({ code: String(new FormData(e.currentTarget).get('codigo')).trim() })
    if (r.error) {
      setEnviando(false)
      return setError(mensajeDeError(r.error, 'Código incorrecto. Revisa la hora de tu teléfono e intenta con el siguiente código.'))
    }
    window.location.assign('/')
  }

  if (!alta) {
    return (
      <form method="post" onSubmit={pedirSecreto} className="grid gap-4">
        {error ? <Alerta>{error}</Alerta> : null}
        <Campo etiqueta="Confirma tu contraseña" htmlFor="password">
          <Entrada id="password" name="password" type="password" autoComplete="current-password" required />
        </Campo>
        <Boton type="submit" disabled={!listo || enviando}>
          Continuar
        </Boton>
        <Boton variante="texto" tamano="chico" onClick={() => authCliente.signOut().then(() => window.location.assign('/login'))}>
          Salir
        </Boton>
      </form>
    )
  }

  return (
    <form method="post" onSubmit={confirmar} className="grid gap-4">
      {error ? <Alerta>{error}</Alerta> : null}
      <ol className="grid list-decimal gap-4 pl-5 text-sm">
        <li>
          Escanea este código con tu aplicación de autenticación.
          {/* El QR se genera en el navegador: el secreto no viaja a ningún tercero. */}
          <img src={alta.qr} alt="Código QR para la aplicación de autenticación" width={220} height={220} className="mt-2 rounded-control border border-borde" />
          <p className="mt-2 text-xs text-tenue">
            ¿No puedes escanear? Captura esta clave: <code data-testid="secreto-totp" className="font-mono break-all text-texto">{alta.secreto}</code>
          </p>
        </li>
        <li>
          Guarda estos códigos de respaldo en un lugar seguro. Cada uno sirve una vez si pierdes tu teléfono.
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono text-xs">
            {alta.codigosRespaldo.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </li>
        <li>Escribe el código de 6 dígitos que muestra la aplicación.</li>
      </ol>
      <Campo etiqueta="Código" htmlFor="codigo">
        <Entrada id="codigo" name="codigo" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
      </Campo>
      <Boton type="submit" disabled={!listo || enviando}>
        {enviando ? 'Verificando…' : 'Activar'}
      </Boton>
    </form>
  )
}
