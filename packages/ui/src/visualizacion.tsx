'use client'

/**
 * @module @ruiz/ui/visualizacion
 * Componentes de visualización de datos y métricas en SVG puro (`BarraProgreso`, etc.)
 * sin estilos inline.
 */

import { cn } from './cn'

/** Barra de progreso en SVG puro (sin inline style, compatible con CSP estricta). */
export function BarraProgreso({
  porcentaje,
  etiqueta,
  detalle,
  className,
}: {
  porcentaje: number
  etiqueta?: string
  detalle?: string
  className?: string
}) {
  const pct = Math.max(0, Math.min(100, Math.round(porcentaje)))
  return (
    <div className={cn('grid gap-1.5', className)}>
      {etiqueta || detalle ? (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-tenue">{etiqueta}</span>
          <span className="cifra font-semibold text-texto">{detalle ?? `${pct}%`}</span>
        </div>
      ) : null}
      <svg
        viewBox="0 0 100 6"
        preserveAspectRatio="none"
        role="progressbar"
        aria-label={etiqueta ?? 'Progreso'}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={detalle ?? `${pct}%`}
        className="h-2 w-full overflow-hidden rounded-none bg-borde/70"
      >
        <rect x="0" y="0" width={pct} height="6" rx="0" className="fill-botanico transition-all duration-500" />
      </svg>
    </div>
  )
}

export interface PasoLineaTiempo {
  clave: string
  etiqueta: string
  estado: 'completado' | 'actual' | 'pendiente' | 'cancelado'
}

export function LineaTiempoPasos({ pasos, className }: { pasos: PasoLineaTiempo[]; className?: string }) {
  return (
    <ol className={cn('grid gap-2 sm:grid-cols-4', className)} aria-label="Progreso de la operación">
      {pasos.map((paso, idx) => {
        const completado = paso.estado === 'completado'
        const actual = paso.estado === 'actual'
        const cancelado = paso.estado === 'cancelado'
        return (
          <li
            key={paso.clave}
            aria-current={actual ? 'step' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-control border px-3 py-2 text-xs transition-colors',
              completado && 'border-exito/30 bg-exito-fondo/70 text-exito',
              actual && 'border-marca/40 bg-marca-suave text-marca-fuerte font-semibold',
              cancelado && 'border-peligro/30 bg-peligro-fondo text-peligro',
              !completado && !actual && !cancelado && 'border-borde bg-superficie-tenue text-tenue',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'cifra inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold',
                completado && 'border-exito bg-exito text-sobre-marca',
                actual && 'border-marca bg-marca text-sobre-marca',
                cancelado && 'border-peligro bg-peligro text-sobre-marca',
                !completado && !actual && !cancelado && 'border-borde-fuerte bg-superficie text-tenue',
              )}
            >
              {completado ? '✓' : cancelado ? '×' : idx + 1}
            </span>
            <span className="truncate">
              {paso.etiqueta}
              <span className="sr-only"> ({paso.estado})</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export interface SegmentoAnillo {
  etiqueta: string
  valor: number
  /** Texto opcional formateado para la leyenda (p. ej. moneda MXN); si se omite muestra `valor`. */
  textoValor?: string
  claseRelleno: string
  clasePunto: string
}

/** Anillo SVG ligero para distribución de inventario sin dependencias externas. */
export function AnilloOcupacion({
  segmentos,
  totalTexto,
  subtitulo,
  className,
}: {
  segmentos: SegmentoAnillo[]
  totalTexto: string
  subtitulo: string
  className?: string
}) {
  const total = Math.max(
    1,
    segmentos.reduce((s, seg) => s + Math.max(0, seg.valor), 0),
  )
  const radio = 40
  const circ = 2 * Math.PI * radio
  let offset = 0

  return (
    <div className={cn('flex flex-wrap items-center gap-5', className)}>
      <div className="relative size-28 shrink-0">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="size-28 -rotate-90">
          <circle cx="50" cy="50" r={radio} fill="none" strokeWidth="12" className="stroke-borde/60" />
          {segmentos.map((seg) => {
            if (seg.valor <= 0) return null
            const longitud = (seg.valor / total) * circ
            const trazoActual = (
              <circle
                key={seg.etiqueta}
                cx="50"
                cy="50"
                r={radio}
                fill="none"
                strokeWidth="12"
                strokeDasharray={`${longitud} ${circ}`}
                strokeDashoffset={-offset}
                className={cn(seg.claseRelleno, 'transition-all duration-500')}
              />
            )
            offset += longitud
            return trazoActual
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="cifra text-lg font-semibold leading-none">{totalTexto}</span>
          <span className="mt-1 text-[10px] text-tenue uppercase">{subtitulo}</span>
        </div>
      </div>

      <ul className="grid gap-1.5 text-xs">
        {segmentos.map((seg) => (
          <li key={seg.etiqueta} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2 text-tenue">
              <span className={cn('inline-block size-2.5 rounded-full', seg.clasePunto)} aria-hidden="true" />
              {seg.etiqueta}
            </span>
            <span className="cifra font-semibold text-texto">{seg.textoValor ?? seg.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function GraficaBarras({
  items,
  className,
}: {
  items: { etiqueta: string; valorCentavos: number; textoValor: string; claseBarra: string }[]
  className?: string
}) {
  const max = Math.max(1, ...items.map((i) => Math.max(0, i.valorCentavos)))
  return (
    <div className={cn('grid gap-3', className)}>
      {items.map((item) => {
        const ancho = Math.max(item.valorCentavos > 0 ? 4 : 0, Math.round((Math.max(0, item.valorCentavos) / max) * 100))
        return (
          <div key={item.etiqueta} className="grid gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-tenue">{item.etiqueta}</span>
              <span className="cifra font-semibold text-texto">{item.textoValor}</span>
            </div>
            <svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" className="h-2.5 w-full rounded-full bg-borde/60">
              <rect x="0" y="0" width={ancho} height="8" rx="4" className={cn(item.claseBarra, 'transition-all duration-500')} />
            </svg>
          </div>
        )
      })}
    </div>
  )
}

export interface ColumnaGrafica {
  etiqueta: string
  valorPrincipal: number
  valorSecundario?: number
  detalle: string
}

/**
 * Gráfica vertical en SVG puro de dos series apiladas (p. ej. caja vs pasarela).
 * Cero estilos inline: 100% compatible con CSP estricta.
 */
export function GraficaColumnasSvg({
  columnas,
  etiquetaPrincipal = 'Caja',
  etiquetaSecundaria = 'Pasarela',
  titulo = 'Recaudación por periodo',
  className,
}: {
  columnas: ColumnaGrafica[]
  etiquetaPrincipal?: string
  etiquetaSecundaria?: string
  titulo?: string
  className?: string
}) {
  if (columnas.length === 0) {
    return (
      <div className={cn('rounded-control border border-dashed border-borde bg-superficie-tenue/50 px-4 py-8 text-center text-xs text-tenue', className)}>
        Sin movimientos registrados en el periodo seleccionado.
      </div>
    )
  }

  const maxTotal = Math.max(1, ...columnas.map((c) => Math.max(0, c.valorPrincipal) + Math.max(0, c.valorSecundario ?? 0)))
  const ancho = 560
  const alto = 172
  const padX = 12
  const padTop = 14
  const areaAlto = 126
  const paso = (ancho - padX * 2) / columnas.length
  const anchoBarra = Math.max(6, Math.min(28, paso * 0.62))

  return (
    <div className={cn('grid gap-2.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-tenue">
        <span>{titulo}</span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-xs bg-marca" aria-hidden="true" />
            {etiquetaPrincipal}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-xs bg-acento" aria-hidden="true" />
            {etiquetaSecundaria}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={titulo} className="h-44 w-full select-none">
        <line x1={padX} y1={padTop} x2={ancho - padX} y2={padTop} strokeDasharray="3 3" className="stroke-borde" />
        <line x1={padX} y1={padTop + areaAlto / 2} x2={ancho - padX} y2={padTop + areaAlto / 2} strokeDasharray="3 3" className="stroke-borde" />
        <line x1={padX} y1={padTop + areaAlto} x2={ancho - padX} y2={padTop + areaAlto} className="stroke-borde-fuerte" />

        {columnas.map((c, idx) => {
          const v1 = Math.max(0, c.valorPrincipal)
          const v2 = Math.max(0, c.valorSecundario ?? 0)
          const h1 = v1 > 0 ? Math.max(3, Math.round((v1 / maxTotal) * areaAlto)) : 0
          const h2 = v2 > 0 ? Math.max(3, Math.round((v2 / maxTotal) * areaAlto)) : 0
          const hTotal = Math.min(areaAlto, h1 + h2)
          const x = padX + idx * paso + (paso - anchoBarra) / 2
          const yBase = padTop + areaAlto
          const mostrarEtiqueta = columnas.length <= 12 || idx === 0 || idx === columnas.length - 1 || idx % Math.ceil(columnas.length / 6) === 0

          return (
            <g key={`${c.etiqueta}-${idx}`}>
              <title>{c.detalle}</title>
              {h2 > 0 ? (
                <rect
                  x={x}
                  y={yBase - hTotal}
                  width={anchoBarra}
                  height={Math.max(2, hTotal - h1)}
                  rx={2.5}
                  className="fill-acento transition-opacity hover:opacity-80"
                />
              ) : null}
              {h1 > 0 ? (
                <rect
                  x={x}
                  y={yBase - h1}
                  width={anchoBarra}
                  height={h1}
                  rx={2.5}
                  className="fill-marca transition-opacity hover:opacity-80"
                />
              ) : null}
              {mostrarEtiqueta ? (
                <text x={x + anchoBarra / 2} y={alto - 8} textAnchor="middle" fontSize="9.5" className="fill-tenue">
                  {c.etiqueta}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
      <ul className="sr-only">
        {columnas.map((c, idx) => (
          <li key={`${c.etiqueta}-${idx}`}>{c.detalle}</li>
        ))}
      </ul>
    </div>
  )
}

export function Esqueleto({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('animate-pulse rounded-control bg-borde/60', className)} />
}
