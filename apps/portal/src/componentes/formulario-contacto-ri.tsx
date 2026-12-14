'use client'

/**
 * @module portal/formulario-contacto-ri
 * Formulario de contacto institucional fiel al diseño de `webRi`, conectado directamente
 * a `enviarSoporteAccion` (CRM `prospectos` + `tickets_soporte` + `<CamposAntispam />` sin terceros).
 */

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { enviarSoporteAccion } from '@/acciones/portal'
import type { EstadoForm } from './formulario-accion'
import { CamposAntispam } from './campos-antispam'

const TEMAS_CONTACTO = [
  'Solicitar información general',
  'Dudas sobre un desarrollo',
  'Asesoría sobre inversión inmobiliaria',
  'Consulta legal o contractual',
  'Seguimiento a un proceso',
  'Aclaración de pagos o financiamiento',
] as const

function formatearTelefonoMx(valor: string): string {
  const digitos = valor.replace(/\D/g, '').slice(0, 12)
  if (digitos.length <= 2) return digitos
  if (digitos.length <= 6) return `${digitos.slice(0, 2)} ${digitos.slice(2)}`
  if (digitos.length <= 10) return `${digitos.slice(0, 2)} ${digitos.slice(2, 6)} ${digitos.slice(6)}`
  return `+${digitos.slice(0, 2)} ${digitos.slice(2, 4)} ${digitos.slice(4, 8)} ${digitos.slice(8)}`
}

const CLASE_CAMPO =
  'w-full rounded-xl border-2 border-oscuro bg-superficie px-4 py-3 text-base text-oscuro placeholder:text-tenue transition-[border-color,box-shadow] duration-200 hover:border-acento focus:border-acento focus:ring-4 focus:ring-acento/25 focus-visible:outline-none md:rounded-2xl md:px-5 md:py-3.5 md:text-lg'

export function FormularioContactoRi({
  asuntoInicial = '',
  planInicial = '',
  loteIdInicial = '',
  textoBoton = 'Enviar solicitud',
}: {
  asuntoInicial?: string
  planInicial?: string
  loteIdInicial?: string
  textoBoton?: string
}) {
  const [nombre, setNombre] = useState('')
  const [apellidoPaterno, setApellidoPaterno] = useState('')
  const [apellidoMaterno, setApellidoMaterno] = useState('')
  const [telefono, setTelefono] = useState('')
  const [email, setEmail] = useState('')
  const [tema, setTema] = useState(
    asuntoInicial && TEMAS_CONTACTO.includes(asuntoInicial as (typeof TEMAS_CONTACTO)[number])
      ? asuntoInicial
      : asuntoInicial
        ? ''
        : '',
  )
  const [detalle, setDetalle] = useState(planInicial)
  const [aceptaAviso, setAceptaAviso] = useState(false)

  const [estado, ejecutarAccion, enviando] = useActionState<EstadoForm | null, FormData>(
    async (_prev, formData) => {
      const nombreCompleto = [nombre.trim(), apellidoPaterno.trim(), apellidoMaterno.trim()]
        .filter(Boolean)
        .join(' ')
      const asuntoFinal = (tema.trim() || asuntoInicial.trim() || 'Solicitar información general').slice(0, 160)
      const detalleLimpio = detalle.trim()
      const mensajeFinal =
        detalleLimpio.length >= 10
          ? detalleLimpio
          : `Consulta desde Contacto RI: ${asuntoFinal}. ${detalleLimpio}`.trim()

      formData.set('nombre', nombreCompleto)
      formData.set('email', email.trim())
      formData.set('telefono', telefono.trim())
      formData.set('asunto', asuntoFinal)
      formData.set('mensaje', mensajeFinal)
      if (loteIdInicial) formData.set('loteId', loteIdInicial)
      if (aceptaAviso) formData.set('aceptaAviso', 'si')
      else formData.delete('aceptaAviso')

      const res = await enviarSoporteAccion(formData)
      if (res.ok) {
        setNombre('')
        setApellidoPaterno('')
        setApellidoMaterno('')
        setTelefono('')
        setEmail('')
        setTema('')
        setDetalle('')
        setAceptaAviso(false)
      }
      return res
    },
    null,
  )

  return (
    <form action={ejecutarAccion} className="flex w-full flex-col gap-4 md:gap-5">
      <CamposAntispam prefijo="contacto_ri" />

      {loteIdInicial ? (
        <p className="rounded-xl border border-acento/60 bg-marca-suave px-4 py-2.5 text-sm text-oscuro">
          Tu solicitud quedará vinculada al lote <strong>#{loteIdInicial}</strong> para atención directa de un asesor.
        </p>
      ) : null}

      {asuntoInicial && !TEMAS_CONTACTO.includes(asuntoInicial as (typeof TEMAS_CONTACTO)[number]) ? (
        <p className="rounded-xl border border-borde bg-papel px-4 py-2.5 text-sm text-oscuro">
          Asunto seleccionado: <strong>{asuntoInicial}</strong>
        </p>
      ) : null}

      <div>
        <label htmlFor="ri_nombre" className="sr-only">
          Nombre
        </label>
        <input
          id="ri_nombre"
          name="nombreParte"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre"
          autoComplete="given-name"
          minLength={2}
          maxLength={60}
          required
          className={CLASE_CAMPO}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5">
        <div>
          <label htmlFor="ri_ap_paterno" className="sr-only">
            Apellido paterno
          </label>
          <input
            id="ri_ap_paterno"
            name="apellidoPaterno"
            value={apellidoPaterno}
            onChange={(e) => setApellidoPaterno(e.target.value)}
            placeholder="Apellido paterno"
            autoComplete="family-name"
            minLength={2}
            maxLength={60}
            required
            className={CLASE_CAMPO}
          />
        </div>
        <div>
          <label htmlFor="ri_ap_materno" className="sr-only">
            Apellido materno (opcional)
          </label>
          <input
            id="ri_ap_materno"
            name="apellidoMaterno"
            value={apellidoMaterno}
            onChange={(e) => setApellidoMaterno(e.target.value)}
            placeholder="Apellido materno (opcional)"
            autoComplete="additional-name"
            maxLength={60}
            className={CLASE_CAMPO}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5">
        <div>
          <label htmlFor="ri_telefono" className="sr-only">
            Teléfono
          </label>
          <input
            id="ri_telefono"
            name="telefono"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={telefono}
            onChange={(e) => setTelefono(formatearTelefonoMx(e.target.value))}
            placeholder="Teléfono (10 dígitos)"
            maxLength={24}
            required
            className={CLASE_CAMPO}
          />
        </div>
        <div>
          <label htmlFor="ri_correo" className="sr-only">
            Correo electrónico
          </label>
          <input
            id="ri_correo"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo electrónico"
            maxLength={254}
            required
            className={CLASE_CAMPO}
          />
        </div>
      </div>

      <div>
        <label htmlFor="ri_tema" className="sr-only">
          ¿Cómo podemos ayudarte?
        </label>
        <select
          id="ri_tema"
          name="tema"
          value={tema}
          onChange={(e) => setTema(e.target.value)}
          required={!asuntoInicial}
          className={CLASE_CAMPO}
        >
          <option value="">¿Cómo podemos ayudarte?</option>
          {TEMAS_CONTACTO.map((opcion) => (
            <option key={opcion} value={opcion}>
              {opcion}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="ri_detalle" className="sr-only">
          Cuéntanos más detalles (opcional)
        </label>
        <textarea
          id="ri_detalle"
          name="detalle"
          rows={3}
          value={detalle}
          onChange={(e) => setDetalle(e.target.value)}
          placeholder="Cuéntanos más detalles sobre el desarrollo o consulta (opcional)"
          maxLength={1800}
          className={CLASE_CAMPO}
        />
      </div>

      <label className="flex cursor-pointer items-start gap-3 pt-1 text-sm leading-snug text-oscuro sm:text-base">
        <input
          type="checkbox"
          name="aceptaAviso"
          value="si"
          checked={aceptaAviso}
          onChange={(e) => setAceptaAviso(e.target.checked)}
          required
          className="mt-1 size-5 shrink-0 cursor-pointer accent-oscuro"
        />
        <span>
          He leído y acepto el{' '}
          <Link
            href="/aviso-de-privacidad"
            className="font-semibold underline underline-offset-2 hover:text-marca-fuerte"
          >
            aviso de privacidad
          </Link>{' '}
          y autorizo el uso de mis datos para atender mi solicitud.
        </span>
      </label>

      {estado ? (
        <div
          role={estado.ok ? 'status' : 'alert'}
          aria-live={estado.ok ? 'polite' : 'assertive'}
          className={
            estado.ok
              ? 'rounded-2xl border-2 border-exito/50 bg-exito-fondo px-5 py-4 text-center text-sm font-semibold text-exito sm:text-base'
              : 'rounded-2xl border-2 border-peligro/50 bg-peligro-fondo px-5 py-4 text-center text-sm font-medium text-peligro sm:text-base'
          }
        >
          {estado.mensaje}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={enviando}
        aria-busy={enviando}
        className="btn-ri-dorado mt-2 w-full cursor-pointer px-8 py-4 text-lg disabled:cursor-not-allowed disabled:opacity-60 md:text-2xl"
      >
        {enviando ? 'Enviando solicitud…' : textoBoton}
      </button>
    </form>
  )
}
