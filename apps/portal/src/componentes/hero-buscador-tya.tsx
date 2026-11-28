'use client'
import { cn } from '@ruiz/ui'
import { useState } from 'react'

/**
 * Selector rápido en el Hero alineado al buscador de portada de tya.com.mx.
 * Emite el evento `ruiz:filtrar-desarrollos` para sincronizar el catálogo inferior y desplazarse a él.
 */
export function HeroBuscadorTya({
  ubicaciones,
  tipos,
}: {
  ubicaciones: string[]
  tipos: string[]
}) {
  const [ubicacionSel, setUbicacionSel] = useState<string>('Todos')
  const [tipoSel, setTipoSel] = useState<string>('')

  const opcionesUbicacion = ['Todos', ...ubicaciones]

  const aplicarFiltro = () => {
    window.dispatchEvent(
      new CustomEvent('ruiz:filtrar-desarrollos', {
        detail: {
          ubicacion: ubicacionSel === 'Todos' ? '' : ubicacionSel,
          tipo: tipoSel,
        },
      }),
    )
    const destino = document.getElementById('desarrollos')
    if (destino) {
      destino.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="grid gap-4">
      <p className="text-xl font-bold tracking-tight text-sobre-marca sm:text-2xl">
        ¿Dónde quieres invertir?
      </p>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por ubicación">
        {opcionesUbicacion.map((u) => {
          const activa = ubicacionSel === u
          return (
            <button
              key={u}
              type="button"
              aria-pressed={activa}
              onClick={() => setUbicacionSel(u)}
              className={cn(
                'boton-animado cursor-pointer rounded-none px-4 py-1.5 text-sm font-medium transition-colors',
                activa
                  ? 'bg-acento font-semibold text-texto'
                  : 'bg-superficie text-oscuro hover:bg-acento/85',
              )}
            >
              {u}
            </button>
          )
        })}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
        <div className="flex-1">
          <label htmlFor="hero-tipo-propiedad" className="sr-only">
            Tipo de propiedad
          </label>
          <select
            id="hero-tipo-propiedad"
            aria-label="Tipo de propiedad"
            value={tipoSel}
            onChange={(e) => setTipoSel(e.target.value)}
            className="h-11 w-full rounded-sm border border-sobre-marca/20 bg-superficie px-3.5 text-sm font-medium text-tenue focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-acento"
          >
            <option value="">Tipo de propiedad (Todos)</option>
            {tipos.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={aplicarFiltro}
          className="btn-tya h-11 cursor-pointer px-9 text-base tracking-wide"
        >
          Buscar
        </button>
      </div>
    </div>
  )
}
