'use client'

/**
 * @module @ruiz/ui/mapa-lotes
 * Visor interactivo de planos CAD/SVG con zoom, paneo, teclado accesible y codificación
 * visual del estado comercial de cada lote (`disponible`, `apartado`, `vendido`, `bloqueado`).
 */

import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cn } from './cn'

export type EstadoEnMapa = 'disponible' | 'apartado' | 'vendido' | 'bloqueado' | 'no_disponible'

export interface MapaParaDibujar {
  viewBox: [number, number, number, number]
  figuras: { id: string; d: string; transform?: string }[]
  textos: { x: number; y: number; texto: string; tamano: number; transform?: string }[]
  fondo?: { medioId: number; ancho: number; alto: number; opacidad?: number }
}

export interface LinderoEnMapa {
  metros?: string | null
  colinda?: string | null
}

export type LinderosEnMapa = Partial<Record<'norte' | 'sur' | 'oriente' | 'poniente', LinderoEnMapa>>

export interface LoteEnMapa {
  loteId?: number
  figura: string
  estado: EstadoEnMapa
  etiqueta: string
  href?: string
  clave?: string
  manzana?: string
  tipo?: string
  superficieM2?: string | number
  precioCentavos?: number
  precioM2Centavos?: number
  apartadoCentavos?: number
  linderos?: LinderosEnMapa | null
}

interface CajaVista {
  x: number
  y: number
  w: number
  h: number
}

const ETIQUETA_ESTADO: Record<EstadoEnMapa, string> = {
  disponible: 'Disponible',
  apartado: 'Apartado',
  vendido: 'Vendido',
  bloqueado: 'Bloqueado',
  no_disponible: 'Reserva',
}

const PINTURA_LOTE: Record<
  EstadoEnMapa,
  { fill: string; fillHover: string; stroke: string; opacity: number; insignia: string; punto: string }
> = {
  disponible: {
    fill: '#3ea374',
    fillHover: '#20724d',
    stroke: '#144931',
    opacity: 0.78,
    insignia: 'bg-exito-fondo text-exito border-exito/30',
    punto: 'bg-emerald-500',
  },
  apartado: {
    fill: '#e8a838',
    fillHover: '#c78316',
    stroke: '#784a06',
    opacity: 0.82,
    insignia: 'bg-aviso-fondo text-aviso border-aviso/30',
    punto: 'bg-amber-500',
  },
  vendido: {
    fill: '#dd5b54',
    fillHover: '#b83c36',
    stroke: '#6c1916',
    opacity: 0.78,
    insignia: 'bg-peligro-fondo text-peligro border-peligro/30',
    punto: 'bg-rose-500',
  },
  bloqueado: {
    fill: '#94a3b8',
    fillHover: '#64748b',
    stroke: '#475569',
    opacity: 0.7,
    insignia: 'bg-superficie-tenue text-tenue border-borde',
    punto: 'bg-slate-400',
  },
  no_disponible: {
    fill: '#cbd5e1',
    fillHover: '#94a3b8',
    stroke: '#64748b',
    opacity: 0.65,
    insignia: 'bg-superficie-tenue text-tenue border-borde',
    punto: 'bg-slate-300',
  },
}

export const LEYENDA_MAPA: { estado: EstadoEnMapa; texto: string; clase: string }[] = [
  { estado: 'disponible', texto: 'Disponible', clase: 'bg-emerald-500' },
  { estado: 'apartado', texto: 'Apartado', clase: 'bg-amber-500' },
  { estado: 'vendido', texto: 'Vendido', clase: 'bg-rose-500' },
  { estado: 'bloqueado', texto: 'Bloqueado', clase: 'bg-slate-400' },
  { estado: 'no_disponible', texto: 'Reserva', clase: 'bg-slate-300' },
]

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

function moneda(centavos?: number): string {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return '—'
  return MXN.format(centavos / 100)
}

function estiloDecorativo(id: string): { fill: string; fillOpacity: number; stroke: string; strokeWidth: number; dash?: string; opacity: number } {
  // Etiquetas CAD vectorizadas (Mirador 5B)
  if (/^path(?:4604|4605|4606|4607|1015|800|801)$/.test(id)) {
    return { fill: '#334155', fillOpacity: 0.8, stroke: 'none', strokeWidth: 0, opacity: 0.85 }
  }
  // Líneas de escurrimiento / descarga pluvial (Mirador 5B)
  if (/^path(?:981|1042|1043|1044)$/.test(id)) {
    return { fill: 'none', fillOpacity: 0, stroke: '#0284c7', strokeWidth: 1.4, dash: '6 4', opacity: 0.78 }
  }
  // Áreas verdes, reservas ecológicas y parques
  if (/^(?:zona-verde|parque|area-verde|areadereserva|path5780)/i.test(id)) {
    return { fill: '#cfe6d7', fillOpacity: 0.84, stroke: '#5c9173', strokeWidth: 1.1, opacity: 0.92 }
  }
  // Rotondas / glorietas
  if (/^(?:rotonda|glorieta)/i.test(id)) {
    return { fill: '#f4e7c8', fillOpacity: 0.88, stroke: '#c49a31', strokeWidth: 1.3, opacity: 0.94 }
  }
  // Áreas de donación / equipamiento / casa club / alberca / caseta / cancha
  if (/^(?:zona-donacion|zona-amenidad|alberca|caseta|cancha)/i.test(id)) {
    return { fill: '#dbeafe', fillOpacity: 0.82, stroke: '#60a5fa', strokeWidth: 1.1, opacity: 0.9 }
  }
  // Vialidades y avenidas pavimentadas
  if (/^(?:vialidad|avenida|boulevard|circuito)/i.test(id)) {
    return { fill: '#e9eef3', fillOpacity: 0.95, stroke: '#cbd5e1', strokeWidth: 0.95, opacity: 0.96 }
  }
  // Contornos de traza general o polígono envolvente
  if (/^(?:cad-marco|path21|path253)$/i.test(id)) {
    return { fill: 'none', fillOpacity: 0, stroke: '#475569', strokeWidth: 1.25, opacity: 0.7 }
  }
  // Trazo técnico CAD restante (retículas, cotas, banquetas, límites)
  return { fill: 'none', fillOpacity: 0, stroke: '#64748b', strokeWidth: 0.85, opacity: 0.56 }
}

/**
 * Explorador interactivo de plano catastral/CAD:
 * paneo con arrastre, zoom centrado en el cursor vía viewBox SVG (sin estilos inline, CSP-safe),
 * buscador por lote, filtros por disponibilidad, enfoque automático al lote e inspector lateral.
 */
export function MapaLotes({
  mapa,
  lotes,
  titulo,
  className,
  renderAccionLote,
}: {
  mapa: MapaParaDibujar
  lotes: LoteEnMapa[]
  titulo: string
  className?: string
  renderAccionLote?: (lote: LoteEnMapa) => ReactNode
}) {
  const [vbX0, vbY0, vbW0Crudo, vbH0Crudo] = mapa.viewBox
  const vbW0 = vbW0Crudo > 0 ? vbW0Crudo : 800
  const vbH0 = vbH0Crudo > 0 ? vbH0Crudo : 600

  const [vista, setVista] = useState<CajaVista>({ x: vbX0, y: vbY0, w: vbW0, h: vbH0 })
  const [filtroEstado, setFiltroEstado] = useState<'todos' | EstadoEnMapa>('todos')
  const [filtroManzana, setFiltroManzana] = useState<'todas' | string>('todas')
  const [modoOscuro, setModoOscuro] = useState(false)
  const [plazoSim, setPlazoSim] = useState<12 | 24 | 36 | 48>(36)
  const [busqueda, setBusqueda] = useState('')
  const [hoverFigura, setHoverFigura] = useState<string | null>(null)
  const [focoFigura, setFocoFigura] = useState<string | null>(null)
  const [seleccionada, setSeleccionada] = useState<string | null>(null)
  const [ampliado, setAmpliado] = useState(false)

  const visorRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const ampliarBtnRef = useRef<HTMLButtonElement>(null)
  const rafRef = useRef<number | null>(null)
  const vistaRef = useRef<CajaVista>(vista)
  vistaRef.current = vista
  const ignorarClickRef = useRef(false)
  const arrastreRef = useRef<{
    activo: boolean
    startX: number
    startY: number
    startVx: number
    startVy: number
    movido: boolean
  } | null>(null)

  const cancelarAnimacion = useCallback(() => {
    if (rafRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  useEffect(() => {
    cancelarAnimacion()
    setVista({ x: vbX0, y: vbY0, w: vbW0, h: vbH0 })
    setSeleccionada(null)
    setHoverFigura(null)
    setFiltroManzana('todas')
  }, [vbX0, vbY0, vbW0, vbH0, cancelarAnimacion])

  useEffect(() => () => cancelarAnimacion(), [cancelarAnimacion])

  const porFigura = useMemo(() => new Map(lotes.map((l) => [l.figura, l])), [lotes])

  const figurasInteractivas = useMemo(() => {
    const lista: string[] = []
    for (const f of mapa.figuras) {
      const lote = porFigura.get(f.id)
      if (!lote) continue
      const atenuada =
        (filtroEstado !== 'todos' && filtroEstado !== lote.estado) ||
        (filtroManzana !== 'todas' && lote.manzana !== filtroManzana)
      if (!atenuada) lista.push(f.id)
    }
    return lista
  }, [mapa.figuras, porFigura, filtroEstado, filtroManzana])

  const focoActivoId =
    (focoFigura && figurasInteractivas.includes(focoFigura) ? focoFigura : null) ??
    (seleccionada && figurasInteractivas.includes(seleccionada) ? seleccionada : null) ??
    figurasInteractivas[0] ??
    null

  const moverFocoA = useCallback((figuraId: string) => {
    setFocoFigura(figuraId)
    setHoverFigura(figuraId)
    const idEscapado = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(figuraId) : figuraId.replace(/"/g, '\\"')
    const nodo = svgRef.current?.querySelector<SVGPathElement>(`path[id="${idEscapado}"]`)
    nodo?.focus()
  }, [])

  const manzanas = useMemo(() => {
    const unicas = new Set<string>()
    for (const l of lotes) {
      if (l.manzana?.trim()) unicas.add(l.manzana.trim())
    }
    return [...unicas].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
  }, [lotes])

  const lotesEnManzana = useMemo(
    () => (filtroManzana === 'todas' ? lotes : lotes.filter((l) => l.manzana === filtroManzana)),
    [lotes, filtroManzana],
  )

  const conteos = useMemo(() => {
    const base = { total: lotesEnManzana.length, disponible: 0, apartado: 0, vendido: 0, no_disponible: 0, bloqueado: 0 }
    for (const l of lotesEnManzana) base[l.estado]++
    return base
  }, [lotesEnManzana])

  const escala = useMemo(() => vbW0 / vista.w, [vbW0, vista.w])
  const escalaMetros = useMemo(() => Math.max(2, Math.round(50 / escala)), [escala])

  const limitarVista = useCallback(
    (nx: number, ny: number, nw: number): CajaVista => {
      const w = Math.max(vbW0 / 6.5, Math.min(vbW0 * 1.45, nw))
      const h = (w / vbW0) * vbH0
      const margenX = vbW0 * 0.45
      const margenY = vbH0 * 0.45
      const x = Math.max(vbX0 - margenX, Math.min(vbX0 + vbW0 - w + margenX, nx))
      const y = Math.max(vbY0 - margenY, Math.min(vbY0 + vbH0 - h + margenY, ny))
      return { x, y, w, h }
    },
    [vbX0, vbY0, vbW0, vbH0],
  )

  const animarVistaHacia = useCallback(
    (objetivoCrudo: CajaVista, duracionMs = 300) => {
      cancelarAnimacion()
      const destino = limitarVista(objetivoCrudo.x, objetivoCrudo.y, objetivoCrudo.w)
      if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setVista(destino)
        return
      }
      const origen = vistaRef.current
      const inicio = performance.now()
      const paso = (ahora: number) => {
        const t = Math.min(1, (ahora - inicio) / duracionMs)
        const suave = 1 - (1 - t) ** 3
        setVista({
          x: origen.x + (destino.x - origen.x) * suave,
          y: origen.y + (destino.y - origen.y) * suave,
          w: origen.w + (destino.w - origen.w) * suave,
          h: origen.h + (destino.h - origen.h) * suave,
        })
        if (t < 1) {
          rafRef.current = window.requestAnimationFrame(paso)
        } else {
          rafRef.current = null
        }
      }
      rafRef.current = window.requestAnimationFrame(paso)
    },
    [cancelarAnimacion, limitarVista],
  )

  const zoomEn = useCallback(
    (factor: number, cxRel = 0.5, cyRel = 0.5, animado = false) => {
      const actual = vistaRef.current
      const nw = Math.max(vbW0 / 6.5, Math.min(vbW0 * 1.45, actual.w * factor))
      const nh = (nw / vbW0) * vbH0
      const focoX = actual.x + actual.w * cxRel
      const focoY = actual.y + actual.h * cyRel
      const destino = limitarVista(focoX - nw * cxRel, focoY - nh * cyRel, nw)
      if (animado) {
        animarVistaHacia(destino, 240)
      } else {
        cancelarAnimacion()
        setVista(destino)
      }
    },
    [vbW0, vbH0, limitarVista, animarVistaHacia, cancelarAnimacion],
  )

  const restablecerVista = useCallback(() => {
    animarVistaHacia({ x: vbX0, y: vbY0, w: vbW0, h: vbH0 }, 300)
  }, [animarVistaHacia, vbX0, vbY0, vbW0, vbH0])

  const enfocarFigura = useCallback(
    (figuraId: string) => {
      const svg = svgRef.current
      if (!svg) return
      const nodo = svg.querySelector<SVGGraphicsElement>(`[id="${CSS.escape(figuraId)}"]`)
      if (!nodo) return
      const box = nodo.getBBox()
      if (box.width <= 0 && box.height <= 0) return
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      const ladoObjetivo = Math.max(box.width * 5.2, box.height * 5.2, vbW0 * 0.22)
      const nw = Math.max(vbW0 / 6.2, Math.min(vbW0 * 0.9, ladoObjetivo))
      const nh = (nw / vbW0) * vbH0
      animarVistaHacia({ x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh }, 340)
    },
    [vbW0, vbH0, animarVistaHacia],
  )

  // Zoom con rueda del ratón evitando scroll accidental de la página sobre el plano
  useEffect(() => {
    const visor = visorRef.current
    if (!visor) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      // Calcular coordenadas relativas respetando preserveAspectRatio="xMidYMid meet"
      const aspectSvg = vista.w / vista.h
      const aspectBox = rect.width / rect.height
      let drawnW = rect.width
      let drawnH = rect.height
      let offsetX = 0
      let offsetY = 0
      if (aspectBox > aspectSvg) {
        drawnW = rect.height * aspectSvg
        offsetX = (rect.width - drawnW) / 2
      } else {
        drawnH = rect.width / aspectSvg
        offsetY = (rect.height - drawnH) / 2
      }
      const cxRel = Math.max(0, Math.min(1, (e.clientX - rect.left - offsetX) / drawnW))
      const cyRel = Math.max(0, Math.min(1, (e.clientY - rect.top - offsetY) / drawnH))
      const factor = e.deltaY > 0 ? 1.15 : 0.87
      zoomEn(factor, cxRel, cyRel)
    }
    visor.addEventListener('wheel', onWheel, { passive: false })
    return () => visor.removeEventListener('wheel', onWheel)
  }, [vista.w, vista.h, zoomEn])

  // Paneo fluido mediante seguimiento de puntero en ventana (no bloquea clic en lotes)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const a = arrastreRef.current
      const svg = svgRef.current
      if (!a?.activo || !svg) return
      const dxPx = e.clientX - a.startX
      const dyPx = e.clientY - a.startY
      if (Math.hypot(dxPx, dyPx) > 5) {
        a.movido = true
        ignorarClickRef.current = true
      }
      if (!a.movido) return
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      cancelarAnimacion()
      const escalaUx = Math.max(vista.w / rect.width, vista.h / rect.height)
      setVista((v) => limitarVista(a.startVx - dxPx * escalaUx, a.startVy - dyPx * escalaUx, v.w))
    }
    const onUp = () => {
      const a = arrastreRef.current
      if (!a?.activo) return
      const movido = a.movido
      arrastreRef.current = null
      if (movido) {
        window.setTimeout(() => {
          ignorarClickRef.current = false
        }, 40)
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [vista.w, vista.h, limitarVista, cancelarAnimacion])

  // Cerrar vista ampliada con Escape y devolver el foco al botón disparador
  useEffect(() => {
    if (!ampliado) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAmpliado(false)
        if (typeof window !== 'undefined') {
          window.requestAnimationFrame(() => ampliarBtnRef.current?.focus())
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ampliado])

  const resultadosBusqueda = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    if (!q) return []
    return lotesEnManzana
      .filter((l) => {
        const hay = [l.clave, l.manzana, l.tipo, l.etiqueta].filter(Boolean).join(' ').toLowerCase()
        return hay.includes(q)
      })
      .slice(0, 8)
  }, [busqueda, lotesEnManzana])

  const disponiblesNavegables = useMemo(
    () => lotesEnManzana.filter((l) => l.estado === 'disponible'),
    [lotesEnManzana],
  )

  const disponiblesDestacados = useMemo(
    () => disponiblesNavegables.slice(0, 6),
    [disponiblesNavegables],
  )

  const activoHover = hoverFigura ? porFigura.get(hoverFigura) : undefined
  const seleccionado = seleccionada ? porFigura.get(seleccionada) : undefined

  const indiceDispActual = seleccionado ? disponiblesNavegables.findIndex((l) => l.figura === seleccionado.figura) : -1
  const anteriorDisp =
    disponiblesNavegables.length > 1 && indiceDispActual >= 0
      ? disponiblesNavegables[(indiceDispActual - 1 + disponiblesNavegables.length) % disponiblesNavegables.length]
      : undefined
  const siguienteDisp =
    disponiblesNavegables.length > 1 && indiceDispActual >= 0
      ? disponiblesNavegables[(indiceDispActual + 1) % disponiblesNavegables.length]
      : undefined

  const seleccionarYEnfocar = (lote: LoteEnMapa, centrar = false) => {
    setSeleccionada(lote.figura)
    if (centrar) enfocarFigura(lote.figura)
  }

  const manejarTecladoVisor = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      zoomEn(0.8, 0.5, 0.5, true)
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      zoomEn(1.22, 0.5, 0.5, true)
    } else if (e.key === '0') {
      e.preventDefault()
      restablecerVista()
    } else if (e.key === 'Escape' && seleccionada) {
      e.preventDefault()
      setSeleccionada(null)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      cancelarAnimacion()
      const pasoX = vistaRef.current.w * 0.14
      const pasoY = vistaRef.current.h * 0.14
      const dx = e.key === 'ArrowLeft' ? -pasoX : e.key === 'ArrowRight' ? pasoX : 0
      const dy = e.key === 'ArrowUp' ? -pasoY : e.key === 'ArrowDown' ? pasoY : 0
      setVista((v) => limitarVista(v.x + dx, v.y + dy, v.w))
    }
  }

  const porcentajeDisponible = conteos.total > 0 ? Math.round((conteos.disponible / conteos.total) * 100) : 0

  return (
    <div
      role={ampliado ? 'dialog' : undefined}
      aria-modal={ampliado || undefined}
      aria-label={ampliado ? titulo : undefined}
      className={cn(
        'grid gap-4',
        ampliado ? 'fixed inset-3 z-50 overflow-y-auto rounded-tarjeta border border-borde bg-superficie p-4 sm:inset-5 sm:p-5 sombra-elevada' : '',
        className,
      )}
    >
      {/* Barra superior: filtros con conteos reales, búsqueda rápida y controles de cámara */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-tarjeta border border-borde bg-superficie-tenue/85 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar lotes por estatus">
          <button
            type="button"
            aria-pressed={filtroEstado === 'todos'}
            onClick={() => setFiltroEstado('todos')}
            className={cn(
              'boton-animado inline-flex cursor-pointer items-center gap-1.5 rounded-control px-2.5 py-1 text-xs font-medium transition',
              filtroEstado === 'todos' ? 'bg-oscuro text-sobre-marca shadow-sm' : 'bg-superficie text-texto hover:bg-superficie-tenue border border-borde',
            )}
          >
            Todos <span className="cifra opacity-80">{conteos.total}</span>
          </button>
          {LEYENDA_MAPA.filter((item) => (item.estado !== 'no_disponible' && item.estado !== 'bloqueado') || (conteos[item.estado] ?? 0) > 0).map((item) => {
            const count = conteos[item.estado]
            const activo = filtroEstado === item.estado
            return (
              <button
                key={item.estado}
                type="button"
                aria-pressed={activo}
                onClick={() => setFiltroEstado(activo ? 'todos' : item.estado)}
                className={cn(
                  'boton-animado inline-flex cursor-pointer items-center gap-1.5 rounded-control px-2.5 py-1 text-xs font-medium transition',
                  activo ? 'bg-oscuro text-sobre-marca shadow-sm' : 'border border-borde bg-superficie text-texto hover:bg-superficie-tenue',
                )}
              >
                <span className={cn('size-2 rounded-full', item.clase)} aria-hidden="true" />
                {item.texto}
                <span className="cifra opacity-75">{count}</span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (resultadosBusqueda[0]) seleccionarYEnfocar(resultadosBusqueda[0], true)
            }}
            className="relative"
          >
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar lote (ej. N-12, 1-4)…"
              aria-label="Buscar lote en el plano"
              className="h-8 w-44 rounded-control border border-borde bg-superficie px-2.5 text-xs text-texto placeholder:text-tenue focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte sm:w-52"
            />
          </form>

          <div className="inline-flex items-center overflow-hidden rounded-control border border-borde bg-superficie shadow-xs">
            <button
              type="button"
              onClick={() => zoomEn(1.22, 0.5, 0.5, true)}
              aria-label="Alejar plano"
              className="boton-animado cursor-pointer px-2.5 py-1 text-sm font-medium text-texto hover:bg-superficie-tenue"
            >
              −
            </button>
            <span className="cifra border-x border-borde px-2 py-1 text-[11px] font-semibold text-tenue">{Math.round(escala * 100)}%</span>
            <button
              type="button"
              onClick={() => zoomEn(0.8, 0.5, 0.5, true)}
              aria-label="Acercar plano"
              className="boton-animado cursor-pointer px-2.5 py-1 text-sm font-medium text-texto hover:bg-superficie-tenue"
            >
              +
            </button>
            <button
              type="button"
              onClick={restablecerVista}
              className="boton-animado cursor-pointer border-l border-borde px-2.5 py-1 text-xs font-medium text-texto hover:bg-superficie-tenue"
            >
              Ajustar
            </button>
          </div>

          <button
            type="button"
            aria-pressed={modoOscuro}
            onClick={() => setModoOscuro((v) => !v)}
            className={cn(
              'boton-animado cursor-pointer rounded-control border px-2.5 py-1 text-xs font-medium transition',
              modoOscuro
                ? 'border-marca bg-oscuro text-sobre-marca shadow-sm'
                : 'border-borde bg-superficie text-texto hover:bg-superficie-tenue',
            )}
          >
            {modoOscuro ? 'Plano claro' : 'Plano oscuro'}
          </button>

          <button
            ref={ampliarBtnRef}
            type="button"
            aria-pressed={ampliado}
            onClick={() => setAmpliado((v) => !v)}
            className="boton-animado cursor-pointer rounded-control border border-borde bg-superficie px-2.5 py-1 text-xs font-medium text-texto hover:bg-superficie-tenue"
          >
            {ampliado ? 'Reducir' : 'Ampliar plano'}
          </button>
        </div>

        {manzanas.length > 1 ? (
          <div className="flex w-full flex-wrap items-center gap-1.5 border-t border-borde/70 pt-2" role="group" aria-label="Filtrar lotes por manzana">
            <span className="mr-1 text-[11px] font-semibold tracking-wider text-tenue uppercase">Manzanas:</span>
            <button
              type="button"
              aria-pressed={filtroManzana === 'todas'}
              onClick={() => setFiltroManzana('todas')}
              className={cn(
                'boton-animado cursor-pointer rounded-control px-2 py-0.5 text-[11px] font-medium transition',
                filtroManzana === 'todas' ? 'bg-marca text-sobre-marca shadow-xs' : 'border border-borde bg-superficie text-texto hover:bg-superficie-tenue',
              )}
            >
              Todas
            </button>
            {manzanas.map((m) => {
              const activa = filtroManzana === m
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => setFiltroManzana(activa ? 'todas' : m)}
                  className={cn(
                    'boton-animado cursor-pointer rounded-control px-2 py-0.5 text-[11px] font-medium transition',
                    activa ? 'bg-marca text-sobre-marca shadow-xs' : 'border border-borde bg-superficie text-texto hover:bg-superficie-tenue',
                  )}
                >
                  Mz. {m}
                </button>
              )
            })}
          </div>
        ) : null}
      </div>

      {/* Sugerencias instantáneas de búsqueda */}
      {resultadosBusqueda.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-marca/25 bg-marca-suave/50 px-3 py-2 text-xs">
          <span className="font-semibold text-marca-fuerte">Coincidencias:</span>
          {resultadosBusqueda.map((l) => (
            <button
              key={l.figura}
              type="button"
              onClick={() => seleccionarYEnfocar(l, true)}
              className="boton-animado inline-flex cursor-pointer items-center gap-1.5 rounded-control border border-borde bg-superficie px-2 py-0.5 font-medium text-texto hover:border-marca"
            >
              <span className={cn('size-2 rounded-full', PINTURA_LOTE[l.estado].punto)} aria-hidden="true" />
              {l.clave ?? l.figura}
            </button>
          ))}
        </div>
      ) : null}

      {/* Área principal: lienzo catastral interactivo + panel inspector del lote */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div
          ref={visorRef}
          role="region"
          tabIndex={0}
          aria-label={`Lienzo interactivo: ${titulo}`}
          onKeyDown={manejarTecladoVisor}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            cancelarAnimacion()
            arrastreRef.current = { activo: true, startX: e.clientX, startY: e.clientY, startVx: vista.x, startVy: vista.y, movido: false }
          }}
          className={cn(
            'relative overflow-hidden rounded-tarjeta border border-borde cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-marca',
            modoOscuro ? 'lienzo-plano-oscuro' : 'fondo-reticula bg-white',
            ampliado ? 'h-[68vh] min-h-[460px]' : 'h-[470px] sm:h-[580px]',
          )}
        >
          {/* Brújula técnica superpuesta en esquina */}
          <div
            className={cn(
              'pointer-events-none absolute top-3 right-3 z-10 flex size-8 items-center justify-center rounded-full border text-[10px] font-bold tracking-wider shadow-xs',
              modoOscuro ? 'border-slate-700 bg-slate-900/90 text-slate-100' : 'border-borde bg-white/92 text-texto',
            )}
            aria-hidden="true"
          >
            N↑
          </div>

          <svg
            ref={svgRef}
            viewBox={`${vista.x.toFixed(2)} ${vista.y.toFixed(2)} ${vista.w.toFixed(2)} ${vista.h.toFixed(2)}`}
            preserveAspectRatio="xMidYMid meet"
            role="group"
            data-mapa-svg="true"
            aria-label={titulo}
            className="size-full select-none"
          >
            {mapa.fondo && Number.isInteger(mapa.fondo.medioId) && mapa.fondo.medioId > 0 && (mapa.fondo.opacidad ?? 1) > 0 ? (
              <image
                href={`/api/medios/${mapa.fondo.medioId}`}
                x={0}
                y={0}
                width={mapa.fondo.ancho}
                height={mapa.fondo.alto}
                opacity={mapa.fondo.opacidad ?? 1}
                preserveAspectRatio="none"
                pointerEvents="none"
              />
            ) : null}
            {/* Capa 1: elementos urbanísticos/decorativos siempre detrás de los lotes */}
            {mapa.figuras
              .filter((f) => !porFigura.has(f.id))
              .map((f) => {
                const deco = estiloDecorativo(f.id)
                return (
                  <path
                    key={f.id}
                    id={f.id}
                    aria-hidden="true"
                    data-cad-fondo={deco.fill === 'none' ? 'linea' : undefined}
                    d={f.d}
                    transform={f.transform}
                    fill={deco.fill}
                    fillOpacity={deco.fillOpacity}
                    stroke={deco.stroke}
                    strokeWidth={deco.strokeWidth}
                    strokeDasharray={deco.dash}
                    vectorEffect="non-scaling-stroke"
                    opacity={deco.opacity}
                    pointerEvents="none"
                  />
                )
              })}
            {/* Capa 2: lotes interactivos siempre al frente */}
            {mapa.figuras
              .filter((f) => porFigura.has(f.id))
              .map((f) => {
                const lote = porFigura.get(f.id)!

                const pintura = PINTURA_LOTE[lote.estado]
                const esSeleccionada = seleccionada === f.id
                const esHover = hoverFigura === f.id
                const atenuada =
                  (filtroEstado !== 'todos' && filtroEstado !== lote.estado) ||
                  (filtroManzana !== 'todas' && lote.manzana !== filtroManzana)
                const resaltada = esSeleccionada || esHover

                return (
                  <path
                    key={f.id}
                    id={f.id}
                    data-estado={lote.estado}
                    d={f.d}
                    transform={f.transform}
                    fill={atenuada ? (modoOscuro ? '#1e293b' : '#f1f5f9') : resaltada ? pintura.fillHover : pintura.fill}
                    fillOpacity={
                      atenuada
                        ? mapa.fondo && (mapa.fondo.opacidad ?? 1) > 0
                          ? 0.2
                          : 0.35
                        : resaltada
                          ? mapa.fondo && (mapa.fondo.opacidad ?? 1) > 0
                            ? 0.78
                            : 0.94
                          : mapa.fondo && (mapa.fondo.opacidad ?? 1) > 0
                            ? 0.52
                            : pintura.opacity
                    }
                    stroke={
                      esSeleccionada
                        ? modoOscuro
                          ? '#f8fafc'
                          : '#0f172a'
                        : atenuada
                          ? modoOscuro
                            ? '#334155'
                            : '#cbd5e1'
                          : pintura.stroke
                    }
                    strokeWidth={esSeleccionada ? 2.4 : esHover ? 1.8 : 1.05}
                    vectorEffect="non-scaling-stroke"
                    role="button"
                    tabIndex={!atenuada && focoActivoId === f.id ? 0 : -1}
                    aria-label={lote.etiqueta}
                    aria-pressed={esSeleccionada}
                    onMouseEnter={() => setHoverFigura(f.id)}
                    onMouseLeave={() => setHoverFigura((actual) => (actual === f.id ? null : actual))}
                    onFocus={() => {
                      setFocoFigura(f.id)
                      setHoverFigura(f.id)
                    }}
                    onBlur={() => setHoverFigura((actual) => (actual === f.id ? null : actual))}
                    onClick={() => {
                      if (ignorarClickRef.current) return
                      setFocoFigura(f.id)
                      setSeleccionada((actual) => (actual === f.id ? null : f.id))
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setFocoFigura(f.id)
                        setSeleccionada((actual) => (actual === f.id ? null : f.id))
                        return
                      }
                      if (figurasInteractivas.length <= 1) return
                      const idxActual = figurasInteractivas.indexOf(f.id)
                      if (idxActual < 0) return
                      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                        e.preventDefault()
                        e.stopPropagation()
                        moverFocoA(figurasInteractivas[(idxActual + 1) % figurasInteractivas.length]!)
                      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                        e.preventDefault()
                        e.stopPropagation()
                        moverFocoA(figurasInteractivas[(idxActual - 1 + figurasInteractivas.length) % figurasInteractivas.length]!)
                      } else if (e.key === 'Home') {
                        e.preventDefault()
                        e.stopPropagation()
                        moverFocoA(figurasInteractivas[0]!)
                      } else if (e.key === 'End') {
                        e.preventDefault()
                        e.stopPropagation()
                        moverFocoA(figurasInteractivas[figurasInteractivas.length - 1]!)
                      }
                    }}
                    className={cn(
                      'mapa-parcela cursor-pointer transition-opacity duration-150 focus-visible:outline-none',
                      esSeleccionada ? 'lote-seleccionado-animado' : '',
                    )}
                  />
                )
              })}

            {mapa.textos.map((t, i) => (
              <text
                key={`${i}-${t.x}-${t.y}`}
                aria-hidden="true"
                x={t.x}
                y={t.y}
                transform={t.transform}
                fontSize={t.tamano}
                fontFamily="ui-sans-serif, system-ui, sans-serif"
                fontWeight="600"
                letterSpacing="0.03em"
                fill="#1e293b"
                opacity="0.72"
                pointerEvents="none"
              >
                {t.texto}
              </text>
            ))}
          </svg>

          {/* HUD en vivo al pasar cursor */}
          <div className="pointer-events-none absolute right-3 bottom-3 left-3 z-10 flex flex-wrap items-center justify-between gap-2">
            <div
              className={cn(
                'max-w-full rounded-control border px-3 py-1.5 text-xs shadow-sm',
                modoOscuro ? 'border-slate-700 bg-slate-900/92 text-slate-100' : 'border-borde bg-white/94 text-texto',
              )}
              aria-live="polite"
            >
              {activoHover ? (
                <span className="flex items-center gap-2 font-medium">
                  <span className={cn('size-2 shrink-0 rounded-full', PINTURA_LOTE[activoHover.estado].punto)} aria-hidden="true" />
                  <span className="truncate">{activoHover.etiqueta}</span>
                </span>
              ) : (
                <span className={modoOscuro ? 'text-slate-300' : 'text-tenue'}>Pasa el cursor o haz clic sobre un lote del plano</span>
              )}
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <div
                className={cn(
                  'inline-flex items-center gap-2 rounded-control border px-2.5 py-1 text-[11px] font-medium shadow-xs',
                  modoOscuro ? 'border-slate-700 bg-slate-900/90 text-slate-200' : 'border-borde bg-white/90 text-texto',
                )}
              >
                <span className="inline-block h-1.5 w-12 border-x border-b border-current" aria-hidden="true" />
                <span className="cifra">≈ {escalaMetros} m</span>
              </div>
              <span
                className={cn(
                  'rounded-control border px-2.5 py-1 text-[11px] font-medium shadow-xs',
                  modoOscuro ? 'border-slate-700 bg-slate-900/90 text-slate-300' : 'border-borde bg-white/90 text-tenue',
                )}
              >
                Arrastra · Rueda · Teclas +/−/0
              </span>
            </div>
          </div>
        </div>

        {/* Inspector lateral de parcela */}
        <aside aria-label="Inspector de lote" className="rounded-tarjeta border border-borde bg-superficie shadow-sm">
          {seleccionado ? (
            <div>
              <div className="degradado-oscuro rounded-t-tarjeta p-4 text-sobre-marca">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-acento uppercase">Lote seleccionado</p>
                    <h3 className="mt-0.5 text-xl font-semibold tracking-tight">{seleccionado.clave ? `Lote ${seleccionado.clave}` : seleccionado.etiqueta.split('·')[0]}</h3>
                    {seleccionado.manzana || seleccionado.tipo ? (
                      <p className="mt-0.5 text-xs text-sobre-marca/75">
                        {[seleccionado.manzana ? `Manzana ${seleccionado.manzana}` : null, seleccionado.tipo].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                  </div>
                  <span className={cn('rounded-full border px-2.5 py-0.5 text-[11px] font-semibold', PINTURA_LOTE[seleccionado.estado].insignia)}>
                    {ETIQUETA_ESTADO[seleccionado.estado]}
                  </span>
                </div>
              </div>

              <div className="grid gap-3.5 p-4 text-sm">
                <p className="rounded-control border border-borde bg-superficie-tenue/75 px-3 py-2 text-xs text-texto">
                  {seleccionado.etiqueta}
                </p>

                {seleccionado.superficieM2 !== undefined || seleccionado.precioCentavos !== undefined ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-control border border-borde bg-superficie-tenue/55 p-2.5">
                      <span className="block text-[11px] text-tenue">Superficie</span>
                      <span className="cifra mt-0.5 block font-semibold text-texto">
                        {seleccionado.superficieM2 !== undefined ? `${seleccionado.superficieM2} m²` : '—'}
                      </span>
                    </div>
                    <div className="rounded-control border border-borde bg-superficie-tenue/55 p-2.5">
                      <span className="block text-[11px] text-tenue">Precio por m²</span>
                      <span className="cifra mt-0.5 block font-semibold text-texto">{moneda(seleccionado.precioM2Centavos)}</span>
                    </div>
                  </div>
                ) : null}

                {seleccionado.linderos &&
                (['norte', 'sur', 'oriente', 'poniente'] as const).some(
                  (lado) => seleccionado.linderos?.[lado]?.metros || seleccionado.linderos?.[lado]?.colinda,
                ) ? (
                  <div className="rounded-control border border-borde bg-superficie-tenue/55 p-2.5 text-xs">
                    <span className="mb-1.5 block text-[11px] font-semibold tracking-wider text-tenue uppercase">
                      Medidas y linderos
                    </span>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                      {(
                        [
                          ['norte', 'Norte'],
                          ['sur', 'Sur'],
                          ['oriente', 'Oriente'],
                          ['poniente', 'Poniente'],
                        ] as const
                      ).map(([clave, tituloLado]) => {
                        const info = seleccionado.linderos?.[clave]
                        if (!info?.metros && !info?.colinda) return null
                        return (
                          <div key={clave}>
                            <dt className="text-[10px] text-tenue">{tituloLado}</dt>
                            <dd className="cifra font-medium text-texto">
                              {info.metros ? `${info.metros} m` : '—'}
                              {info.colinda ? <span className="block truncate text-[10px] font-normal text-tenue">{info.colinda}</span> : null}
                            </dd>
                          </div>
                        )
                      })}
                    </dl>
                  </div>
                ) : null}

                {typeof seleccionado.precioCentavos === 'number' ? (
                  <div className="rounded-control border border-marca/25 bg-marca-suave/55 p-3">
                    <span className="block text-[11px] font-medium text-marca-fuerte uppercase">Valor de lista</span>
                    <span className="cifra mt-0.5 block text-2xl font-semibold tracking-tight text-marca-fuerte">
                      {moneda(seleccionado.precioCentavos)}
                    </span>
                    {seleccionado.estado === 'disponible' ? (
                      <div className="mt-2.5 grid gap-1.5 border-t border-marca/15 pt-2 text-xs text-tenue">
                        {typeof seleccionado.apartadoCentavos === 'number' ? (
                          <div className="flex justify-between">
                            <span>Apartado desde</span>
                            <span className="cifra font-medium text-texto">{moneda(seleccionado.apartadoCentavos)}</span>
                          </div>
                        ) : null}
                        <div className="flex justify-between">
                          <span>Enganche sugerido (15%)</span>
                          <span className="cifra font-medium text-texto">{moneda(Math.round(seleccionado.precioCentavos * 0.15))}</span>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-0.5">
                          <span>Simular plazo</span>
                          <div className="inline-flex rounded-control border border-marca/20 bg-white/75 p-0.5" role="group" aria-label="Plazo estimado">
                            {([12, 24, 36, 48] as const).map((m) => (
                              <button
                                key={m}
                                type="button"
                                aria-pressed={plazoSim === m}
                                onClick={() => setPlazoSim(m)}
                                className={cn(
                                  'cursor-pointer rounded-xs px-1.5 py-0.5 text-[10px] font-semibold transition',
                                  plazoSim === m ? 'bg-marca text-sobre-marca' : 'text-tenue hover:text-texto',
                                )}
                              >
                                {m}m
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="flex justify-between">
                          <span>Mensualidad est. {plazoSim}m</span>
                          <span className="cifra font-semibold text-marca-fuerte">
                            {moneda(Math.round((seleccionado.precioCentavos * 0.85) / plazoSim))}
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid gap-2 pt-1">
                  {renderAccionLote ? renderAccionLote(seleccionado) : null}
                  <button
                    type="button"
                    onClick={() => enfocarFigura(seleccionado.figura)}
                    className="boton-animado inline-flex cursor-pointer items-center justify-center rounded-control border border-borde bg-superficie px-3 py-2 text-xs font-semibold text-texto hover:border-marca hover:text-marca"
                  >
                    Centrar zoom en este lote
                  </button>
                  {anteriorDisp && siguienteDisp ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => seleccionarYEnfocar(anteriorDisp, true)}
                        aria-label={`Seleccionar lote disponible anterior ${anteriorDisp.clave ?? ''}`.trim()}
                        className="boton-animado inline-flex cursor-pointer items-center justify-center rounded-control border border-borde bg-superficie px-2.5 py-1.5 text-[11px] font-medium text-texto hover:border-marca"
                      >
                        ← {anteriorDisp.clave ?? 'Anterior'}
                      </button>
                      <button
                        type="button"
                        onClick={() => seleccionarYEnfocar(siguienteDisp, true)}
                        aria-label={`Seleccionar siguiente lote disponible ${siguienteDisp.clave ?? ''}`.trim()}
                        className="boton-animado inline-flex cursor-pointer items-center justify-center rounded-control border border-borde bg-superficie px-2.5 py-1.5 text-[11px] font-medium text-texto hover:border-marca"
                      >
                        {siguienteDisp.clave ?? 'Siguiente'} →
                      </button>
                    </div>
                  ) : null}
                  {seleccionado.href ? (
                    <a
                      href={seleccionado.href}
                      className="boton-animado inline-flex items-center justify-center rounded-control bg-marca px-3.5 py-2.5 text-xs font-semibold text-sobre-marca shadow-sm hover:bg-marca-fuerte"
                    >
                      {seleccionado.href.startsWith('#') ? 'Ver ubicación en tabla de lotes ↓' : 'Abrir ficha del lote →'}
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setSeleccionada(null)}
                    className="cursor-pointer py-1 text-center text-xs text-tenue underline-offset-4 hover:underline"
                  >
                    Limpiar selección
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 p-4">
              <div>
                <p className="text-[11px] font-semibold tracking-wider text-marca uppercase">Inspector de plano</p>
                <h3 className="mt-1 text-base font-semibold text-texto">Explora cada lote real</h3>
                <p className="mt-1 text-xs leading-relaxed text-tenue">
                  Haz clic sobre cualquier parcela en el plano para revisar superficie, manzana, precio total y acercar la vista directamente.
                </p>
              </div>

              <div className="rounded-control border border-borde bg-superficie-tenue/70 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-texto">Disponibilidad del trazo</span>
                  <span className="cifra font-semibold text-exito">{porcentajeDisponible}%</span>
                </div>
                <div className="mt-2 grid h-1.5 grid-cols-10 gap-0.5" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, idx) => (
                    <span
                      key={idx}
                      className={cn('rounded-xs transition-colors', idx < Math.round(porcentajeDisponible / 10) ? 'bg-emerald-500' : 'bg-borde')}
                    />
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[11px] text-tenue">
                  <span>{conteos.disponible} disponibles</span>
                  <span>{conteos.total} lotes totales</span>
                </div>
              </div>

              {disponiblesDestacados.length > 0 ? (
                <div className="grid gap-1.5">
                  <p className="text-[11px] font-semibold tracking-wider text-tenue uppercase">Acceso rápido disponibles</p>
                  {disponiblesDestacados.map((l) => (
                    <button
                      key={l.figura}
                      type="button"
                      onClick={() => seleccionarYEnfocar(l, true)}
                      className="boton-animado tarjeta-interactiva flex cursor-pointer items-center justify-between gap-2 rounded-control border border-borde bg-superficie px-2.5 py-2 text-left text-xs hover:border-marca"
                    >
                      <span className="flex items-center gap-2 font-medium text-texto">
                        <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
                        {l.clave ?? l.figura}
                        {l.superficieM2 !== undefined ? <span className="text-tenue">· {l.superficieM2} m²</span> : null}
                      </span>
                      <span className="cifra font-semibold text-marca">{moneda(l.precioCentavos)}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
