import Link from 'next/link'
import { DiagramaAnimadoGuia } from '@/componentes/diagramas-animados'
import { GUIAS_ADMIN } from '@/lib/guias-admin'

/**
 * Guía rápida visual y animada (menos texto, más diagrama en movimiento) integrable
 * al inicio de cada módulo clave del panel.
 */
export function GuiaRapidaPagina({
  guiaId,
  abiertaPorDefecto = false,
}: {
  guiaId: string
  abiertaPorDefecto?: boolean
}) {
  const guia = GUIAS_ADMIN.find((g) => g.id === guiaId)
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
          <span>Guía visual: {guia.titulo}</span>
          <span className="rounded-full bg-fondo px-2 py-0.5 text-[11px] font-medium text-tenue">
            {guia.pasos.length} pasos · {guia.duracion}
          </span>
        </span>
        <span className="text-xs font-semibold text-marca group-open:text-texto">Ver / ocultar</span>
      </summary>

      <div className="mt-4 grid items-center gap-5 border-t border-borde pt-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* Mini-diagrama animado vivo del proceso */}
        <div className="space-y-2">
          <DiagramaAnimadoGuia guiaId={guia.id} />
          <div className="flex items-center justify-between text-[11px] text-tenue">
            <span>Flujo visual interactivo</span>
            <Link href="/guias" className="font-semibold text-marca underline-offset-4 hover:underline">
              Ver todos los tutoriales →
            </Link>
          </div>
        </div>

        {/* Pasos cortos y escaneables */}
        <ol className="grid gap-2.5 sm:grid-cols-2">
          {guia.pasos.map((paso, idx) => (
            <li
              key={paso.titulo}
              className="tarjeta-viva grid content-start gap-1 rounded-xl border border-borde bg-fondo/70 p-3"
            >
              <div className="flex items-center gap-2">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-oscuro text-[11px] font-bold text-acento">
                  {idx + 1}
                </span>
                <h3 className="text-xs font-semibold text-texto">{paso.titulo}</h3>
              </div>
              <p className="text-xs leading-snug text-tenue">{paso.descripcion}</p>
            </li>
          ))}
        </ol>
      </div>
    </details>
  )
}
