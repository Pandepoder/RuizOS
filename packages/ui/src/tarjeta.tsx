'use client'

/**
 * @module @ruiz/ui/tarjeta
 * Superficies estructuradas de presentación y mensajes de retroalimentación (`Tarjeta`, `Alerta`).
 */

import type { ComponentProps, ReactNode } from 'react'
import { cn } from './cn'

export function Tarjeta({ className, interactiva = false, ...props }: ComponentProps<'section'> & { interactiva?: boolean }) {
  return (
    <section
      className={cn(
        'animar-entrada tarjeta-superficie-moderna rounded-2xl border p-6 transition-all duration-200',
        interactiva && 'tarjeta-viva',
        className,
      )}
      {...props}
    />
  )
}

/** Cabecera arquitectónica unificada con gradiente vivo, retícula sutil y emblema RI de marca. */
export function EncabezadoSeccion({
  etiqueta,
  titulo,
  subtitulo,
  acciones,
  className,
  children,
}: {
  etiqueta?: ReactNode
  titulo: ReactNode
  subtitulo?: ReactNode
  acciones?: ReactNode
  className?: string
  children?: ReactNode
}) {
  return (
    <section
      className={cn(
        'animar-entrada cabecera-arquitectonica-viva relative overflow-hidden rounded-2xl border border-oscuro-suave border-l-4 border-l-acento p-6 text-sobre-marca sm:p-7',
        className,
      )}
    >
      {/* Fondo vivo arquitectónico + aura dorada + corona RI en marca de agua */}
      <div aria-hidden="true" className="cabecera-reticula-sutil pointer-events-none absolute inset-0 opacity-70" />
      <div aria-hidden="true" className="cabecera-viva-brillo pointer-events-none absolute -top-20 -right-12 size-64 rounded-full" />
      <svg
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        className="animar-flotar pointer-events-none absolute -right-4 -bottom-6 hidden size-36 text-acento/12 sm:block"
      >
        <path
          d="M22 44L36 22L60 38L84 22L98 44L88 86H32L22 44Z"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <circle cx="36" cy="18" r="4.5" fill="currentColor" />
        <circle cx="60" cy="13" r="5.5" fill="currentColor" />
        <circle cx="84" cy="18" r="4.5" fill="currentColor" />
        <path d="M30 96H90" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg>

      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          {etiqueta ? (
            <p className="inline-flex items-center gap-2 text-[11px] font-bold tracking-widest text-acento uppercase">
              <span className="pulso-anillo size-1.5 rounded-full bg-acento text-acento" aria-hidden="true" />
              <span>{etiqueta}</span>
            </p>
          ) : null}
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-sobre-marca sm:text-3xl">{titulo}</h1>
          {subtitulo ? <p className="max-w-3xl text-sm text-sobre-marca/80">{subtitulo}</p> : null}
        </div>
        {acciones ? <div className="flex shrink-0 flex-wrap items-center gap-2">{acciones}</div> : null}
      </div>
      {children ? <div className="relative z-10 mt-4 border-t border-sobre-marca/15 pt-4">{children}</div> : null}
    </section>
  )
}

const tonos = {
  error: 'border-peligro/30 bg-peligro-fondo text-peligro',
  exito: 'border-exito/30 bg-exito-fondo text-exito',
  aviso: 'border-acento/40 bg-aviso-fondo text-texto',
} as const

export function Alerta({ tono = 'error', className, children, ...props }: ComponentProps<'div'> & { tono?: keyof typeof tonos }) {
  return (
    <div
      role={tono === 'error' ? 'alert' : 'status'}
      aria-atomic="true"
      className={cn('animar-entrada flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm backdrop-blur-xs', tonos[tono], className)}
      {...props}
    >
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="mt-0.5 size-4 shrink-0">
        {tono === 'exito' ? (
          <>
            <circle cx="8" cy="8" r="6.25" className="stroke-current" strokeWidth="1.4" />
            <path d="M5.5 8.2L7.2 9.9L10.7 6.3" className="stroke-current" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </>
        ) : tono === 'aviso' ? (
          <>
            <path d="M8 2.2L14 13.2H2L8 2.2Z" className="stroke-aviso" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M8 6.4V9.4M8 11.4V11.5" className="stroke-aviso" strokeWidth="1.5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="8" cy="8" r="6.25" className="stroke-current" strokeWidth="1.4" />
            <path d="M8 4.8V8.4M8 10.9V11" className="stroke-current" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}
      </svg>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function Insignia({
  tono = 'neutro',
  punto = false,
  className,
  children,
  ...props
}: ComponentProps<'span'> & { tono?: 'neutro' | 'exito' | 'peligro' | 'aviso' | 'marca'; punto?: boolean }) {
  const clases = {
    neutro: 'bg-superficie-tenue/90 text-tenue border-borde',
    exito: 'bg-gradient-to-r from-emerald-50 to-teal-50/80 text-exito border-exito/30',
    peligro: 'bg-gradient-to-r from-rose-50 to-red-50/80 text-peligro border-peligro/30',
    aviso: 'bg-gradient-to-r from-amber-50 to-orange-50/75 text-aviso border-aviso/35',
    marca: 'bg-gradient-to-r from-amber-100/90 to-yellow-50/90 text-oscuro border-acento/65',
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide shadow-2xs', clases[tono], className)} {...props}>
      {punto ? <span className="size-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  )
}
