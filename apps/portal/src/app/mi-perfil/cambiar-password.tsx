'use client'
import { Alerta, Boton, BotonCopiar, Campo, Entrada, MedidorPassword } from '@ruiz/ui'
import { type FormEvent, useState } from 'react'
import { authCliente, mensajeDeError, useHidratado } from '@/lib/auth-cliente'

export function FormularioCambiarPasswordPortal() {
  const listo = useHidratado()
  const sesion = authCliente.useSession()
  const twoFactorActivo = (sesion.data?.user as { twoFactorEnabled?: boolean | null } | undefined)?.twoFactorEnabled === true

  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [revocarOtros, setRevocarOtros] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const [pw2fa, setPw2fa] = useState('')
  const [secretoTotp, setSecretoTotp] = useState<string | null>(null)
  const [totpUri, setTotpUri] = useState<string | null>(null)
  const [codigosRespaldo, setCodigosRespaldo] = useState<string[] | null>(null)
  const [codigoVerificar, setCodigoVerificar] = useState('')
  const [pwDesactivar, setPwDesactivar] = useState('')
  const [procesando2fa, setProcesando2fa] = useState(false)
  const [msg2fa, setMsg2fa] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMensaje(null)
    if (nueva.length < 12) {
      setMensaje({ tipo: 'error', texto: 'La nueva clave debe tener al menos 12 caracteres.' })
      return
    }
    if (nueva !== confirmar) {
      setMensaje({ tipo: 'error', texto: 'La confirmación no coincide con la nueva clave.' })
      return
    }
    setEnviando(true)
    const { error } = await authCliente.changePassword({
      currentPassword: actual,
      newPassword: nueva,
      revokeOtherSessions: revocarOtros,
    })
    setEnviando(false)
    if (error) {
      setMensaje({ tipo: 'error', texto: mensajeDeError(error, 'Verifica tu clave actual e intenta de nuevo.') })
      return
    }
    setActual('')
    setNueva('')
    setConfirmar('')
    setMensaje({ tipo: 'ok', texto: 'Contraseña actualizada correctamente.' })
  }

  async function iniciarActivacion2fa(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsg2fa(null)
    setProcesando2fa(true)
    const r = await authCliente.twoFactor.enable({ password: pw2fa })
    setProcesando2fa(false)
    if (r.error) {
      setMsg2fa({ tipo: 'error', texto: mensajeDeError(r.error, 'Contraseña incorrecta.') })
      return
    }
    if (r.data.method !== 'totp') {
      setMsg2fa({ tipo: 'error', texto: 'No se pudo iniciar la configuración TOTP.' })
      return
    }
    setPw2fa('')
    setTotpUri(r.data.totpURI)
    setSecretoTotp(new URL(r.data.totpURI).searchParams.get('secret') ?? null)
    setCodigosRespaldo(r.data.backupCodes ?? [])
  }

  async function confirmar2fa(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsg2fa(null)
    setProcesando2fa(true)
    const r = await authCliente.twoFactor.verifyTotp({ code: codigoVerificar.trim() })
    setProcesando2fa(false)
    if (r.error) {
      setMsg2fa({ tipo: 'error', texto: mensajeDeError(r.error, 'Código TOTP incorrecto.') })
      return
    }
    setSecretoTotp(null)
    setTotpUri(null)
    setCodigoVerificar('')
    setMsg2fa({ tipo: 'ok', texto: 'Doble factor activado correctamente en tu cuenta del portal.' })
    await sesion.refetch()
  }

  async function desactivar2fa(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsg2fa(null)
    setProcesando2fa(true)
    const r = await authCliente.twoFactor.disable({ password: pwDesactivar })
    setProcesando2fa(false)
    if (r.error) {
      setMsg2fa({ tipo: 'error', texto: mensajeDeError(r.error, 'Contraseña incorrecta.') })
      return
    }
    setPwDesactivar('')
    setCodigosRespaldo(null)
    setMsg2fa({ tipo: 'ok', texto: 'Doble factor desactivado.' })
    await sesion.refetch()
  }

  return (
    <div className="grid gap-5">
      <form method="post" onSubmit={enviar} className="grid gap-4">
      {mensaje ? <Alerta tono={mensaje.tipo === 'ok' ? 'exito' : 'error'}>{mensaje.texto}</Alerta> : null}

      <Campo etiqueta="Clave de acceso actual" htmlFor="perfil_pw_actual">
        <div className="relative flex items-center">
          <Entrada
            id="perfil_pw_actual"
            name="currentPassword"
            type={mostrar ? 'text' : 'password'}
            autoComplete="current-password"
            required
            className="pr-24"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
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

      <Campo etiqueta="Nueva clave (mínimo 12 caracteres)" htmlFor="perfil_pw_nueva">
        <Entrada
          id="perfil_pw_nueva"
          name="newPassword"
          type={mostrar ? 'text' : 'password'}
          autoComplete="new-password"
          minLength={12}
          required
          aria-describedby="perfil_pw_medidor"
          value={nueva}
          onChange={(e) => setNueva(e.target.value)}
        />
      </Campo>
      <MedidorPassword id="perfil_pw_medidor" password={nueva} minimo={12} />

      <Campo etiqueta="Confirmar nueva clave" htmlFor="perfil_pw_confirmar">
        <Entrada
          id="perfil_pw_confirmar"
          name="confirmPassword"
          type={mostrar ? 'text' : 'password'}
          autoComplete="new-password"
          minLength={12}
          required
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
        />
      </Campo>

      <label className="flex items-start gap-2 text-xs text-tenue">
        <input
          type="checkbox"
          checked={revocarOtros}
          onChange={(e) => setRevocarOtros(e.target.checked)}
          className="mt-0.5 size-4 accent-marca"
        />
        <span>Cerrar sesión en otros dispositivos al guardar</span>
      </label>

      <div className="flex justify-end">
        <Boton type="submit" disabled={!listo || enviando} cargando={enviando}>
          {enviando ? 'Actualizando…' : 'Actualizar contraseña'}
        </Boton>
      </div>
    </form>

      <details className="border-t border-borde pt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-editorial">
          Verificación en dos pasos opcional (2FA TOTP){twoFactorActivo ? ' · Activa' : ''}
        </summary>
        <div className="mt-3 grid gap-3">
          <p className="text-xs text-tenue">
            Protege tus contratos y pagos con un código temporal de 6 dígitos desde Google Authenticator o Authy al iniciar sesión.
          </p>
          {msg2fa ? <Alerta tono={msg2fa.tipo === 'ok' ? 'exito' : 'error'}>{msg2fa.texto}</Alerta> : null}

          {twoFactorActivo ? (
            <form method="post" onSubmit={desactivar2fa} className="grid gap-3">
              <Campo etiqueta="Confirma tu contraseña actual para desactivar 2FA" htmlFor="portal_2fa_off">
                <Entrada
                  id="portal_2fa_off"
                  name="pwDesactivar"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={pwDesactivar}
                  onChange={(e) => setPwDesactivar(e.target.value)}
                />
              </Campo>
              <Boton type="submit" variante="peligro" tamano="chico" disabled={!listo || procesando2fa} cargando={procesando2fa}>
                Desactivar verificación en dos pasos
              </Boton>
            </form>
          ) : secretoTotp && totpUri ? (
            <form method="post" onSubmit={confirmar2fa} className="grid gap-3">
              <div className="border border-borde bg-fondo p-3 text-xs">
                <p className="font-semibold text-texto">1. Agrega esta clave en tu app autenticadora:</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <code className="font-mono break-all text-texto">{secretoTotp}</code>
                  <BotonCopiar texto={secretoTotp} etiqueta="Copiar clave" />
                </div>
                {codigosRespaldo && codigosRespaldo.length > 0 ? (
                  <div className="mt-2 border-t border-borde pt-2">
                    <p className="font-semibold text-texto">2. Guarda tus códigos de respaldo:</p>
                    <p className="mt-1 font-mono text-[11px] text-tenue">{codigosRespaldo.join(' · ')}</p>
                  </div>
                ) : null}
              </div>
              <Campo etiqueta="3. Código de 6 dígitos generado por tu app" htmlFor="portal_2fa_code_verify">
                <Entrada
                  id="portal_2fa_code_verify"
                  name="codigo"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={codigoVerificar}
                  onChange={(e) => setCodigoVerificar(e.target.value)}
                />
              </Campo>
              <Boton type="submit" disabled={!listo || procesando2fa} cargando={procesando2fa}>
                Confirmar y activar 2FA
              </Boton>
            </form>
          ) : (
            <form method="post" onSubmit={iniciarActivacion2fa} className="grid gap-3">
              <Campo etiqueta="Confirma tu contraseña para generar clave TOTP" htmlFor="portal_2fa_on">
                <Entrada
                  id="portal_2fa_on"
                  name="pw2fa"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={pw2fa}
                  onChange={(e) => setPw2fa(e.target.value)}
                />
              </Campo>
              <Boton type="submit" variante="secundario" tamano="chico" disabled={!listo || procesando2fa} cargando={procesando2fa}>
                Configurar autenticador 2FA
              </Boton>
            </form>
          )}
        </div>
      </details>
    </div>
  )
}
