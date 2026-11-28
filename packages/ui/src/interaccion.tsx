'use client'

/**
 * @module @ruiz/ui/interaccion
 * Primitivas interactivas de cliente (`BotonCopiar`, indicadores y utilidades de feedback)
 * diseñadas sin estilos inline.
 */

import { useEffect, useState } from 'react'
import { cn } from './cn'

export function BotonCopiar({ texto, etiqueta = 'Copiar', className }: { texto: string; etiqueta?: string; className?: string }) {
  const [copiado, setCopiado] = useState(false)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    } catch {
      setCopiado(false)
    }
  }

  return (
    <button
      type="button"
      onClick={copiar}
      className={cn(
        'boton-animado inline-flex cursor-pointer items-center gap-1 rounded-control border border-borde bg-superficie px-2 py-0.5 text-[11px] font-medium text-tenue hover:border-borde-fuerte hover:text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-fuerte',
        copiado && 'border-exito/40 bg-exito-fondo text-exito',
        className,
      )}
    >
      {copiado ? 'Copiado' : etiqueta}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {copiado ? 'Copiado al portapapeles' : ''}
      </span>
    </button>
  )
}

export function MedidorPassword({ password, minimo = 12, id }: { password: string; minimo?: number; id?: string }) {
  const longitudOk = password.length >= minimo
  const mayusculaOk = /[A-Z]/.test(password)
  const numeroOSimboloOk = /[\d\W]/.test(password)
  const nivel = [longitudOk, mayusculaOk, numeroOSimboloOk].filter(Boolean).length

  return (
    <div id={id} className="grid gap-1.5 text-xs">
      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
        <span className={cn('h-1.5 rounded-full transition-colors', nivel >= 1 ? (nivel === 1 ? 'bg-aviso' : 'bg-exito') : 'bg-borde')} />
        <span className={cn('h-1.5 rounded-full transition-colors', nivel >= 2 ? 'bg-exito' : 'bg-borde')} />
        <span className={cn('h-1.5 rounded-full transition-colors', nivel >= 3 ? 'bg-marca' : 'bg-borde')} />
      </div>
      <p className="text-tenue">
        <span className={longitudOk ? 'font-medium text-exito' : ''}>{longitudOk ? '✓' : '○'} {minimo}+ caracteres</span>
        {' · '}
        <span className={mayusculaOk ? 'font-medium text-exito' : ''}>{mayusculaOk ? '✓' : '○'} Mayúscula</span>
        {' · '}
        <span className={numeroOSimboloOk ? 'font-medium text-exito' : ''}>{numeroOSimboloOk ? '✓' : '○'} Número o símbolo</span>
      </p>
    </div>
  )
}

function formatearRestante(ms: number): string {
  if (ms <= 0) return 'Vigencia expirada'
  const seg = Math.floor(ms / 1000)
  const dias = Math.floor(seg / 86400)
  const horas = Math.floor((seg % 86400) / 3600)
  const mins = Math.floor((seg % 3600) / 60)
  const s = seg % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return dias > 0 ? `${dias}d ${pad(horas)}:${pad(mins)}:${pad(s)}` : `${pad(horas)}:${pad(mins)}:${pad(s)}`
}

/** Reloj en vivo para vigencia de apartados (sin discrepancia de hidratación SSR). */
export function CuentaRegresiva({ fechaLimiteIso, etiqueta = 'Vigencia de apartado', className }: { fechaLimiteIso: string; etiqueta?: string; className?: string }) {
  const [restante, setRestante] = useState<string | null>(null)

  useEffect(() => {
    const objetivo = new Date(fechaLimiteIso).getTime()
    if (Number.isNaN(objetivo)) return
    const actualizar = () => setRestante(formatearRestante(objetivo - Date.now()))
    actualizar()
    const id = window.setInterval(actualizar, 1000)
    return () => window.clearInterval(id)
  }, [fechaLimiteIso])

  return (
    <span
      role="timer"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-acento/40 bg-aviso-fondo px-2.5 py-0.5 text-xs font-medium text-aviso',
        className,
      )}
    >
      <span className="estado-latido size-1.5 rounded-full bg-aviso" aria-hidden="true" />
      <span>{etiqueta}:</span>
      <span className="cifra font-semibold">{restante ?? 'Calculando…'}</span>
    </span>
  )
}
