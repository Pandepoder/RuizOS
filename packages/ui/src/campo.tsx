/**
 * @module @ruiz/ui/campo
 * Controles de formulario estilizados (`Entrada`, `Seleccion`, `AreaTexto`, `Campo`)
 * vinculados con etiqueta y texto de ayuda accesible.
 */

import type { ComponentProps, ReactNode } from 'react'
import { cn } from './cn'

const control =
  'h-10 w-full rounded-xl border border-borde-fuerte/75 bg-white/90 px-3.5 text-sm text-texto placeholder:text-tenue shadow-2xs transition-all duration-200 hover:border-marca-fuerte/70 hover:bg-white focus-visible:border-marca-fuerte focus-visible:bg-white focus-visible:ring-3 focus-visible:ring-acento/25 focus-visible:outline-none aria-[invalid=true]:border-peligro aria-[invalid=true]:focus-visible:ring-peligro/25 disabled:opacity-60'

export function Entrada({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(control, className)} {...props} />
}

export function Seleccion({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(control, className)} {...props} />
}

export function AreaTexto({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'h-auto min-h-20 py-2', className)} {...props} />
}

/** Etiqueta + control + ayuda/error. El control va como hijo y debe llevar el mismo `id` que `htmlFor`. */
export function Campo({
  etiqueta,
  htmlFor,
  ayuda,
  error,
  children,
}: {
  etiqueta: string
  htmlFor: string
  ayuda?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-texto">
        {etiqueta}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs font-medium text-peligro">
          {error}
        </p>
      ) : null}
      {ayuda ? (
        <p id={`${htmlFor}-ayuda`} className="text-xs text-tenue">
          {ayuda}
        </p>
      ) : null}
    </div>
  )
}
