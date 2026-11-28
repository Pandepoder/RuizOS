'use client'

import { Insignia } from '@ruiz/ui'
import { useState } from 'react'

export function VinculadorFigurasMapa({
  totalFiguras,
  lotesTotales,
  figurasLibres,
  puedeEditarLotes,
}: {
  totalFiguras: number
  lotesTotales: number
  figurasLibres: string[]
  puedeEditarLotes: boolean
}) {
  const [mostrarTodas, setMostrarTodas] = useState(false)
  const [filtro, setFiltro] = useState('')

  const q = filtro.trim().toLowerCase()
  const candidatas = figurasLibres.filter((f) => !/^(cad-|vialidad-|zona-verde-)/i.test(f))
  const filtradas = q ? candidatas.filter((f) => f.toLowerCase().includes(q)) : candidatas
  const visibles = mostrarTodas ? filtradas : filtradas.slice(0, 14)

  const vincularConLoteNuevo = (figuraId: string) => {
    const panel = document.getElementById('panel-agregar-lote') as HTMLDetailsElement | null
    if (panel) {
      panel.open = true
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
    const select = document.getElementById('mapaPathId') as HTMLSelectElement | null
    if (select) {
      select.value = figuraId
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const manzana = document.getElementById('manzana') as HTMLInputElement | null
    manzana?.focus()
  }

  return (
    <div className="mt-4 rounded-control border border-borde bg-superficie-tenue/65 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-texto">Asistente de vinculación SVG:</span>
          <Insignia tono="exito">{lotesTotales} lotes cargados</Insignia>
          <Insignia tono="neutro">{totalFiguras} figuras en plano</Insignia>
          <Insignia tono={candidatas.length > 0 ? 'aviso' : 'marca'}>
            {candidatas.length} {candidatas.length === 1 ? 'figura libre' : 'figuras libres'}
          </Insignia>
        </div>
        {candidatas.length > 6 ? (
          <input
            type="search"
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            placeholder="Filtrar id libre…"
            aria-label="Filtrar figuras libres del mapa"
            className="h-7.5 w-44 rounded-control border border-borde bg-superficie px-2.5 text-xs text-texto placeholder:text-tenue focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
          />
        ) : null}
      </div>

      {filtradas.length > 0 && puedeEditarLotes ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-tenue">Clic para crear lote con esa figura:</span>
          {visibles.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => vincularConLoteNuevo(f)}
              className="boton-animado cursor-pointer rounded-control border border-borde bg-superficie px-2 py-0.5 font-mono text-[11px] font-medium text-marca-fuerte hover:border-marca hover:bg-marca-suave"
            >
              + {f}
            </button>
          ))}
          {filtradas.length > 14 ? (
            <button
              type="button"
              onClick={() => setMostrarTodas((v) => !v)}
              className="cursor-pointer px-1.5 text-[11px] font-medium text-tenue underline underline-offset-4 hover:text-texto"
            >
              {mostrarTodas ? 'Ver menos' : `Ver ${filtradas.length - 14} más`}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
