'use client'

/**
 * @module admin/componentes/editor-plantillas-correo
 * Editor visual de correos automáticos diseñado para personas sin conocimientos técnicos:
 * - Botones clicables en español ("+ Nombre del cliente", "+ Monto pagado"...) en lugar de memorizar `{{variables}}`.
 * - Vista previa en vivo con un ejemplo realista antes de guardar.
 */

import { AreaTexto, Campo, Entrada, Insignia } from '@ruiz/ui'
import { useRef, useState } from 'react'

interface DatoAutomatico {
  etiqueta: string
  token: string
  ejemplo: string
}

const DATOS_PAGO: DatoAutomatico[] = [
  { etiqueta: 'Nombre del cliente', token: '{{cliente_nombre}}', ejemplo: 'María López Hernández' },
  { etiqueta: 'Folio del pago', token: '{{pago_folio}}', ejemplo: 'REC-2026-0042' },
  { etiqueta: 'Monto pagado', token: '{{monto_mxn}}', ejemplo: '$5,000.00 MXN' },
  { etiqueta: 'Nombre del desarrollo', token: '{{desarrollo_nombre}}', ejemplo: 'Valle de Flores' },
  { etiqueta: 'Clave del lote', token: '{{lote_clave}}', ejemplo: 'A-1' },
  { etiqueta: 'Forma de pago', token: '{{forma_pago}}', ejemplo: 'Transferencia bancaria' },
  { etiqueta: 'Fecha del pago', token: '{{fecha_pago}}', ejemplo: '15 de diciembre de 2026' },
  { etiqueta: 'Nombre de la empresa', token: '{{empresa_nombre}}', ejemplo: 'Ruiz Inmobiliaria' },
]

const DATOS_INVITACION: DatoAutomatico[] = [
  { etiqueta: 'Nombre del cliente', token: '{{cliente_nombre}}', ejemplo: 'María López Hernández' },
  { etiqueta: 'Enlace personal de acceso', token: '{{enlace_activacion}}', ejemplo: 'https://portal.ruizinmobiliaria.com/aceptar-invitacion?token=ejemplo' },
  { etiqueta: 'Nombre de la empresa', token: '{{empresa_nombre}}', ejemplo: 'Ruiz Inmobiliaria' },
]

const EJEMPLOS_TODOS = [...DATOS_PAGO, ...DATOS_INVITACION]

function renderEjemplo(plantilla: string): string {
  let texto = plantilla
  for (const d of EJEMPLOS_TODOS) {
    texto = texto.replaceAll(d.token, d.ejemplo)
  }
  return texto
}

export function EditorPlantillasCorreo({
  inicial,
}: {
  inicial: {
    asuntoConfirmacionPago: string
    cuerpoConfirmacionPago: string
    asuntoInvitacionPortal: string
    cuerpoInvitacionPortal: string
    firmaEquipo: string
  }
}) {
  const [asuntoPago, setAsuntoPago] = useState(inicial.asuntoConfirmacionPago)
  const [cuerpoPago, setCuerpoPago] = useState(inicial.cuerpoConfirmacionPago)
  const [asuntoInv, setAsuntoInv] = useState(inicial.asuntoInvitacionPortal)
  const [cuerpoInv, setCuerpoInv] = useState(inicial.cuerpoInvitacionPortal)
  const [firma, setFirma] = useState(inicial.firmaEquipo)
  const [vistaPrevia, setVistaPrevia] = useState<'pago' | 'invitacion'>('pago')

  const refCuerpoPago = useRef<HTMLTextAreaElement>(null)
  const refCuerpoInv = useRef<HTMLTextAreaElement>(null)

  function insertarEn(
    ref: React.RefObject<HTMLTextAreaElement | null>,
    valorActual: string,
    setter: (v: string) => void,
    token: string,
  ) {
    const el = ref.current
    if (!el) {
      setter(`${valorActual}${valorActual.endsWith(' ') || !valorActual ? '' : ' '}${token}`)
      return
    }
    const ini = el.selectionStart ?? valorActual.length
    const fin = el.selectionEnd ?? valorActual.length
    const nuevo = `${valorActual.slice(0, ini)}${token}${valorActual.slice(fin)}`
    setter(nuevo)
    requestAnimationFrame(() => {
      el.focus()
      const pos = ini + token.length
      el.setSelectionRange(pos, pos)
    })
  }

  return (
    <div className="grid gap-6">
      {/* Bloque 1: Correo de confirmación de pago */}
      <div className="grid gap-3 rounded-tarjeta border border-borde bg-fondo/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-texto">1. Correo de confirmación de pago</h3>
            <p className="text-xs text-tenue">
              Se envía automáticamente cuando se aprueba un pago en caja o en línea. Pulsa cualquier botón de abajo para insertar un dato automático del cliente o pago.
            </p>
          </div>
          <Insignia tono="exito">Automático al cobrar</Insignia>
        </div>

        <Campo etiqueta="Asunto confirmación de pago" htmlFor="co_ap">
          <Entrada id="co_ap" name="asuntoConfirmacionPago" required value={asuntoPago} onChange={(e) => setAsuntoPago(e.target.value)} />
        </Campo>

        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-tenue">Insertar dato automático en el mensaje (solo haz clic):</span>
          <div className="flex flex-wrap gap-1.5">
            {DATOS_PAGO.map((d) => (
              <button
                key={d.token}
                type="button"
                onClick={() => insertarEn(refCuerpoPago, cuerpoPago, setCuerpoPago, d.token)}
                className="cursor-pointer rounded-control border border-marca/40 bg-superficie px-2.5 py-1 text-xs font-medium text-marca-fuerte transition-colors hover:bg-marca hover:text-sobre-marca"
              >
                + {d.etiqueta}
              </button>
            ))}
          </div>
        </div>

        <Campo etiqueta="Cuerpo confirmación de pago" htmlFor="co_cp">
          <AreaTexto
            ref={refCuerpoPago}
            id="co_cp"
            name="cuerpoConfirmacionPago"
            rows={7}
            required
            value={cuerpoPago}
            onChange={(e) => setCuerpoPago(e.target.value)}
          />
        </Campo>
      </div>

      {/* Bloque 2: Correo de invitación al portal */}
      <div className="grid gap-3 rounded-tarjeta border border-borde bg-fondo/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-texto">2. Correo de invitación al portal de clientes</h3>
            <p className="text-xs text-tenue">
              Se envía cuando invitas a un comprador desde su expediente para que active su contraseña y consulte sus recibos.
            </p>
          </div>
          <Insignia tono="marca">Acceso al portal</Insignia>
        </div>

        <Campo etiqueta="Asunto invitación al portal" htmlFor="co_ai">
          <Entrada id="co_ai" name="asuntoInvitacionPortal" required value={asuntoInv} onChange={(e) => setAsuntoInv(e.target.value)} />
        </Campo>

        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-tenue">Insertar dato automático en la invitación (solo haz clic):</span>
          <div className="flex flex-wrap gap-1.5">
            {DATOS_INVITACION.map((d) => (
              <button
                key={d.token}
                type="button"
                onClick={() => insertarEn(refCuerpoInv, cuerpoInv, setCuerpoInv, d.token)}
                className="cursor-pointer rounded-control border border-marca/40 bg-superficie px-2.5 py-1 text-xs font-medium text-marca-fuerte transition-colors hover:bg-marca hover:text-sobre-marca"
              >
                + {d.etiqueta}
              </button>
            ))}
          </div>
        </div>

        <Campo etiqueta="Cuerpo invitación al portal" htmlFor="co_ci">
          <AreaTexto
            ref={refCuerpoInv}
            id="co_ci"
            name="cuerpoInvitacionPortal"
            rows={5}
            required
            value={cuerpoInv}
            onChange={(e) => setCuerpoInv(e.target.value)}
          />
        </Campo>
      </div>

      <Campo etiqueta="Firma del equipo (aparece al final de todos los correos)" htmlFor="co_firma">
        <Entrada id="co_firma" name="firmaEquipo" required value={firma} onChange={(e) => setFirma(e.target.value)} />
      </Campo>

      {/* Vista previa en vivo */}
      <div className="grid gap-3 rounded-tarjeta border border-acento/50 bg-superficie p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde pb-2.5">
          <div>
            <p className="text-xs font-bold tracking-wider text-marca uppercase">Vista previa en vivo</p>
            <p className="text-xs text-tenue">Así recibirá el correo un cliente real (los campos entre llaves se reemplazan solos).</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setVistaPrevia('pago')}
              className={`cursor-pointer rounded-control border px-3 py-1 text-xs font-semibold ${
                vistaPrevia === 'pago' ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-fondo text-texto'
              }`}
            >
              Ver confirmación de pago
            </button>
            <button
              type="button"
              onClick={() => setVistaPrevia('invitacion')}
              className={`cursor-pointer rounded-control border px-3 py-1 text-xs font-semibold ${
                vistaPrevia === 'invitacion' ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-fondo text-texto'
              }`}
            >
              Ver invitación al portal
            </button>
          </div>
        </div>
        <div className="rounded-control border border-borde bg-fondo/70 p-4 text-sm">
          <p className="border-b border-borde pb-2 text-xs text-tenue">
            <strong className="text-texto">Asunto:</strong>{' '}
            {renderEjemplo(vistaPrevia === 'pago' ? asuntoPago : asuntoInv)}
          </p>
          <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-texto">
            {renderEjemplo(vistaPrevia === 'pago' ? cuerpoPago : cuerpoInv)}
          </p>
          <p className="mt-4 border-t border-borde pt-2 text-xs font-medium text-tenue">{firma}</p>
        </div>
      </div>

      <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="co_mot">
        <Entrada id="co_mot" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Mensaje más amable para clientes" />
      </Campo>
    </div>
  )
}
