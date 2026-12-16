'use client'

/**
 * @module @ruiz/ui/galeria
 * Galería y fondo arquitectónico (`FondoCrossfade`) con transición de doble capa y efecto
 * Ken Burns sin atributos `style` en línea para cumplir CSP estricta.
 */

import { useEffect, useState } from 'react'
import { cn } from './cn'

export interface ImagenGaleria {
  src: string
  alt: string
  titulo?: string
  subtitulo?: string
}

/**
 * Fondo arquitectónico a pantalla completa con crossfade simultáneo de doble capa y movimiento
 * Ken Burns automático (100% compatible con CSP estricta, sin atributos `style`).
 */
export function FondoCrossfade({
  imagenes,
  intervaloMs = 5500,
  className,
}: {
  imagenes: ImagenGaleria[]
  intervaloMs?: number
  className?: string
}) {
  const [indice, setIndice] = useState(0)
  const total = imagenes.length
  const actualIdx = total > 0 ? indice % total : 0

  useEffect(() => {
    if (total <= 1 || intervaloMs <= 0) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      setIndice((i) => (i + 1) % total)
    }, intervaloMs)
    return () => window.clearInterval(timer)
  }, [total, intervaloMs])

  if (total === 0) return null

  return (
    <div className={cn('pointer-events-none absolute inset-0 overflow-hidden select-none', className)} aria-hidden="true">
      {imagenes.map((img, i) => {
        const activa = i === actualIdx
        return (
          <div
            key={img.src + String(i)}
            className={cn(
              'absolute inset-0 transition-opacity duration-1000 ease-in-out',
              activa ? 'z-10 opacity-100' : 'z-0 opacity-0',
            )}
          >
            <img src={img.src} alt="" className={cn('size-full object-cover', activa && 'animar-kenburns')} />
          </div>
        )
      })}
    </div>
  )
}

/**
 * Carrusel de fotografías de inmuebles con transición vertical de arriba hacia abajo (`vertical`)
 * o crossfade clásico, movimiento automático, pausa al cursor y botones con animación táctil.
 */
export function GaleriaInmueble({
  imagenes,
  aspecto = 'aspect-[16/10]',
  miniaturas = false,
  autoPlayMs = 5000,
  desfaseMs = 0,
  animacion = 'vertical',
  className,
}: {
  imagenes: ImagenGaleria[]
  aspecto?: string
  miniaturas?: boolean
  autoPlayMs?: number
  desfaseMs?: number
  animacion?: 'vertical' | 'crossfade'
  className?: string
}) {
  const [estado, setEstado] = useState<{ actual: number; previo: number | null }>({ actual: 0, previo: null })
  const [pausaManual, setPausaManual] = useState(false)
  const [pausaInteraccion, setPausaInteraccion] = useState(false)
  const pausadoEfectivo = pausaManual || pausaInteraccion

  const total = imagenes.length
  const actualIdx = total > 0 ? estado.actual % total : 0
  const previoIdx = estado.previo !== null && total > 0 ? estado.previo % total : null
  const actual = imagenes[actualIdx]

  useEffect(() => {
    if (total <= 1 || pausadoEfectivo || autoPlayMs <= 0) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let intervalId: number | undefined
    const delayId = window.setTimeout(() => {
      if (desfaseMs > 0) {
        setEstado((s) => ({ actual: (s.actual + 1) % total, previo: s.actual % total }))
      }
      intervalId = window.setInterval(() => {
        setEstado((s) => ({ actual: (s.actual + 1) % total, previo: s.actual % total }))
      }, autoPlayMs)
    }, Math.max(0, desfaseMs))

    return () => {
      window.clearTimeout(delayId)
      if (intervalId !== undefined) window.clearInterval(intervalId)
    }
  }, [total, pausadoEfectivo, autoPlayMs, desfaseMs])

  if (!actual) return null

  const irA = (nuevo: number) => {
    const objetivo = ((nuevo % total) + total) % total
    setEstado((s) => (s.actual === objetivo ? s : { actual: objetivo, previo: s.actual }))
  }

  return (
    <div
      className={cn('group relative grid gap-2.5', className)}
      onMouseEnter={() => setPausaInteraccion(true)}
      onMouseLeave={() => setPausaInteraccion(false)}
      onFocus={() => setPausaInteraccion(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPausaInteraccion(false)
        }
      }}
    >
      <div className={cn('relative overflow-hidden rounded-2xl border border-borde bg-oscuro', aspecto)}>
        {imagenes.map((img, i) => {
          const activa = i === actualIdx
          const saliente = i === previoIdx && !activa
          return (
            <div
              key={img.src + String(i)}
              aria-hidden={!activa}
              className={cn(
                'absolute inset-0 transition-[opacity,transform] duration-700 ease-out',
                activa && animacion === 'vertical' && 'z-20 translate-y-0 opacity-100',
                activa && animacion === 'crossfade' && 'z-20 opacity-100 duration-1000',
                saliente && animacion === 'vertical' && 'z-10 translate-y-6 opacity-0',
                saliente && animacion === 'crossfade' && 'z-10 opacity-0 duration-1000',
                !activa && !saliente && (animacion === 'vertical' ? 'pointer-events-none z-0 -translate-y-4 opacity-0' : 'pointer-events-none z-0 opacity-0'),
              )}
            >
              <div className={cn('size-full transition-transform duration-700 ease-out group-hover:scale-[1.03]', activa && animacion === 'crossfade' && 'animar-kenburns')}>
                <img
                  src={img.src}
                  alt={img.alt}
                  className="size-full object-cover"
                />
              </div>
            </div>
          )
        })}

        {(actual.titulo || actual.subtitulo) ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-linear-to-t from-oscuro/90 via-oscuro/45 to-transparent p-4 pt-12 text-sobre-marca sm:p-5">
            {actual.titulo ? (
              <p className="text-[11px] font-semibold tracking-wider text-acento uppercase">{actual.titulo}</p>
            ) : null}
            {actual.subtitulo ? <p className="mt-0.5 text-sm font-medium leading-snug">{actual.subtitulo}</p> : null}
          </div>
        ) : null}

        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={() => irA(actualIdx - 1)}
              aria-label="Imagen anterior"
              className="boton-animado absolute top-1/2 left-2.5 z-30 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-sobre-marca/25 bg-oscuro/75 text-base font-medium text-sobre-marca opacity-90 backdrop-blur-sm hover:border-acento hover:bg-acento hover:text-oscuro hover:opacity-100"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => irA(actualIdx + 1)}
              aria-label="Siguiente imagen"
              className="boton-animado absolute top-1/2 right-2.5 z-30 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-sobre-marca/25 bg-oscuro/75 text-base font-medium text-sobre-marca opacity-90 backdrop-blur-sm hover:border-acento hover:bg-acento hover:text-oscuro hover:opacity-100"
            >
              ›
            </button>

            {autoPlayMs > 0 ? (
              <button
                type="button"
                aria-pressed={pausaManual}
                aria-label={pausaManual ? 'Reanudar presentación' : 'Pausar presentación'}
                onClick={() => setPausaManual((p) => !p)}
                className="boton-animado absolute top-3 left-3 z-30 inline-flex h-7 cursor-pointer items-center justify-center rounded-lg border border-sobre-marca/20 bg-oscuro/75 px-2.5 text-[11px] font-medium text-sobre-marca backdrop-blur-sm hover:border-acento hover:bg-acento hover:text-oscuro"
              >
                {pausaManual ? 'Reanudar' : 'Pausar'}
              </button>
            ) : null}

            <div className="absolute top-3 right-3 z-30 rounded-lg border border-sobre-marca/20 bg-oscuro/75 px-2.5 py-0.5 text-[11px] font-medium text-sobre-marca backdrop-blur-sm">
              <span className="cifra">
                {actualIdx + 1} / {total}
              </span>
            </div>

            <div className="absolute right-4 bottom-2 z-30 flex items-center gap-0.5" role="group" aria-label="Seleccionar imagen">
              {imagenes.map((img, i) => (
                <button
                  key={img.src + String(i)}
                  type="button"
                  aria-current={i === actualIdx ? 'true' : undefined}
                  aria-label={`Ver imagen ${i + 1}`}
                  onClick={() => irA(i)}
                  className="boton-animado inline-flex min-h-6 min-w-6 cursor-pointer items-center justify-center p-1.5"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'block h-1.5 rounded-full transition-all duration-300',
                      i === actualIdx ? 'w-6 bg-acento' : 'w-2 bg-sobre-marca/55 hover:bg-acento/80',
                    )}
                  />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>

      {miniaturas && total > 1 ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {imagenes.map((img, i) => (
            <button
              key={img.src + String(i)}
              type="button"
              onClick={() => irA(i)}
              aria-current={i === actualIdx ? 'true' : undefined}
              aria-label={`Miniatura ${i + 1}: ${img.alt}`}
              className={cn(
                'boton-animado cursor-pointer overflow-hidden rounded-xl border',
                i === actualIdx ? 'border-acento ring-2 ring-acento/40' : 'border-borde opacity-70 hover:opacity-100',
              )}
            >
              <img src={img.src} alt="" className="aspect-[16/10] w-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
