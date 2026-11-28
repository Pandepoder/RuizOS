'use client'
import { IconoFlecha, cn } from '@ruiz/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { BannerPromocional } from '@/lib/editorial-desarrollos'

export function CarruselPromocionesTya({ banners }: { banners: BannerPromocional[] }) {
  const [actual, setActual] = useState(0)
  const [pausado, setPausado] = useState(false)
  const [pausaManual, setPausaManual] = useState(false)
  const [movimientoReducido, setMovimientoReducido] = useState(false)
  const total = banners.length
  const idx = total > 0 ? actual % total : 0
  const activo = banners[idx]

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setMovimientoReducido(mq.matches)
    const alCambiar = () => setMovimientoReducido(mq.matches)
    mq.addEventListener('change', alCambiar)
    return () => mq.removeEventListener('change', alCambiar)
  }, [])

  useEffect(() => {
    if (total <= 1 || pausado || pausaManual || movimientoReducido) return
    const timer = window.setInterval(() => {
      setActual((v) => (v + 1) % total)
    }, 5500)
    return () => window.clearInterval(timer)
  }, [total, pausado, pausaManual, movimientoReducido])

  if (!activo) return null

  return (
    <section
      aria-label="Campañas y avisos destacados"
      aria-roledescription="carrusel"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPausado(false)
      }}
      className="relative h-[420px] w-full overflow-hidden border-y border-oscuro-suave bg-oscuro text-sobre-marca sm:h-[460px]"
    >
      {banners.map((b, i) => (
        <div
          key={b.id}
          aria-hidden={i !== idx}
          className={cn(
            'absolute inset-0 transition-opacity duration-700 ease-in-out',
            i === idx ? 'z-10 opacity-100' : 'pointer-events-none z-0 opacity-0',
          )}
        >
          <img src={b.imagen} alt={b.titulo} className="size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-r from-oscuro/90 via-oscuro/62 to-oscuro/35" />
        </div>
      ))}

      <div className="relative z-20 mx-auto flex h-full max-w-6xl items-center px-14 sm:px-16">
        <div className="max-w-2xl space-y-4">
          <p className="text-xs font-bold tracking-[0.22em] text-acento uppercase">{activo.eyebrow}</p>
          <h2 className="sombra-texto-hero text-2xl font-bold tracking-tight text-sobre-marca uppercase sm:text-4xl">
            {activo.titulo}
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-sobre-marca/85 sm:text-base">{activo.subtitulo}</p>
          <div className="pt-2">
            <Link
              href={activo.ctaHref}
              className="boton-animado inline-flex items-center gap-2 border border-acento bg-acento px-6 py-3 text-xs font-bold tracking-wider text-oscuro uppercase hover:border-sobre-marca hover:bg-sobre-marca"
            >
              <span>{activo.ctaTexto}</span>
              <IconoFlecha className="size-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {total > 1 ? (
        <>
          <button
            type="button"
            onClick={() => setActual((v) => (v - 1 + total) % total)}
            aria-label="Banner anterior"
            className="boton-animado absolute top-1/2 left-3 z-30 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center border border-acento/60 bg-oscuro/75 text-xl font-medium text-acento hover:bg-acento hover:text-oscuro sm:left-5"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => setActual((v) => (v + 1) % total)}
            aria-label="Siguiente banner"
            className="boton-animado absolute top-1/2 right-3 z-30 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center border border-acento/60 bg-oscuro/75 text-xl font-medium text-acento hover:bg-acento hover:text-oscuro sm:right-5"
          >
            ›
          </button>

          <div className="absolute inset-x-0 bottom-5 z-30 flex items-center justify-center gap-2" role="group" aria-label="Seleccionar banner">
            <button
              type="button"
              onClick={() => setPausaManual((v) => !v)}
              aria-pressed={pausaManual}
              aria-label={pausaManual ? 'Reanudar presentación' : 'Pausar presentación'}
              className="boton-animado mr-1 inline-flex cursor-pointer items-center justify-center border border-sobre-marca/30 bg-oscuro/80 px-2 py-0.5 text-[11px] font-semibold text-sobre-marca hover:border-acento hover:text-acento"
            >
              {pausaManual ? 'Reanudar' : 'Pausar'}
            </button>
            {banners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                aria-current={i === idx ? 'true' : undefined}
                aria-label={`Banner ${i + 1}: ${b.titulo}`}
                onClick={() => setActual(i)}
                className={cn(
                  'min-h-6 cursor-pointer rounded-full p-2 transition-all duration-300',
                  i === idx ? 'w-9 bg-acento' : 'w-6 bg-sobre-marca/55 hover:bg-acento/80',
                )}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}
