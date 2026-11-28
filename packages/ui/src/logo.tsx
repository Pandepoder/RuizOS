'use client'

/**
 * @module @ruiz/ui/logo
 * Identidad gráfica SVG institucional (`IsotipoRuiz`, `LogotipoRuiz`) renderizada sin
 * recursos externos ni estilos inline.
 */

import { cn } from './cn'

/** Isotipo arquitectónico rectilíneo en SVG (sin recursos de terceros ni estilos inline). */
export function IsotipoRuiz({ className, claro = false }: { className?: string; claro?: boolean }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" className={cn('size-9 shrink-0', className)}>
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="2"
        className={claro ? 'fill-oscuro stroke-sobre-marca/30' : 'fill-oscuro stroke-oscuro'}
        strokeWidth="1.5"
      />
      <path d="M9 26V14.5L18 9L27 14.5V26H9Z" className="stroke-sobre-marca/90" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M14.5 26V18.5H21.5V26" className="stroke-sobre-marca/85" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M18 9V14.5M9 20.5H14.5M21.5 20.5H27" className="stroke-acento" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function LogotipoRuiz({ subtitulo, claro = false, className }: { subtitulo?: string; claro?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <IsotipoRuiz claro={claro} />
      <span className="grid leading-tight">
        <span className={cn('text-sm font-bold tracking-[0.14em] uppercase', claro ? 'text-sobre-marca' : 'text-texto')}>
          Ruiz Inmobiliaria
        </span>
        {subtitulo ? (
          <span className={cn('text-[10px] font-medium tracking-[0.18em] uppercase', claro ? 'text-acento' : 'text-tenue')}>{subtitulo}</span>
        ) : null}
      </span>
    </span>
  )
}

export function SelloSeguridad({ texto = 'Operación cifrada y auditable', className }: { texto?: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xs border border-acento/60 bg-marca-suave px-2.5 py-1 text-xs font-medium text-oscuro',
        className,
      )}
    >
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5 shrink-0">
        <path
          d="M8 1.5L13 3.5V7.5C13 10.9 10.9 13.7 8 14.5C5.1 13.7 3 10.9 3 7.5V3.5L8 1.5Z"
          className="stroke-current"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M5.8 8.1L7.3 9.6L10.3 6.5" className="stroke-current" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{texto}</span>
    </span>
  )
}
