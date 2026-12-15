'use client'

/**
 * @module admin/lib/plano-cliente
 * Utilidades de cliente para el Editor Visual de Planos:
 * - Conversión de geometría entre polígonos editables (`Punto[]`) y paths SVG saneables.
 * - Generación de cuadrículas de manzanas y numeración inteligente de lotes.
 * - Carga y optimización en navegador de planos en imagen (JPG/PNG/WebP) y PDF (AutoCAD/diseño).
 */

export interface Punto {
  x: number
  y: number
}

const MAX_LADO_IMAGEN = 2400
const MAX_BYTES_DIRECTO = 4_500_000

function redondear(n: number): number {
  return Math.round(n * 10) / 10
}

/** Convierte una lista de vértices en un path SVG cerrado compatible con `validarMapaEditable`. */
export function puntosAPath(puntos: Punto[]): string {
  if (puntos.length < 3) return ''
  const [primero, ...resto] = puntos
  const segmentos = resto.map((p) => `L ${redondear(p.x)},${redondear(p.y)}`).join(' ')
  return `M ${redondear(primero!.x)},${redondear(primero!.y)} ${segmentos} Z`
}

/**
 * Extrae vértices editables si el path está formado por comandos poligonales (`M`, `L`, `H`, `V`, `Z`).
 * Devuelve `null` si el path contiene curvas complejas (`C`, `Q`, `A`) para no deformarlo al editar.
 */
export function pathAPuntos(d: string): Punto[] | null {
  if (/[CcSsQqTtAa]/.test(d)) return null
  const tokens = d.match(/[MmLlHhVvZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)
  if (!tokens) return null

  const puntos: Punto[] = []
  let i = 0
  let cmd = ''
  let cx = 0
  let cy = 0

  const leerNum = (): number | null => {
    const t = tokens[i]
    if (t === undefined || /^[A-Za-z]$/.test(t)) return null
    i++
    const n = Number.parseFloat(t)
    return Number.isFinite(n) ? n : null
  }

  while (i < tokens.length) {
    const t = tokens[i]!
    if (/^[MmLlHhVvZz]$/.test(t)) {
      cmd = t
      i++
      if (cmd === 'Z' || cmd === 'z') continue
    }
    if (!cmd) return null

    if (cmd === 'M' || cmd === 'm' || cmd === 'L' || cmd === 'l') {
      const x = leerNum()
      const y = leerNum()
      if (x === null || y === null) return null
      const relativo = cmd === 'm' || cmd === 'l'
      cx = relativo ? cx + x : x
      cy = relativo ? cy + y : y
      puntos.push({ x: redondear(cx), y: redondear(cy) })
      if (cmd === 'M') cmd = 'L'
      if (cmd === 'm') cmd = 'l'
    } else if (cmd === 'H' || cmd === 'h') {
      const x = leerNum()
      if (x === null) return null
      cx = cmd === 'h' ? cx + x : x
      puntos.push({ x: redondear(cx), y: redondear(cy) })
    } else if (cmd === 'V' || cmd === 'v') {
      const y = leerNum()
      if (y === null) return null
      cy = cmd === 'v' ? cy + y : y
      puntos.push({ x: redondear(cx), y: redondear(cy) })
    } else {
      return null
    }
  }

  // Quitar último punto si repite exactamente el primero
  if (puntos.length > 3) {
    const a = puntos[0]!
    const b = puntos[puntos.length - 1]!
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.2) puntos.pop()
  }
  return puntos.length >= 3 ? puntos : null
}

/** Calcula el centro geométrico aproximado de cualquier path SVG para mostrar su etiqueta en el editor. */
export function centroidePath(d: string): Punto | null {
  const pts = pathAPuntos(d)
  if (pts && pts.length > 0) {
    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const p of pts) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }
    return { x: redondear((minX + maxX) / 2), y: redondear((minY + maxY) / 2) }
  }
  const nums = (d.match(/[-+]?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number).filter(Number.isFinite)
  if (nums.length < 2) return null
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const x = nums[i]!
    const y = nums[i + 1]!
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return Number.isFinite(minX) ? { x: redondear((minX + maxX) / 2), y: redondear((minY + maxY) / 2) } : null
}

/** Desplaza todos los vértices de un polígono por `(dx, dy)`. */
export function trasladarPuntos(puntos: Punto[], dx: number, dy: number): Punto[] {
  return puntos.map((p) => ({ x: redondear(p.x + dx), y: redondear(p.y + dy) }))
}

/** Sanitiza un identificador para que siempre cumpla `RE_ID` del servidor (`/^[A-Za-z0-9_.:-]{1,64}$/`). */
export function normalizarIdFigura(crudo: string, respaldo = 'Lote'): string {
  const limpio = crudo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_.:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return limpio || respaldo
}

/** Genera un ID único en el mapa (ej. `A-1`, `A-2`, ...). */
export function generarIdUnico(prefijo: string, existentes: Set<string>, numeroInicial = 1): string {
  const base = normalizarIdFigura(prefijo, 'L')
  let n = Math.max(1, numeroInicial)
  while (existentes.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/** Intenta deducir `{ manzana, numero }` desde el ID de una figura (ej. `"A-1"`, `"M2-L14"`, `"B_5"`). */
export function parsearManzanaYNumero(figuraId: string): { manzana: string; numero: string } {
  const mLote = /^M?([A-Za-z0-9]+)[-_. ]+L?(\d+[A-Za-z]?)$/i.exec(figuraId.trim())
  if (mLote) return { manzana: mLote[1]!.toUpperCase(), numero: mLote[2]! }
  const soloNum = /(\d+)$/.exec(figuraId.trim())
  if (soloNum) {
    const pref = figuraId.slice(0, soloNum.index).replace(/[-_.]+$/, '').toUpperCase()
    return { manzana: pref || 'A', numero: soloNum[1]! }
  }
  return { manzana: 'A', numero: '1' }
}

/** Genera una cuadrícula editable de polígonos de lotes para cubrir una manzana entera de golpe. */
export function generarCuadriculaManzana(params: {
  x: number
  y: number
  ancho: number
  alto: number
  filas: number
  columnas: number
  manzana: string
  numeroInicial: number
  existentes: Set<string>
}): { id: string; d: string }[] {
  const filas = Math.max(1, Math.min(40, Math.round(params.filas)))
  const columnas = Math.max(1, Math.min(60, Math.round(params.columnas)))
  const x0 = Math.min(params.x, params.x + params.ancho)
  const y0 = Math.min(params.y, params.y + params.alto)
  const w = Math.abs(params.ancho)
  const h = Math.abs(params.alto)
  if (w < 6 || h < 6) return []

  const pasoX = w / columnas
  const pasoY = h / filas
  const margen = Math.min(pasoX, pasoY) * 0.04
  const usados = new Set(params.existentes)
  const pref = normalizarIdFigura(params.manzana || 'A', 'A')
  const resultado: { id: string; d: string }[] = []

  let num = Math.max(1, Math.round(params.numeroInicial))
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      let id = `${pref}-${num}`
      while (usados.has(id)) {
        num++
        id = `${pref}-${num}`
      }
      usados.add(id)
      num++

      const lx = x0 + c * pasoX + margen
      const ly = y0 + f * pasoY + margen
      const lw = Math.max(2, pasoX - margen * 2)
      const lh = Math.max(2, pasoY - margen * 2)
      const d = puntosAPath([
        { x: lx, y: ly },
        { x: lx + lw, y: ly },
        { x: lx + lw, y: ly + lh },
        { x: lx, y: ly + lh },
      ])
      resultado.push({ id, d })
    }
  }
  return resultado
}

function canvasAArchivo(canvas: HTMLCanvasElement, nombreBase: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(new File([blob], `${nombreBase}.webp`, { type: 'image/webp' }))
          return
        }
        canvas.toBlob((blobPng) => {
          if (!blobPng) {
            reject(new Error('No se pudo convertir el plano a imagen en el navegador.'))
            return
          }
          resolve(new File([blobPng], `${nombreBase}.png`, { type: 'image/png' }))
        }, 'image/png')
      },
      'image/webp',
      0.9,
    )
  })
}

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada. Verifica que sea JPG, PNG o WEBP válido.'))
    img.src = url
  })
}

/**
 * Prepara una imagen de plano (JPG/PNG/WebP): lee dimensiones reales y, si es muy grande
 * o pesada, la optimiza en el navegador a WebP nítido manteniendo proporción exacta.
 */
export async function prepararImagenPlano(archivo: File): Promise<{ archivo: File; ancho: number; alto: number }> {
  const url = URL.createObjectURL(archivo)
  try {
    const img = await cargarImagen(url)
    const wOrig = img.naturalWidth
    const hOrig = img.naturalHeight
    if (wOrig < 100 || hOrig < 100) {
      throw new Error('La imagen del plano es demasiado pequeña (mínimo 100×100 px).')
    }

    const ladoMax = Math.max(wOrig, hOrig)
    const necesitaOptimizar =
      ladoMax > MAX_LADO_IMAGEN ||
      archivo.size > MAX_BYTES_DIRECTO ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)

    if (!necesitaOptimizar) {
      return { archivo, ancho: wOrig, alto: hOrig }
    }

    const escala = ladoMax > MAX_LADO_IMAGEN ? MAX_LADO_IMAGEN / ladoMax : 1
    const ancho = Math.max(100, Math.round(wOrig * escala))
    const alto = Math.max(100, Math.round(hOrig * escala))
    const canvas = document.createElement('canvas')
    canvas.width = ancho
    canvas.height = alto
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('El navegador no pudo inicializar el lienzo para optimizar la imagen.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, ancho, alto)
    ctx.drawImage(img, 0, 0, ancho, alto)

    const base = archivo.name.replace(/\.[^.]+$/, '') || 'plano'
    const optimizado = await canvasAArchivo(canvas, base)
    return { archivo: optimizado, ancho, alto }
  } finally {
    URL.revokeObjectURL(url)
  }
}

interface PdfWorkerGlobal {
  pdfjsWorker?: unknown
}

/**
 * Rasteriza una página de un plano PDF (exportado de AutoCAD, Illustrator, etc.) a una
 * imagen WebP de alta nitidez directamente en el navegador, sin usar workers externos
 * (100 % compatible con la CSP estricta de RuizOS).
 */
export async function convertirPdfAImagenPlano(
  archivo: File,
  pagina = 1,
): Promise<{ archivo: File; ancho: number; alto: number; totalPaginas: number; paginaUsada: number }> {
  // Registrar worker en hilo local para cumplir CSP estricta sin cargar scripts/workers externos
  const g = globalThis as unknown as PdfWorkerGlobal
  if (!g.pdfjsWorker) {
    g.pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.min.mjs')
  }
  const pdfjs = await import('pdfjs-dist')
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  const tarea = pdfjs.getDocument({
    data: bytes,
    useSystemFonts: true,
  })
  const doc = await tarea.promise
  try {
    const totalPaginas = doc.numPages
    const paginaUsada = Math.max(1, Math.min(totalPaginas, Math.round(pagina)))
    const page = await doc.getPage(paginaUsada)
    const baseVp = page.getViewport({ scale: 1 })
    const ladoBase = Math.max(baseVp.width, baseVp.height, 1)
    const escala = Math.max(1, Math.min(3.5, MAX_LADO_IMAGEN / ladoBase))
    const vp = page.getViewport({ scale: escala })

    const ancho = Math.max(100, Math.round(vp.width))
    const alto = Math.max(100, Math.round(vp.height))
    const canvas = document.createElement('canvas')
    canvas.width = ancho
    canvas.height = alto
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('El navegador no pudo renderizar la página del PDF.')

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, ancho, alto)

    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise
    const base = archivo.name.replace(/\.[^.]+$/, '') || 'plano-pdf'
    const imagen = await canvasAArchivo(canvas, `${base}-p${paginaUsada}`)
    return { archivo: imagen, ancho, alto, totalPaginas, paginaUsada }
  } finally {
    await tarea.destroy()
  }
}
