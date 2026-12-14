'use client'
import { Alerta, Boton, Campo, Entrada, MedidorPassword } from '@ruiz/ui'
import Link from 'next/link'
import { type FormEvent, useState } from 'react'
import { aceptarInvitacionAccion } from '@/acciones/portal'
import { authCliente, useHidratado } from '@/lib/auth-cliente'

export function FormularioInvitacion({
  token,
  avisoVersion,
  avisoHash,
  telefonoMascara,
}: {
  token: string
  avisoVersion: string
  avisoHash: string
  telefonoMascara: string | null
}) {
  const listo = useHidratado()
  const [password, setPassword] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setEnviando(true)
    const datos = new FormData(e.currentTarget)
    const clave = String(datos.get('password') ?? '')
    const res = await aceptarInvitacionAccion(datos)
    if (!res.ok) {
      setEnviando(false)
      setError(res.mensaje ?? 'No se pudo completar la activación.')
      return
    }
    if (res.email) {
      const { error: errLogin } = await authCliente.signIn.email({ email: res.email, password: clave })
      if (!errLogin) {
        window.location.assign('/mis-lotes')
        return
      }
    }
    window.location.assign('/login?invitado=1')
  }

  return (
    <form method="post" onSubmit={enviar} className="grid gap-4">
      {error ? <Alerta>{error}</Alerta> : null}
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="avisoVersion" value={avisoVersion} />
      <input type="hidden" name="avisoHash" value={avisoHash} />
      <Campo etiqueta="Contraseña (mínimo 12 caracteres)" htmlFor="inv_password">
        <div className="relative flex items-center">
          <Entrada
            id="inv_password"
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
      <Campo etiqueta="Confirmar contraseña" htmlFor="inv_confirmar">
        <Entrada id="inv_confirmar" name="confirmar" type={mostrar ? 'text' : 'password'} autoComplete="new-password" minLength={12} required />
      </Campo>
      <Campo
        etiqueta={
          telefonoMascara
            ? `Últimos 4 dígitos de tu teléfono registrado (${telefonoMascara})`
            : 'Últimos 4 dígitos de tu teléfono registrado (opcional)'
        }
        htmlFor="inv_tel4"
      >
        <Entrada
          id="inv_tel4"
          name="telefonoUltimos4"
          inputMode="numeric"
          maxLength={4}
          pattern="\d{4}"
          required={Boolean(telefonoMascara)}
          placeholder="Ej. 5678"
        />
      </Campo>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="aceptaAviso" value="si" required className="mt-1 size-4 accent-marca" />
        <span>
          He leído y acepto el{' '}
          <Link href="/aviso-de-privacidad" target="_blank" rel="noopener noreferrer" className="text-editorial underline underline-offset-4">
            Aviso de Privacidad Integral ({avisoVersion})
            <span className="sr-only"> (se abre en nueva pestaña)</span>
          </Link>{' '}
          para las finalidades primarias del contrato y cuenta.
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm text-tenue">
        <input type="checkbox" name="aceptaFinalidadesSecundarias" value="si" className="mt-1 size-4 accent-marca" />
        <span>Opcional: acepto recibir promociones e información sobre nuevos desarrollos de Ruiz Inmobiliaria.</span>
      </label>
      <Boton type="submit" disabled={!listo || enviando} cargando={enviando}>
        {enviando ? 'Activando…' : 'Activar mi cuenta'}
      </Boton>
    </form>
  )
}
