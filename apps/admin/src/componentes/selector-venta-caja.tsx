'use client'

/**
 * @module admin/componentes/selector-venta-caja
 * Acceso rápido en `/pagos` para que el personal de caja elija una venta por cliente o lote
 * y salte directo a registrar el cobro y emitir su recibo PDF en 1 clic.
 */

import { Boton, Entrada, Seleccion } from '@ruiz/ui'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'

export interface VentaRapidaCaja {
  id: number
  cliente: string
  desarrollo: string
  lote: string
  saldoTexto: string
  estadoEtiqueta: string
}

export function SelectorVentaCaja({ ventas }: { ventas: VentaRapidaCaja[] }) {
  const router = useRouter()
  const [filtro, setFiltro] = useState('')
  const [ventaId, setVentaId] = useState(ventas[0] ? String(ventas[0].id) : '')

  const filtradas = useMemo(() => {
    const q = filtro.trim().toLowerCase()
    if (!q) return ventas
    return ventas.filter((v) => `${v.id} ${v.cliente} ${v.desarrollo} ${v.lote}`.toLowerCase().includes(q))
  }, [ventas, filtro])

  const seleccionadaValida = filtradas.some((v) => String(v.id) === ventaId) ? ventaId : (filtradas[0] ? String(filtradas[0].id) : '')

  if (ventas.length === 0) {
    return (
      <p className="text-xs text-tenue">
        Todavía no hay ventas activas o apartadas con saldo por cobrar. Crea un apartado en <strong>Ventas</strong> para empezar a registrar pagos aquí.
      </p>
    )
  }

  return (
    <div className="grid items-end gap-3 sm:grid-cols-[1fr_1.6fr_auto]">
      <label className="grid gap-1 text-xs font-medium text-tenue">
        <span>Filtrar cliente o lote</span>
        <Entrada
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder="Escribe nombre o lote (ej. A-1)…"
          aria-label="Filtrar venta para cobrar en caja"
        />
      </label>
      <label className="grid gap-1 text-xs font-medium text-tenue">
        <span>Seleccionar operación a cobrar</span>
        <Seleccion
          value={seleccionadaValida}
          onChange={(e) => setVentaId(e.target.value)}
          aria-label="Seleccionar venta para cobrar"
        >
          {filtradas.length === 0 ? <option value="">Sin coincidencias…</option> : null}
          {filtradas.map((v) => (
            <option key={v.id} value={String(v.id)}>
              #{v.id} · {v.cliente} · {v.desarrollo} {v.lote} ({v.estadoEtiqueta} · Saldo {v.saldoTexto})
            </option>
          ))}
        </Seleccion>
      </label>
      <Boton
        type="button"
        disabled={!seleccionadaValida}
        onClick={() => {
          if (seleccionadaValida) router.push(`/ventas/${seleccionadaValida}`)
        }}
      >
        Ir a cobrar venta →
      </Boton>
    </div>
  )
}
