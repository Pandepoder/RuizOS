/**
 * @module @ruiz/operaciones/catalogo/mapa-svg
 * Análisis, saneamiento anti-XSS y vinculación de identificadores de lotes en planos SVG
 * cargados para los desarrollos inmobiliarios.
 */

import type { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { XMLParser } from 'fast-xml-parser'

type MapaDesarrollo = esquema.MapaDesarrollo

export const LIMITE_BYTES_SVG = 2 * 1024 * 1024
const MAX_FIGURAS = 5_000
const MAX_TEXTOS = 2_000

const RE_ID = /^[A-Za-z0-9_.:-]{1,64}$/
const RE_PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]{1,20000}$/
const NUM = String.raw`[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?`
const RE_TRANSFORM = new RegExp(String.raw`^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\(\s*${NUM}(?:[\s,]+${NUM})*\s*\))+\s*$`)
const RE_NUMEROS = new RegExp(NUM, 'g')

type Nodo = Record<string, unknown>

const invalido = (mensaje: string) => new ErrorDeNegocio('mapa_invalido', mensaje)

/**
 * Convierte un SVG (exportado de Inkscape, Illustrator…) en datos: figuras y textos.
 *
 * El SVG crudo NUNCA se guarda ni se inserta en una página (C-08, B-02): de aquí solo sale
 * geometría validada con listas blancas. Scripts, estilos, imágenes, enlaces, manejadores
 * de eventos y cualquier otro elemento o atributo se descartan. El componente `MapaLotes`
 * dibuja el resultado con React.
 */
export function mapaDesdeSvg(svg: string): MapaDesarrollo {
  if (Buffer.byteLength(svg, 'utf8') > LIMITE_BYTES_SVG) throw invalido('El archivo del mapa pesa más de 2 MB.')
  if (/<!DOCTYPE|<!ENTITY/i.test(svg)) throw invalido('El SVG no debe traer DOCTYPE ni entidades.')

  let arbol: Nodo[]
  try {
    arbol = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', processEntities: false, trimValues: true }).parse(svg) as Nodo[]
  } catch {
    throw invalido('El archivo no es un SVG válido.')
  }

  const raiz = arbol.find((n) => 'svg' in n)
  if (!raiz) throw invalido('El archivo no es un SVG válido.')

  const mapa: MapaDesarrollo = { viewBox: leerViewBox(atributos(raiz)), figuras: [], textos: [] }
  const idsUsados = new Set<string>()

  const agregarFigura = (attrs: Record<string, string>, d: string, cadena: string[]) => {
    if (!RE_PATH.test(d)) return
    if (mapa.figuras.length >= MAX_FIGURAS) throw invalido(`El mapa tiene más de ${MAX_FIGURAS} figuras.`)
    let id = attrs.id && RE_ID.test(attrs.id) ? attrs.id : `figura-${mapa.figuras.length + 1}`
    while (idsUsados.has(id)) id = `${id}-${mapa.figuras.length + 1}`
    idsUsados.add(id)
    const transform = conTransform(cadena, attrs.transform).join(' ')
    mapa.figuras.push(transform ? { id, d, transform } : { id, d })
  }

  const recorrer = (nodos: Nodo[], cadena: string[], profundidad: number) => {
    if (profundidad > 30) throw invalido('El SVG tiene demasiados grupos anidados.')
    for (const nodo of nodos) {
      const etiqueta = Object.keys(nodo).find((k) => k !== ':@')
      if (!etiqueta) continue
      const attrs = atributos(nodo)
      const hijos = Array.isArray(nodo[etiqueta]) ? (nodo[etiqueta] as Nodo[]) : []

      if (etiqueta === 'g') recorrer(hijos, conTransform(cadena, attrs.transform), profundidad + 1)
      else if (etiqueta === 'path' && attrs.d) agregarFigura(attrs, attrs.d, cadena)
      else if (etiqueta === 'polygon' || etiqueta === 'polyline') {
        const n = numeros(attrs.points)
        if (n.length >= 4 && n.length % 2 === 0) {
          const puntos = Array.from({ length: n.length / 2 }, (_, i) => `${n[i * 2]},${n[i * 2 + 1]}`)
          agregarFigura(attrs, `M ${puntos.join(' L ')}${etiqueta === 'polygon' ? ' Z' : ''}`, cadena)
        }
      } else if (etiqueta === 'rect') {
        const [x = 0, y = 0] = [numero(attrs.x), numero(attrs.y)]
        const [w, h] = [numero(attrs.width), numero(attrs.height)]
        if (w !== undefined && h !== undefined && w > 0 && h > 0) agregarFigura(attrs, `M ${x},${y} h ${w} v ${h} h ${-w} Z`, cadena)
      } else if (etiqueta === 'text') {
        const texto = textoDe(hijos).slice(0, 80)
        const tspan = hijos.find((h) => 'tspan' in h)
        const x = numero(attrs.x) ?? (tspan ? numero(atributos(tspan).x) : undefined) ?? 0
        const y = numero(attrs.y) ?? (tspan ? numero(atributos(tspan).y) : undefined) ?? 0
        if (texto) {
          if (mapa.textos.length >= MAX_TEXTOS) throw invalido(`El mapa tiene más de ${MAX_TEXTOS} textos.`)
          const transform = conTransform(cadena, attrs.transform).join(' ')
          const tamano = tamanoDeFuente(attrs, tspan ? atributos(tspan) : {})
          mapa.textos.push(transform ? { x, y, texto, tamano, transform } : { x, y, texto, tamano })
        }
      }
      // Todo lo demás (script, style, image, use, foreignObject, a, defs…) se ignora.
    }
  }

  recorrer(raiz.svg as Nodo[], [], 0)
  if (mapa.figuras.length === 0) throw invalido('El SVG no contiene figuras (path, polygon o rect).')
  return mapa
}

function atributos(nodo: Nodo): Record<string, string> {
  const crudos = (nodo[':@'] ?? {}) as Record<string, unknown>
  return Object.fromEntries(Object.entries(crudos).map(([k, v]) => [k, String(v)]))
}

function conTransform(cadena: string[], transform: string | undefined): string[] {
  if (!transform) return cadena
  // Un transform que no pasa la lista blanca invalida el mapa: ignorarlo movería las figuras de lugar.
  if (transform.length > 300 || !RE_TRANSFORM.test(transform)) throw invalido('El SVG usa una transformación no soportada.')
  return [...cadena, transform.trim()]
}

function numeros(texto: string | undefined): number[] {
  return (texto?.match(RE_NUMEROS) ?? []).map(Number).filter(Number.isFinite)
}

function numero(texto: string | undefined): number | undefined {
  if (texto === undefined) return undefined
  const n = Number.parseFloat(texto)
  return Number.isFinite(n) ? n : undefined
}

function leerViewBox(attrs: Record<string, string>): [number, number, number, number] {
  const v = numeros(attrs.viewBox)
  if (v.length === 4 && v[2]! > 0 && v[3]! > 0) return [v[0]!, v[1]!, v[2]!, v[3]!]
  const [w, h] = [numero(attrs.width), numero(attrs.height)]
  if (w && h && w > 0 && h > 0) return [0, 0, w, h]
  throw invalido('El SVG no tiene un viewBox válido.')
}

const ENTIDADES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }

function textoCrudo(nodos: Nodo[]): string {
  let salida = ''
  for (const n of nodos) {
    if ('#text' in n) salida += String(n['#text']) + ' '
    else {
      const etiqueta = Object.keys(n).find((k) => k !== ':@')
      if (etiqueta && Array.isArray(n[etiqueta])) salida += textoCrudo(n[etiqueta] as Nodo[])
    }
  }
  return salida
}

/** Texto de una etiqueta del mapa. Si trae < o > se descarta completo: una etiqueta de lote no los necesita. */
function textoDe(nodos: Nodo[]): string {
  const texto = textoCrudo(nodos)
    .replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => ENTIDADES[e]!)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /[<>]/.test(texto) ? '' : texto
}

function tamanoDeFuente(...fuentes: Record<string, string>[]): number {
  for (const attrs of fuentes) {
    const crudo = attrs['font-size'] ?? /font-size:\s*([\d.]+)/.exec(attrs.style ?? '')?.[1]
    const n = numero(crudo)
    if (n && n > 0 && n < 1000) return n
  }
  return 12
}

export interface EntradaMapaEditable {
  viewBox: [number, number, number, number]
  figuras: { id: string; d: string; transform?: string }[]
  textos: { x: number; y: number; texto: string; tamano: number; transform?: string }[]
  fondo?: { medioId: number; ancho: number; alto: number; opacidad?: number }
}

/**
 * Sanea y valida un mapa editado desde el editor visual del panel administrativo usando
 * exactamente las mismas listas blancas anti-XSS que `mapaDesdeSvg`.
 */
export function validarMapaEditable(entrada: EntradaMapaEditable): MapaDesarrollo {
  const [vx, vy, vw, vh] = entrada.viewBox
  if (
    !Number.isFinite(vx) ||
    !Number.isFinite(vy) ||
    !Number.isFinite(vw) ||
    !Number.isFinite(vh) ||
    vw <= 0 ||
    vh <= 0 ||
    vw > 100_000 ||
    vh > 100_000
  ) {
    throw invalido('Las dimensiones (viewBox) del plano no son válidas.')
  }

  if (entrada.figuras.length > MAX_FIGURAS) {
    throw invalido(`El mapa supera el límite de ${MAX_FIGURAS} figuras.`)
  }
  if (entrada.textos.length > MAX_TEXTOS) {
    throw invalido(`El mapa supera el límite de ${MAX_TEXTOS} etiquetas de texto.`)
  }

  let fondoLimpio: MapaDesarrollo['fondo']
  if (entrada.fondo) {
    const { medioId, ancho, alto, opacidad } = entrada.fondo
    if (
      !Number.isInteger(medioId) ||
      medioId <= 0 ||
      !Number.isFinite(ancho) ||
      !Number.isFinite(alto) ||
      ancho < 50 ||
      alto < 50 ||
      ancho > 20_000 ||
      alto > 20_000
    ) {
      throw invalido('Los metadatos de la imagen base del plano no son válidos.')
    }
    const op = opacidad === undefined ? 1 : Number(opacidad)
    if (!Number.isFinite(op) || op < 0.1 || op > 1) {
      throw invalido('La opacidad de la imagen base debe estar entre 0.1 y 1.')
    }
    fondoLimpio = {
      medioId,
      ancho: Math.round(ancho),
      alto: Math.round(alto),
      opacidad: Math.round(op * 100) / 100,
    }
  }

  const idsUsados = new Set<string>()
  const figuras: MapaDesarrollo['figuras'] = []
  for (const f of entrada.figuras) {
    const idLimpio = f.id.trim()
    const dLimpio = f.d.trim()
    if (!RE_ID.test(idLimpio)) {
      throw invalido(`El identificador de figura "${idLimpio.slice(0, 40)}" tiene caracteres no permitidos.`)
    }
    if (idsUsados.has(idLimpio)) {
      throw invalido(`Hay dos figuras con el mismo identificador "${idLimpio}".`)
    }
    if (!RE_PATH.test(dLimpio)) {
      throw invalido(`La geometría de la figura "${idLimpio}" no es válida.`)
    }
    let transformLimpio: string | undefined
    if (f.transform && f.transform.trim().length > 0) {
      const t = f.transform.trim()
      if (t.length > 300 || !RE_TRANSFORM.test(t)) {
        throw invalido(`La figura "${idLimpio}" tiene una transformación no soportada.`)
      }
      transformLimpio = t
    }
    idsUsados.add(idLimpio)
    figuras.push(transformLimpio ? { id: idLimpio, d: dLimpio, transform: transformLimpio } : { id: idLimpio, d: dLimpio })
  }

  if (figuras.length === 0 && !fondoLimpio) {
    throw invalido('El plano debe tener al menos una figura o una imagen base.')
  }

  const textos: MapaDesarrollo['textos'] = []
  for (const t of entrada.textos) {
    const limpio = t.texto
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
    if (!limpio || /[<>]/.test(limpio)) continue
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y)) continue
    const tamano = Number.isFinite(t.tamano) && t.tamano > 0 && t.tamano <= 400 ? Math.round(t.tamano * 10) / 10 : 14
    let transformLimpio: string | undefined
    if (t.transform && t.transform.trim().length > 0) {
      const tr = t.transform.trim()
      if (tr.length > 300 || !RE_TRANSFORM.test(tr)) {
        throw invalido('Una etiqueta del plano tiene una transformación no soportada.')
      }
      transformLimpio = tr
    }
    textos.push(
      transformLimpio
        ? { x: Math.round(t.x * 100) / 100, y: Math.round(t.y * 100) / 100, texto: limpio, tamano, transform: transformLimpio }
        : { x: Math.round(t.x * 100) / 100, y: Math.round(t.y * 100) / 100, texto: limpio, tamano },
    )
  }

  const mapa: MapaDesarrollo = {
    viewBox: [Math.round(vx * 100) / 100, Math.round(vy * 100) / 100, Math.round(vw * 100) / 100, Math.round(vh * 100) / 100],
    figuras,
    textos,
  }
  if (fondoLimpio) mapa.fondo = fondoLimpio
  return mapa
}
