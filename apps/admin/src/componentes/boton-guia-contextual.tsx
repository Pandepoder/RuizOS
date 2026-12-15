'use client'

/**
 * @module admin/componentes/boton-guia-contextual
 * Botón persistente en la barra superior del panel (`? Guía de esta pantalla`) que abre
 * un panel deslizable interactivo con el tutorial paso a paso correspondiente a la vista actual.
 */

import { Boton, Insignia, cn } from '@ruiz/ui'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { DiagramaAnimadoGuia } from '@/componentes/diagramas-animados'
import { GUIAS_ADMIN, guiaParaRuta } from '@/lib/guias-admin'

export function BotonGuiaContextual() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const tab = searchParams.get('tab')

  const guiaSugerida = useMemo(() => guiaParaRuta(pathname, tab), [pathname, tab])
  const [abierto, setAbierto] = useState(false)
  const [guiaId, setGuiaId] = useState<string>(guiaSugerida.id)
  const [pasoIdx, setPasoIdx] = useState(0)

  // Al cambiar de pantalla, preseleccionar la guía correspondiente a la nueva ruta
  useEffect(() => {
    setGuiaId(guiaSugerida.id)
    setPasoIdx(0)
  }, [guiaSugerida.id])

  // Cerrar con Escape cuando el panel está abierto
  useEffect(() => {
    if (!abierto) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [abierto])

  const guia = GUIAS_ADMIN.find((g) => g.id === guiaId) ?? guiaSugerida
  const pasoActual = guia.pasos[pasoIdx] ?? guia.pasos[0]!

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        className="boton-animado inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-acento/55 bg-gradient-to-r from-[#2c2a31] to-[#433d36] px-3.5 py-1.5 text-xs font-bold text-acento shadow-xs transition-all hover:border-acento hover:from-[#fcb640] hover:to-[#e49a1e] hover:text-oscuro"
      >
        <span
          aria-hidden="true"
          className="flex size-4 items-center justify-center rounded-full border border-current text-[10px] font-bold"
        >
          ?
        </span>
        <span>Guía de esta pantalla</span>
      </button>

      {abierto && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Guía interactiva: ${guia.titulo}`}
              className="fixed inset-0 z-50 flex justify-end bg-[#1a181e]/60 backdrop-blur-md"
              onClick={(e) => {
                if (e.target === e.currentTarget) setAbierto(false)
              }}
            >
              <div className="flex h-full w-full max-w-lg flex-col rounded-l-3xl border-l border-white/80 bg-gradient-to-b from-[#fffdf9]/96 to-[#f7efe0]/96 text-texto shadow-2xl backdrop-blur-xl">
            {/* Cabecera del drawer */}
            <div className="cabecera-arquitectonica-viva flex items-start justify-between gap-3 rounded-tl-3xl border-b border-white/15 px-5 py-4 text-sobre-marca">
              <div className="space-y-1">
                <p className="text-[11px] font-bold tracking-widest text-acento uppercase">
                  Tutorial paso a paso · {guia.categoria}
                </p>
                <h2 className="text-base font-semibold leading-snug text-sobre-marca">{guia.titulo}</h2>
              </div>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar guía interactiva"
                className="cursor-pointer rounded-control border border-sobre-marca/25 px-2.5 py-1 text-xs font-semibold text-sobre-marca hover:bg-sobre-marca/10"
              >
                Cerrar
              </button>
            </div>

            {/* Selector rápido para cambiar de tutorial sin cerrar */}
            <div className="border-b border-borde bg-fondo/70 px-5 py-3">
              <label htmlFor="selector-guia-drawer" className="mb-1 block text-[11px] font-semibold tracking-wider text-tenue uppercase">
                Cambiar de proceso
              </label>
              <select
                id="selector-guia-drawer"
                value={guia.id}
                onChange={(e) => {
                  setGuiaId(e.target.value)
                  setPasoIdx(0)
                }}
                className="w-full rounded-control border border-borde bg-superficie px-3 py-1.5 text-xs font-medium text-texto"
              >
                {GUIAS_ADMIN.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.categoria} — {g.titulo}
                  </option>
                ))}
              </select>
            </div>

            {/* Contenido interactivo del tutorial */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <DiagramaAnimadoGuia guiaId={guia.id} pasoActivo={pasoIdx} onCambiarPaso={setPasoIdx} />
              <p className="text-xs leading-relaxed text-tenue">{guia.resumen}</p>

              {/* Navegador de pasos */}
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Pasos del tutorial">
                {guia.pasos.map((p, idx) => (
                  <button
                    key={p.titulo}
                    type="button"
                    role="tab"
                    aria-selected={idx === pasoIdx}
                    onClick={() => setPasoIdx(idx)}
                    className={cn(
                      'cursor-pointer rounded-control border px-2.5 py-1 text-xs font-semibold transition-colors',
                      idx === pasoIdx
                        ? 'border-oscuro bg-oscuro text-sobre-marca'
                        : idx < pasoIdx
                          ? 'border-exito/40 bg-exito-fondo text-exito'
                          : 'border-borde bg-fondo text-texto hover:border-oscuro',
                    )}
                  >
                    Paso {idx + 1}
                  </button>
                ))}
              </div>

              {/* Tarjeta del paso activo */}
              <div className="grid gap-3 rounded-tarjeta border border-marca/40 bg-fondo p-4">
                <div className="flex items-center justify-between gap-2">
                  <Insignia tono="marca">
                    Paso {pasoIdx + 1} de {guia.pasos.length}
                  </Insignia>
                  <span className="text-[11px] text-tenue">Lectura: {guia.duracion}</span>
                </div>
                <h3 className="text-base font-semibold text-texto">{pasoActual.titulo}</h3>
                <p className="text-sm leading-relaxed text-texto/90">{pasoActual.descripcion}</p>
                {pasoActual.consejo ? (
                  <div className="rounded-control border border-acento/40 bg-superficie px-3 py-2 text-xs text-texto">
                    <strong className="text-marca-fuerte">Consejo práctico:</strong> {pasoActual.consejo}
                  </div>
                ) : null}
              </div>

              {/* Vista rápida de todos los pasos del proceso */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold tracking-wider text-tenue uppercase">Resumen completo del proceso</p>
                <ol className="space-y-1.5 text-xs">
                  {guia.pasos.map((p, idx) => (
                    <li key={p.titulo}>
                      <button
                        type="button"
                        onClick={() => setPasoIdx(idx)}
                        className={cn(
                          'flex w-full cursor-pointer items-start gap-2.5 rounded-control border px-3 py-2 text-left transition-colors',
                          idx === pasoIdx
                            ? 'border-oscuro bg-oscuro/5 font-semibold text-texto'
                            : 'border-transparent hover:border-borde hover:bg-fondo',
                        )}
                      >
                        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-oscuro text-[10px] font-bold text-sobre-marca">
                          {idx + 1}
                        </span>
                        <span>{p.titulo}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>

              {guia.atajos && guia.atajos.length > 0 ? (
                <div className="rounded-control border border-borde bg-fondo/60 p-3.5 text-xs">
                  <p className="mb-1.5 font-semibold text-texto">Atajos útiles</p>
                  <ul className="list-disc space-y-1 pl-4 text-tenue">
                    {guia.atajos.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            {/* Pie con controles Anterior / Siguiente y enlace al Centro de guías */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde bg-fondo/80 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Boton
                  type="button"
                  tamano="chico"
                  variante="secundario"
                  disabled={pasoIdx === 0}
                  onClick={() => setPasoIdx((i) => Math.max(0, i - 1))}
                >
                  Anterior
                </Boton>
                {pasoIdx < guia.pasos.length - 1 ? (
                  <Boton type="button" tamano="chico" onClick={() => setPasoIdx((i) => Math.min(guia.pasos.length - 1, i + 1))}>
                    Siguiente paso
                  </Boton>
                ) : (
                  <Boton type="button" tamano="chico" onClick={() => setAbierto(false)}>
                    Entendido
                  </Boton>
                )}
              </div>

              <Link
                href="/guias"
                onClick={() => setAbierto(false)}
                className="text-xs font-semibold text-marca underline-offset-4 hover:underline"
              >
                Ver todos los tutoriales →
              </Link>
            </div>
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  )
}
