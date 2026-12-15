import Link from 'next/link'
import { GUIAS_ADMIN } from '@/lib/guias-admin'

/**
 * Bloque plegable de guía paso a paso integrable al inicio de cualquier módulo clave
 * (Desarrollos, Editor visual de planos, Ventas, Pagos) sin estorbar a usuarios avanzados.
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
      className="rounded-tarjeta border border-acento/45 bg-superficie px-4 py-3 text-sm shadow-xs"
    >
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-texto">
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-flex size-5 items-center justify-center rounded-full bg-oscuro text-[11px] font-bold text-acento"
          >
            ?
          </span>
          <span>Guía rápida: {guia.titulo}</span>
          <span className="font-normal text-xs text-tenue">({guia.pasos.length} pasos · {guia.duracion})</span>
        </span>
        <span className="text-xs font-medium text-marca">Mostrar / ocultar</span>
      </summary>

      <div className="mt-4 grid gap-4 border-t border-borde pt-4">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {guia.pasos.map((paso, idx) => (
            <li key={paso.titulo} className="grid content-start gap-1.5 rounded-control border border-borde bg-fondo/70 p-3">
              <div className="flex items-center gap-2">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-oscuro text-[11px] font-bold text-sobre-marca">
                  {idx + 1}
                </span>
                <h3 className="text-xs font-semibold text-texto">{paso.titulo}</h3>
              </div>
              <p className="text-xs leading-relaxed text-tenue">{paso.descripcion}</p>
              {paso.consejo ? (
                <p className="mt-1 rounded-xs bg-superficie px-2 py-1 text-[11px] text-marca-fuerte">
                  <strong>Tip:</strong> {paso.consejo}
                </p>
              ) : null}
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tenue">
          {guia.atajos && guia.atajos.length > 0 ? (
            <p>
              <strong className="text-texto">Atajos:</strong> {guia.atajos.join(' · ')}
            </p>
          ) : (
            <p>{guia.resumen}</p>
          )}
          <Link href="/guias" className="shrink-0 font-semibold text-marca underline-offset-4 hover:underline">
            Abrir centro completo de tutoriales →
          </Link>
        </div>
      </div>
    </details>
  )
}
