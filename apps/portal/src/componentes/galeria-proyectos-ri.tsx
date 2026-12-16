'use client'

/**
 * @module portal/galeria-proyectos-ri
 * Carrusel editorial con arcos curvos de `webRi` (versión móvil con swipe táctil,
 * versión escritorio multi-tarjeta circular con escalado y `VisorImagenLightbox`),
 * 100 % libre de atributos `style=` inline para cumplir CSP estricta y WCAG 2.1 AA.
 */

import { type ImagenLightboxItem, VisorImagenLightbox, cn } from '@ruiz/ui'
import { useCallback, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react'

const UMBRAL_SWIPE_PX = 40

function envolverIndice(indice: number, total: number): number {
  return ((indice % total) + total) % total
}

export function GaleriaProyectosRi({ imagenes }: { imagenes: readonly ImagenLightboxItem[] }) {
  const [activo, setActivo] = useState(0)
  const [visorAbierto, setVisorAbierto] = useState(false)
  const inicioToqueX = useRef<number | null>(null)
  const cerrarVisor = useCallback(() => setVisorAbierto(false), [])

  if (imagenes.length === 0) return null

  const total = imagenes.length
  const imagenActual = imagenes[activo]!

  const anterior = () => setActivo((prev) => envolverIndice(prev - 1, total))
  const siguiente = () => setActivo((prev) => envolverIndice(prev + 1, total))

  const alTecla = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'ArrowLeft') {
      ev.preventDefault()
      anterior()
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault()
      siguiente()
    }
  }

  const alInicioToque = (ev: TouchEvent<HTMLDivElement>) => {
    inicioToqueX.current = ev.touches[0]?.clientX ?? null
  }

  const alFinToque = (ev: TouchEvent<HTMLDivElement>) => {
    const inicio = inicioToqueX.current
    inicioToqueX.current = null
    const fin = ev.changedTouches[0]?.clientX
    if (inicio === null || fin === undefined) return
    const delta = fin - inicio
    if (Math.abs(delta) < UMBRAL_SWIPE_PX) return
    if (delta < 0) siguiente()
    else anterior()
  }

  // Cinco ranuras visibles alrededor del índice activo en escritorio (sin inline styles).
  const ranurasEscritorio = ([-2, -1, 0, 1, 2] as const).map((desplazamiento) => ({
    desplazamiento,
    indiceReal: envolverIndice(activo + desplazamiento, total),
    imagen: imagenes[envolverIndice(activo + desplazamiento, total)]!,
  }))

  return (
    <>
      <div
        role="region"
        aria-roledescription="carrusel"
        aria-label="Galería de proyectos. Usa las flechas del teclado para cambiar de imagen."
        tabIndex={0}
        onKeyDown={alTecla}
        className="relative w-full max-w-[1440px] rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-acento"
      >
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          Imagen {activo + 1} de {total}
        </p>

        {/* Vista móvil con swipe táctil */}
        <div
          className="relative mx-auto flex w-full max-w-[380px] touch-pan-y items-center justify-center px-5 md:hidden"
          onTouchStart={alInicioToque}
          onTouchEnd={alFinToque}
        >
          <img
            key={imagenActual.src}
            src={imagenActual.src}
            alt={imagenActual.alt}
            loading="lazy"
            className="animar-entrada h-[235px] w-full rounded-2xl object-cover shadow-md"
          />

          <button
            type="button"
            onClick={() => setVisorAbierto(true)}
            aria-label={`Ver ${imagenActual.alt} en pantalla completa`}
            className="absolute inset-y-0 right-5 left-5 z-10 flex cursor-zoom-in items-end justify-end rounded-2xl p-2.5"
          >
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-superficie/92 text-oscuro shadow-md">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-4">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>

          <button
            type="button"
            onClick={anterior}
            aria-label="Imagen anterior"
            className="absolute top-1/2 left-8 z-20 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-superficie/92 text-oscuro shadow-lg transition-transform hover:scale-105 active:scale-95"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-5">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <button
            type="button"
            onClick={siguiente}
            aria-label="Imagen siguiente"
            className="absolute top-1/2 right-8 z-20 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-superficie/92 text-oscuro shadow-lg transition-transform hover:scale-105 active:scale-95"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-5">
              <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>

        {/* Vista escritorio: cinta panorámica con arcos blancos superior e inferior (sello visual webRi) */}
        <div className="relative hidden h-[360px] w-full overflow-hidden md:block">
          <div aria-hidden="true" className="pointer-events-none absolute -top-11 left-0 z-20 h-22 w-full rounded-[50%] bg-fondo" />

          <div className="relative flex h-full w-full items-center justify-center gap-6 px-14">
            {ranurasEscritorio.map(({ desplazamiento, indiceReal, imagen }) => {
              const esCentral = desplazamiento === 0
              const esContigua = Math.abs(desplazamiento) === 1
              return (
                <div
                  key={imagen.src}
                  className={cn(
                    'relative shrink-0 overflow-hidden rounded-2xl transition-[width,height,transform,opacity,box-shadow] duration-500 ease-out',
                    esCentral && 'z-10 h-[290px] w-[390px] scale-100 opacity-100 shadow-xl ring-1 ring-acento/40',
                    esContigua && 'h-[256px] w-[296px] scale-95 opacity-70 hover:scale-[0.98] hover:opacity-95',
                    !esCentral && !esContigua && 'hidden h-[222px] w-[232px] scale-90 opacity-40 hover:opacity-75 xl:block',
                  )}
                >
                  <img
                    src={imagen.src}
                    alt={imagen.alt}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-700 ease-out hover:scale-[1.03]"
                  />

                  {esCentral ? (
                    <button
                      type="button"
                      onClick={() => setVisorAbierto(true)}
                      aria-label={`Ver ${imagen.alt} en pantalla completa`}
                      className="group/zoom absolute inset-0 flex cursor-zoom-in items-end justify-end p-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-acento"
                    >
                      <span className="inline-flex size-10 translate-y-1 items-center justify-center rounded-full bg-superficie/92 text-oscuro opacity-0 shadow-md transition-all duration-300 group-hover/zoom:translate-y-0 group-hover/zoom:opacity-100 group-focus-visible/zoom:translate-y-0 group-focus-visible/zoom:opacity-100">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-5">
                          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActivo(indiceReal)}
                      aria-label={`Centrar ${imagen.alt}`}
                      className="absolute inset-0 cursor-pointer"
                    />
                  )}
                </div>
              )
            })}

            <button
              type="button"
              onClick={anterior}
              aria-label="Imagen anterior"
              className="absolute top-1/2 left-6 z-30 inline-flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-superficie/92 text-oscuro shadow-lg transition-transform hover:scale-105 hover:bg-acento active:scale-95"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-7">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            <button
              type="button"
              onClick={siguiente}
              aria-label="Imagen siguiente"
              className="absolute top-1/2 right-6 z-30 inline-flex size-12 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-superficie/92 text-oscuro shadow-lg transition-transform hover:scale-105 hover:bg-acento active:scale-95"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-7">
                <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <div aria-hidden="true" className="pointer-events-none absolute -bottom-11 left-0 z-20 h-22 w-full rounded-[50%] bg-fondo" />
        </div>

        {/* Indicadores de página */}
        <div role="group" aria-label="Elegir imagen de la galería" className="mt-4 flex items-center justify-center gap-1 md:mt-2">
          {imagenes.map((imagen, indice) => {
            const esActivo = indice === activo
            return (
              <button
                key={imagen.src}
                type="button"
                onClick={() => setActivo(indice)}
                aria-label={`Ver imagen ${indice + 1} de ${total}`}
                aria-current={esActivo ? 'true' : undefined}
                className="group/dot cursor-pointer rounded-full p-2"
              >
                <span
                  className={cn(
                    'block h-2 rounded-full transition-all duration-300',
                    esActivo ? 'w-8 bg-acento' : 'w-2 bg-oscuro/25 group-hover/dot:bg-oscuro/60',
                  )}
                />
              </button>
            )
          })}
        </div>
      </div>

      {visorAbierto ? (
        <VisorImagenLightbox
          imagenes={imagenes}
          indice={activo}
          alCambiarIndice={setActivo}
          alCerrar={cerrarVisor}
          etiqueta="Galería de proyectos a pantalla completa"
        />
      ) : null}
    </>
  )
}
