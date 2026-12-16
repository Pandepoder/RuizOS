'use client'

/**
 * @module @ruiz/ui/webri
 * Componentes interactivos de la identidad institucional Ruiz Inmobiliaria (`webRi`):
 * contador animado (`ContadorAnimado`) y visor de imágenes a pantalla completa (`VisorImagenLightbox`),
 * implementados 100 % sin atributos `style=` inline para cumplir CSP estricta y WCAG 2.1 AA.
 */

import { useEffect, useRef, useState, type TouchEvent } from 'react'
import { createPortal } from 'react-dom'
import { cn } from './cn'
import { IconoCerrar } from './iconos'

/**
 * Contador numérico animado al entrar en el viewport (`IntersectionObserver`).
 * Respeta `prefers-reduced-motion` y muestra siempre el valor objetivo en SSR.
 */
export function ContadorAnimado({
  valor,
  duracionMs = 1500,
  sufijo = '',
  className,
}: {
  valor: number
  duracionMs?: number
  sufijo?: string
  className?: string
}) {
  const [mostrado, setMostrado] = useState(valor)
  const ref = useRef<HTMLSpanElement>(null)
  const animado = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el || animado.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMostrado(valor)
      return
    }

    let frame = 0
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || animado.current) return
        animado.current = true
        observer.disconnect()
        const inicio = performance.now()
        const paso = (ahora: number) => {
          const progreso = Math.min(1, (ahora - inicio) / duracionMs)
          const suavizado = 1 - Math.pow(1 - progreso, 3)
          setMostrado(Math.round(valor * suavizado))
          if (progreso < 1) {
            frame = window.requestAnimationFrame(paso)
          }
        }
        setMostrado(0)
        frame = window.requestAnimationFrame(paso)
      },
      { threshold: 0.25 },
    )

    observer.observe(el)
    return () => {
      observer.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [valor, duracionMs])

  return (
    <span ref={ref} className={cn('cifra', className)}>
      {mostrado.toLocaleString('es-MX')}
      {sufijo}
    </span>
  )
}

export interface ImagenLightboxItem {
  src: string
  alt: string
}

const UMBRAL_SWIPE_PX = 40

/**
 * Visor modal de imágenes a pantalla completa con soporte de teclado (`Escape`,
 * `ArrowLeft`, `ArrowRight`) y gestos táctiles, sin estilos inline.
 */
export function VisorImagenLightbox({
  imagenes,
  indice,
  alCambiarIndice,
  alCerrar,
  etiqueta = 'Galería a pantalla completa',
}: {
  imagenes: readonly ImagenLightboxItem[]
  indice: number
  alCambiarIndice: (siguiente: number) => void
  alCerrar: () => void
  etiqueta?: string
}) {
  const refCerrar = useRef<HTMLButtonElement>(null)
  const inicioToqueX = useRef<number | null>(null)
  const actual = imagenes[indice]

  useEffect(() => {
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.documentElement.classList.add('ri-scroll-lock')
    refCerrar.current?.focus()
    return () => {
      document.documentElement.classList.remove('ri-scroll-lock')
      previo?.focus()
    }
  }, [])

  useEffect(() => {
    const alTecla = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        alCerrar()
      } else if (ev.key === 'ArrowLeft' && imagenes.length > 1) {
        ev.preventDefault()
        alCambiarIndice(indice === 0 ? imagenes.length - 1 : indice - 1)
      } else if (ev.key === 'ArrowRight' && imagenes.length > 1) {
        ev.preventDefault()
        alCambiarIndice(indice === imagenes.length - 1 ? 0 : indice + 1)
      }
    }

    window.addEventListener('keydown', alTecla)
    return () => {
      window.removeEventListener('keydown', alTecla)
    }
  }, [indice, imagenes.length, alCambiarIndice, alCerrar])

  if (!actual) return null

  const anterior = () => alCambiarIndice(indice === 0 ? imagenes.length - 1 : indice - 1)
  const siguiente = () => alCambiarIndice(indice === imagenes.length - 1 ? 0 : indice + 1)

  const alInicioToque = (ev: TouchEvent<HTMLDivElement>) => {
    inicioToqueX.current = ev.touches[0]?.clientX ?? null
  }

  const alFinToque = (ev: TouchEvent<HTMLDivElement>) => {
    const inicio = inicioToqueX.current
    inicioToqueX.current = null
    const fin = ev.changedTouches[0]?.clientX
    if (inicio === null || fin === undefined || imagenes.length < 2) return
    const delta = fin - inicio
    if (Math.abs(delta) < UMBRAL_SWIPE_PX) return
    if (delta < 0) siguiente()
    else anterior()
  }

  const dialogo = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={etiqueta}
      onClick={alCerrar}
      onTouchStart={alInicioToque}
      onTouchEnd={alFinToque}
      className="animar-backdrop-ri fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-xs sm:p-8"
    >
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 py-4 sm:px-8">
        <span className="cifra rounded-full bg-oscuro/80 px-3.5 py-1.5 text-xs font-medium text-sobre-marca">
          {indice + 1} / {imagenes.length}
        </span>
        <button
          ref={refCerrar}
          type="button"
          onClick={(ev) => {
            ev.stopPropagation()
            alCerrar()
          }}
          aria-label="Cerrar vista ampliada"
          className="pointer-events-auto inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-oscuro/85 text-sobre-marca transition-colors hover:bg-acento hover:text-oscuro focus-visible:outline-2 focus-visible:outline-acento"
        >
          <IconoCerrar className="size-5" />
        </button>
      </div>

      {imagenes.length > 1 ? (
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation()
            anterior()
          }}
          aria-label="Imagen anterior"
          className="fixed left-3 top-1/2 z-20 inline-flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-sobre-marca/90 text-oscuro shadow-lg transition-transform hover:scale-105 hover:bg-acento sm:left-6 sm:size-12"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-6">
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : null}

      <div
        key={actual.src}
        onClick={(ev) => ev.stopPropagation()}
        className="animar-lightbox-ri relative flex max-h-[85vh] max-w-[92vw] flex-col items-center justify-center gap-3"
      >
        <img
          src={actual.src}
          alt={actual.alt}
          className="max-h-[80vh] max-w-full rounded-xl object-contain shadow-2xl"
        />
        <p className="text-center text-xs text-sobre-marca/85 sm:text-sm" aria-live="polite">
          {actual.alt}
        </p>
      </div>

      {imagenes.length > 1 ? (
        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation()
            siguiente()
          }}
          aria-label="Imagen siguiente"
          className="fixed right-3 top-1/2 z-20 inline-flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-sobre-marca/90 text-oscuro shadow-lg transition-transform hover:scale-105 hover:bg-acento sm:right-6 sm:size-12"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-6">
            <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : null}
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(dialogo, document.body) : dialogo
}
