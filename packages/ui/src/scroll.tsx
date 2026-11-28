'use client'

/**
 * @module @ruiz/ui/scroll
 * Contenedores de animación y revelación progresiva al scroll mediante `IntersectionObserver`,
 * basados exclusivamente en clases CSS para respetar CSP estricta.
 */

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { cn } from './cn'

export type DireccionScroll = 'abajo' | 'arriba' | 'izquierda' | 'derecha'

const INICIAL_OCULTO: Record<DireccionScroll, string> = {
  abajo: '-translate-y-11 scale-[0.96] opacity-[0.02]',
  arriba: 'translate-y-11 scale-[0.96] opacity-[0.02]',
  izquierda: 'translate-x-10 scale-[0.97] opacity-[0.02]',
  derecha: '-translate-x-10 scale-[0.97] opacity-[0.02]',
}

const RETARDO: Record<0 | 100 | 200 | 300, string> = {
  0: 'delay-0',
  100: 'delay-100',
  200: 'delay-200',
  300: 'delay-300',
}

/**
 * Contenedor de revelación al hacer scroll (`IntersectionObserver`).
 * Prepara los elementos fuera del primer pliegue y ejecuta un descenso elástico (`animar-revelar-abajo`)
 * cada vez que entran desde abajo, sin usar estilos inline.
 */
export function RevelarScroll({
  children,
  direccion = 'abajo',
  retardo = 0,
  className,
}: {
  children: ReactNode
  direccion?: DireccionScroll
  retardo?: 0 | 100 | 200 | 300
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [fase, setFase] = useState<'visible' | 'pendiente' | 'animando'>('visible')

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = ref.current
    if (!el) return
    const rectInicial = el.getBoundingClientRect()
    if (rectInicial.top > window.innerHeight * 0.68) {
      setFase('pendiente')
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight * 0.92) {
            setFase((prev) => (prev === 'pendiente' ? 'animando' : prev))
          } else if (entry.boundingClientRect.top > window.innerHeight * 1.12) {
            setFase('pendiente')
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -28px 0px' },
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out will-change-transform motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none',
        RETARDO[retardo],
        fase === 'pendiente' && INICIAL_OCULTO[direccion],
        fase === 'animando' && (direccion === 'abajo' ? 'animar-revelar-abajo' : 'translate-x-0 translate-y-0 scale-100 opacity-100'),
        fase === 'visible' && 'translate-x-0 translate-y-0 scale-100 opacity-100',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Barra SVG de progreso de lectura/scroll de página, 100% compatible con CSP estricta. */
export function ProgresoScroll({ className }: { className?: string }) {
  const [porcentaje, setPorcentaje] = useState(0)

  useEffect(() => {
    const actualizar = () => {
      const doc = document.documentElement
      const total = doc.scrollHeight - window.innerHeight
      setPorcentaje(total > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / total) * 100))) : 0)
    }
    actualizar()
    window.addEventListener('scroll', actualizar, { passive: true })
    window.addEventListener('resize', actualizar, { passive: true })
    return () => {
      window.removeEventListener('scroll', actualizar)
      window.removeEventListener('resize', actualizar)
    }
  }, [])

  return (
    <svg
      viewBox="0 0 100 1"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn('pointer-events-none block h-0.5 w-full bg-transparent', className)}
    >
      <rect x="0" y="0" width={porcentaje} height="1" className="fill-acento transition-all duration-150" />
    </svg>
  )
}
