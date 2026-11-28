'use client'
import { Alerta, Boton, BotonCopiar, Campo, Entrada, MedidorPassword, Tarjeta } from '@ruiz/ui'
import { type FormEvent, useState } from 'react'
import { cambiarPasswordStaffAccion, rotar2faPropioStaffAccion } from '@/acciones/staff'
import { authCliente, mensajeDeError, useHidratado } from '@/lib/auth-cliente'

export function SeguridadStaff() {
  const listo = useHidratado()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [revocarOtros, setRevocarOtros] = useState(false)
  const [enviandoPw, setEnviandoPw] = useState(false)
  const [msgPw, setMsgPw] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const [passwordRespaldo, setPasswordRespaldo] = useState('')
  const [mostrar2fa, setMostrar2fa] = useState(false)
  const [generandoCodigos, setGenerandoCodigos] = useState(false)
  const [msgCodigos, setMsgCodigos] = useState<string | null>(null)
  const [codigos, setCodigos] = useState<string[] | null>(null)

  const [passwordRotar, setPasswordRotar] = useState('')
  const [rotando, setRotando] = useState(false)
  const [msgRotar, setMsgRotar] = useState<string | null>(null)

  async function cambiarPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsgPw(null)
    if (nueva.length < 12) {
      setMsgPw({ tipo: 'error', texto: 'La nueva clave debe tener al menos 12 caracteres.' })
      return
    }
    if (nueva !== confirmar) {
      setMsgPw({ tipo: 'error', texto: 'La confirmación no coincide con la nueva clave.' })
      return
    }
    setEnviandoPw(true)
    const res = await cambiarPasswordStaffAccion({
      passwordActual: actual,
      passwordNueva: nueva,
      revocarOtrasSesiones: revocarOtros,
    })
    if (!res.ok) {
      setEnviandoPw(false)
      setMsgPw({ tipo: 'error', texto: res.mensaje ?? 'Verifica tu clave actual e intenta de nuevo.' })
      return
    }
    setEnviandoPw(false)
    setActual('')
    setNueva('')
    setConfirmar('')
    setMsgPw({ tipo: 'ok', texto: 'Tu contraseña se actualizó correctamente. Ya puedes navegar con normalidad.' })
    if (typeof window !== 'undefined' && window.location.search.includes('forzarCambioPassword')) {
      window.location.assign('/mi-cuenta')
    }
  }

  async function regenerarRespaldos(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsgCodigos(null)
    setGenerandoCodigos(true)
    const { data, error } = await authCliente.twoFactor.generateBackupCodes({ password: passwordRespaldo })
    setGenerandoCodigos(false)
    if (error) {
      setMsgCodigos(mensajeDeError(error, 'No se pudieron regenerar los códigos. Revisa tu contraseña.'))
      return
    }
    setPasswordRespaldo('')
    setCodigos(data?.backupCodes ?? [])
  }

  /**
   * Verifica contraseña, invalida el TOTP actual en servidor y redirige a `/activar-2fa`
   * para vincular de inmediato un nuevo autenticador sin dejar acceso abierto sin 2FA.
   */
  async function rotarDispositivoTotp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsgRotar(null)
    setRotando(true)
    const res = await rotar2faPropioStaffAccion({ passwordActual: passwordRotar })
    if (!res.ok) {
      setRotando(false)
      setMsgRotar(res.mensaje ?? 'Verifica tu contraseña actual para reconfigurar tu autenticador.')
      return
    }
    window.location.assign('/activar-2fa')
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Tarjeta className="grid content-start gap-4 rounded-none">
        <div className="border-b border-borde pb-3">
          <h2 className="text-lg font-semibold">Cambiar mi contraseña</h2>
          <p className="text-xs text-tenue">Actualiza tu contraseña personal conservando tu sesión actual verificada.</p>
        </div>
        <form method="post" onSubmit={cambiarPassword} className="grid gap-4">
          {msgPw ? <Alerta tono={msgPw.tipo === 'ok' ? 'exito' : 'error'}>{msgPw.texto}</Alerta> : null}

          <Campo etiqueta="Clave actual" htmlFor="staff_pw_actual">
            <div className="relative flex items-center">
              <Entrada
                id="staff_pw_actual"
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

          <Campo etiqueta="Nueva clave (mínimo 12 caracteres)" htmlFor="staff_pw_nueva">
            <Entrada
              id="staff_pw_nueva"
              name="newPassword"
              type={mostrar ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={12}
              required
              aria-describedby="staff_pw_medidor"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
            />
          </Campo>
          <MedidorPassword id="staff_pw_medidor" password={nueva} minimo={12} />

          <Campo etiqueta="Confirmar nueva clave" htmlFor="staff_pw_confirmar">
            <Entrada
              id="staff_pw_confirmar"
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

          <Boton type="submit" disabled={!listo || enviandoPw} cargando={enviandoPw}>
            {enviandoPw ? 'Guardando…' : 'Actualizar contraseña'}
          </Boton>
        </form>
      </Tarjeta>

      <Tarjeta className="grid content-start gap-4 rounded-none">
        <div className="border-b border-borde pb-3">
          <h2 className="text-lg font-semibold">Códigos de respaldo 2FA (TOTP)</h2>
          <p className="text-xs text-tenue">
            Genera un nuevo juego de códigos de emergencia de un solo uso (invalida los códigos de respaldo anteriores).
          </p>
        </div>
        <form method="post" onSubmit={regenerarRespaldos} className="grid gap-4">
          {msgCodigos ? <Alerta>{msgCodigos}</Alerta> : null}
          <Campo etiqueta="Confirma tu clave actual para generar códigos" htmlFor="staff_2fa_pw">
            <div className="relative flex items-center">
              <Entrada
                id="staff_2fa_pw"
                name="passwordRespaldo"
                type={mostrar2fa ? 'text' : 'password'}
                autoComplete="current-password"
                required
                className="pr-24"
                value={passwordRespaldo}
                onChange={(e) => setPasswordRespaldo(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setMostrar2fa((v) => !v)}
                aria-pressed={mostrar2fa}
                className="absolute right-2 rounded-xs px-2 py-1 text-[11px] font-semibold tracking-wider text-editorial uppercase hover:bg-fondo"
              >
                {mostrar2fa ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </Campo>
          <Boton type="submit" variante="secundario" disabled={!listo || generandoCodigos} cargando={generandoCodigos}>
            {generandoCodigos ? 'Generando…' : 'Generar nuevos códigos de respaldo'}
          </Boton>
        </form>

        {codigos && codigos.length > 0 ? (
          <div className="border border-exito/30 bg-exito-fondo p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-exito uppercase">Guarda estos códigos en un lugar seguro</p>
              <BotonCopiar texto={codigos.join('\n')} etiqueta="Copiar códigos" />
            </div>
            <ul className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-xs text-texto">
              {codigos.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <details className="border-t border-borde pt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-editorial">
            Reconfigurar aplicación autenticadora (cambiar dispositivo TOTP)
          </summary>
          <form method="post" onSubmit={rotarDispositivoTotp} className="mt-3 grid gap-3">
            <p className="text-xs text-tenue">
              Al confirmar tu contraseña se invalidará tu clave TOTP actual y pasarás de inmediato a escanear el nuevo código QR antes de continuar operando en el panel.
            </p>
            {msgRotar ? <Alerta>{msgRotar}</Alerta> : null}
            <Campo etiqueta="Contraseña actual" htmlFor="staff_rotar_pw">
              <Entrada
                id="staff_rotar_pw"
                name="passwordRotar"
                type="password"
                autoComplete="current-password"
                required
                value={passwordRotar}
                onChange={(e) => setPasswordRotar(e.target.value)}
              />
            </Campo>
            <Boton type="submit" variante="peligro" tamano="chico" disabled={!listo || rotando} cargando={rotando}>
              {rotando ? 'Redirigiendo…' : 'Reiniciar y vincular nuevo autenticador'}
            </Boton>
          </form>
        </details>
      </Tarjeta>
    </div>
  )
}
