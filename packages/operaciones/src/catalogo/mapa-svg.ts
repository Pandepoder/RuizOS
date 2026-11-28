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
