'use client'

import { type LoteEnMapa, MapaLotes, type MapaParaDibujar } from '@ruiz/ui'
import Link from 'next/link'

/**
 * Envoltorio cliente del visor `MapaLotes` para el panel administrativo:
 * agrega acción directa "Apartar este lote ahora" cuando el lote está disponible,
 * saltando a `/ventas-externas?loteId=...` con el terreno ya preseleccionado.
 */
export function MapaDesarrolloAdmin({
  mapa,
  titulo,
  lotes,
  puedeApartar,
}: {
  mapa: MapaParaDibujar
  titulo: string
  lotes: LoteEnMapa[]
  puedeApartar: boolean
}) {
  return (
    <MapaLotes
      mapa={mapa}
      titulo={titulo}
      lotes={lotes}
      renderAccionLote={(lote) => (
        <div className="grid gap-2">
          {puedeApartar && lote.estado === 'disponible' && lote.loteId ? (
            <Link
              href={`/ventas-externas?loteId=${lote.loteId}`}
              className="boton-animado inline-flex w-full items-center justify-center rounded-xl bg-acento px-3.5 py-2.5 text-xs font-bold text-oscuro shadow-xs hover:bg-marca hover:text-sobre-marca"
            >
              Apartar este lote ahora →
            </Link>
          ) : null}
          {lote.href ? (
            <Link
              href={lote.href}
              className="inline-flex w-full items-center justify-center rounded-xl border border-borde bg-fondo px-3.5 py-2 text-xs font-semibold text-texto hover:border-oscuro"
            >
              Abrir ficha del lote
            </Link>
          ) : null}
        </div>
      )}
    />
  )
}
