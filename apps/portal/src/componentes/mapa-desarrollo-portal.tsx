'use client'

import { formatearMxn } from '@ruiz/dominio'
import { Alerta, Boton, type LoteEnMapa, MapaLotes, type MapaParaDibujar } from '@ruiz/ui'
import Link from 'next/link'
import { type FormEvent, useEffect, useState, useTransition } from 'react'
import { apartarLoteOnlineAccion, enviarSoporteAccion } from '@/acciones/portal'
import { BotonPagoOnline } from '@/componentes/boton-pago-online'
import { CamposAntispam } from '@/componentes/campos-antispam'
import type { EstadoForm } from '@/componentes/formulario-accion'

function SolicitudApartadoVisitante({
  loteId,
  titulo,
  clave,
  montoApartadoCentavos,
  iniciadoMs,
}: {
  loteId: number
  titulo: string
  clave: string
  montoApartadoCentavos: number
  iniciadoMs?: number
}) {
  const [abierto, setAbierto] = useState(false)
  const [estado, setEstado] = useState<EstadoForm | null>(null)
  const [pendiente, iniciar] = useTransition()

  function enviarSolicitud(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const entrada = new FormData(form)
    const telefono = String(entrada.get('telefono') ?? '').trim()
    const notas = String(entrada.get('notas') ?? '').trim()

    const salida = new FormData()
    salida.set('loteId', String(loteId))
    salida.set('nombre', String(entrada.get('nombre') ?? '').trim())
    salida.set('email', String(entrada.get('email') ?? '').trim())
    salida.set('asunto', `Solicitud de apartado · ${titulo} · Lote ${clave}`)
    salida.set('aceptaAviso', entrada.get('aceptaAviso') === 'si' ? 'si' : 'no')
    salida.set('sitioWeb', String(entrada.get('sitioWeb') ?? ''))
    const iniciadoRaw = String(entrada.get('formularioIniciadoMs') ?? '').trim()
    if (iniciadoRaw) salida.set('formularioIniciadoMs', iniciadoRaw)
    salida.set(
      'mensaje',
      [
        `Solicito apartado / cotización para ${titulo}, Lote ${clave} (apartado ${formatearMxn(montoApartadoCentavos)}).`,
        telefono ? `Teléfono: ${telefono}` : '',
        notas ? `Notas: ${notas}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )

    iniciar(async () => {
      const r = await enviarSoporteAccion(salida)
      setEstado(r)
      if (r.ok) form.reset()
    })
  }

  return (
    <div className="grid gap-2">
      <Link
        href="/login"
        className="boton-animado inline-flex items-center justify-center rounded-control border border-marca/30 bg-marca-suave px-3 py-2 text-xs font-semibold text-marca-fuerte hover:bg-marca hover:text-sobre-marca"
      >
        Inicia sesión para apartar este lote →
      </Link>
      <button
        type="button"
        onClick={() => {
          setAbierto((v) => !v)
          setEstado(null)
        }}
        className="boton-animado inline-flex cursor-pointer items-center justify-center rounded-control border border-oscuro-suave bg-oscuro px-3 py-2 text-xs font-semibold text-acento hover:bg-oscuro-suave"
      >
        {abierto ? 'Cerrar solicitud' : 'Solicitar apartado con asesor'}
      </button>

      {abierto ? (
        <form onSubmit={enviarSolicitud} className="grid gap-2 border border-borde bg-superficie p-3 text-xs">
          <CamposAntispam prefijo={`mapa_lote_${loteId}`} iniciadoMs={iniciadoMs} />
          {estado?.mensaje ? <Alerta tono={estado.ok ? 'exito' : 'error'}>{estado.mensaje}</Alerta> : null}
          <input
            name="nombre"
            minLength={2}
            maxLength={120}
            required
            placeholder="Tu nombre completo*"
            aria-label="Nombre completo para apartado"
            className="h-9 w-full rounded-control border border-borde-control bg-superficie px-2.5 text-xs text-texto"
          />
          <input
            name="telefono"
            type="tel"
            maxLength={30}
            placeholder="Teléfono o WhatsApp"
            aria-label="Teléfono de contacto"
            className="h-9 w-full rounded-control border border-borde-control bg-superficie px-2.5 text-xs text-texto"
          />
          <input
            name="email"
            type="email"
            maxLength={254}
            required
            placeholder="Correo electrónico*"
            aria-label="Correo electrónico para apartado"
            className="h-9 w-full rounded-control border border-borde-control bg-superficie px-2.5 text-xs text-texto"
          />
          <input
            name="notas"
            maxLength={200}
            placeholder="Horario sugerido o dudas (opcional)"
            aria-label="Notas opcionales"
            className="h-9 w-full rounded-control border border-borde-control bg-superficie px-2.5 text-xs text-texto"
          />
          <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-tenue">
            <input type="checkbox" name="aceptaAviso" value="si" required className="mt-0.5 size-4 shrink-0 accent-marca" />
            <span>
              Acepto el{' '}
              <Link href="/aviso-de-privacidad" className="font-semibold text-editorial underline underline-offset-2 hover:text-marca-fuerte">
                Aviso de Privacidad Integral
              </Link>
              .
            </span>
          </label>
          <Boton type="submit" tamano="chico" disabled={pendiente} cargando={pendiente}>
            {pendiente ? 'Enviando…' : `Enviar solicitud (Lote ${clave})`}
          </Boton>
        </form>
      ) : null}
    </div>
  )
}

/**
 * Envuelve `MapaLotes` en cliente para habilitar el apartado directo desde el inspector lateral.
 */
export function MapaDesarrolloPortal({
  mapa,
  titulo,
  lotes,
  montoApartadoCentavos,
  puedeApartarOnline,
}: {
  mapa: MapaParaDibujar
  titulo: string
  lotes: LoteEnMapa[]
  montoApartadoCentavos: number
  puedeApartarOnline: boolean
}) {
  const [iniciadoMs, setIniciadoMs] = useState<number | undefined>(undefined)

  useEffect(() => {
    setIniciadoMs(Date.now())
  }, [])

  return (
    <MapaLotes
      mapa={mapa}
      titulo={titulo}
      lotes={lotes}
      renderAccionLote={(lote) => {
        if (lote.estado !== 'disponible' || typeof lote.loteId !== 'number') return null
        if (puedeApartarOnline) {
          return (
            <div className="flex flex-col items-stretch gap-1 rounded-control border border-marca/25 bg-marca-suave/40 p-2.5">
              <BotonPagoOnline
                etiqueta={`Apartar ahora (${formatearMxn(montoApartadoCentavos)})`}
                campos={{ loteId: lote.loteId }}
                accion={apartarLoteOnlineAccion}
                tamano="normal"
                alinear="completo"
              />
            </div>
          )
        }
        return (
          <SolicitudApartadoVisitante
            key={lote.loteId}
            loteId={lote.loteId}
            titulo={titulo}
            clave={lote.clave ?? lote.etiqueta}
            montoApartadoCentavos={montoApartadoCentavos}
            iniciadoMs={iniciadoMs}
          />
        )
      }}
    />
  )
}
