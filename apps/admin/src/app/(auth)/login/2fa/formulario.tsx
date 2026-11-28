'use client'
import { Alerta, Boton, Campo, Entrada } from '@ruiz/ui'
import { type FormEvent, useState } from 'react'
import { authCliente, mensajeDeError, useHidratado } from '@/lib/auth-cliente'

export function FormularioCodigo() {
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const listo = useHidratado()
  const [conRespaldo, setConRespaldo] = useState(false)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const code = String(new FormData(e.currentTarget).get('codigo')).trim()
    setEnviando(true)
    setError(null)
    const r = conRespaldo ? await authCliente.twoFactor.verifyBackupCode({ code }) : await authCliente.twoFactor.verifyTotp({ code })
    if (r.error) {
      setError(mensajeDeError(r.error, 'Código incorrecto o vencido.'))
      setEnviando(false)
      return
    }
    window.location.assign('/')
  }

  return (
    <form method="post" onSubmit={enviar} className="grid gap-4">
      {error ? <Alerta>{error}</Alerta> : null}
      {conRespaldo ? (
        <Campo etiqueta="Código de respaldo" htmlFor="codigo" ayuda="Cada código de respaldo sirve una sola vez.">
          <Entrada id="codigo" name="codigo" autoComplete="off" required />
        </Campo>
      ) : (
        <Campo etiqueta="Código" htmlFor="codigo">
          <Entrada id="codigo" name="codigo" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
        </Campo>
      )}
      <Boton type="submit" disabled={!listo || enviando}>
        {enviando ? 'Verificando…' : 'Verificar'}
      </Boton>
      <Boton variante="texto" tamano="chico" onClick={() => setConRespaldo((v) => !v)}>
        {conRespaldo ? 'Usar la aplicación de autenticación' : 'No tengo mi teléfono: usar un código de respaldo'}
      </Boton>
    </form>
  )
}
