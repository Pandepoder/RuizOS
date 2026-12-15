'use client'

/**
 * @module admin/componentes/editor-plano-visual
 * Editor visual interactivo de planos inmobiliarios dentro de RuizOS Admin:
 * - Acepta imágenes (JPG/PNG/WebP), PDF de AutoCAD (rasterizado en navegador sin workers externos) o SVG.
 * - Permite trazar lotes con polígono libre, rectángulo o cuadrícula completa de manzana.
 * - Permite mover polígonos, arrastrar vértices, duplicar lotes, agregar etiquetas y crear/ligar lotes
 *   individualmente o en bloque sin salir del plano.
 * - 100 % compatible con CSP estricta (sin `style=` inline; todo el zoom/paneo usa `viewBox` SVG).
 */

import { Alerta, Boton, Campo, Entrada, Insignia, Seleccion, cn } from '@ruiz/ui'
import type { EstadoEnMapa, MapaParaDibujar } from '@ruiz/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type ChangeEvent, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  crearLoteDesdePlanoAccion,
  crearLotesBloquePlanoAccion,
  guardarMapaEditableAccion,
  subirFondoPlanoAccion,
  subirMapaAccion,
  vincularFiguraLoteAccion,
} from '@/acciones/catalogo'
import {
  type Punto,
  centroidePath,
  convertirPdfAImagenPlano,
  generarCuadriculaManzana,
  generarIdUnico,
  normalizarIdFigura,
  parsearManzanaYNumero,
  pathAPuntos,
  prepararImagenPlano,
  puntosAPath,
  trasladarPuntos,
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
}

type Herramienta = 'seleccionar' | 'poligono' | 'rectangulo' | 'cuadricula' | 'texto' | 'mano'

interface CajaVista {
  x: number
  y: number
  w: number
  h: number
}

interface ArrastreEstado {
  tipo: 'paneo' | 'vertice' | 'mover_figura' | 'mover_texto' | 'rectangulo' | 'cuadricula'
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

interface CuadriculaPendiente {
  x: number
  y: number
  ancho: number
  alto: number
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
  const [rectPreview, setRectPreview] = useState<CuadriculaPendiente | null>(null)
  const [cuadriculaPendiente, setCuadriculaPendiente] = useState<CuadriculaPendiente | null>(null)

  // Parámetros de cuadrícula de manzana
  const [gridManzana, setGridManzana] = useState('A')
  const [gridFilas, setGridFilas] = useState(1)
  const [gridColumnas, setGridColumnas] = useState(6)
  const [gridNumInicial, setGridNumInicial] = useState(1)

  // Carga de archivos (Imagen / PDF / SVG)
  const [pdfPendiente, setPdfPendiente] = useState<{ archivo: File; pagina: number; totalPaginas: number } | null>(null)
  const [conservarFigurasAlSubir, setConservarFigurasAlSubir] = useState(false)
  const [cargandoArchivo, setCargandoArchivo] = useState(false)
  const [guardandoPlano, setGuardandoPlano] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Formularios del panel derecho (crear / ligar lote o bloque)
  const [modoSinLote, setModoSinLote] = useState<'crear' | 'ligar'>('crear')
  const [loteManzana, setLoteManzana] = useState('A')
  const [loteNumero, setLoteNumero] = useState('1')
  const [loteTipo, setLoteTipo] = useState('Habitacional')
  const [loteSuperficie, setLoteSuperficie] = useState('160')
  const [modoPrecio, setModoPrecio] = useState<'m2' | 'total'>('m2')
  const [lotePrecioM2, setLotePrecioM2] = useState('2500')
  const [lotePrecioTotal, setLotePrecioTotal] = useState('400000')
  const [loteExistenteId, setLoteExistenteId] = useState('')
  const [guardandoLote, setGuardandoLote] = useState(false)
  const [renombrarId, setRenombrarId] = useState('')

  // Alta en bloque de todas las figuras pendientes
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

  // Sincronizar lotes si refresca el Server Component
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
  const figurasSinLote = useMemo(() => (mapa?.figuras ?? []).filter((f) => !porFigura.has(f.id)), [mapa, porFigura])

  const figuraActual = useMemo(() => mapa?.figuras.find((f) => f.id === figuraSel) ?? null, [mapa, figuraSel])
  const loteDeFiguraActual = figuraActual ? (porFigura.get(figuraActual.id) ?? null) : null
  const verticesActuales = useMemo(() => (figuraActual ? pathAPuntos(figuraActual.d) : null), [figuraActual])

  // Cuando cambia la figura seleccionada, prellenar el panel lateral
  useEffect(() => {
    if (!figuraSel) return
    setRenombrarId(figuraSel)
    const { manzana, numero } = parsearManzanaYNumero(figuraSel)
    setLoteManzana(manzana)
    setLoteNumero(numero)
  }, [figuraSel])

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

  /** Convierte coordenadas de pantalla `(clientX, clientY)` al espacio exacto del `viewBox` SVG. */
  const clienteASvg = useCallback((clientX: number, clientY: number): Punto => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
    // Compensar preserveAspectRatio="xMidYMid meet"
    const escala = Math.min(rect.width / vista.w, rect.height / vista.h)
    const anchoRender = vista.w * escala
    const altoRender = vista.h * escala
    const offsetX = rect.left + (rect.width - anchoRender) / 2
    const offsetY = rect.top + (rect.height - altoRender) / 2
    return {
      x: Math.round((vista.x + (clientX - offsetX) / escala) * 10) / 10,
      y: Math.round((vista.y + (clientY - offsetY) / escala) * 10) / 10,
    }
  }, [vista])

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

  // Atajos de teclado útiles (Ctrl+Z, Ctrl+Y, Esc, Enter para cerrar polígono, Delete)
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
          convertido.totalPaginas > 1
            ? { archivo, pagina: convertido.paginaUsada, totalPaginas: convertido.totalPaginas }
            : null,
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
      setAviso({ tipo: 'ok', texto: res.mensaje ?? 'Plano base cargado. Traza tus lotes o manzanas encima.' })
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
    setAviso({ tipo: 'ok', texto: 'Lienzo en blanco listo. Usa "Manzana en cuadrícula" o "Dibujar lote" y guarda cuando termines.' })
  }

  async function guardarPlanoEnServidor(mapaObjetivo?: MapaParaDibujar): Promise<boolean> {
    const actual = mapaObjetivo ?? mapa
    if (!actual) return false
    setGuardandoPlano(true)
    setAviso(null)
    try {
      const res = await guardarMapaEditableAccion({ desarrolloId, mapa: actual })
      if (!res.ok) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo guardar el plano.' })
        return false
      }
      setCambiosSinGuardar(false)
      setAviso({ tipo: 'ok', texto: res.mensaje ?? 'Plano guardado correctamente.' })
      router.refresh()
      return true
    } finally {
      setGuardandoPlano(false)
    }
  }

  // Eventos de puntero en el SVG
  function onSvgPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (!mapa) return
    const pt = clienteASvg(e.clientX, e.clientY)

    // Botón central o herramienta mano -> paneo
    if (e.button === 1 || herramienta === 'mano') {
      e.preventDefault()
      arrastreRef.current = {
        tipo: 'paneo',
        inicioClienteX: e.clientX,
        inicioClienteY: e.clientY,
        inicioSvg: pt,
        vistaInicial: vista,
      }
      return
    }
    if (e.button !== 0 || !puedeEditarMapa) return

    if (herramienta === 'poligono') {
      // Si hace clic cerca del primer punto con ≥ 3 vértices, cierra el polígono
      if (poligonoActivo.length >= 3) {
        const primero = poligonoActivo[0]!
        const tolerancia = Math.max(8, vista.w * 0.014)
        if (Math.hypot(pt.x - primero.x, pt.y - primero.y) <= tolerancia) {
          cerrarPoligonoActivo()
          return
        }
      }
      setPoligonoActivo((prev) => [...prev, pt])
      return
    }

    if (herramienta === 'rectangulo' || herramienta === 'cuadricula') {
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
      const tamDefault = Math.max(10, Math.min(48, Math.round(vbBase.w * 0.015)))
      aplicarCambioMapa((m) => {
        m.textos.push({ x: pt.x, y: pt.y, texto: 'Av. Principal', tamano: tamDefault })
        return m
      })
      setTextoSel((mapa.textos.length))
      setFiguraSel(null)
      setHerramienta('seleccionar')
      return
    }

    // Herramienta seleccionar en fondo vacío -> deseleccionar e iniciar paneo suave
    setFiguraSel(null)
    setTextoSel(null)
    arrastreRef.current = {
      tipo: 'paneo',
      inicioClienteX: e.clientX,
      inicioClienteY: e.clientY,
      inicioSvg: pt,
      vistaInicial: vista,
    }
  }

  function onSvgPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (!mapa) return
    const pt = clienteASvg(e.clientX, e.clientY)
    setCursorSvg(pt)
    const arr = arrastreRef.current
    if (!arr) return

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

    if (arr.tipo === 'rectangulo' || arr.tipo === 'cuadricula') {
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
      const dx = pt.x - arr.inicioSvg.x
      const dy = pt.y - arr.inicioSvg.y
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
      const dx = pt.x - arr.inicioSvg.x
      const dy = pt.y - arr.inicioSvg.y
      aplicarCambioMapa((m) => {
        const t = m.textos[arr.textoIdx!]
        if (t) {
          t.x = Math.round((arr.textoOriginal!.x + dx) * 10) / 10
          t.y = Math.round((arr.textoOriginal!.y + dy) * 10) / 10
        }
        return m
      }, false)
    }
  }

  function onSvgPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId)
    }
    const arr = arrastreRef.current
    arrastreRef.current = null
    if (!arr) return

    if (arr.tipo === 'rectangulo' || arr.tipo === 'cuadricula') {
      const fin = clienteASvg(e.clientX, e.clientY)
      const caja: CuadriculaPendiente = {
        x: Math.min(arr.inicioSvg.x, fin.x),
        y: Math.min(arr.inicioSvg.y, fin.y),
        ancho: Math.abs(fin.x - arr.inicioSvg.x),
        alto: Math.abs(fin.y - arr.inicioSvg.y),
      }
      setRectPreview(null)

      if (arr.tipo === 'rectangulo') {
        if (caja.ancho >= 4 && caja.alto >= 4) {
          const d = puntosAPath([
            { x: caja.x, y: caja.y },
            { x: caja.x + caja.ancho, y: caja.y },
            { x: caja.x + caja.ancho, y: caja.y + caja.alto },
            { x: caja.x, y: caja.y + caja.alto },
          ])
          const existentes = new Set((mapa?.figuras ?? []).map((f) => f.id))
          const nuevoId = generarIdUnico(gridManzana || 'A', existentes, 1)
          aplicarCambioMapa((m) => {
            m.figuras.push({ id: nuevoId, d })
            return m
          })
          setFiguraSel(nuevoId)
          setTextoSel(null)
          setHerramienta('seleccionar')
        }
        return
      }

      if (caja.ancho >= 10 && caja.alto >= 10) {
        setCuadriculaPendiente(caja)
      }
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
      texto: `Se trazaron ${generadas.length} lote(s) de la manzana ${gridManzana || 'A'}. Ajusta esquinas si lo necesitas y guarda el plano.`,
    })
  }

  function duplicarFiguraSeleccionada() {
    if (!mapa || !figuraActual) return
    const pts = pathAPuntos(figuraActual.d)
    if (!pts) {
      setAviso({ tipo: 'error', texto: 'Solo se pueden duplicar figuras poligonales simples.' })
      return
    }
    const { manzana } = parsearManzanaYNumero(figuraActual.id)
    const existentes = new Set(mapa.figuras.map((f) => f.id))
    const nuevoId = generarIdUnico(manzana, existentes, 1)
    const despl = Math.max(12, Math.round(vbBase.w * 0.02))
    const d = puntosAPath(trasladarPuntos(pts, despl, despl))
    aplicarCambioMapa((m) => {
      m.figuras.push({ id: nuevoId, d })
      return m
    })
    setFiguraSel(nuevoId)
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
      setAviso({ tipo: 'error', texto: 'No puedes renombrar el ID de una figura ya ligada a un lote. Desvincula primero.' })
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
      // Si hay cambios en el plano (ej. figura recién dibujada), guardar el plano primero para que exista en BD
      if (cambiosSinGuardar) {
        const okMapa = await guardarPlanoEnServidor(mapa)
        if (!okMapa) return
      }
      const res = await crearLoteDesdePlanoAccion({
        desarrolloId,
        manzana: loteManzana.trim(),
        numero: loteNumero.trim(),
        tipo: loteTipo.trim() || 'Habitacional',
        superficie: loteSuperficie.trim(),
        precioM2: precioM2Final,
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
      }
      setLotes((prev) => [...prev, nuevo])
      setAviso({ tipo: 'ok', texto: res.mensaje ?? `Lote ${nuevo.clave} creado y ligado al plano.` })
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
      const loteItems = figurasSinLote.slice(0, 300).map((f) => {
        const { manzana, numero } = parsearManzanaYNumero(f.id)
        return {
          manzana,
          numero,
          clave: f.id,
          tipo: bloqueTipo.trim() || 'Habitacional',
          superficie: bloqueSuperficie.trim(),
          precioM2: precioM2Final,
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
    const lista = mapa?.figuras ?? []
    if (!q) return lista
    return lista.filter((f) => {
      const l = porFigura.get(f.id)
      return f.id.toLowerCase().includes(q) || (l?.clave.toLowerCase().includes(q) ?? false)
    })
  }, [mapa, filtroFigura, porFigura])

  const tamanoManija = Math.max(4, Math.min(18, vista.w * 0.008))
  const tamanoEtiquetaLote = Math.max(9, Math.min(26, vbBase.w * 0.011))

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

      {/* Estado inicial: aún no hay plano cargado */}
      {!mapa ? (
        <div className="grid gap-5 rounded-tarjeta border-2 border-dashed border-marca/45 bg-fondo/60 p-8 text-center">
          <div className="mx-auto max-w-xl space-y-2">
            <p className="text-xs font-bold tracking-widest text-marca uppercase">Editor visual de planos</p>
            <h2 className="text-xl font-semibold text-texto">Sube tu plano de {desarrolloNombre}</h2>
            <p className="text-sm text-tenue">
              Acepta <strong>imagen (JPG, PNG, WebP)</strong>, <strong>PDF exportado de AutoCAD</strong> o <strong>SVG</strong>. Después podrás trazar y editar los lotes directamente encima con clic o cuadrícula de manzanas.
            </p>
          </div>
          {puedeEditarMapa ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Boton type="button" cargando={cargandoArchivo} onClick={() => inputArchivoRef.current?.click()}>
                {cargandoArchivo ? 'Procesando plano…' : 'Subir plano (Imagen, PDF o SVG)'}
              </Boton>
              <Boton type="button" variante="secundario" disabled={cargandoArchivo} onClick={iniciarLienzoEnBlanco}>
                Crear plano desde cero (lienzo en blanco)
              </Boton>
            </div>
          ) : (
            <p className="text-xs text-tenue">Tu rol es de solo consulta para planos.</p>
          )}
        </div>
      ) : (
        <>
          {/* Barra superior de herramientas */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-tarjeta border border-borde bg-superficie p-3">
            <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Herramientas de edición de plano">
              {(
                [
                  { id: 'seleccionar', label: 'Seleccionar / Mover' },
                  { id: 'cuadricula', label: 'Manzana en cuadrícula' },
                  { id: 'rectangulo', label: 'Lote rectangular' },
                  { id: 'poligono', label: 'Polígono libre' },
                  { id: 'texto', label: 'Etiqueta' },
                  { id: 'mano', label: 'Mover vista' },
                ] as const
              ).map((h) => (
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
                    'cursor-pointer rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40',
                    herramienta === h.id
                      ? 'border-oscuro bg-oscuro text-sobre-marca'
                      : 'border-borde bg-fondo text-texto hover:border-oscuro',
                  )}
                >
                  {h.label}
                </button>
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
                    {cargandoArchivo ? 'Subiendo…' : 'Cambiar plano base'}
                  </button>
                  <Boton
                    type="button"
                    tamano="chico"
                    cargando={guardandoPlano}
                    onClick={() => void guardarPlanoEnServidor()}
                  >
                    {cambiosSinGuardar ? 'Guardar plano*' : 'Guardar plano'}
                  </Boton>
                </>
              ) : null}
            </div>
          </div>

          {/* Barra contextual según herramienta activa / PDF multipágina / opacidad */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-borde bg-fondo/60 px-3.5 py-2 text-xs text-tenue">
            <div className="flex flex-wrap items-center gap-2">
              {herramienta === 'seleccionar' ? (
                <span>Haz clic en un lote para editarlo, arrastra sus esquinas (círculos blancos) para ajustar o arrastra el cuerpo para moverlo.</span>
              ) : null}
              {herramienta === 'cuadricula' ? (
                <span>
                  <strong>Manzana en cuadrícula:</strong> haz clic y arrastra un rectángulo sobre toda una manzana del plano para generar sus lotes automáticamente.
                </span>
              ) : null}
              {herramienta === 'rectangulo' ? (
                <span>
                  <strong>Lote rectangular:</strong> haz clic y arrastra sobre un terreno para dibujarlo.
                </span>
              ) : null}
              {herramienta === 'poligono' ? (
                <span className="flex flex-wrap items-center gap-2">
                  <strong>Polígono libre:</strong> haz clic en cada esquina ({poligonoActivo.length} punto(s)).
                  {poligonoActivo.length >= 3 ? (
                    <button
                      type="button"
                      onClick={cerrarPoligonoActivo}
                      className="cursor-pointer rounded-control bg-marca px-2.5 py-0.5 font-semibold text-sobre-marca"
                    >
                      Cerrar lote (Enter)
                    </button>
                  ) : null}
                  {poligonoActivo.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setPoligonoActivo([])}
                      className="cursor-pointer rounded-control border border-borde bg-superficie px-2 py-0.5 font-medium text-texto"
                    >
                      Cancelar
                    </button>
                  ) : null}
                </span>
              ) : null}
              {herramienta === 'texto' ? (
                <span>
                  <strong>Etiqueta:</strong> haz clic en el plano donde quieras colocar el nombre de una calle o amenidad.
                </span>
              ) : null}
              {herramienta === 'mano' ? <span>Arrastra el plano para desplazarte y usa la rueda del ratón para acercar o alejar.</span> : null}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {mapa.fondo && puedeEditarMapa ? (
                <div className="flex items-center gap-1.5">
                  <span>Fondo:</span>
                  {[0.4, 0.7, 1].map((op) => (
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
                      {Math.round(op * 100)}%
                    </button>
                  ))}
                </div>
              ) : null}

              {puedeEditarMapa ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={conservarFigurasAlSubir}
                    onChange={(e) => setConservarFigurasAlSubir(e.target.checked)}
                    className="size-3.5 accent-marca"
                  />
                  <span>Conservar lotes al cambiar plano</span>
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

          {/* Mini panel de confirmación cuando trazó una manzana en cuadrícula */}
          {cuadriculaPendiente ? (
            <div className="grid gap-3 rounded-tarjeta border-2 border-marca bg-superficie p-4 shadow-sm sm:grid-cols-5 sm:items-end">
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
              <div className="flex flex-wrap gap-2">
                <Boton type="button" tamano="chico" onClick={confirmarCuadriculaManzana}>
                  Generar {gridFilas * gridColumnas} lote(s)
                </Boton>
                <Boton type="button" tamano="chico" variante="secundario" onClick={() => setCuadriculaPendiente(null)}>
                  Cancelar
                </Boton>
              </div>
            </div>
          ) : null}

          {/* Área principal: Lienzo interactivo + Inspector lateral */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="relative overflow-hidden rounded-tarjeta border border-borde bg-white shadow-xs">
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
                  'h-[540px] w-full select-none sm:h-[640px]',
                  herramienta === 'mano'
                    ? 'cursor-grab active:cursor-grabbing'
                    : herramienta === 'seleccionar'
                      ? 'cursor-default'
                      : 'cursor-crosshair',
                )}
              >
                {/* Imagen base del plano maestro (si existe) */}
                {mapa.fondo ? (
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
                ) : (
                  <rect
                    x={vbBase.x}
                    y={vbBase.y}
                    width={vbBase.w}
                    height={vbBase.h}
                    fill="#f8fafc"
                    stroke="#cbd5e1"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                )}

                {/* Figuras / lotes trazados */}
                {mapa.figuras.map((f) => {
                  const lote = porFigura.get(f.id)
                  const sel = figuraSel === f.id
                  const color = lote ? COLOR_ESTADO[lote.estado] : { fill: '#3b82f6', stroke: '#1d4ed8', etiqueta: 'Sin lote' }
                  const centro = centroidePath(f.d)

                  return (
                    <g key={f.id}>
                      <path
                        id={f.id}
                        d={f.d}
                        transform={f.transform}
                        fill={color.fill}
                        fillOpacity={sel ? 0.68 : mapa.fondo ? 0.42 : 0.62}
                        stroke={sel ? '#0f172a' : color.stroke}
                        strokeWidth={sel ? 2.6 : 1.4}
                        strokeDasharray={lote ? undefined : '5 3'}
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
                      {centro ? (
                        <text
                          x={centro.x}
                          y={centro.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={tamanoEtiquetaLote}
                          fontWeight="700"
                          fill="#0f172a"
                          stroke="#ffffff"
                          strokeWidth={tamanoEtiquetaLote * 0.22}
                          paintOrder="stroke"
                          pointerEvents="none"
                        >
                          {lote ? lote.clave : f.id}
                        </text>
                      ) : null}
                    </g>
                  )
                })}

                {/* Etiquetas de texto (calles, áreas verdes, casa club) */}
                {mapa.textos.map((t, idx) => {
                  const sel = textoSel === idx
                  return (
                    <text
                      key={`${idx}-${t.x}-${t.y}`}
                      x={t.x}
                      y={t.y}
                      transform={t.transform}
                      fontSize={t.tamano}
                      fontWeight="700"
                      fill={sel ? '#b45309' : '#1e293b'}
                      stroke="#ffffff"
                      strokeWidth={Math.max(2, t.tamano * 0.18)}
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

                {/* Manijas editables de vértices del polígono seleccionado */}
                {herramienta === 'seleccionar' && puedeEditarMapa && figuraActual && verticesActuales
                  ? verticesActuales.map((v, idx) => (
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
                    ))
                  : null}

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
                        r={idx === 0 ? tamanoManija * 1.2 : tamanoManija * 0.85}
                        fill={idx === 0 ? '#10b981' : '#ffffff'}
                        stroke="#1d4ed8"
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </g>
                ) : null}

                {/* Vista previa mientras arrastra rectángulo o cuadrícula */}
                {rectPreview && (rectPreview.ancho > 0 || rectPreview.alto > 0) ? (
                  <rect
                    x={rectPreview.x}
                    y={rectPreview.y}
                    width={rectPreview.ancho}
                    height={rectPreview.alto}
                    fill="rgba(16, 185, 129, 0.18)"
                    stroke="#047857"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ) : null}
              </svg>

              {/* Leyenda compacta abajo */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde bg-fondo/80 px-3 py-2 text-[11px] text-tenue">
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
                </div>
                <span className="cifra">
                  {mapa.figuras.length} figura(s) · {mapa.figuras.length - figurasSinLote.length} ligada(s)
                </span>
              </div>
            </div>

            {/* Panel lateral derecho: inspector y alta/vinculación rápida */}
            <aside className="grid gap-4 rounded-tarjeta border border-borde bg-superficie p-4">
              {figuraActual ? (
                <div className="grid gap-4">
                  <div className="flex items-start justify-between gap-2 border-b border-borde pb-3">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-tenue uppercase">Figura seleccionada</p>
                      <h3 className="font-mono text-lg font-bold text-texto">{figuraActual.id}</h3>
                    </div>
                    <Insignia tono={loteDeFiguraActual ? 'exito' : 'aviso'}>
                      {loteDeFiguraActual ? COLOR_ESTADO[loteDeFiguraActual.estado].etiqueta : 'Sin lote'}
                    </Insignia>
                  </div>

                  {/* Renombrar / Duplicar / Borrar figura */}
                  {puedeEditarMapa ? (
                    <div className="grid gap-2">
                      {!loteDeFiguraActual ? (
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <Campo etiqueta="ID de figura" htmlFor="ed_fig_id">
                              <Entrada id="ed_fig_id" value={renombrarId} onChange={(e) => setRenombrarId(e.target.value)} maxLength={60} />
                            </Campo>
                          </div>
                          <Boton type="button" tamano="chico" variante="secundario" onClick={aplicarRenombrarFigura}>
                            Renombrar
                          </Boton>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        <Boton type="button" tamano="chico" variante="secundario" onClick={duplicarFiguraSeleccionada}>
                          Duplicar figura
                        </Boton>
                        {!loteDeFiguraActual ? (
                          <Boton type="button" tamano="chico" variante="peligro" onClick={eliminarFiguraSeleccionada}>
                            Borrar figura
                          </Boton>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {/* Si YA tiene lote ligado */}
                  {loteDeFiguraActual ? (
                    <div className="grid gap-3 rounded-control border border-borde bg-fondo/60 p-3.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-texto">Lote {loteDeFiguraActual.clave}</span>
                        <span className="text-xs text-tenue">{loteDeFiguraActual.tipo}</span>
                      </div>
                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <dt className="text-tenue">Superficie</dt>
                          <dd className="cifra font-semibold">{loteDeFiguraActual.superficieM2} m²</dd>
                        </div>
                        <div>
                          <dt className="text-tenue">Precio / m²</dt>
                          <dd className="cifra font-semibold">{MXN.format(loteDeFiguraActual.precioM2Centavos / 100)}</dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-tenue">Precio total</dt>
                          <dd className="cifra text-base font-bold text-marca">{MXN.format(loteDeFiguraActual.precioCentavos / 100)}</dd>
                        </div>
                      </dl>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Link
                          href={`/lotes/${loteDeFiguraActual.id}`}
                          className="inline-flex flex-1 items-center justify-center rounded-control bg-oscuro px-3 py-2 text-xs font-semibold text-sobre-marca hover:bg-marca"
                        >
                          Abrir ficha del lote
                        </Link>
                        {puedeEditarLotes ? (
                          <Boton
                            type="button"
                            tamano="chico"
                            variante="secundario"
                            cargando={guardandoLote}
                            onClick={() => void vincularODesvincularLote(loteDeFiguraActual.id, null)}
                          >
                            Desvincular
                          </Boton>
                        ) : null}
                      </div>
                    </div>
                  ) : puedeEditarLotes ? (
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
                          Crear lote nuevo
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
                          <div className="grid grid-cols-2 gap-2">
                            <Campo etiqueta="Manzana" htmlFor="ed_lote_mz">
                              <Entrada id="ed_lote_mz" value={loteManzana} onChange={(e) => setLoteManzana(e.target.value)} required />
                            </Campo>
                            <Campo etiqueta="Número" htmlFor="ed_lote_num">
                              <Entrada id="ed_lote_num" value={loteNumero} onChange={(e) => setLoteNumero(e.target.value)} required />
                            </Campo>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <Campo etiqueta="Superficie (m²)" htmlFor="ed_lote_sup">
                              <Entrada id="ed_lote_sup" inputMode="decimal" value={loteSuperficie} onChange={(e) => setLoteSuperficie(e.target.value)} required />
                            </Campo>
                            <Campo etiqueta="Tipo" htmlFor="ed_lote_tipo">
                              <Entrada id="ed_lote_tipo" value={loteTipo} onChange={(e) => setLoteTipo(e.target.value)} />
                            </Campo>
                          </div>

                          <div className="grid gap-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-texto">Capturar precio:</span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => setModoPrecio('m2')}
                                  className={cn(
                                    'cursor-pointer rounded-xs border px-2 py-0.5 text-[11px] font-semibold',
                                    modoPrecio === 'm2' ? 'border-marca bg-marca text-sobre-marca' : 'border-borde bg-fondo text-texto',
                                  )}
                                >
                                  Por m²
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setModoPrecio('total')}
                                  className={cn(
                                    'cursor-pointer rounded-xs border px-2 py-0.5 text-[11px] font-semibold',
                                    modoPrecio === 'total' ? 'border-marca bg-marca text-sobre-marca' : 'border-borde bg-fondo text-texto',
                                  )}
                                >
                                  Total directo
                                </button>
                              </div>
                            </div>

                            {modoPrecio === 'm2' ? (
                              <Campo etiqueta="Precio por m² (pesos)" htmlFor="ed_lote_pm2">
                                <Entrada id="ed_lote_pm2" inputMode="decimal" value={lotePrecioM2} onChange={(e) => setLotePrecioM2(e.target.value)} />
                              </Campo>
                            ) : (
                              <Campo etiqueta="Precio total del lote (pesos)" htmlFor="ed_lote_ptot">
                                <Entrada id="ed_lote_ptot" inputMode="decimal" value={lotePrecioTotal} onChange={(e) => setLotePrecioTotal(e.target.value)} />
                              </Campo>
                            )}

                            <p className="text-xs text-tenue">
                              Total estimado:{' '}
                              <strong className="cifra text-texto">
                                {calcularTotalVista(loteSuperficie, modoPrecio, lotePrecioM2, lotePrecioTotal)}
                              </strong>
                            </p>
                          </div>

                          <Boton type="button" cargando={guardandoLote} onClick={() => void guardarYCrearLoteIndividual()}>
                            Guardar y crear lote
                          </Boton>
                        </div>
                      ) : (
                        <div className="grid gap-3">
                          {lotesLibres.length === 0 ? (
                            <p className="text-xs text-tenue">
                              No hay lotes sin figura en este desarrollo. Usa <strong>Crear lote nuevo</strong> o importa lotes desde CSV.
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
                      Haz clic en cualquier lote del mapa para editarlo o da de alta en bloque los que aún no tienen lote.
                    </p>
                  </div>

                  {/* Alta rápida en bloque para figuras trazadas sin lote */}
                  {puedeEditarLotes && figurasSinLote.length > 0 ? (
                    <div className="grid gap-2.5 rounded-control border border-marca/40 bg-marca/5 p-3.5">
                      <p className="text-xs font-semibold text-texto">
                        Alta rápida en bloque ({figurasSinLote.length} figura{figurasSinLote.length === 1 ? '' : 's'} sin lote)
                      </p>
                      <p className="text-[11px] text-tenue">
                        Crea todos los lotes trazados de golpe con una superficie y precio base (después podrás ajustar lotes individuales).
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <Campo etiqueta="Superficie (m²)" htmlFor="blq_sup">
                          <Entrada id="blq_sup" inputMode="decimal" value={bloqueSuperficie} onChange={(e) => setBloqueSuperficie(e.target.value)} />
                        </Campo>
                        <Campo etiqueta="Tipo" htmlFor="blq_tipo">
                          <Entrada id="blq_tipo" value={bloqueTipo} onChange={(e) => setBloqueTipo(e.target.value)} />
                        </Campo>
                      </div>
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
                      <Boton type="button" tamano="chico" cargando={creandoBloque} onClick={() => void crearTodosLotesPendientes()}>
                        Crear {Math.min(figurasSinLote.length, 300)} lote(s) en el plano
                      </Boton>
                    </div>
                  ) : null}

                  {/* Lista buscable de figuras del plano */}
                  <div className="grid gap-2">
                    <Entrada
                      placeholder="Buscar figura o clave de lote…"
                      aria-label="Buscar figura en el plano"
                      value={filtroFigura}
                      onChange={(e) => setFiltroFigura(e.target.value)}
                    />
                    <div className="max-h-60 overflow-y-auto rounded-control border border-borde">
                      {figurasFiltradasLista.length === 0 ? (
                        <p className="p-3 text-center text-xs text-tenue">
                          {mapa.figuras.length === 0 ? 'Usa "Manzana en cuadrícula" o "Polígono libre" para trazar lotes.' : 'Sin coincidencias.'}
                        </p>
                      ) : (
                        <ul className="divide-y divide-borde text-xs">
                          {figurasFiltradasLista.slice(0, 120).map((f) => {
                            const l = porFigura.get(f.id)
                            return (
                              <li key={f.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFiguraSel(f.id)
                                    setTextoSel(null)
                                    setHerramienta('seleccionar')
                                  }}
                                  className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left hover:bg-fondo"
                                >
                                  <span className="font-mono font-semibold text-texto">{l ? l.clave : f.id}</span>
                                  <span className={l ? 'text-exito font-medium' : 'text-aviso font-medium'}>
                                    {l ? `${l.superficieM2} m²` : 'Sin lote'}
                                  </span>
                                </button>
                              </li>
                            )
                          })}
                        </ul>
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
