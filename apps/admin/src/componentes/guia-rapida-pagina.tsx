'use client'

import { cn } from '@ruiz/ui'
import Link from 'next/link'
import { useState } from 'react'
import { DiagramaAnimadoGuia } from '@/componentes/diagramas-animados'
import { GUIAS_ADMIN } from '@/lib/guias-admin'

/**
 * Guía rápida visual y animada (menos texto, demostración interactiva sincronizada con los pasos)
 * integrable al inicio de cada módulo clave del panel.
 */
export function GuiaRapidaPagina({
  guiaId,
  abiertaPorDefecto = false,
}: {
  guiaId: string
  abiertaPorDefecto?: boolean
}) {
  const guia = GUIAS_ADMIN.find((g) => g.id === guiaId)
  const [pasoActivo, setPasoActivo] = useState(0)
  if (!guia) return null

  return (
    <details
      open={abiertaPorDefecto}
      className="group rounded-2xl border border-acento/45 bg-superficie px-5 py-3.5 text-sm shadow-xs transition-shadow hover:shadow-md"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 font-semibold text-texto">
        <span className="inline-flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex size-6 items-center justify-center rounded-full bg-oscuro text-xs font-bold text-acento shadow-xs"
          >
            ?
          </span>
          <span>Guía animada: {guia.titulo}</span>
          <span className="rounded-full bg-fondo px-2 py-0.5 text-[11px] font-medium text-tenue">
            {guia.pasos.length} pasos · {guia.duracion}
          </span>
        </span>
        <span className="text-xs font-semibold text-marca group-open:text-texto">Ver / ocultar</span>
      </summary>

      <div className="mt-4 grid items-center gap-5 border-t border-borde pt-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Demostración animada interactiva sincronizada con los pasos */}
        <div className="space-y-2">
          <DiagramaAnimadoGuia guiaId={guia.id} pasoActivo={pasoActivo} onCambiarPaso={setPasoActivo} />
          <div className="flex items-center justify-between text-[11px] text-tenue">
            <span>Haz clic en cualquier paso para verlo animado</span>
            <Link href="/guias" className="font-semibold text-marca underline-offset-4 hover:underline">
              Ver todos los tutoriales →
            </Link>
          </div>
        </div>

        {/* Pasos cortos clicables y sincronizados */}
        <ol className="grid gap-2.5 sm:grid-cols-2">
          {guia.pasos.map((paso, idx) => {
            const activo = idx === pasoActivo
            return (
              <li key={paso.titulo}>
                <button
                  type="button"
                  onClick={() => setPasoActivo(idx)}
                  aria-pressed={activo}
                  className={cn(
                    'tarjeta-viva grid h-full w-full cursor-pointer content-start gap-1 rounded-xl border p-3 text-left transition-all',
                    activo
                      ? 'border-acento bg-marca/10 shadow-sm ring-1 ring-acento/40'
                      : 'border-borde bg-fondo/70 hover:border-oscuro/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                          activo ? 'bg-acento text-oscuro' : 'bg-oscuro text-acento',
                        )}
                      >
                        {idx + 1}
                      </span>
                      <h3 className="text-xs font-semibold text-texto">{paso.titulo}</h3>
                    </div>
                    {activo ? <span className="text-[10px] font-bold text-marca-fuerte">En pantalla</span> : null}
                  </div>
                  <p className="text-xs leading-snug text-tenue">{paso.descripcion}</p>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </details>
  )
}
