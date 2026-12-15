'use client'

/**
 * @module @ruiz/ui/boton
 * Botón arquitectónico institucional con variantes (`primario`, `secundario`, `peligro`, `texto`),
 * estado de carga accesible y compatibilidad con CSP estricta.
 */

import { type VariantProps, cva } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from './cn'

const estilos = cva(
  'boton-animado inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold tracking-wide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-fuerte disabled:pointer-events-none disabled:opacity-60',
  {
    variants: {
      variante: {
        // Dorado corona en degradado cálido (contraste AA); al pasar el cursor, brillo deslizante y dorado profundo con texto blanco.
        primario: 'boton-oro-gradiente text-oscuro hover:text-sobre-marca',
        secundario:
          'border border-borde-fuerte/70 bg-white/85 text-texto shadow-xs backdrop-blur-xs hover:border-marca-fuerte/70 hover:bg-marca-suave/65 hover:text-oscuro',
        peligro: 'border border-peligro/35 bg-peligro-fondo/70 text-peligro hover:border-peligro hover:bg-peligro hover:text-white',
        texto: 'text-editorial underline-offset-4 hover:text-marca-fuerte hover:underline',
      },
      tamano: { normal: 'h-10 px-5 text-sm', chico: 'h-8.5 px-3.5 text-xs sm:text-sm' },
    },
    defaultVariants: { variante: 'primario', tamano: 'normal' },
  },
)

export type PropsBoton = ComponentProps<'button'> &
  VariantProps<typeof estilos> & {
    cargando?: boolean
  }

export function Boton({ className, variante, tamano, type = 'button', cargando = false, disabled, children, ...props }: PropsBoton) {
  return (
    <button
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={cn(estilos({ variante, tamano }), className)}
      {...props}
    >
      {cargando ? (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-4 animate-spin">
          <circle cx="12" cy="12" r="9" className="stroke-current/25" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" className="stroke-current" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : null}
      {children}
    </button>
  )
}
