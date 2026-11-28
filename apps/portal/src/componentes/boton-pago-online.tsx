'use client'
import { Alerta, Boton } from '@ruiz/ui'
import { useState, useTransition } from 'react'

export interface RespuestaPagoOnline {
  ok: boolean
  mensaje?: string
  urlPago?: string | null
  yaPagado?: boolean
}

export function BotonPagoOnline({
  etiqueta,
  etiquetaCargando = 'Abriendo pasarela…',
  campos,
  accion,
  variante = 'primario',
  tamano = 'chico',
  alinear = 'derecha',
}: {
  etiqueta: string
  etiquetaCargando?: string
  campos: Record<string, string | number>
  accion: (form: FormData) => Promise<RespuestaPagoOnline>
  variante?: 'primario' | 'secundario'
  tamano?: 'normal' | 'chico'
  alinear?: 'derecha' | 'completo'
}) {
  const [error, setError] = useState<string | null>(null)
  const [pendiente, iniciar] = useTransition()

  function ejecutar() {
    setError(null)
    const datos = new FormData()
    for (const [k, v] of Object.entries(campos)) datos.set(k, String(v))
    iniciar(async () => {
      const r = await accion(datos)
      if (!r.ok) {
        setError(r.mensaje ?? 'No se pudo iniciar el cobro.')
        return
      }
      if (r.yaPagado) {
        window.location.reload()
        return
      }
      if (r.urlPago) {
        window.location.assign(r.urlPago)
      }
    })
  }

  return (
    <div className={alinear === 'completo' ? 'flex w-full flex-col items-stretch gap-1 text-center' : 'inline-flex flex-col items-end gap-1'}>
      <Boton type="button" variante={variante} tamano={tamano} disabled={pendiente} cargando={pendiente} onClick={ejecutar} className={alinear === 'completo' ? 'w-full' : undefined}>
        {pendiente ? etiquetaCargando : etiqueta}
      </Boton>
      <span className="text-[11px] text-tenue">Cobro cifrado con Quentli</span>
      {error ? <Alerta className="text-left text-xs">{error}</Alerta> : null}
    </div>
  )
}
