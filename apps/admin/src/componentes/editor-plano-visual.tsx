'use client'

/**
 * @module admin/componentes/editor-plano-visual
 * Estudio visual interactivo de planos inmobiliarios dentro de RuizOS Admin:
 * - Cero elementos encimados: imán magnético (rejilla + esquinas vecinas), guías inteligentes,
 *   detección de traslapes en vivo, botón "Separar encimados" y duplicado limpio al lado.
 * - Múltiples formas editables de lote (manzana en cuadrícula con chaflán opcional, rectángulo,
 *   esquina con chaflán, trapecio, lote en L y polígono libre) + elementos de urbanización
 *   (calles/avenidas, áreas verdes, casa club/amenidades, rotondas y etiquetas rotables).
 * - Edición directa sin salir del plano: nombre/clave, tipo, medidas (Frente × Fondo y 4 linderos
 *   Norte/Sur/Oriente/Poniente), ajuste proporcional a metros reales, superficie y precio por m² o total.
 * - Calca opcional (JPG/PNG/WebP/PDF AutoCAD/SVG) con opacidad 0–100 % y botón para quitar el fondo
 *   y dejar un plano vectorial 100 % limpio.
 * - 100 % compatible con CSP estricta (sin `style=` inline; todo usa atributos SVG y CSS de tema).
 */

import { Alerta, Boton, Campo, Entrada, Insignia, Seleccion, cn } from '@ruiz/ui'
import type { EstadoEnMapa, LinderosEnMapa, MapaParaDibujar } from '@ruiz/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ChangeEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  actualizarLoteDesdePlanoAccion,
  crearLoteDesdePlanoAccion,
  crearLotesBloquePlanoAccion,
  guardarMapaEditableAccion,
  subirFondoPlanoAccion,
  subirMapaAccion,
  vincularFiguraLoteAccion,
} from '@/acciones/catalogo'
import {
  type Punto,
  ajustarConIman,
  areaPoligonoPx,
  cajaDePath,
  cajaEnvolvente,
  convertirPdfAImagenPlano,
  crearCirculoPoligono,
  crearEsquinaChaflan,
  crearLoteEnL,
  crearRectangulo,
  crearTrapecio,
  detectarFigurasEncimadas,
  eliminarVertice,
  encontrarPosicionLibre,
  esFiguraDecorativa,
  escalarPuntosATamano,
  generarCuadriculaManzana,
  generarIdUnico,
  insertarVerticeEnArista,
  ladosDePoligono,
  normalizarIdFigura,
  parsearManzanaYNumero,
  pathAPuntos,
  prepararImagenPlano,
  puntosAPath,
  rotarPuntos,
  tipoDecorativoDeId,
  trasladarPuntos,
  voltearPuntos,
} from '@/lib/plano-cliente'

export interface LoteEnEditor {
  id: number
  clave: string
  manzana: string
  numero: string
  tipo: string
  superficieM2: string
  precioM2Centavos: number
  precioCentavos: number
  estado: EstadoEnMapa
  mapaPathId: string | null
  linderos?: LinderosEnMapa | null
}

type Herramienta =
  | 'seleccionar'
  | 'mano'
  | 'cuadricula'
  | 'rectangulo'
  | 'chaflan'
  | 'trapecio'
  | 'lote_l'
  | 'poligono'
  | 'vialidad'
  | 'zona_verde'
  | 'amenidad'
  | 'rotonda'
  | 'texto'

type HerramientaArrastreCaja = Exclude<Herramienta, 'seleccionar' | 'mano' | 'poligono' | 'texto'>

interface CajaVista {
  x: number
  y: number
  w: number
  h: number
}

interface CajaArrastre {
  x: number
  y: number
  ancho: number
  alto: number
}

interface ArrastreEstado {
  tipo: 'paneo' | 'vertice' | 'mover_figura' | 'mover_texto' | HerramientaArrastreCaja
  inicioClienteX: number
  inicioClienteY: number
  inicioSvg: Punto
  vistaInicial: CajaVista
  figuraId?: string
  verticeIdx?: number
  puntosOriginales?: Punto[]
  textoIdx?: number
  textoOriginal?: Punto
  actualSvg?: Punto
}

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

const COLOR_ESTADO: Record<EstadoEnMapa, { fill: string; stroke: string; etiqueta: string }> = {
  disponible: { fill: '#10b981', stroke: '#065f46', etiqueta: 'Disponible' },
  apartado: { fill: '#f59e0b', stroke: '#92400e', etiqueta: 'Apartado' },
  vendido: { fill: '#ef4444', stroke: '#991b1b', etiqueta: 'Vendido' },
  bloqueado: { fill: '#64748b', stroke: '#334155', etiqueta: 'Bloqueado' },
  no_disponible: { fill: '#94a3b8', stroke: '#475569', etiqueta: 'No disponible' },
}

const MAPA_VACIO_DEFAULT: MapaParaDibujar = {
  viewBox: [0, 0, 1200, 800],
  figuras: [],
  textos: [],
}

function esHerramientaCaja(h: Herramienta): h is HerramientaArrastreCaja {
  return (
    h === 'cuadricula' ||
    h === 'rectangulo' ||
    h === 'chaflan' ||
    h === 'trapecio' ||
    h === 'lote_l' ||
    h === 'vialidad' ||
    h === 'zona_verde' ||
    h === 'amenidad' ||
    h === 'rotonda'
  )
}

function estiloDecorativoEditor(id: string): { fill: string; stroke: string; etiqueta: string; opacidad: number } {
  const tipo = tipoDecorativoDeId(id)
  if (tipo === 'vialidad') return { fill: '#e2e8f0', stroke: '#94a3b8', etiqueta: 'Calle / Vialidad', opacidad: 0.92 }
  if (tipo === 'zona-verde') return { fill: '#bbf7d0', stroke: '#15803d', etiqueta: 'Área verde', opacidad: 0.82 }
  if (tipo === 'rotonda') return { fill: '#fde68a', stroke: '#b45309', etiqueta: 'Rotonda / Glorieta', opacidad: 0.85 }
  if (tipo === 'zona-amenidad') return { fill: '#bfdbfe', stroke: '#1d4ed8', etiqueta: 'Casa club / Amenidad', opacidad: 0.82 }
  return { fill: '#f1f5f9', stroke: '#94a3b8', etiqueta: 'Elemento plano', opacidad: 0.55 }
}

function clonarMapa(m: MapaParaDibujar): MapaParaDibujar {
  return {
    viewBox: [m.viewBox[0], m.viewBox[1], m.viewBox[2], m.viewBox[3]],
    figuras: m.figuras.map((f) => (f.transform ? { id: f.id, d: f.d, transform: f.transform } : { id: f.id, d: f.d })),
    textos: m.textos.map((t) =>
      t.transform
        ? { x: t.x, y: t.y, texto: t.texto, tamano: t.tamano, transform: t.transform }
        : { x: t.x, y: t.y, texto: t.texto, tamano: t.tamano },
    ),
    ...(m.fondo ? { fondo: { ...m.fondo } } : {}),
  }
}

function parsearRotacionTexto(transform?: string): number {
  if (!transform) return 0
  const m = /rotate\(\s*(-?\d+(?:\.\d+)?)/.exec(transform)
  return m ? Math.round(Number(m[1])) : 0
}

function formatearMetros(px: number, pxPorMetro: number): string {
  const m = px / Math.max(1, pxPorMetro)
  return m >= 10 ? `${m.toFixed(1)}m` : `${m.toFixed(2)}m`
}

function IconoHerramienta({ id }: { id: Herramienta }) {
  switch (id) {
    case 'seleccionar':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 2.5 L12.5 8.5 L8.5 9.5 L6.8 13.5 Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )
    case 'mano':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M8 2 V14 M2 8 H14 M8 2 L6 4 M8 2 L10 4 M8 14 L6 12 M8 14 L10 12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      )
    case 'cuadricula':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <rect x="2" y="3" width="12" height="10" rx="1.2" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6 3 V13 M10 3 V13 M2 8 H14" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      )
    case 'rectangulo':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <rect x="2.5" y="3.5" width="11" height="9" rx="1" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )
    case 'chaflan':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M2.5 3.5 H13.5 V9.5 L10.5 12.5 H2.5 Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )
    case 'trapecio':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M4.5 3.5 H12 L13.5 12.5 H2.5 Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )
    case 'lote_l':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3 2.5 H8.5 V8 H13 V13.5 H3 Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      )
    case 'poligono':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M4 3 L12.5 4.5 L11 12.5 L3 10.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx="4" cy="3" r="1.4" fill="currentColor" />
          <circle cx="12.5" cy="4.5" r="1.4" fill="currentColor" />
          <circle cx="11" cy="12.5" r="1.4" fill="currentColor" />
          <circle cx="3" cy="10.5" r="1.4" fill="currentColor" />
        </svg>
      )
    case 'vialidad':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <rect x="2" y="4.5" width="12" height="7" rx="1" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4 8 H6.5 M9.5 8 H12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      )
    case 'zona_verde':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="8" cy="6.5" r="4" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 10.5 V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )
    case 'amenidad':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M2.5 7.5 L8 3 L13.5 7.5 V13 H2.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      )
    case 'rotonda':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      )
    case 'texto':
      return (
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" aria-hidden="true">
          <path d="M3.5 3.5 H12.5 M8 3.5 V13 M6 13 H10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )
  }
}

export function EditorPlanoVisual({
  desarrolloId,
  desarrolloNombre,
  mapaInicial,
  lotesIniciales,
  puedeEditarMapa,
  puedeEditarLotes,
}: {
  desarrolloId: number
  desarrolloNombre: string
  mapaInicial: MapaParaDibujar | null
  lotesIniciales: LoteEnEditor[]
  puedeEditarMapa: boolean
  puedeEditarLotes: boolean
}) {
  const router = useRouter()
  const [mapa, setMapa] = useState<MapaParaDibujar | null>(mapaInicial ? clonarMapa(mapaInicial) : null)
  const [lotes, setLotes] = useState<LoteEnEditor[]>(lotesIniciales)
  const [historial, setHistorial] = useState<MapaParaDibujar[]>([])
  const [futuro, setFuturo] = useState<MapaParaDibujar[]>([])
  const [cambiosSinGuardar, setCambiosSinGuardar] = useState(false)

  const [herramienta, setHerramienta] = useState<Herramienta>('seleccionar')
  const [figuraSel, setFiguraSel] = useState<string | null>(null)
  const [textoSel, setTextoSel] = useState<number | null>(null)
  const [poligonoActivo, setPoligonoActivo] = useState<Punto[]>([])
  const [cursorSvg, setCursorSvg] = useState<Punto | null>(null)
  const [rectPreview, setRectPreview] = useState<CajaArrastre | null>(null)
  const [cuadriculaPendiente, setCuadriculaPendiente] = useState<CajaArrastre | null>(null)

  // Opciones de precisión: rejilla, imán magnético, cotas y escala
  const [mostrarRejilla, setMostrarRejilla] = useState(true)
  const [snapActivo, setSnapActivo] = useState(true)
  const [pasoRejilla, setPasoRejilla] = useState(10)
  const [mostrarCotas, setMostrarCotas] = useState(true)
  const [pxPorMetro, setPxPorMetro] = useState(10)
  const [guiasSnap, setGuiasSnap] = useState<{ x?: number; y?: number }>({})

  // Parámetros de cuadrícula de manzana
  const [gridManzana, setGridManzana] = useState('A')
  const [gridFilas, setGridFilas] = useState(1)
  const [gridColumnas, setGridColumnas] = useState(6)
  const [gridNumInicial, setGridNumInicial] = useState(1)
  const [gridSeparacion, setGridSeparacion] = useState(6)
  const [gridChaflan, setGridChaflan] = useState(false)

  // Carga de archivos (Imagen / PDF / SVG)
  const [pdfPendiente, setPdfPendiente] = useState<{ archivo: File; pagina: number; totalPaginas: number } | null>(null)
  const [conservarFigurasAlSubir, setConservarFigurasAlSubir] = useState(false)
  const [cargandoArchivo, setCargandoArchivo] = useState(false)
  const [guardandoPlano, setGuardandoPlano] = useState(false)
  const [lotesSinFiguraAviso, setLotesSinFiguraAviso] = useState<string[]>([])
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Formularios del panel derecho (crear / editar / ligar lote con medidas y precio)
  const [modoSinLote, setModoSinLote] = useState<'crear' | 'ligar'>('crear')
  const [loteManzana, setLoteManzana] = useState('A')
  const [loteNumero, setLoteNumero] = useState('1')
  const [loteClaveCustom, setLoteClaveCustom] = useState('')
  const [loteTipo, setLoteTipo] = useState('Habitacional')
  const [loteFrente, setLoteFrente] = useState('8')
  const [loteFondo, setLoteFondo] = useState('20')
  const [loteSuperficie, setLoteSuperficie] = useState('160')
  const [linderoNorteM, setLinderoNorteM] = useState('')
  const [linderoNorteC, setLinderoNorteC] = useState('')
  const [linderoSurM, setLinderoSurM] = useState('')
  const [linderoSurC, setLinderoSurC] = useState('')
  const [linderoOrienteM, setLinderoOrienteM] = useState('')
  const [linderoOrienteC, setLinderoOrienteC] = useState('')
  const [linderoPonienteM, setLinderoPonienteM] = useState('')
  const [linderoPonienteC, setLinderoPonienteC] = useState('')
  const [modoPrecio, setModoPrecio] = useState<'m2' | 'total'>('m2')
  const [lotePrecioM2, setLotePrecioM2] = useState('2500')
  const [lotePrecioTotal, setLotePrecioTotal] = useState('400000')
  const [loteExistenteId, setLoteExistenteId] = useState('')
  const [guardandoLote, setGuardandoLote] = useState(false)
  const [renombrarId, setRenombrarId] = useState('')

  // Alta en bloque de figuras de lote pendientes (excluye calles/parques/amenidades)
  const [bloqueFrente, setBloqueFrente] = useState('8')
  const [bloqueFondo, setBloqueFondo] = useState('20')
  const [bloqueSuperficie, setBloqueSuperficie] = useState('160')
  const [bloqueModoPrecio, setBloqueModoPrecio] = useState<'m2' | 'total'>('m2')
  const [bloquePrecioM2, setBloquePrecioM2] = useState('2500')
  const [bloquePrecioTotal, setBloquePrecioTotal] = useState('400000')
  const [bloqueTipo, setBloqueTipo] = useState('Habitacional')
  const [creandoBloque, setCreandoBloque] = useState(false)

  // Filtro lista rápida de figuras
  const [filtroFigura, setFiltroFigura] = useState('')

  // Viewport del lienzo SVG
  const vbBase = useMemo<CajaVista>(() => {
    const m = mapa ?? MAPA_VACIO_DEFAULT
    return { x: m.viewBox[0], y: m.viewBox[1], w: m.viewBox[2] > 0 ? m.viewBox[2] : 1200, h: m.viewBox[3] > 0 ? m.viewBox[3] : 800 }
  }, [mapa])

  const [vista, setVista] = useState<CajaVista>(vbBase)
  const svgRef = useRef<SVGSVGElement>(null)
  const arrastreRef = useRef<ArrastreEstado | null>(null)
  const inputArchivoRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLotes(lotesIniciales)
  }, [lotesIniciales])

  const porFigura = useMemo(() => {
    const m = new Map<string, LoteEnEditor>()
    for (const l of lotes) {
      if (l.mapaPathId) m.set(l.mapaPathId, l)
    }
    return m
  }, [lotes])

  const lotesLibres = useMemo(() => lotes.filter((l) => !l.mapaPathId), [lotes])

  // Figuras vendibles (excluye vialidades, áreas verdes, amenidades, rotondas y marcos CAD)
  const figurasLote = useMemo(() => (mapa?.figuras ?? []).filter((f) => !esFiguraDecorativa(f.id) || porFigura.has(f.id)), [mapa, porFigura])
  const figurasDecorativas = useMemo(
    () => (mapa?.figuras ?? []).filter((f) => esFiguraDecorativa(f.id) && !porFigura.has(f.id)),
    [mapa, porFigura],
  )
  const figurasSinLote = useMemo(() => figurasLote.filter((f) => !porFigura.has(f.id)), [figurasLote, porFigura])

  // Detección real anti-encime entre figuras de lotes
  const figurasEncimadas = useMemo(() => detectarFigurasEncimadas(mapa?.figuras ?? []), [mapa?.figuras])

  const figuraActual = useMemo(() => mapa?.figuras.find((f) => f.id === figuraSel) ?? null, [mapa, figuraSel])
  const esActualDecorativa = figuraActual ? esFiguraDecorativa(figuraActual.id) && !porFigura.has(figuraActual.id) : false
  const loteDeFiguraActual = figuraActual ? (porFigura.get(figuraActual.id) ?? null) : null
  const verticesActuales = useMemo(() => (figuraActual ? pathAPuntos(figuraActual.d) : null), [figuraActual])
  const ladosActuales = useMemo(() => (verticesActuales ? ladosDePoligono(verticesActuales) : []), [verticesActuales])
  const areaEstimadaM2 = useMemo(() => {
    if (!verticesActuales || pxPorMetro <= 0) return null
    const px2 = areaPoligonoPx(verticesActuales)
    return Math.round((px2 / (pxPorMetro * pxPorMetro)) * 100) / 100
  }, [verticesActuales, pxPorMetro])

  // Todos los vértices de figuras distintas a la actualmente editada (para el imán inteligente)
  const verticesVecinos = useMemo(() => {
    const pts: Punto[] = []
    for (const f of mapa?.figuras ?? []) {
      if (f.id === figuraSel) continue
      const p = pathAPuntos(f.d)
      if (p) pts.push(...p)
    }
    return pts
  }, [mapa?.figuras, figuraSel])

  // Sincronizar campos del inspector al cambiar de figura o cuando se actualiza el lote
  useEffect(() => {
    if (!figuraSel) return
    setRenombrarId(figuraSel)
    const lote = porFigura.get(figuraSel)
    if (lote) {
      setLoteManzana(lote.manzana)
      setLoteNumero(lote.numero)
      setLoteClaveCustom(lote.clave)
      setLoteTipo(lote.tipo)
      setLoteSuperficie(lote.superficieM2)
      setLotePrecioM2((lote.precioM2Centavos / 100).toFixed(2))
      setLotePrecioTotal((lote.precioCentavos / 100).toFixed(2))
      const nM = lote.linderos?.norte?.metros ?? ''
      const sM = lote.linderos?.sur?.metros ?? ''
      const oM = lote.linderos?.oriente?.metros ?? ''
      const pM = lote.linderos?.poniente?.metros ?? ''
      setLinderoNorteM(nM)
      setLinderoNorteC(lote.linderos?.norte?.colinda ?? '')
      setLinderoSurM(sM)
      setLinderoSurC(lote.linderos?.sur?.colinda ?? '')
      setLinderoOrienteM(oM)
      setLinderoOrienteC(lote.linderos?.oriente?.colinda ?? '')
      setLinderoPonienteM(pM)
      setLinderoPonienteC(lote.linderos?.poniente?.colinda ?? '')
      setLoteFrente(nM || sM || '')
      setLoteFondo(oM || pM || '')
    } else {
      const { manzana, numero } = parsearManzanaYNumero(figuraSel)
      setLoteManzana(manzana)
      setLoteNumero(numero)
      setLoteClaveCustom(figuraSel)
      const fig = mapa?.figuras.find((item) => item.id === figuraSel)
      const pts = fig ? pathAPuntos(fig.d) : null
      const caja = pts ? cajaEnvolvente(pts) : null
      if (caja && pxPorMetro > 0) {
        const fr = Math.round((caja.ancho / pxPorMetro) * 10) / 10
        const fo = Math.round((caja.alto / pxPorMetro) * 10) / 10
        const area = Math.round((areaPoligonoPx(pts!) / (pxPorMetro * pxPorMetro)) * 100) / 100
        if (fr > 0 && fo > 0) {
          setLoteFrente(String(fr))
          setLoteFondo(String(fo))
          setLinderoNorteM(String(fr))
          setLinderoSurM(String(fr))
          setLinderoOrienteM(String(fo))
          setLinderoPonienteM(String(fo))
          if (area >= 1) setLoteSuperficie(String(area))
        }
      }
      setLinderoNorteC('')
      setLinderoSurC('')
      setLinderoOrienteC('')
      setLinderoPonienteC('')
    }
  }, [figuraSel, porFigura, mapa?.figuras, pxPorMetro])

  const aplicarCambioMapa = useCallback(
    (mutar: (prev: MapaParaDibujar) => MapaParaDibujar, registrarHistorial = true) => {
      setMapa((prev) => {
        const base = prev ?? clonarMapa(MAPA_VACIO_DEFAULT)
        const siguiente = mutar(clonarMapa(base))
        if (registrarHistorial) {
          setHistorial((h) => [...h.slice(-29), clonarMapa(base)])
          setFuturo([])
        }
        setCambiosSinGuardar(true)
        return siguiente
      })
    },
    [],
  )

  const deshacer = useCallback(() => {
    setHistorial((h) => {
      if (h.length === 0 || !mapa) return h
      const anterior = h[h.length - 1]!
      setFuturo((f) => [clonarMapa(mapa), ...f.slice(0, 29)])
      setMapa(anterior)
      setCambiosSinGuardar(true)
      return h.slice(0, -1)
    })
  }, [mapa])

  const rehacer = useCallback(() => {
    setFuturo((f) => {
      if (f.length === 0 || !mapa) return f
      const siguiente = f[0]!
      setHistorial((h) => [...h.slice(-29), clonarMapa(mapa)])
      setMapa(siguiente)
      setCambiosSinGuardar(true)
      return f.slice(1)
    })
  }, [mapa])

  const clienteASvg = useCallback(
    (clientX: number, clientY: number): Punto => {
      const svg = svgRef.current
      if (!svg) return { x: 0, y: 0 }
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
      const escala = Math.min(rect.width / vista.w, rect.height / vista.h)
      const anchoRender = vista.w * escala
      const altoRender = vista.h * escala
      const offsetX = rect.left + (rect.width - anchoRender) / 2
      const offsetY = rect.top + (rect.height - altoRender) / 2
      return {
        x: Math.round((vista.x + (clientX - offsetX) / escala) * 10) / 10,
        y: Math.round((vista.y + (clientY - offsetY) / escala) * 10) / 10,
      }
    },
    [vista],
  )

  const ajustarPunto = useCallback(
    (pt: Punto, actualizarGuias = false): Punto => {
      const tolerancia = Math.max(6, Math.min(18, vista.w * 0.012))
      const res = ajustarConIman(pt, verticesVecinos, { activo: snapActivo, pasoRejilla, tolerancia })
      if (actualizarGuias) setGuiasSnap({ x: res.guiaX, y: res.guiaY })
      return res.punto
    },
    [snapActivo, pasoRejilla, verticesVecinos, vista.w],
  )

  const ajustarVista = useCallback(
    (objetivo?: MapaParaDibujar) => {
      const m = objetivo ?? mapa ?? MAPA_VACIO_DEFAULT
      setVista({
        x: m.viewBox[0],
        y: m.viewBox[1],
        w: m.viewBox[2] > 0 ? m.viewBox[2] : 1200,
        h: m.viewBox[3] > 0 ? m.viewBox[3] : 800,
      })
    },
    [mapa],
  )

  const hacerZoom = useCallback(
    (factor: number, centro?: Punto) => {
      setVista((v) => {
        const minW = Math.max(40, vbBase.w * 0.06)
        const maxW = vbBase.w * 2.5
        const nuevoW = Math.max(minW, Math.min(maxW, v.w * factor))
        const ratio = nuevoW / v.w
        const nuevoH = v.h * ratio
        const cx = centro ? centro.x : v.x + v.w / 2
        const cy = centro ? centro.y : v.y + v.h / 2
        return {
          x: cx - (cx - v.x) * ratio,
          y: cy - (cy - v.y) * ratio,
          w: nuevoW,
          h: nuevoH,
        }
      })
    },
    [vbBase.w],
  )

  const cerrarPoligonoActivo = useCallback(() => {
    if (poligonoActivo.length < 3) {
      setPoligonoActivo([])
      return
    }
    const d = puntosAPath(poligonoActivo)
    const existentes = new Set((mapa?.figuras ?? []).map((f) => f.id))
    const nuevoId = generarIdUnico(gridManzana || 'A', existentes, 1)
    aplicarCambioMapa((m) => {
      m.figuras.push({ id: nuevoId, d })
      return m
    })
    setPoligonoActivo([])
    setFiguraSel(nuevoId)
    setTextoSel(null)
    setHerramienta('seleccionar')
  }, [poligonoActivo, mapa, gridManzana, aplicarCambioMapa])

  useEffect(() => {
    const manejarTecla = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) rehacer()
        else deshacer()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        rehacer()
        return
      }
      if (e.key === 'Escape') {
        setPoligonoActivo([])
        setRectPreview(null)
        setCuadriculaPendiente(null)
        setGuiasSnap({})
        return
      }
      if (e.key === 'Enter' && herramienta === 'poligono' && poligonoActivo.length >= 3) {
        e.preventDefault()
        cerrarPoligonoActivo()
      }
    }
    window.addEventListener('keydown', manejarTecla)
    return () => window.removeEventListener('keydown', manejarTecla)
  }, [deshacer, rehacer, herramienta, poligonoActivo.length, cerrarPoligonoActivo])

  /** Carga universal: Imagen (JPG/PNG/WebP), PDF (AutoCAD/diseño) o SVG. */
  async function procesarArchivoPlano(archivo: File, paginaPdf = 1) {
    setAviso(null)
    setCargandoArchivo(true)
    try {
      const nombreLower = archivo.name.toLowerCase()
      const esSvg = archivo.type === 'image/svg+xml' || nombreLower.endsWith('.svg')
      const esPdf = archivo.type === 'application/pdf' || nombreLower.endsWith('.pdf')

      if (esSvg) {
        const fd = new FormData()
        fd.set('desarrolloId', String(desarrolloId))
        fd.set('archivo', archivo)
        const res = await subirMapaAccion(fd)
        if (!res.ok) {
          setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo procesar el SVG.' })
          return
        }
        setPdfPendiente(null)
        setAviso({ tipo: 'ok', texto: res.mensaje ?? 'Plano SVG cargado.' })
        setCambiosSinGuardar(false)
        router.refresh()
        return
      }

      let listo: { archivo: File; ancho: number; alto: number }
      if (esPdf) {
        const convertido = await convertirPdfAImagenPlano(archivo, paginaPdf)
        listo = { archivo: convertido.archivo, ancho: convertido.ancho, alto: convertido.alto }
        setPdfPendiente(
          convertido.totalPaginas > 1 ? { archivo, pagina: convertido.paginaUsada, totalPaginas: convertido.totalPaginas } : null,
        )
      } else {
        setPdfPendiente(null)
        listo = await prepararImagenPlano(archivo)
      }

      const fd = new FormData()
      fd.set('desarrolloId', String(desarrolloId))
      fd.set('archivo', listo.archivo)
      fd.set('ancho', String(listo.ancho))
      fd.set('alto', String(listo.alto))
      fd.set('conservarFiguras', conservarFigurasAlSubir ? 'si' : 'no')

      const res = await subirFondoPlanoAccion(fd)
      if (!res.ok || !res.mapa) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo subir la imagen del plano.' })
        return
      }
      setMapa(clonarMapa(res.mapa))
      ajustarVista(res.mapa)
      setHistorial([])
      setFuturo([])
      setFiguraSel(null)
      setTextoSel(null)
      setCambiosSinGuardar(false)
      setHerramienta('cuadricula')
      setAviso({
        tipo: 'ok',
        texto: 'Imagen base cargada como calca. Traza tus lotes y al terminar puedes ocultar o quitar el fondo para dejar el plano 100 % limpio.',
      })
      router.refresh()
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo leer el archivo del plano.' })
    } finally {
      setCargandoArchivo(false)
    }
  }

  function manejarCambioInputArchivo(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (archivo) void procesarArchivoPlano(archivo, 1)
  }

  function iniciarLienzoEnBlanco() {
    const limpio = clonarMapa(MAPA_VACIO_DEFAULT)
    setMapa(limpio)
    ajustarVista(limpio)
    setHistorial([])
    setFuturo([])
    setFiguraSel(null)
    setTextoSel(null)
    setCambiosSinGuardar(true)
    setHerramienta('cuadricula')
    setAviso({
      tipo: 'ok',
      texto: 'Lienzo limpio listo con rejilla magnética. Traza manzanas, lotes con chaflán/trapecio/L, calles o áreas verdes sin nada encimado.',
    })
  }

  async function guardarPlanoEnServidor(
    mapaObjetivo?: MapaParaDibujar,
    opciones?: { desvincularLotesSinFigura?: boolean },
  ): Promise<boolean> {
    const actual = mapaObjetivo ?? mapa
    if (!actual) return false
    setGuardandoPlano(true)
    setAviso(null)
    try {
      const res = await guardarMapaEditableAccion({
        desarrolloId,
        mapa: actual,
        desvincularLotesSinFigura: opciones?.desvincularLotesSinFigura,
      })
      if (!res.ok) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo guardar el plano.' })
        return false
      }
      setCambiosSinGuardar(false)
      setLotesSinFiguraAviso(res.lotesSinFigura ?? [])
      if (opciones?.desvincularLotesSinFigura) {
        const idsActuales = new Set(actual.figuras.map((f) => f.id))
        setLotes((prev) => prev.map((l) => (l.mapaPathId && !idsActuales.has(l.mapaPathId) ? { ...l, mapaPathId: null } : l)))
      }
      setAviso({ tipo: 'ok', texto: res.mensaje ?? 'Plano guardado correctamente.' })
      router.refresh()
      return true
    } finally {
      setGuardandoPlano(false)
    }
  }

  /** Acomoda automáticamente cualquier figura de lote que esté encimada sobre otra. */
  function separarFigurasEncimadas() {
    if (!mapa || figurasEncimadas.size === 0) return
    let movidas = 0
    aplicarCambioMapa((m) => {
      const yaColocadas: Punto[][] = []
      for (const f of m.figuras) {
        if (esFiguraDecorativa(f.id) && !porFigura.has(f.id)) continue
        const pts = pathAPuntos(f.d)
        if (!pts) continue
        const choca = yaColocadas.some((o) => {
          const b1 = cajaEnvolvente(pts)
          const b2 = cajaEnvolvente(o)
          if (!b1 || !b2) return false
          return detectarFigurasEncimadas([
            { id: 'a', d: puntosAPath(pts) },
            { id: 'b', d: puntosAPath(o) },
          ]).size > 0
        })
        if (choca) {
          const libre = encontrarPosicionLibre(pts, yaColocadas, Math.max(6, gridSeparacion))
          f.d = puntosAPath(libre)
          yaColocadas.push(libre)
          movidas++
        } else {
          yaColocadas.push(pts)
        }
      }
      return m
    })
    setAviso({
      tipo: 'ok',
      texto:
        movidas > 0
          ? `Se separaron ${movidas} figura(s) que estaban encimadas. Revisa la posición y guarda el plano.`
          : 'Todas las figuras están correctamente separadas.',
    })
  }

  // Eventos de puntero en el SVG
  function onSvgPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!mapa) return
    const ptCrudo = clienteASvg(e.clientX, e.clientY)
    const pt = herramienta === 'mano' ? ptCrudo : ajustarPunto(ptCrudo, false)

    if (e.button === 1 || herramienta === 'mano') {
      e.preventDefault()
      arrastreRef.current = {
        tipo: 'paneo',
        inicioClienteX: e.clientX,
        inicioClienteY: e.clientY,
        inicioSvg: ptCrudo,
        vistaInicial: vista,
      }
      return
    }
    if (e.button !== 0 || !puedeEditarMapa) return

    if (herramienta === 'poligono') {
      if (poligonoActivo.length >= 3) {
        const primero = poligonoActivo[0]!
        const tolerancia = Math.max(8, vista.w * 0.015)
        if (Math.hypot(ptCrudo.x - primero.x, ptCrudo.y - primero.y) <= tolerancia) {
          cerrarPoligonoActivo()
          return
        }
      }
      setPoligonoActivo((prev) => [...prev, pt])
      return
    }

    if (esHerramientaCaja(herramienta)) {
      e.preventDefault()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      arrastreRef.current = {
        tipo: herramienta,
        inicioClienteX: e.clientX,
        inicioClienteY: e.clientY,
        inicioSvg: pt,
        vistaInicial: vista,
        actualSvg: pt,
      }
      setRectPreview({ x: pt.x, y: pt.y, ancho: 0, alto: 0 })
      return
    }

    if (herramienta === 'texto') {
      const tamDefault = Math.max(10, Math.min(48, Math.round(vbBase.w * 0.014)))
      aplicarCambioMapa((m) => {
        m.textos.push({ x: pt.x, y: pt.y, texto: 'Av. Principal', tamano: tamDefault })
        return m
      })
      setTextoSel(mapa.textos.length)
      setFiguraSel(null)
      setHerramienta('seleccionar')
      return
    }

    setFiguraSel(null)
    setTextoSel(null)
    arrastreRef.current = {
      tipo: 'paneo',
      inicioClienteX: e.clientX,
      inicioClienteY: e.clientY,
      inicioSvg: ptCrudo,
      vistaInicial: vista,
    }
  }

  function onSvgPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (!mapa) return
    const ptCrudo = clienteASvg(e.clientX, e.clientY)
    const arr = arrastreRef.current

    if (!arr) {
      setCursorSvg(herramienta === 'poligono' ? ajustarPunto(ptCrudo, true) : ptCrudo)
      return
    }

    if (arr.tipo === 'paneo') {
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const escala = Math.min(rect.width / arr.vistaInicial.w, rect.height / arr.vistaInicial.h)
      if (escala <= 0) return
      const dx = (e.clientX - arr.inicioClienteX) / escala
      const dy = (e.clientY - arr.inicioClienteY) / escala
      setVista({
        ...arr.vistaInicial,
        x: arr.vistaInicial.x - dx,
        y: arr.vistaInicial.y - dy,
      })
      return
    }

    const pt = ajustarPunto(ptCrudo, true)
    setCursorSvg(pt)

    if (esHerramientaCaja(arr.tipo as Herramienta)) {
      arr.actualSvg = pt
      setRectPreview({
        x: Math.min(arr.inicioSvg.x, pt.x),
        y: Math.min(arr.inicioSvg.y, pt.y),
        ancho: Math.abs(pt.x - arr.inicioSvg.x),
        alto: Math.abs(pt.y - arr.inicioSvg.y),
      })
      return
    }

    if (arr.tipo === 'vertice' && arr.figuraId && arr.verticeIdx !== undefined && arr.puntosOriginales) {
      const nuevos = arr.puntosOriginales.map((p, idx) => (idx === arr.verticeIdx ? pt : p))
      const d = puntosAPath(nuevos)
      aplicarCambioMapa((m) => {
        const f = m.figuras.find((item) => item.id === arr.figuraId)
        if (f) f.d = d
        return m
      }, false)
      return
    }

    if (arr.tipo === 'mover_figura' && arr.figuraId && arr.puntosOriginales) {
      let dx = ptCrudo.x - arr.inicioSvg.x
      let dy = ptCrudo.y - arr.inicioSvg.y
      if (snapActivo) {
        const ref = arr.puntosOriginales[0]!
        const movRef = ajustarPunto({ x: ref.x + dx, y: ref.y + dy }, true)
        dx = movRef.x - ref.x
        dy = movRef.y - ref.y
      }
      const nuevos = trasladarPuntos(arr.puntosOriginales, dx, dy)
      const d = puntosAPath(nuevos)
      aplicarCambioMapa((m) => {
        const f = m.figuras.find((item) => item.id === arr.figuraId)
        if (f) f.d = d
        return m
      }, false)
      return
    }

    if (arr.tipo === 'mover_texto' && arr.textoIdx !== undefined && arr.textoOriginal) {
      const dx = ptCrudo.x - arr.inicioSvg.x
      const dy = ptCrudo.y - arr.inicioSvg.y
      aplicarCambioMapa((m) => {
        const t = m.textos[arr.textoIdx!]
        if (t) {
          const rot = parsearRotacionTexto(t.transform)
          t.x = Math.round((arr.textoOriginal!.x + dx) * 10) / 10
          t.y = Math.round((arr.textoOriginal!.y + dy) * 10) / 10
          if (rot !== 0) t.transform = `rotate(${rot} ${t.x} ${t.y})`
        }
        return m
      }, false)
    }
  }

  function onSvgPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId)
    }
    setGuiasSnap({})
    const arr = arrastreRef.current
    arrastreRef.current = null
    if (!arr) return

    if (esHerramientaCaja(arr.tipo as Herramienta)) {
      const fin = ajustarPunto(clienteASvg(e.clientX, e.clientY), false)
      const caja: CajaArrastre = {
        x: Math.min(arr.inicioSvg.x, fin.x),
        y: Math.min(arr.inicioSvg.y, fin.y),
        ancho: Math.abs(fin.x - arr.inicioSvg.x),
        alto: Math.abs(fin.y - arr.inicioSvg.y),
      }
      setRectPreview(null)

      if (arr.tipo === 'cuadricula') {
        if (caja.ancho >= 10 && caja.alto >= 10) setCuadriculaPendiente(caja)
        return
      }

      if (caja.ancho < 6 || caja.alto < 6) return
      const existentes = new Set((mapa?.figuras ?? []).map((f) => f.id))
      let pts: Punto[]
      let prefijo = gridManzana || 'A'
      let etiquetaAuto: string | null = null

      if (arr.tipo === 'rectangulo') {
        pts = crearRectangulo(caja.x, caja.y, caja.ancho, caja.alto)
      } else if (arr.tipo === 'chaflan') {
        pts = crearEsquinaChaflan(caja.x, caja.y, caja.ancho, caja.alto, 'se')
      } else if (arr.tipo === 'trapecio') {
        pts = crearTrapecio(caja.x, caja.y, caja.ancho, caja.alto)
      } else if (arr.tipo === 'lote_l') {
        pts = crearLoteEnL(caja.x, caja.y, caja.ancho, caja.alto)
      } else if (arr.tipo === 'vialidad') {
        pts = crearRectangulo(caja.x, caja.y, caja.ancho, caja.alto)
        prefijo = 'vialidad'
        etiquetaAuto = 'Calle Principal'
      } else if (arr.tipo === 'zona_verde') {
        pts = crearRectangulo(caja.x, caja.y, caja.ancho, caja.alto)
        prefijo = 'zona-verde'
        etiquetaAuto = 'Área Verde'
      } else if (arr.tipo === 'amenidad') {
        pts = crearRectangulo(caja.x, caja.y, caja.ancho, caja.alto)
        prefijo = 'zona-amenidad'
        etiquetaAuto = 'Casa Club'
      } else {
        pts = crearCirculoPoligono(caja.x, caja.y, caja.ancho, caja.alto, 20)
        prefijo = 'rotonda'
        etiquetaAuto = 'Glorieta'
      }

      const nuevoId = generarIdUnico(prefijo, existentes, 1)
      const d = puntosAPath(pts)
      aplicarCambioMapa((m) => {
        m.figuras.push({ id: nuevoId, d })
        if (etiquetaAuto) {
          const tam = Math.max(9, Math.min(20, Math.round(Math.min(caja.ancho, caja.alto) * 0.22)))
          m.textos.push({
            x: Math.round((caja.x + caja.ancho / 2) * 10) / 10,
            y: Math.round((caja.y + caja.alto / 2) * 10) / 10,
            texto: etiquetaAuto,
            tamano: tam,
          })
        }
        return m
      })
      setFiguraSel(nuevoId)
      setTextoSel(null)
      setHerramienta('seleccionar')
    }
  }

  function confirmarCuadriculaManzana() {
    if (!cuadriculaPendiente) return
    const existentes = new Set((mapa?.figuras ?? []).map((f) => f.id))
    const generadas = generarCuadriculaManzana({
      ...cuadriculaPendiente,
      filas: gridFilas,
      columnas: gridColumnas,
      manzana: gridManzana || 'A',
      numeroInicial: gridNumInicial,
      separacion: gridSeparacion,
      chaflanEsquinas: gridChaflan,
      existentes,
    })
    if (generadas.length === 0) return
    aplicarCambioMapa((m) => {
      m.figuras.push(...generadas)
      return m
    })
    setGridNumInicial((n) => n + generadas.length)
    setCuadriculaPendiente(null)
    setFiguraSel(generadas[0]!.id)
    setTextoSel(null)
    setHerramienta('seleccionar')
    setAviso({
      tipo: 'ok',
      texto: `Se trazaron ${generadas.length} lote(s) limpios y separados en la manzana ${gridManzana || 'A'}.`,
    })
  }

  function duplicarFiguraSeleccionada() {
    if (!mapa || !figuraActual) return
    const pts = pathAPuntos(figuraActual.d)
    if (!pts) {
      setAviso({ tipo: 'error', texto: 'Solo se pueden duplicar figuras poligonales editables.' })
      return
    }
    const esDeco = esFiguraDecorativa(figuraActual.id) && !porFigura.has(figuraActual.id)
    const prefijo = esDeco ? (tipoDecorativoDeId(figuraActual.id) ?? 'elemento') : parsearManzanaYNumero(figuraActual.id).manzana
    const existentes = new Set(mapa.figuras.map((f) => f.id))
    const nuevoId = generarIdUnico(prefijo, existentes, 1)

    const otrosPolis = mapa.figuras
      .filter((f) => !(esFiguraDecorativa(f.id) && !porFigura.has(f.id)))
      .map((f) => pathAPuntos(f.d))
      .filter((p): p is Punto[] => Boolean(p))
    const sinEncime = encontrarPosicionLibre(pts, otrosPolis, Math.max(6, gridSeparacion))
    const d = puntosAPath(sinEncime)
    aplicarCambioMapa((m) => {
      m.figuras.push({ id: nuevoId, d })
      return m
    })
    setFiguraSel(nuevoId)
    setAviso({ tipo: 'ok', texto: `Copia "${nuevoId}" colocada al lado sin encimar.` })
  }

  function transformarFiguraSeleccionada(mutarPts: (pts: Punto[]) => Punto[]) {
    if (!mapa || !figuraActual) return
    const pts = pathAPuntos(figuraActual.d)
    if (!pts) {
      setAviso({ tipo: 'error', texto: 'Esta figura viene de una curva SVG compleja; usa Polígono libre o Rectángulo para redibujarla.' })
      return
    }
    const nuevos = mutarPts(pts)
    const d = puntosAPath(nuevos)
    aplicarCambioMapa((m) => {
      const f = m.figuras.find((item) => item.id === figuraActual.id)
      if (f) f.d = d
      return m
    })
  }

  function cambiarFormaFiguraSeleccionada(forma: 'rectangulo' | 'chaflan' | 'trapecio' | 'lote_l') {
    transformarFiguraSeleccionada((pts) => {
      const c = cajaEnvolvente(pts)
      if (!c) return pts
      if (forma === 'chaflan') return crearEsquinaChaflan(c.minX, c.minY, c.ancho, c.alto, 'se')
      if (forma === 'trapecio') return crearTrapecio(c.minX, c.minY, c.ancho, c.alto)
      if (forma === 'lote_l') return crearLoteEnL(c.minX, c.minY, c.ancho, c.alto)
      return crearRectangulo(c.minX, c.minY, c.ancho, c.alto)
    })
  }

  function aplicarFrenteYFondo() {
    const fr = Number.parseFloat(loteFrente.replace(/,/g, ''))
    const fo = Number.parseFloat(loteFondo.replace(/,/g, ''))
    if (!Number.isFinite(fr) || fr <= 0 || !Number.isFinite(fo) || fo <= 0) {
      setAviso({ tipo: 'error', texto: 'Escribe frente y fondo mayores a 0 metros.' })
      return
    }
    const area = Math.round(fr * fo * 100) / 100
    setLoteSuperficie(String(area))
    setLinderoNorteM(String(fr))
    setLinderoSurM(String(fr))
    setLinderoOrienteM(String(fo))
    setLinderoPonienteM(String(fo))
    setAviso({ tipo: 'ok', texto: `Superficie calculada: ${area} m² (${fr} m × ${fo} m).` })
  }

  function ajustarTamanoFiguraAMedidas() {
    const fr = Number.parseFloat(loteFrente.replace(/,/g, ''))
    const fo = Number.parseFloat(loteFondo.replace(/,/g, ''))
    if (!Number.isFinite(fr) || fr <= 0 || !Number.isFinite(fo) || fo <= 0) {
      setAviso({ tipo: 'error', texto: 'Captura frente y fondo en metros para redimensionar la figura.' })
      return
    }
    aplicarFrenteYFondo()
    transformarFiguraSeleccionada((pts) => escalarPuntosATamano(pts, fr * pxPorMetro, fo * pxPorMetro))
    setAviso({ tipo: 'ok', texto: `Figura ajustada en el plano a ${fr} m × ${fo} m (escala ${pxPorMetro} px = 1 m).` })
  }

  function eliminarFiguraSeleccionada() {
    if (!mapa || !figuraActual) return
    if (loteDeFiguraActual) {
      setAviso({ tipo: 'error', texto: `Desvincula primero el lote ${loteDeFiguraActual.clave} antes de borrar su figura.` })
      return
    }
    const idBorrar = figuraActual.id
    aplicarCambioMapa((m) => {
      m.figuras = m.figuras.filter((f) => f.id !== idBorrar)
      return m
    })
    setFiguraSel(null)
  }

  function aplicarRenombrarFigura() {
    if (!mapa || !figuraActual) return
    if (loteDeFiguraActual) {
      setAviso({ tipo: 'error', texto: 'Cambia el nombre/clave en la sección de datos del lote abajo (el ID técnico del mapa se conserva ligado).' })
      return
    }
    const nuevo = normalizarIdFigura(renombrarId, '')
    if (!nuevo || nuevo === figuraActual.id) return
    if (mapa.figuras.some((f) => f.id === nuevo)) {
      setAviso({ tipo: 'error', texto: `Ya existe otra figura con el identificador "${nuevo}".` })
      return
    }
    const anterior = figuraActual.id
    aplicarCambioMapa((m) => {
      const f = m.figuras.find((item) => item.id === anterior)
      if (f) f.id = nuevo
      return m
    })
    setFiguraSel(nuevo)
  }

  function construirLinderosFormulario() {
    return {
      norte: { metros: linderoNorteM.trim(), colinda: linderoNorteC.trim() },
      sur: { metros: linderoSurM.trim(), colinda: linderoSurC.trim() },
      oriente: { metros: linderoOrienteM.trim(), colinda: linderoOrienteC.trim() },
      poniente: { metros: linderoPonienteM.trim(), colinda: linderoPonienteC.trim() },
    }
  }

  function calcularPrecioM2Efectivo(supStr: string, modo: 'm2' | 'total', m2Str: string, totalStr: string): string {
    if (modo === 'm2') return m2Str.trim()
    const sup = Number.parseFloat(supStr.replace(/,/g, ''))
    const tot = Number.parseFloat(totalStr.replace(/,/g, ''))
    if (!Number.isFinite(sup) || sup <= 0 || !Number.isFinite(tot) || tot < 0) return ''
    return (tot / sup).toFixed(2)
  }

  function calcularTotalVista(supStr: string, modo: 'm2' | 'total', m2Str: string, totalStr: string): string {
    const sup = Number.parseFloat(supStr.replace(/,/g, ''))
    if (modo === 'total') {
      const tot = Number.parseFloat(totalStr.replace(/,/g, ''))
      return Number.isFinite(tot) ? MXN.format(tot) : '—'
    }
    const pm2 = Number.parseFloat(m2Str.replace(/,/g, ''))
    if (!Number.isFinite(sup) || !Number.isFinite(pm2)) return '—'
    return MXN.format(sup * pm2)
  }

  async function guardarYCrearLoteIndividual() {
    if (!mapa || !figuraActual) return
    const precioM2Final = calcularPrecioM2Efectivo(loteSuperficie, modoPrecio, lotePrecioM2, lotePrecioTotal)
    if (!precioM2Final) {
      setAviso({ tipo: 'error', texto: 'Captura una superficie y precio válidos.' })
      return
    }
    setGuardandoLote(true)
    setAviso(null)
    try {
      if (cambiosSinGuardar) {
        const okMapa = await guardarPlanoEnServidor(mapa)
        if (!okMapa) return
      }
      const res = await crearLoteDesdePlanoAccion({
        desarrolloId,
        manzana: loteManzana.trim(),
        numero: loteNumero.trim(),
        clave: loteClaveCustom.trim() || undefined,
        tipo: loteTipo.trim() || 'Habitacional',
        superficie: loteSuperficie.trim(),
        precioM2: precioM2Final,
        linderos: construirLinderosFormulario(),
        mapaPathId: figuraActual.id,
      })
      if (!res.ok || !res.lote) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo crear el lote.' })
        return
      }
      const nuevo: LoteEnEditor = {
        id: res.lote.id,
        clave: res.lote.clave,
        manzana: res.lote.manzana,
        numero: res.lote.numero,
        tipo: res.lote.tipo,
        superficieM2: res.lote.superficieM2,
        precioM2Centavos: res.lote.precioM2Centavos,
        precioCentavos: res.lote.precioCentavos,
        estado: res.lote.estado,
        mapaPathId: res.lote.mapaPathId,
        linderos: res.lote.linderos ?? null,
      }
      setLotes((prev) => [...prev, nuevo])
      setAviso({ tipo: 'ok', texto: res.mensaje ?? `Lote ${nuevo.clave} creado con medidas y precio.` })
      router.refresh()
    } finally {
      setGuardandoLote(false)
    }
  }

  async function guardarEdicionLoteExistente() {
    if (!mapa || !loteDeFiguraActual) return
    const precioM2Final = calcularPrecioM2Efectivo(loteSuperficie, modoPrecio, lotePrecioM2, lotePrecioTotal)
    if (!precioM2Final) {
      setAviso({ tipo: 'error', texto: 'Captura una superficie y precio válidos.' })
      return
    }
    setGuardandoLote(true)
    setAviso(null)
    try {
      if (cambiosSinGuardar) {
        const okMapa = await guardarPlanoEnServidor(mapa)
        if (!okMapa) return
      }
      const res = await actualizarLoteDesdePlanoAccion({
        id: loteDeFiguraActual.id,
        manzana: loteManzana.trim(),
        numero: loteNumero.trim(),
        clave: loteClaveCustom.trim() || undefined,
        tipo: loteTipo.trim() || 'Habitacional',
        superficie: loteSuperficie.trim(),
        precioM2: precioM2Final,
        linderos: construirLinderosFormulario(),
      })
      if (!res.ok || !res.lote) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo actualizar el lote.' })
        return
      }
      const act = res.lote
      setLotes((prev) =>
        prev.map((l) =>
          l.id === act.id
            ? {
                ...l,
                clave: act.clave,
                manzana: act.manzana,
                numero: act.numero,
                tipo: act.tipo,
                superficieM2: act.superficieM2,
                precioM2Centavos: act.precioM2Centavos,
                precioCentavos: act.precioCentavos,
                linderos: act.linderos ?? null,
              }
            : l,
        ),
      )
      setAviso({ tipo: 'ok', texto: res.mensaje ?? `Lote ${act.clave} actualizado.` })
      router.refresh()
    } finally {
      setGuardandoLote(false)
    }
  }

  async function vincularODesvincularLote(loteId: number, nuevaFigura: string | null) {
    if (!mapa) return
    setGuardandoLote(true)
    setAviso(null)
    try {
      if (nuevaFigura && cambiosSinGuardar) {
        const okMapa = await guardarPlanoEnServidor(mapa)
        if (!okMapa) return
      }
      const res = await vincularFiguraLoteAccion({ loteId, mapaPathId: nuevaFigura })
      if (!res.ok || !res.lote) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo actualizar la vinculación.' })
        return
      }
      setLotes((prev) => prev.map((l) => (l.id === loteId ? { ...l, mapaPathId: res.lote!.mapaPathId } : l)))
      setLoteExistenteId('')
      setAviso({ tipo: 'ok', texto: res.mensaje ?? 'Vinculación actualizada.' })
      router.refresh()
    } finally {
      setGuardandoLote(false)
    }
  }

  async function crearTodosLotesPendientes() {
    if (!mapa || figurasSinLote.length === 0) return
    const precioM2Final = calcularPrecioM2Efectivo(bloqueSuperficie, bloqueModoPrecio, bloquePrecioM2, bloquePrecioTotal)
    if (!precioM2Final) {
      setAviso({ tipo: 'error', texto: 'Captura una superficie y precio base válidos.' })
      return
    }
    setCreandoBloque(true)
    setAviso(null)
    try {
      if (cambiosSinGuardar) {
        const okMapa = await guardarPlanoEnServidor(mapa)
        if (!okMapa) return
      }
      const linderosBloque =
        bloqueFrente.trim() || bloqueFondo.trim()
          ? {
              norte: { metros: bloqueFrente.trim() },
              sur: { metros: bloqueFrente.trim() },
              oriente: { metros: bloqueFondo.trim() },
              poniente: { metros: bloqueFondo.trim() },
            }
          : undefined
      const loteItems = figurasSinLote.slice(0, 300).map((f) => {
        const { manzana, numero } = parsearManzanaYNumero(f.id)
        return {
          manzana,
          numero,
          clave: f.id,
          tipo: bloqueTipo.trim() || 'Habitacional',
          superficie: bloqueSuperficie.trim(),
          precioM2: precioM2Final,
          ...(linderosBloque ? { linderos: linderosBloque } : {}),
          mapaPathId: f.id,
        }
      })
      const res = await crearLotesBloquePlanoAccion({ desarrolloId, lotes: loteItems })
      if (!res.ok || !res.creados) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudieron crear los lotes en bloque.' })
        return
      }
      const nuevos: LoteEnEditor[] = res.creados.map((l) => ({
        id: l.id,
        clave: l.clave,
        manzana: l.manzana,
        numero: l.numero,
        tipo: l.tipo,
        superficieM2: l.superficieM2,
        precioM2Centavos: l.precioM2Centavos,
        precioCentavos: l.precioCentavos,
        estado: l.estado,
        mapaPathId: l.mapaPathId,
        linderos: l.linderos ?? null,
      }))
      setLotes((prev) => [...prev, ...nuevos])
      setAviso({ tipo: 'ok', texto: res.mensaje ?? `Se crearon ${nuevos.length} lotes ligados al plano.` })
      router.refresh()
    } finally {
      setCreandoBloque(false)
    }
  }

  const figurasFiltradasLista = useMemo(() => {
    const q = filtroFigura.trim().toLowerCase()
    if (!q) return figurasLote
    return figurasLote.filter((f) => {
      const l = porFigura.get(f.id)
      return f.id.toLowerCase().includes(q) || (l?.clave.toLowerCase().includes(q) ?? false)
    })
  }, [figurasLote, filtroFigura, porFigura])

  const tamanoManija = Math.max(4, Math.min(14, vista.w * 0.0075))
  const tamanoCota = Math.max(7, Math.min(13, vista.w * 0.009))

  const gruposHerramientas: { titulo: string; items: { id: Herramienta; label: string }[] }[] = [
    {
      titulo: 'Edición',
      items: [
        { id: 'seleccionar', label: 'Seleccionar' },
        { id: 'mano', label: 'Mover vista' },
      ],
    },
    {
      titulo: 'Formas de lotes',
      items: [
        { id: 'cuadricula', label: 'Manzana' },
        { id: 'rectangulo', label: 'Rectángulo' },
        { id: 'chaflan', label: 'Esquina chaflán' },
        { id: 'trapecio', label: 'Trapecio' },
        { id: 'lote_l', label: 'Lote en L' },
        { id: 'poligono', label: 'Polígono libre' },
      ],
    },
    {
      titulo: 'Urbanización',
      items: [
        { id: 'vialidad', label: 'Calle / Av.' },
        { id: 'zona_verde', label: 'Área verde' },
        { id: 'amenidad', label: 'Amenidad' },
        { id: 'rotonda', label: 'Rotonda' },
        { id: 'texto', label: 'Etiqueta' },
      ],
    },
  ]

  const formularioLoteCampos = (
    <div className="grid gap-3">
      <div className="grid grid-cols-3 gap-2">
        <Campo etiqueta="Manzana" htmlFor="ed_lote_mz">
          <Entrada id="ed_lote_mz" value={loteManzana} onChange={(e) => setLoteManzana(e.target.value)} required />
        </Campo>
        <Campo etiqueta="Número" htmlFor="ed_lote_num">
          <Entrada id="ed_lote_num" value={loteNumero} onChange={(e) => setLoteNumero(e.target.value)} required />
        </Campo>
        <Campo etiqueta="Nombre / Clave" htmlFor="ed_lote_clave">
          <Entrada
            id="ed_lote_clave"
            value={loteClaveCustom}
            onChange={(e) => setLoteClaveCustom(e.target.value)}
            placeholder={`${loteManzana}-${loteNumero}`}
            maxLength={60}
          />
        </Campo>
      </div>

      <Campo etiqueta="Uso / Tipo de terreno" htmlFor="ed_lote_tipo">
        <Entrada id="ed_lote_tipo" list="tipos-lote-sugeridos" value={loteTipo} onChange={(e) => setLoteTipo(e.target.value)} />
        <datalist id="tipos-lote-sugeridos">
          <option value="Habitacional" />
          <option value="Residencial" />
          <option value="Esquina" />
          <option value="Comercial" />
          <option value="Campestre" />
          <option value="Frente a parque" />
        </datalist>
      </Campo>

      {/* Bloque de Medidas y Superficie */}
      <div className="grid gap-2 rounded-xl border border-borde bg-fondo/60 p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-texto uppercase">Medidas y superficie</span>
          {areaEstimadaM2 ? <span className="cifra text-[10px] text-tenue">Trazo actual ≈ {areaEstimadaM2} m²</span> : null}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Campo etiqueta="Frente (m)" htmlFor="ed_lote_fr">
            <Entrada id="ed_lote_fr" inputMode="decimal" value={loteFrente} onChange={(e) => setLoteFrente(e.target.value)} placeholder="8" />
          </Campo>
          <Campo etiqueta="Fondo (m)" htmlFor="ed_lote_fo">
            <Entrada id="ed_lote_fo" inputMode="decimal" value={loteFondo} onChange={(e) => setLoteFondo(e.target.value)} placeholder="20" />
          </Campo>
          <Campo etiqueta="Área (m²)" htmlFor="ed_lote_sup">
            <Entrada id="ed_lote_sup" inputMode="decimal" value={loteSuperficie} onChange={(e) => setLoteSuperficie(e.target.value)} required />
          </Campo>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={aplicarFrenteYFondo}
            className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-1 text-[11px] font-semibold text-texto hover:border-marca"
          >
            Calcular m² (Frente × Fondo)
          </button>
          {puedeEditarMapa ? (
            <button
              type="button"
              onClick={ajustarTamanoFiguraAMedidas}
              className="cursor-pointer rounded-control border border-marca/40 bg-marca/10 px-2 py-1 text-[11px] font-semibold text-marca-fuerte hover:bg-marca hover:text-sobre-marca"
            >
              Ajustar figura a estas medidas
            </button>
          ) : null}
        </div>

        <details className="rounded-lg border border-borde/70 bg-superficie px-2.5 py-1.5 text-xs">
          <summary className="cursor-pointer font-semibold text-tenue hover:text-texto">
            Medidas por lado y colindancias (Norte, Sur, Oriente, Poniente)
          </summary>
          <div className="mt-2 grid gap-2">
            {(
              [
                ['Norte', linderoNorteM, setLinderoNorteM, linderoNorteC, setLinderoNorteC],
                ['Sur', linderoSurM, setLinderoSurM, linderoSurC, setLinderoSurC],
                ['Oriente', linderoOrienteM, setLinderoOrienteM, linderoOrienteC, setLinderoOrienteC],
                ['Poniente', linderoPonienteM, setLinderoPonienteM, linderoPonienteC, setLinderoPonienteC],
              ] as const
            ).map(([label, mVal, setM, cVal, setC]) => (
              <div key={label} className="grid grid-cols-[74px_minmax(0,1fr)] gap-1.5">
                <Entrada
                  aria-label={`${label} en metros`}
                  inputMode="decimal"
                  value={mVal}
                  onChange={(e) => setM(e.target.value)}
                  placeholder={`${label} m`}
                />
                <Entrada
                  aria-label={`Colindancia ${label}`}
                  value={cVal}
                  onChange={(e) => setC(e.target.value)}
                  placeholder={`Colinda ${label} (ej. Calle o Lote)`}
                />
              </div>
            ))}
          </div>
        </details>
      </div>

      {/* Bloque de Precio */}
      <div className="grid gap-2 rounded-xl border border-acento/40 bg-marca/5 p-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-texto">Precio del lote</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setModoPrecio('m2')}
              className={cn(
                'cursor-pointer rounded-xs border px-2 py-0.5 text-[11px] font-semibold',
                modoPrecio === 'm2' ? 'border-marca bg-marca text-sobre-marca' : 'border-borde bg-superficie text-texto',
              )}
            >
              Por m²
            </button>
            <button
              type="button"
              onClick={() => setModoPrecio('total')}
              className={cn(
                'cursor-pointer rounded-xs border px-2 py-0.5 text-[11px] font-semibold',
                modoPrecio === 'total' ? 'border-marca bg-marca text-sobre-marca' : 'border-borde bg-superficie text-texto',
              )}
            >
              Total directo
            </button>
          </div>
        </div>

        {modoPrecio === 'm2' ? (
          <Campo etiqueta="Precio por m² (pesos MXN)" htmlFor="ed_lote_pm2">
            <Entrada id="ed_lote_pm2" inputMode="decimal" value={lotePrecioM2} onChange={(e) => setLotePrecioM2(e.target.value)} />
          </Campo>
        ) : (
          <Campo etiqueta="Precio total del lote (pesos MXN)" htmlFor="ed_lote_ptot">
            <Entrada id="ed_lote_ptot" inputMode="decimal" value={lotePrecioTotal} onChange={(e) => setLotePrecioTotal(e.target.value)} />
          </Campo>
        )}

        <div className="flex items-center justify-between border-t border-borde/60 pt-1.5 text-xs">
          <span className="text-tenue">Valor calculado:</span>
          <strong className="cifra text-sm font-bold text-marca-fuerte">
            {calcularTotalVista(loteSuperficie, modoPrecio, lotePrecioM2, lotePrecioTotal)}
          </strong>
        </div>
      </div>
    </div>
  )

  return (
    <div className="grid gap-4">
      <input
        ref={inputArchivoRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf,.pdf,.svg,image/svg+xml"
        onChange={manejarCambioInputArchivo}
        className="sr-only"
        aria-label="Subir plano en imagen, PDF o SVG"
      />

      {aviso ? <Alerta tono={aviso.tipo === 'ok' ? 'exito' : 'error'}>{aviso.texto}</Alerta> : null}

      {lotesSinFiguraAviso.length > 0 && puedeEditarMapa ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aviso/50 bg-aviso-fondo px-4 py-2.5 text-xs text-aviso">
          <span>
            Hay {lotesSinFiguraAviso.length} lote(s) ligados a figuras eliminadas ({lotesSinFiguraAviso.slice(0, 8).join(', ')}). Desvincúlalos para editar esos lotes sin bloqueos.
          </span>
          <button
            type="button"
            disabled={guardandoPlano}
            onClick={() => void guardarPlanoEnServidor(undefined, { desvincularLotesSinFigura: true })}
            className="cursor-pointer rounded-lg border border-aviso/60 bg-superficie px-3 py-1 font-semibold text-texto hover:bg-fondo disabled:opacity-50"
          >
            Desvincular lotes sin figura
          </button>
        </div>
      ) : null}

      {/* Alerta inteligente anti-encime */}
      {mapa && figurasEncimadas.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-peligro/50 bg-peligro-fondo/70 px-4 py-2.5 text-xs text-peligro">
          <div className="flex items-center gap-2 font-semibold">
            <span className="inline-flex size-5 items-center justify-center rounded-full bg-peligro text-[11px] font-bold text-white">!</span>
            <span>
              Detectamos {figurasEncimadas.size} figura(s) de lote encimadas ({[...figurasEncimadas].slice(0, 6).join(', ')}).
            </span>
          </div>
          {puedeEditarMapa ? (
            <button
              type="button"
              onClick={separarFigurasEncimadas}
              className="cursor-pointer rounded-control bg-peligro px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:opacity-90"
            >
              Separar encimados automáticamente
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Estado inicial: aún no hay plano cargado */}
      {!mapa ? (
        <div className="grid gap-5 rounded-2xl border-2 border-dashed border-marca/45 bg-fondo/60 p-8 text-center">
          <div className="mx-auto max-w-xl space-y-2">
            <p className="text-xs font-bold tracking-widest text-marca uppercase">Estudio visual de planos</p>
            <h2 className="text-xl font-semibold text-texto">Crea o sube el plano de {desarrolloNombre}</h2>
            <p className="text-sm text-tenue">
              Empieza desde un <strong>lienzo limpio con rejilla magnética</strong> (sin nada encimado) o sube un plano de referencia en{' '}
              <strong>imagen (JPG/PNG/WebP), PDF de AutoCAD o SVG</strong> para calcar tus manzanas, lotes en esquina, calles y áreas verdes.
            </p>
          </div>
          {puedeEditarMapa ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Boton type="button" disabled={cargandoArchivo} onClick={iniciarLienzoEnBlanco}>
                Crear plano limpio desde cero
              </Boton>
              <Boton type="button" variante="secundario" cargando={cargandoArchivo} onClick={() => inputArchivoRef.current?.click()}>
                {cargandoArchivo ? 'Procesando plano…' : 'Subir plano de calca (Imagen, PDF o SVG)'}
              </Boton>
            </div>
          ) : (
            <p className="text-xs text-tenue">Tu rol es de solo consulta para planos.</p>
          )}
        </div>
      ) : (
        <>
          {/* Barra superior organizada por grupos: Edición · Formas de lotes · Urbanización · Acciones */}
          <div className="grid gap-3 rounded-2xl border border-borde bg-superficie p-3.5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3" role="toolbar" aria-label="Herramientas de edición de plano">
                {gruposHerramientas.map((grupo) => (
                  <div key={grupo.titulo} className="flex flex-wrap items-center gap-1 rounded-xl border border-borde/80 bg-fondo/60 p-1">
                    <span className="px-2 text-[10px] font-bold tracking-wider text-tenue uppercase">{grupo.titulo}</span>
                    {grupo.items.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        disabled={!puedeEditarMapa && h.id !== 'seleccionar' && h.id !== 'mano'}
                        onClick={() => {
                          setHerramienta(h.id)
                          setPoligonoActivo([])
                          setCuadriculaPendiente(null)
                        }}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-40',
                          herramienta === h.id
                            ? 'border-oscuro bg-oscuro text-acento shadow-xs'
                            : 'border-transparent bg-superficie text-texto hover:border-borde hover:bg-fondo',
                        )}
                      >
                        <IconoHerramienta id={h.id} />
                        <span>{h.label}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => hacerZoom(0.8)}
                  aria-label="Acercar plano"
                  className="cursor-pointer rounded-control border border-borde bg-fondo px-2.5 py-1.5 text-xs font-bold hover:border-oscuro"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => hacerZoom(1.25)}
                  aria-label="Alejar plano"
                  className="cursor-pointer rounded-control border border-borde bg-fondo px-2.5 py-1.5 text-xs font-bold hover:border-oscuro"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => ajustarVista()}
                  className="cursor-pointer rounded-control border border-borde bg-fondo px-2.5 py-1.5 text-xs font-medium hover:border-oscuro"
                >
                  Ajustar
                </button>

                {puedeEditarMapa ? (
                  <>
                    <button
                      type="button"
                      disabled={historial.length === 0}
                      onClick={deshacer}
                      className="cursor-pointer rounded-control border border-borde bg-fondo px-2.5 py-1.5 text-xs font-medium hover:border-oscuro disabled:opacity-40"
                    >
                      Deshacer
                    </button>
                    <button
                      type="button"
                      disabled={futuro.length === 0}
                      onClick={rehacer}
                      className="cursor-pointer rounded-control border border-borde bg-fondo px-2.5 py-1.5 text-xs font-medium hover:border-oscuro disabled:opacity-40"
                    >
                      Rehacer
                    </button>
                    <button
                      type="button"
                      disabled={cargandoArchivo}
                      onClick={() => inputArchivoRef.current?.click()}
                      className="cursor-pointer rounded-control border border-borde bg-fondo px-2.5 py-1.5 text-xs font-medium text-texto hover:border-marca hover:text-marca"
                    >
                      {cargandoArchivo ? 'Subiendo…' : mapa.fondo ? 'Cambiar calca' : 'Subir calca PDF/IMG'}
                    </button>
                    <Boton type="button" tamano="chico" cargando={guardandoPlano} onClick={() => void guardarPlanoEnServidor()}>
                      {cambiosSinGuardar ? 'Guardar plano*' : 'Guardar plano'}
                    </Boton>
                  </>
                ) : null}
              </div>
            </div>

            {/* Barra de precisión: Imán, Rejilla, Cotas, Escala y Calca limpia */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde/70 pt-2.5 text-xs text-tenue">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={snapActivo}
                  onClick={() => setSnapActivo((v) => !v)}
                  className={cn(
                    'cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                    snapActivo ? 'border-exito/50 bg-exito-fondo text-exito' : 'border-borde bg-fondo text-tenue',
                  )}
                >
                  Imán anti-encime: {snapActivo ? 'Activo' : 'Libre'}
                </button>
                <button
                  type="button"
                  aria-pressed={mostrarRejilla}
                  onClick={() => setMostrarRejilla((v) => !v)}
                  className={cn(
                    'cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                    mostrarRejilla ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-fondo text-tenue',
                  )}
                >
                  Rejilla: {mostrarRejilla ? 'Sí' : 'No'}
                </button>
                <button
                  type="button"
                  aria-pressed={mostrarCotas}
                  onClick={() => setMostrarCotas((v) => !v)}
                  className={cn(
                    'cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                    mostrarCotas ? 'border-marca bg-marca/15 text-marca-fuerte' : 'border-borde bg-fondo text-tenue',
                  )}
                >
                  Medidas en plano: {mostrarCotas ? 'Visibles' : 'Ocultas'}
                </button>
                <label className="inline-flex items-center gap-1.5 text-[11px]">
                  <span>Escala:</span>
                  <select
                    aria-label="Escala del plano en píxeles por metro"
                    value={pxPorMetro}
                    onChange={(e) => setPxPorMetro(Number(e.target.value))}
                    className="rounded-xs border border-borde bg-superficie px-1.5 py-0.5 text-[11px] font-semibold text-texto"
                  >
                    <option value={5}>5 px = 1 m (grande)</option>
                    <option value={10}>10 px = 1 m (estándar)</option>
                    <option value={15}>15 px = 1 m (detalle)</option>
                    <option value={20}>20 px = 1 m (amplio)</option>
                  </select>
                </label>
                {snapActivo ? (
                  <label className="inline-flex items-center gap-1 text-[11px]">
                    <span>Paso:</span>
                    <select
                      aria-label="Paso de rejilla magnética"
                      value={pasoRejilla}
                      onChange={(e) => setPasoRejilla(Number(e.target.value))}
                      className="rounded-xs border border-borde bg-superficie px-1.5 py-0.5 text-[11px] font-semibold text-texto"
                    >
                      <option value={5}>5 px</option>
                      <option value={10}>10 px</option>
                      <option value={20}>20 px</option>
                    </select>
                  </label>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {mapa.fondo && puedeEditarMapa ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-medium">Calca fondo:</span>
                    {[0, 0.25, 0.55, 1].map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() =>
                          aplicarCambioMapa((m) => {
                            if (m.fondo) m.fondo.opacidad = op
                            return m
                          })
                        }
                        className={cn(
                          'cursor-pointer rounded-xs border px-1.5 py-0.5 text-[11px] font-semibold',
                          (mapa.fondo?.opacidad ?? 1) === op ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-superficie text-texto',
                        )}
                      >
                        {op === 0 ? 'Oculta' : `${Math.round(op * 100)}%`}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        aplicarCambioMapa((m) => {
                          delete m.fondo
                          return m
                        })
                        setAviso({ tipo: 'ok', texto: 'Imagen de calca retirada. Ahora tu plano es 100 % vectorial y limpio.' })
                      }}
                      className="cursor-pointer rounded-xs border border-peligro/40 bg-peligro-fondo px-2 py-0.5 text-[11px] font-semibold text-peligro hover:bg-peligro hover:text-white"
                    >
                      Quitar fondo
                    </button>
                  </div>
                ) : null}

                {puedeEditarMapa ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={conservarFigurasAlSubir}
                      onChange={(e) => setConservarFigurasAlSubir(e.target.checked)}
                      className="size-3.5 accent-marca"
                    />
                    <span>Conservar lotes al cambiar calca</span>
                  </label>
                ) : null}

                {pdfPendiente ? (
                  <div className="flex items-center gap-1.5">
                    <span>Página PDF:</span>
                    <select
                      aria-label="Seleccionar página del PDF"
                      value={pdfPendiente.pagina}
                      onChange={(e) => void procesarArchivoPlano(pdfPendiente.archivo, Number(e.target.value))}
                      className="rounded-xs border border-borde bg-superficie px-1.5 py-0.5 text-xs text-texto"
                    >
                      {Array.from({ length: pdfPendiente.totalPaginas }, (_, idx) => idx + 1).map((p) => (
                        <option key={p} value={p}>
                          {p} de {pdfPendiente.totalPaginas}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Ayuda breve de una línea para la herramienta activa */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fondo/70 px-3 py-1.5 text-xs text-tenue">
              <span>
                {herramienta === 'seleccionar'
                  ? 'Haz clic en una figura para editar nombre, medidas y precio; arrastra esquinas blancas, pulsa «+» en un lado para agregar esquina o doble clic en una esquina para quitarla.'
                  : herramienta === 'cuadricula'
                    ? 'Manzana en cuadrícula: arrastra un rectángulo para crear todos los lotes de la manzana alineados y separados.'
                    : herramienta === 'poligono'
                      ? `Polígono libre: haz clic en cada esquina (${poligonoActivo.length} punto/s) y cierra en el punto verde o con Enter.`
                      : herramienta === 'texto'
                        ? 'Etiqueta: haz clic en el plano para escribir el nombre de una calle, manzana o amenidad.'
                        : herramienta === 'mano'
                          ? 'Arrastra para recorrer el plano y usa la rueda del ratón para acercar o alejar.'
                          : 'Arrastra sobre el plano para trazar esta forma con imán automático (las dimensiones en metros aparecen en vivo).'}
              </span>
              {herramienta === 'poligono' && poligonoActivo.length > 0 ? (
                <div className="flex items-center gap-1.5">
                  {poligonoActivo.length >= 3 ? (
                    <button
                      type="button"
                      onClick={cerrarPoligonoActivo}
                      className="cursor-pointer rounded-control bg-marca px-2.5 py-0.5 font-semibold text-sobre-marca"
                    >
                      Cerrar lote (Enter)
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setPoligonoActivo([])}
                    className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-0.5 font-medium text-texto"
                  >
                    Cancelar
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {/* Mini panel de confirmación cuando trazó una manzana en cuadrícula */}
          {cuadriculaPendiente ? (
            <div className="grid gap-3 rounded-2xl border-2 border-marca bg-superficie p-4 shadow-sm sm:grid-cols-6 sm:items-end">
              <Campo etiqueta="Manzana" htmlFor="grid_manzana">
                <Entrada id="grid_manzana" value={gridManzana} onChange={(e) => setGridManzana(e.target.value.toUpperCase())} maxLength={15} />
              </Campo>
              <Campo etiqueta="Filas" htmlFor="grid_filas">
                <Entrada
                  id="grid_filas"
                  type="number"
                  min={1}
                  max={40}
                  value={gridFilas}
                  onChange={(e) => setGridFilas(Math.max(1, Number(e.target.value) || 1))}
                />
              </Campo>
              <Campo etiqueta="Columnas" htmlFor="grid_cols">
                <Entrada
                  id="grid_cols"
                  type="number"
                  min={1}
                  max={60}
                  value={gridColumnas}
                  onChange={(e) => setGridColumnas(Math.max(1, Number(e.target.value) || 1))}
                />
              </Campo>
              <Campo etiqueta="Lote inicial" htmlFor="grid_inicio">
                <Entrada
                  id="grid_inicio"
                  type="number"
                  min={1}
                  value={gridNumInicial}
                  onChange={(e) => setGridNumInicial(Math.max(1, Number(e.target.value) || 1))}
                />
              </Campo>
              <Campo etiqueta="Separación (px)" htmlFor="grid_sep">
                <Entrada
                  id="grid_sep"
                  type="number"
                  min={0}
                  max={40}
                  value={gridSeparacion}
                  onChange={(e) => setGridSeparacion(Math.max(0, Number(e.target.value) || 0))}
                />
              </Campo>
              <div className="grid gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-texto">
                  <input
                    type="checkbox"
                    checked={gridChaflan}
                    onChange={(e) => setGridChaflan(e.target.checked)}
                    className="size-3.5 accent-marca"
                  />
                  <span>Chaflán en esquinas</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <Boton type="button" tamano="chico" onClick={confirmarCuadriculaManzana}>
                    Generar {gridFilas * gridColumnas}
                  </Boton>
                  <Boton type="button" tamano="chico" variante="secundario" onClick={() => setCuadriculaPendiente(null)}>
                    Cancelar
                  </Boton>
                </div>
              </div>
            </div>
          ) : null}

          {/* Área principal: Lienzo interactivo + Inspector completo */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
            <div className="relative overflow-hidden rounded-2xl border border-borde bg-white shadow-xs">
              <svg
                ref={svgRef}
                viewBox={`${vista.x.toFixed(2)} ${vista.y.toFixed(2)} ${vista.w.toFixed(2)} ${vista.h.toFixed(2)}`}
                preserveAspectRatio="xMidYMid meet"
                role="application"
                aria-label={`Editor visual del plano de ${desarrolloNombre}`}
                onPointerDown={onSvgPointerDown}
                onPointerMove={onSvgPointerMove}
                onPointerUp={onSvgPointerUp}
                onDoubleClick={() => {
                  if (herramienta === 'poligono' && poligonoActivo.length >= 3) cerrarPoligonoActivo()
                }}
                onWheel={(e) => {
                  e.preventDefault()
                  hacerZoom(e.deltaY > 0 ? 1.15 : 0.87, clienteASvg(e.clientX, e.clientY))
                }}
                className={cn(
                  'h-[560px] w-full select-none sm:h-[660px]',
                  herramienta === 'mano'
                    ? 'cursor-grab active:cursor-grabbing'
                    : herramienta === 'seleccionar'
                      ? 'cursor-default'
                      : 'cursor-crosshair',
                )}
              >
                <defs>
                  <pattern id="ruiz-rejilla-editor" width={pasoRejilla * 2} height={pasoRejilla * 2} patternUnits="userSpaceOnUse">
                    <path
                      d={`M ${pasoRejilla * 2} 0 L 0 0 0 ${pasoRejilla * 2}`}
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth="0.6"
                      opacity="0.55"
                    />
                  </pattern>
                </defs>

                {/* Capa 0: Lienzo limpio + imagen de calca opcional */}
                <rect
                  x={vbBase.x}
                  y={vbBase.y}
                  width={vbBase.w}
                  height={vbBase.h}
                  fill="#ffffff"
                  stroke="#cbd5e1"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                />
                {mapa.fondo && (mapa.fondo.opacidad ?? 1) > 0 ? (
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

                {/* Capa 1: Rejilla arquitectónica */}
                {mostrarRejilla ? (
                  <rect
                    x={vbBase.x}
                    y={vbBase.y}
                    width={vbBase.w}
                    height={vbBase.h}
                    fill="url(#ruiz-rejilla-editor)"
                    pointerEvents="none"
                  />
                ) : null}

                {/* Capa 2: Elementos de urbanización (calles, áreas verdes, casa club, rotondas) — siempre detrás de los lotes */}
                {figurasDecorativas.map((f) => {
                  const sel = figuraSel === f.id
                  const deco = estiloDecorativoEditor(f.id)
                  return (
                    <path
                      key={f.id}
                      id={f.id}
                      d={f.d}
                      transform={f.transform}
                      fill={deco.fill}
                      fillOpacity={sel ? 0.92 : deco.opacidad}
                      stroke={sel ? '#0f172a' : deco.stroke}
                      strokeWidth={sel ? 2.4 : 1.1}
                      vectorEffect="non-scaling-stroke"
                      className={herramienta === 'seleccionar' ? 'cursor-move' : undefined}
                      onPointerDown={(e) => {
                        if (herramienta !== 'seleccionar' || e.button !== 0) return
                        e.stopPropagation()
                        setFiguraSel(f.id)
                        setTextoSel(null)
                        if (!puedeEditarMapa) return
                        const pts = pathAPuntos(f.d)
                        if (pts) {
                          setHistorial((h) => [...h.slice(-29), clonarMapa(mapa)])
                          setFuturo([])
                          arrastreRef.current = {
                            tipo: 'mover_figura',
                            inicioClienteX: e.clientX,
                            inicioClienteY: e.clientY,
                            inicioSvg: clienteASvg(e.clientX, e.clientY),
                            vistaInicial: vista,
                            figuraId: f.id,
                            puntosOriginales: pts,
                          }
                        }
                      }}
                    />
                  )
                })}

                {/* Capa 3: Lotes vendibles (siempre al frente, con etiqueta auto-escalada que nunca se sale del polígono) */}
                {figurasLote.map((f) => {
                  const lote = porFigura.get(f.id)
                  const sel = figuraSel === f.id
                  const encimada = figurasEncimadas.has(f.id)
                  const color = lote ? COLOR_ESTADO[lote.estado] : { fill: '#3b82f6', stroke: '#1d4ed8', etiqueta: 'Sin lote' }
                  const caja = cajaDePath(f.d)
                  const textoLote = lote ? lote.clave : f.id
                  const tamTextoAuto = caja
                    ? Math.max(6.5, Math.min(18, Math.min(caja.ancho / Math.max(2.6, textoLote.length * 0.72), caja.alto * 0.34)))
                    : 11
                  const mostrarSublinea = Boolean(lote && caja && caja.ancho >= 46 && caja.alto >= 36)

                  return (
                    <g key={f.id}>
                      <path
                        id={f.id}
                        d={f.d}
                        transform={f.transform}
                        fill={encimada ? '#ef4444' : color.fill}
                        fillOpacity={sel ? 0.72 : encimada ? 0.45 : mapa.fondo && (mapa.fondo.opacidad ?? 1) > 0 ? 0.45 : 0.68}
                        stroke={encimada ? '#b91c1c' : sel ? '#0f172a' : color.stroke}
                        strokeWidth={sel ? 2.6 : encimada ? 2.2 : 1.35}
                        strokeDasharray={encimada ? '6 3' : lote ? undefined : '5 3'}
                        vectorEffect="non-scaling-stroke"
                        className={herramienta === 'seleccionar' ? 'cursor-move' : undefined}
                        onPointerDown={(e) => {
                          if (herramienta !== 'seleccionar' || e.button !== 0) return
                          e.stopPropagation()
                          setFiguraSel(f.id)
                          setTextoSel(null)
                          if (!puedeEditarMapa) return
                          const pts = pathAPuntos(f.d)
                          if (pts) {
                            setHistorial((h) => [...h.slice(-29), clonarMapa(mapa)])
                            setFuturo([])
                            arrastreRef.current = {
                              tipo: 'mover_figura',
                              inicioClienteX: e.clientX,
                              inicioClienteY: e.clientY,
                              inicioSvg: clienteASvg(e.clientX, e.clientY),
                              vistaInicial: vista,
                              figuraId: f.id,
                              puntosOriginales: pts,
                            }
                          }
                        }}
                      />
                      {caja ? (
                        <g pointerEvents="none">
                          <text
                            x={caja.cx}
                            y={mostrarSublinea ? caja.cy - tamTextoAuto * 0.35 : caja.cy}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={tamTextoAuto}
                            fontWeight="800"
                            fill="#0f172a"
                            stroke="#ffffff"
                            strokeWidth={tamTextoAuto * 0.24}
                            paintOrder="stroke"
                          >
                            {textoLote}
                          </text>
                          {mostrarSublinea && lote ? (
                            <text
                              x={caja.cx}
                              y={caja.cy + tamTextoAuto * 0.72}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={Math.max(5.5, tamTextoAuto * 0.62)}
                              fontWeight="600"
                              fill="#1e293b"
                              stroke="#ffffff"
                              strokeWidth={tamTextoAuto * 0.16}
                              paintOrder="stroke"
                            >
                              {lote.superficieM2} m²
                            </text>
                          ) : null}
                        </g>
                      ) : null}
                    </g>
                  )
                })}

                {/* Capa 4: Cotas / Medidas flotando limpiamente por fuera de cada lado (sin encimarse con las manijas) */}
                {mostrarCotas && figuraActual && ladosActuales.length > 0
                  ? (() => {
                      const cajaSel = verticesActuales ? cajaEnvolvente(verticesActuales) : null
                      const lind = loteDeFiguraActual?.linderos
                      return (
                        <g pointerEvents="none">
                          {ladosActuales.map((lado) => {
                            if (lado.longitudPx < 14) return null
                            // Vector normal hacia afuera respecto al centro de la figura
                            const dxL = lado.b.x - lado.a.x
                            const dyL = lado.b.y - lado.a.y
                            const len = Math.max(1, lado.longitudPx)
                            let nx = -dyL / len
                            let ny = dxL / len
                            if (cajaSel) {
                              const vx = lado.medio.x - cajaSel.cx
                              const vy = lado.medio.y - cajaSel.cy
                              if (nx * vx + ny * vy < 0) {
                                nx = -nx
                                ny = -ny
                              }
                            }
                            // Si el lote tiene medidas reales guardadas, mostrar el lado correspondiente (N/S/O/P)
                            let etiquetaM = formatearMetros(lado.longitudPx, pxPorMetro)
                            if (lind) {
                              const esHorizontal = Math.abs(dxL) >= Math.abs(dyL)
                              const realM = esHorizontal
                                ? ny < 0
                                  ? lind.norte?.metros
                                  : lind.sur?.metros
                                : nx > 0
                                  ? lind.oriente?.metros
                                  : lind.poniente?.metros
                              if (realM?.trim()) etiquetaM = `${realM.trim()}m`
                            }
                            const sepCota = tamanoManija * 1.85 + tamanoCota * 0.9
                            const cxCota = lado.medio.x + nx * sepCota
                            const cyCota = lado.medio.y + ny * sepCota
                            const anchoPill = Math.max(tamanoCota * 3.4, etiquetaM.length * tamanoCota * 0.56 + tamanoCota * 0.9)
                            return (
                              <g key={`cota-${lado.idx}`}>
                                <rect
                                  x={cxCota - anchoPill / 2}
                                  y={cyCota - tamanoCota * 0.72}
                                  width={anchoPill}
                                  height={tamanoCota * 1.44}
                                  rx={3}
                                  fill="#0f172a"
                                  fillOpacity="0.92"
                                />
                                <text
                                  x={cxCota}
                                  y={cyCota}
                                  textAnchor="middle"
                                  dominantBaseline="central"
                                  fontSize={tamanoCota * 0.82}
                                  fontWeight="700"
                                  fill="#fcb640"
                                >
                                  {etiquetaM}
                                </text>
                              </g>
                            )
                          })}
                        </g>
                      )
                    })()
                  : null}

                {/* Capa 5: Etiquetas de texto (calles, áreas verdes, casa club — omite números redundantes dentro de lotes ya etiquetados) */}
                {mapa.textos.map((t, idx) => {
                  // Si la etiqueta viene de un SVG importado y es un número corto dentro de un lote ya etiquetado por el editor, no duplicarla encima
                  const esNumeroCorto = /^[A-Za-z]?-?\d{1,4}$/.test(t.texto.trim())
                  if (esNumeroCorto && textoSel !== idx) {
                    const dentroDeLote = figurasLote.some((f) => {
                      const c = cajaDePath(f.d)
                      return Boolean(c && t.x >= c.minX && t.x <= c.maxX && t.y >= c.minY && t.y <= c.maxY)
                    })
                    if (dentroDeLote) return null
                  }
                  const sel = textoSel === idx
                  return (
                    <text
                      key={`${idx}-${t.x}-${t.y}`}
                      x={t.x}
                      y={t.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      transform={t.transform}
                      fontSize={t.tamano}
                      fontWeight="700"
                      fill={sel ? '#b45309' : '#334155'}
                      stroke="#ffffff"
                      strokeWidth={Math.max(2, t.tamano * 0.22)}
                      paintOrder="stroke"
                      className={herramienta === 'seleccionar' ? 'cursor-move' : 'pointer-events-none'}
                      onPointerDown={(e) => {
                        if (herramienta !== 'seleccionar' || e.button !== 0) return
                        e.stopPropagation()
                        setTextoSel(idx)
                        setFiguraSel(null)
                        if (!puedeEditarMapa) return
                        setHistorial((h) => [...h.slice(-29), clonarMapa(mapa)])
                        setFuturo([])
                        arrastreRef.current = {
                          tipo: 'mover_texto',
                          inicioClienteX: e.clientX,
                          inicioClienteY: e.clientY,
                          inicioSvg: clienteASvg(e.clientX, e.clientY),
                          vistaInicial: vista,
                          textoIdx: idx,
                          textoOriginal: { x: t.x, y: t.y },
                        }
                      }}
                    >
                      {t.texto}
                    </text>
                  )
                })}

                {/* Guías inteligentes del imán magnético */}
                {guiasSnap.x !== undefined ? (
                  <line
                    x1={guiasSnap.x}
                    y1={vista.y}
                    x2={guiasSnap.x}
                    y2={vista.y + vista.h}
                    stroke="#0ea5e9"
                    strokeWidth={1.1}
                    strokeDasharray="4 4"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ) : null}
                {guiasSnap.y !== undefined ? (
                  <line
                    x1={vista.x}
                    y1={guiasSnap.y}
                    x2={vista.x + vista.w}
                    y2={guiasSnap.y}
                    stroke="#0ea5e9"
                    strokeWidth={1.1}
                    strokeDasharray="4 4"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ) : null}

                {/* Manijas de edición: puntos medios (+) para añadir vértice y esquinas arrastrables (doble clic para quitar) */}
                {herramienta === 'seleccionar' && puedeEditarMapa && figuraActual && verticesActuales ? (
                  <g>
                    {ladosActuales.map((lado) =>
                      lado.longitudPx >= 26 ? (
                        <g
                          key={`mid-${figuraActual.id}-${lado.idx}`}
                          className="cursor-pointer"
                          onPointerDown={(e) => {
                            if (e.button !== 0) return
                            e.stopPropagation()
                            transformarFiguraSeleccionada((pts) => insertarVerticeEnArista(pts, lado.idx))
                          }}
                        >
                          <circle
                            cx={lado.medio.x}
                            cy={lado.medio.y}
                            r={tamanoManija * 0.72}
                            fill="#fcb640"
                            stroke="#0f172a"
                            strokeWidth={1.4}
                            vectorEffect="non-scaling-stroke"
                          />
                        </g>
                      ) : null,
                    )}
                    {verticesActuales.map((v, idx) => (
                      <circle
                        key={`${figuraActual.id}-v-${idx}`}
                        cx={v.x}
                        cy={v.y}
                        r={tamanoManija}
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                        className="cursor-pointer"
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                          if (verticesActuales.length > 3) {
                            transformarFiguraSeleccionada((pts) => eliminarVertice(pts, idx))
                          }
                        }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return
                          e.stopPropagation()
                          setHistorial((h) => [...h.slice(-29), clonarMapa(mapa)])
                          setFuturo([])
                          arrastreRef.current = {
                            tipo: 'vertice',
                            inicioClienteX: e.clientX,
                            inicioClienteY: e.clientY,
                            inicioSvg: clienteASvg(e.clientX, e.clientY),
                            vistaInicial: vista,
                            figuraId: figuraActual.id,
                            verticeIdx: idx,
                            puntosOriginales: verticesActuales,
                          }
                        }}
                      />
                    ))}
                  </g>
                ) : null}

                {/* Vista previa mientras traza polígono libre */}
                {herramienta === 'poligono' && poligonoActivo.length > 0 ? (
                  <g pointerEvents="none">
                    <polyline
                      points={[...poligonoActivo, ...(cursorSvg ? [cursorSvg] : [])].map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="rgba(59, 130, 246, 0.2)"
                      stroke="#1d4ed8"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                    />
                    {poligonoActivo.map((p, idx) => (
                      <circle
                        key={idx}
                        cx={p.x}
                        cy={p.y}
                        r={idx === 0 ? tamanoManija * 1.25 : tamanoManija * 0.85}
                        fill={idx === 0 ? '#10b981' : '#ffffff'}
                        stroke="#1d4ed8"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </g>
                ) : null}

                {/* Vista previa en vivo al arrastrar cualquier forma (con medida en metros en tiempo real) */}
                {rectPreview && (rectPreview.ancho > 0 || rectPreview.alto > 0) ? (
                  <g pointerEvents="none">
                    <rect
                      x={rectPreview.x}
                      y={rectPreview.y}
                      width={rectPreview.ancho}
                      height={rectPreview.alto}
                      fill="rgba(16, 185, 129, 0.2)"
                      stroke="#047857"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                    />
                    <rect
                      x={rectPreview.x + rectPreview.ancho / 2 - 58}
                      y={Math.max(vista.y + 4, rectPreview.y - 24)}
                      width={116}
                      height={18}
                      rx={5}
                      fill="#0f172a"
                    />
                    <text
                      x={rectPreview.x + rectPreview.ancho / 2}
                      y={Math.max(vista.y + 13, rectPreview.y - 15)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={9.5}
                      fontWeight="700"
                      fill="#fcb640"
                    >
                      {formatearMetros(rectPreview.ancho, pxPorMetro)} × {formatearMetros(rectPreview.alto, pxPorMetro)}
                    </text>
                  </g>
                ) : null}
              </svg>

              {/* Leyenda compacta abajo */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde bg-fondo/80 px-3.5 py-2 text-[11px] text-tenue">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-blue-500" aria-hidden="true" /> Sin lote ({figurasSinLote.length})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-emerald-500" aria-hidden="true" /> Disponible
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-amber-500" aria-hidden="true" /> Apartado
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-rose-500" aria-hidden="true" /> Vendido
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs border border-slate-400 bg-slate-200" aria-hidden="true" /> Urbanización ({figurasDecorativas.length})
                  </span>
                </div>
                <span className="cifra font-medium">
                  {figurasLote.length} lote(s) · {figurasLote.length - figurasSinLote.length} ligado(s)
                </span>
              </div>
            </div>

            {/* Panel lateral derecho: Inspector completo de forma, medidas, nombre y precio */}
            <aside className="grid gap-4 rounded-2xl border border-borde bg-superficie p-4 shadow-xs">
              {figuraActual ? (
                <div className="grid gap-4">
                  <div className="flex items-start justify-between gap-2 border-b border-borde pb-3">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-tenue uppercase">
                        {esActualDecorativa ? estiloDecorativoEditor(figuraActual.id).etiqueta : 'Lote seleccionado'}
                      </p>
                      <h3 className="font-mono text-lg font-bold text-texto">
                        {loteDeFiguraActual ? loteDeFiguraActual.clave : figuraActual.id}
                      </h3>
                    </div>
                    <Insignia tono={esActualDecorativa ? 'neutro' : loteDeFiguraActual ? 'exito' : 'aviso'}>
                      {esActualDecorativa
                        ? 'Urbanización'
                        : loteDeFiguraActual
                          ? COLOR_ESTADO[loteDeFiguraActual.estado].etiqueta
                          : 'Sin lote'}
                    </Insignia>
                  </div>

                  {/* Controles de forma y geometría (rotar, voltear, cambiar forma, duplicar al lado) */}
                  {puedeEditarMapa ? (
                    <div className="grid gap-2 rounded-xl border border-borde bg-fondo/55 p-2.5">
                      <p className="text-[11px] font-bold tracking-wider text-tenue uppercase">Forma y orientación</p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => transformarFiguraSeleccionada((pts) => rotarPuntos(pts, -15))}
                          className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-1 text-[11px] font-semibold hover:border-oscuro"
                        >
                          ↺ −15°
                        </button>
                        <button
                          type="button"
                          onClick={() => transformarFiguraSeleccionada((pts) => rotarPuntos(pts, 15))}
                          className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-1 text-[11px] font-semibold hover:border-oscuro"
                        >
                          ↻ +15°
                        </button>
                        <button
                          type="button"
                          onClick={() => transformarFiguraSeleccionada((pts) => rotarPuntos(pts, 90))}
                          className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-1 text-[11px] font-semibold hover:border-oscuro"
                        >
                          90°
                        </button>
                        <button
                          type="button"
                          onClick={() => transformarFiguraSeleccionada((pts) => voltearPuntos(pts, 'h'))}
                          className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-1 text-[11px] font-semibold hover:border-oscuro"
                        >
                          ↔ Voltear
                        </button>
                        <button
                          type="button"
                          onClick={() => transformarFiguraSeleccionada((pts) => voltearPuntos(pts, 'v'))}
                          className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-1 text-[11px] font-semibold hover:border-oscuro"
                        >
                          ↕ Invertir
                        </button>
                      </div>

                      {!esActualDecorativa ? (
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          <span className="text-[10px] font-semibold text-tenue uppercase">Cambiar forma:</span>
                          {(
                            [
                              ['rectangulo', 'Rectángulo'],
                              ['chaflan', 'Chaflán'],
                              ['trapecio', 'Trapecio'],
                              ['lote_l', 'En L'],
                            ] as const
                          ).map(([fId, fLab]) => (
                            <button
                              key={fId}
                              type="button"
                              onClick={() => cambiarFormaFiguraSeleccionada(fId)}
                              className="cursor-pointer rounded-xs border border-borde bg-superficie px-1.5 py-0.5 text-[10px] font-semibold text-texto hover:border-marca"
                            >
                              {fLab}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {!loteDeFiguraActual ? (
                        <div className="flex items-end gap-1.5 pt-1">
                          <div className="flex-1">
                            <Campo etiqueta="ID en plano" htmlFor="ed_fig_id">
                              <Entrada id="ed_fig_id" value={renombrarId} onChange={(e) => setRenombrarId(e.target.value)} maxLength={60} />
                            </Campo>
                          </div>
                          <Boton type="button" tamano="chico" variante="secundario" onClick={aplicarRenombrarFigura}>
                            Renombrar
                          </Boton>
                        </div>
                      ) : null}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <Boton type="button" tamano="chico" variante="secundario" onClick={duplicarFiguraSeleccionada}>
                          Duplicar al lado
                        </Boton>
                        {!loteDeFiguraActual ? (
                          <Boton type="button" tamano="chico" variante="peligro" onClick={eliminarFiguraSeleccionada}>
                            Eliminar
                          </Boton>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {/* Si es un elemento de urbanización (calle/parque/amenidad) */}
                  {esActualDecorativa ? (
                    <p className="rounded-xl border border-borde bg-fondo/60 p-3 text-xs leading-relaxed text-tenue">
                      Este elemento es parte de la <strong>urbanización visual</strong> (no se vende como terreno y nunca se incluye en la alta masiva de lotes). Puedes moverlo, rotarlo, cambiar sus esquinas o añadirle una etiqueta con la herramienta <strong>Etiqueta</strong>.
                    </p>
                  ) : loteDeFiguraActual ? (
                    /* Edición directa de lote YA creado (nombre, medidas, linderos, precio) */
                    <div className="grid gap-3">
                      {puedeEditarLotes ? (
                        <>
                          {formularioLoteCampos}
                          <div className="grid gap-2">
                            <Boton type="button" cargando={guardandoLote} onClick={() => void guardarEdicionLoteExistente()}>
                              Guardar nombre, medidas y precio
                            </Boton>
                            <div className="flex flex-wrap gap-2">
                              <Link
                                href={`/lotes/${loteDeFiguraActual.id}`}
                                className="inline-flex flex-1 items-center justify-center rounded-control border border-borde bg-fondo px-3 py-1.5 text-xs font-semibold text-texto hover:border-oscuro"
                              >
                                Ficha completa →
                              </Link>
                              <Boton
                                type="button"
                                tamano="chico"
                                variante="secundario"
                                cargando={guardandoLote}
                                onClick={() => void vincularODesvincularLote(loteDeFiguraActual.id, null)}
                              >
                                Desvincular
                              </Boton>
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="grid gap-2 rounded-xl border border-borde bg-fondo/60 p-3 text-xs">
                          <div className="flex justify-between">
                            <span className="text-tenue">Superficie</span>
                            <strong className="cifra">{loteDeFiguraActual.superficieM2} m²</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-tenue">Precio total</span>
                            <strong className="cifra text-marca">{MXN.format(loteDeFiguraActual.precioCentavos / 100)}</strong>
                          </div>
                          <Link
                            href={`/lotes/${loteDeFiguraActual.id}`}
                            className="mt-1 inline-flex items-center justify-center rounded-control bg-oscuro px-3 py-2 font-semibold text-sobre-marca"
                          >
                            Abrir ficha del lote
                          </Link>
                        </div>
                      )}
                    </div>
                  ) : puedeEditarLotes ? (
                    /* Figura de lote SIN lote aún: Crear con medidas+precio o Ligar existente */
                    <div className="grid gap-3 border-t border-borde pt-3">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setModoSinLote('crear')}
                          className={cn(
                            'cursor-pointer rounded-control border py-1.5 text-xs font-semibold',
                            modoSinLote === 'crear' ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-fondo text-texto',
                          )}
                        >
                          Dar de alta aquí
                        </button>
                        <button
                          type="button"
                          onClick={() => setModoSinLote('ligar')}
                          className={cn(
                            'cursor-pointer rounded-control border py-1.5 text-xs font-semibold',
                            modoSinLote === 'ligar' ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-fondo text-texto',
                          )}
                        >
                          Ligar existente ({lotesLibres.length})
                        </button>
                      </div>

                      {modoSinLote === 'crear' ? (
                        <div className="grid gap-3">
                          {formularioLoteCampos}
                          <Boton type="button" cargando={guardandoLote} onClick={() => void guardarYCrearLoteIndividual()}>
                            Guardar y crear lote
                          </Boton>
                        </div>
                      ) : (
                        <div className="grid gap-3">
                          {lotesLibres.length === 0 ? (
                            <p className="text-xs text-tenue">
                              No hay lotes sin figura en este desarrollo. Usa <strong>Dar de alta aquí</strong> o importa lotes desde CSV.
                            </p>
                          ) : (
                            <>
                              <Campo etiqueta="Lote sin figura" htmlFor="ed_ligar_lote">
                                <Seleccion id="ed_ligar_lote" value={loteExistenteId} onChange={(e) => setLoteExistenteId(e.target.value)}>
                                  <option value="">Selecciona un lote…</option>
                                  {lotesLibres.map((l) => (
                                    <option key={l.id} value={String(l.id)}>
                                      {l.clave} · {l.superficieM2} m² · {MXN.format(l.precioCentavos / 100)}
                                    </option>
                                  ))}
                                </Seleccion>
                              </Campo>
                              <Boton
                                type="button"
                                disabled={!loteExistenteId}
                                cargando={guardandoLote}
                                onClick={() => void vincularODesvincularLote(Number(loteExistenteId), figuraActual.id)}
                              >
                                Vincular con {figuraActual.id}
                              </Boton>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : textoSel !== null && mapa.textos[textoSel] ? (
                <div className="grid gap-3">
                  <div className="border-b border-borde pb-2">
                    <p className="text-[11px] font-bold tracking-wider text-tenue uppercase">Etiqueta seleccionada</p>
                    <h3 className="font-semibold text-texto">Texto en el plano</h3>
                  </div>
                  <Campo etiqueta="Texto visible" htmlFor="ed_txt_val">
                    <Entrada
                      id="ed_txt_val"
                      maxLength={80}
                      value={mapa.textos[textoSel]!.texto}
                      onChange={(e) => {
                        const val = e.target.value
                        aplicarCambioMapa((m) => {
                          if (m.textos[textoSel]) m.textos[textoSel]!.texto = val
                          return m
                        }, false)
                      }}
                    />
                  </Campo>
                  <Campo etiqueta="Tamaño de letra" htmlFor="ed_txt_size">
                    <Entrada
                      id="ed_txt_size"
                      type="number"
                      min={6}
                      max={200}
                      value={mapa.textos[textoSel]!.tamano}
                      onChange={(e) => {
                        const sz = Math.max(6, Math.min(200, Number(e.target.value) || 14))
                        aplicarCambioMapa((m) => {
                          if (m.textos[textoSel]) m.textos[textoSel]!.tamano = sz
                          return m
                        }, false)
                      }}
                    />
                  </Campo>
                  <div className="grid gap-1.5">
                    <span className="text-xs font-medium text-texto">Orientación de la etiqueta</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[0, -90, 90, -45, 45].map((ang) => {
                        const actual = parsearRotacionTexto(mapa.textos[textoSel]!.transform)
                        return (
                          <button
                            key={ang}
                            type="button"
                            onClick={() =>
                              aplicarCambioMapa((m) => {
                                const t = m.textos[textoSel]
                                if (!t) return m
                                if (ang === 0) delete t.transform
                                else t.transform = `rotate(${ang} ${t.x} ${t.y})`
                                return m
                              })
                            }
                            className={cn(
                              'cursor-pointer rounded-control border px-2.5 py-1 text-xs font-semibold',
                              actual === ang ? 'border-oscuro bg-oscuro text-sobre-marca' : 'border-borde bg-fondo text-texto',
                            )}
                          >
                            {ang}°
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  {puedeEditarMapa ? (
                    <Boton
                      type="button"
                      tamano="chico"
                      variante="peligro"
                      onClick={() => {
                        aplicarCambioMapa((m) => {
                          m.textos.splice(textoSel, 1)
                          return m
                        })
                        setTextoSel(null)
                      }}
                    >
                      Eliminar etiqueta
                    </Boton>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-4">
                  <div className="border-b border-borde pb-2">
                    <h3 className="font-semibold text-texto">Resumen del plano</h3>
                    <p className="text-xs text-tenue">
                      Haz clic en cualquier lote para cambiar su forma, nombre, medidas y precio en vivo.
                    </p>
                  </div>

                  {/* Alta rápida en bloque para figuras de lote pendientes (nunca calles ni parques) */}
                  {puedeEditarLotes && figurasSinLote.length > 0 ? (
                    <div className="grid gap-2.5 rounded-xl border border-marca/40 bg-marca/5 p-3.5">
                      <p className="text-xs font-semibold text-texto">
                        Alta rápida en bloque ({figurasSinLote.length} lote{figurasSinLote.length === 1 ? '' : 's'} por registrar)
                      </p>
                      <p className="text-[11px] text-tenue">
                        Asigna medidas y precio base a todos los lotes trazados de una vez (las calles y áreas verdes no se tocan).
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        <Campo etiqueta="Frente (m)" htmlFor="blq_fr">
                          <Entrada
                            id="blq_fr"
                            inputMode="decimal"
                            value={bloqueFrente}
                            onChange={(e) => {
                              setBloqueFrente(e.target.value)
                              const fr = Number.parseFloat(e.target.value)
                              const fo = Number.parseFloat(bloqueFondo)
                              if (Number.isFinite(fr) && Number.isFinite(fo) && fr > 0 && fo > 0) {
                                setBloqueSuperficie(String(Math.round(fr * fo * 100) / 100))
                              }
                            }}
                          />
                        </Campo>
                        <Campo etiqueta="Fondo (m)" htmlFor="blq_fo">
                          <Entrada
                            id="blq_fo"
                            inputMode="decimal"
                            value={bloqueFondo}
                            onChange={(e) => {
                              setBloqueFondo(e.target.value)
                              const fr = Number.parseFloat(bloqueFrente)
                              const fo = Number.parseFloat(e.target.value)
                              if (Number.isFinite(fr) && Number.isFinite(fo) && fr > 0 && fo > 0) {
                                setBloqueSuperficie(String(Math.round(fr * fo * 100) / 100))
                              }
                            }}
                          />
                        </Campo>
                        <Campo etiqueta="Área (m²)" htmlFor="blq_sup">
                          <Entrada id="blq_sup" inputMode="decimal" value={bloqueSuperficie} onChange={(e) => setBloqueSuperficie(e.target.value)} />
                        </Campo>
                      </div>
                      <Campo etiqueta="Tipo" htmlFor="blq_tipo">
                        <Entrada id="blq_tipo" value={bloqueTipo} onChange={(e) => setBloqueTipo(e.target.value)} />
                      </Campo>
                      <div className="flex items-center justify-between text-[11px]">
                        <span>Precio base:</span>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setBloqueModoPrecio('m2')}
                            className={cn(
                              'cursor-pointer rounded-xs border px-2 py-0.5 font-semibold',
                              bloqueModoPrecio === 'm2' ? 'border-marca bg-marca text-sobre-marca' : 'border-borde bg-superficie text-texto',
                            )}
                          >
                            Por m²
                          </button>
                          <button
                            type="button"
                            onClick={() => setBloqueModoPrecio('total')}
                            className={cn(
                              'cursor-pointer rounded-xs border px-2 py-0.5 font-semibold',
                              bloqueModoPrecio === 'total' ? 'border-marca bg-marca text-sobre-marca' : 'border-borde bg-superficie text-texto',
                            )}
                          >
                            Total
                          </button>
                        </div>
                      </div>
                      {bloqueModoPrecio === 'm2' ? (
                        <Campo etiqueta="Precio por m² (pesos)" htmlFor="blq_pm2">
                          <Entrada id="blq_pm2" inputMode="decimal" value={bloquePrecioM2} onChange={(e) => setBloquePrecioM2(e.target.value)} />
                        </Campo>
                      ) : (
                        <Campo etiqueta="Precio total por lote (pesos)" htmlFor="blq_ptot">
                          <Entrada id="blq_ptot" inputMode="decimal" value={bloquePrecioTotal} onChange={(e) => setBloquePrecioTotal(e.target.value)} />
                        </Campo>
                      )}
                      <p className="text-[11px] text-tenue">
                        Valor estimado por lote:{' '}
                        <strong className="cifra text-texto">
                          {calcularTotalVista(bloqueSuperficie, bloqueModoPrecio, bloquePrecioM2, bloquePrecioTotal)}
                        </strong>
                      </p>
                      <Boton type="button" tamano="chico" cargando={creandoBloque} onClick={() => void crearTodosLotesPendientes()}>
                        Crear {Math.min(figurasSinLote.length, 300)} lote(s) en el plano
                      </Boton>
                    </div>
                  ) : null}

                  {/* Lista rápida de lotes del plano */}
                  <div className="grid gap-2">
                    <Entrada
                      value={filtroFigura}
                      onChange={(e) => setFiltroFigura(e.target.value)}
                      placeholder="Buscar lote en el plano (ej. A-1)…"
                      aria-label="Filtrar lotes del plano"
                    />
                    <div className="max-h-60 divide-y divide-borde overflow-y-auto rounded-xl border border-borde bg-fondo/40 text-xs">
                      {figurasFiltradasLista.length === 0 ? (
                        <p className="p-3 text-center text-tenue">Aún no hay lotes trazados. Usa «Manzana» o cualquier forma de arriba.</p>
                      ) : (
                        figurasFiltradasLista.slice(0, 80).map((f) => {
                          const l = porFigura.get(f.id)
                          const enc = figurasEncimadas.has(f.id)
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                setFiguraSel(f.id)
                                setTextoSel(null)
                                setHerramienta('seleccionar')
                              }}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left hover:bg-superficie"
                            >
                              <span className="font-mono font-semibold text-texto">
                                {l ? l.clave : f.id}
                                {enc ? <span className="ml-1.5 text-[10px] font-bold text-peligro">(encimado)</span> : null}
                              </span>
                              <span className={cn('text-[11px]', l ? 'text-exito' : 'text-marca')}>
                                {l ? `${l.superficieM2} m² · ${MXN.format(l.precioCentavos / 100)}` : 'Sin lote'}
                              </span>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
