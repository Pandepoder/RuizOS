'use client'

/**
 * @module admin/lib/plano-cliente
 * Motor geométrico y de archivos de cliente para el Editor Visual de Planos:
 * - Formas personalizables de lotes (rectángulo, esquina con chaflán, trapecio, L, polígono libre)
 *   y elementos de urbanización (vialidades, áreas verdes, casa club/amenidades, rotondas).
 * - Imán magnético (rejilla + bordes/esquinas vecinas) y detección real anti-encime de polígonos.
 * - Rotación, volteo, inserción/eliminación de vértices, escalado a metros reales y cálculo de cotas.
 * - Carga/optimización en navegador de imágenes (JPG/PNG/WebP) y PDFs de AutoCAD sin workers externos.
 */

export interface Punto {
  x: number
  y: number
}

export interface CajaBBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
  ancho: number
  alto: number
  cx: number
  cy: number
}

export type TipoElementoDecorativo = 'vialidad' | 'zona-verde' | 'zona-amenidad' | 'rotonda'

const MAX_LADO_IMAGEN = 2400
const MAX_BYTES_DIRECTO = 4_500_000

function redondear(n: number): number {
  return Math.round(n * 10) / 10
}

/**
 * Detecta si una figura corresponde a urbanización/decoración (calle, parque, casa club, rotonda, marco CAD)
 * y por tanto NO debe contarse ni darse de alta como lote vendible.
 */
export function esFiguraDecorativa(id: string): boolean {
  return /^(?:vialidad|avenida|boulevard|circuito|zona-verde|parque|area-verde|areadereserva|zona-donacion|zona-amenidad|rotonda|glorieta|alberca|caseta|cancha|cad-marco|path(?:21|253|800|801|981|1015|1042|1043|1044|4604|4605|4606|4607|5780))/i.test(
    id.trim(),
  )
}

/** Devuelve una etiqueta legible para elementos urbanísticos (no vendibles). */
export function tipoDecorativoDeId(id: string): TipoElementoDecorativo | null {
  const limpio = id.trim().toLowerCase()
  if (/^(?:vialidad|avenida|boulevard|circuito)/.test(limpio)) return 'vialidad'
  if (/^(?:zona-verde|parque|area-verde|areadereserva)/.test(limpio)) return 'zona-verde'
  if (/^(?:rotonda|glorieta)/.test(limpio)) return 'rotonda'
  if (/^(?:zona-donacion|zona-amenidad|alberca|caseta|cancha)/.test(limpio)) return 'zona-amenidad'
  return null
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

/** Calcula caja envolvente de un conjunto de vértices. */
export function cajaEnvolvente(puntos: Punto[]): CajaBBox | null {
  if (puntos.length === 0) return null
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const p of puntos) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  if (!Number.isFinite(minX)) return null
  return {
    minX: redondear(minX),
    minY: redondear(minY),
    maxX: redondear(maxX),
    maxY: redondear(maxY),
    ancho: redondear(maxX - minX),
    alto: redondear(maxY - minY),
    cx: redondear((minX + maxX) / 2),
    cy: redondear((minY + maxY) / 2),
  }
}

/** Calcula el centro geométrico y tamaño aproximado de cualquier path SVG para escalar etiquetas sin desbordar. */
export function cajaDePath(d: string): CajaBBox | null {
  const pts = pathAPuntos(d)
  if (pts) return cajaEnvolvente(pts)
  const nums = (d.match(/[-+]?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number).filter(Number.isFinite)
  if (nums.length < 2) return null
  const extra: Punto[] = []
  for (let i = 0; i + 1 < nums.length; i += 2) {
    extra.push({ x: nums[i]!, y: nums[i + 1]! })
  }
  return cajaEnvolvente(extra)
}

/** Calcula el centro geométrico aproximado de cualquier path SVG para mostrar su etiqueta en el editor. */
export function centroidePath(d: string): Punto | null {
  const caja = cajaDePath(d)
  return caja ? { x: caja.cx, y: caja.cy } : null
}

/** Área de un polígono en unidades cuadradas del lienzo (fórmula de Gauss / Shoelace). */
export function areaPoligonoPx(puntos: Punto[]): number {
  if (puntos.length < 3) return 0
  let suma = 0
  for (let i = 0; i < puntos.length; i++) {
    const a = puntos[i]!
    const b = puntos[(i + 1) % puntos.length]!
    suma += a.x * b.y - b.x * a.y
  }
  return Math.abs(suma) / 2
}

/** Devuelve los lados de un polígono con su punto medio y longitud en unidades del lienzo (para cotas y añadir vértices). */
export function ladosDePoligono(
  puntos: Punto[],
): { idx: number; a: Punto; b: Punto; medio: Punto; longitudPx: number }[] {
  if (puntos.length < 2) return []
  return puntos.map((a, idx) => {
    const b = puntos[(idx + 1) % puntos.length]!
    return {
      idx,
      a,
      b,
      medio: { x: redondear((a.x + b.x) / 2), y: redondear((a.y + b.y) / 2) },
      longitudPx: Math.hypot(b.x - a.x, b.y - a.y),
    }
  })
}

/** Desplaza todos los vértices de un polígono por `(dx, dy)`. */
export function trasladarPuntos(puntos: Punto[], dx: number, dy: number): Punto[] {
  return puntos.map((p) => ({ x: redondear(p.x + dx), y: redondear(p.y + dy) }))
}

/** Rota un polígono alrededor de su centro por `grados` sexagesimales. */
export function rotarPuntos(puntos: Punto[], grados: number): Punto[] {
  const caja = cajaEnvolvente(puntos)
  if (!caja) return puntos
  const rad = (grados * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return puntos.map((p) => {
    const dx = p.x - caja.cx
    const dy = p.y - caja.cy
    return {
      x: redondear(caja.cx + dx * cos - dy * sin),
      y: redondear(caja.cy + dx * sin + dy * cos),
    }
  })
}

/** Refleja un polígono horizontal o verticalmente respecto a su centro. */
export function voltearPuntos(puntos: Punto[], eje: 'h' | 'v'): Punto[] {
  const caja = cajaEnvolvente(puntos)
  if (!caja) return puntos
  return puntos.map((p) => ({
    x: eje === 'h' ? redondear(caja.cx * 2 - p.x) : p.x,
    y: eje === 'v' ? redondear(caja.cy * 2 - p.y) : p.y,
  }))
}

/** Escala un polígono desde su esquina superior izquierda (o centro) a un ancho/alto exacto en unidades SVG. */
export function escalarPuntosATamano(puntos: Punto[], nuevoAncho: number, nuevoAlto: number): Punto[] {
  const caja = cajaEnvolvente(puntos)
  if (!caja || caja.ancho <= 0.5 || caja.alto <= 0.5) return puntos
  const sx = Math.max(4, nuevoAncho) / caja.ancho
  const sy = Math.max(4, nuevoAlto) / caja.alto
  return puntos.map((p) => ({
    x: redondear(caja.minX + (p.x - caja.minX) * sx),
    y: redondear(caja.minY + (p.y - caja.minY) * sy),
  }))
}

/** Inserta un nuevo vértice en el punto medio de la arista `aristaIdx` para dar forma personalizada al lote. */
export function insertarVerticeEnArista(puntos: Punto[], aristaIdx: number): Punto[] {
  if (puntos.length < 3 || aristaIdx < 0 || aristaIdx >= puntos.length) return puntos
  const a = puntos[aristaIdx]!
  const b = puntos[(aristaIdx + 1) % puntos.length]!
  const nuevo: Punto = { x: redondear((a.x + b.x) / 2), y: redondear((a.y + b.y) / 2) }
  const copia = [...puntos]
  copia.splice(aristaIdx + 1, 0, nuevo)
  return copia
}

/** Elimina un vértice si el polígono mantiene al menos 3 esquinas válidas. */
export function eliminarVertice(puntos: Punto[], verticeIdx: number): Punto[] {
  if (puntos.length <= 3 || verticeIdx < 0 || verticeIdx >= puntos.length) return puntos
  return puntos.filter((_, i) => i !== verticeIdx)
}

// ---------------------------------------------------------------------------
// Biblioteca de formas editables (todas generan polígonos editables vértice a vértice)
// ---------------------------------------------------------------------------

/** Lote rectangular clásico (4 esquinas). */
export function crearRectangulo(x: number, y: number, ancho: number, alto: number): Punto[] {
  return [
    { x: redondear(x), y: redondear(y) },
    { x: redondear(x + ancho), y: redondear(y) },
    { x: redondear(x + ancho), y: redondear(y + alto) },
    { x: redondear(x), y: redondear(y + alto) },
  ]
}

/** Lote en esquina con chaflán arquitectónico (5 vértices). */
export function crearEsquinaChaflan(
  x: number,
  y: number,
  ancho: number,
  alto: number,
  esquina: 'se' | 'so' | 'ne' | 'no' = 'se',
): Punto[] {
  const corte = Math.max(6, Math.min(ancho, alto) * 0.28)
  if (esquina === 'no') {
    return [
      { x: redondear(x + corte), y: redondear(y) },
      { x: redondear(x + ancho), y: redondear(y) },
      { x: redondear(x + ancho), y: redondear(y + alto) },
      { x: redondear(x), y: redondear(y + alto) },
      { x: redondear(x), y: redondear(y + corte) },
    ]
  }
  if (esquina === 'ne') {
    return [
      { x: redondear(x), y: redondear(y) },
      { x: redondear(x + ancho - corte), y: redondear(y) },
      { x: redondear(x + ancho), y: redondear(y + corte) },
      { x: redondear(x + ancho), y: redondear(y + alto) },
      { x: redondear(x), y: redondear(y + alto) },
    ]
  }
  if (esquina === 'so') {
    return [
      { x: redondear(x), y: redondear(y) },
      { x: redondear(x + ancho), y: redondear(y) },
      { x: redondear(x + ancho), y: redondear(y + alto) },
      { x: redondear(x + corte), y: redondear(y + alto) },
      { x: redondear(x), y: redondear(y + alto - corte) },
    ]
  }
  return [
    { x: redondear(x), y: redondear(y) },
    { x: redondear(x + ancho), y: redondear(y) },
    { x: redondear(x + ancho), y: redondear(y + alto - corte) },
    { x: redondear(x + ancho - corte), y: redondear(y + alto) },
    { x: redondear(x), y: redondear(y + alto) },
  ]
}

/** Lote trapecio / irregular con frente más angosto o sesgado (4 vértices editables). */
export function crearTrapecio(x: number, y: number, ancho: number, alto: number): Punto[] {
  const sesgo = ancho * 0.16
  return [
    { x: redondear(x + sesgo), y: redondear(y) },
    { x: redondear(x + ancho - sesgo * 0.4), y: redondear(y) },
    { x: redondear(x + ancho), y: redondear(y + alto) },
    { x: redondear(x), y: redondear(y + alto) },
  ]
}

/** Lote en L / escuadra (6 vértices editables). */
export function crearLoteEnL(x: number, y: number, ancho: number, alto: number): Punto[] {
  return [
    { x: redondear(x), y: redondear(y) },
    { x: redondear(x + ancho * 0.56), y: redondear(y) },
    { x: redondear(x + ancho * 0.56), y: redondear(y + alto * 0.48) },
    { x: redondear(x + ancho), y: redondear(y + alto * 0.48) },
    { x: redondear(x + ancho), y: redondear(y + alto) },
    { x: redondear(x), y: redondear(y + alto) },
  ]
}

/** Polígono circular / elíptico suave (rotondas, glorietas, áreas verdes circulares). */
export function crearCirculoPoligono(x: number, y: number, ancho: number, alto: number, lados = 20): Punto[] {
  const cx = x + ancho / 2
  const cy = y + alto / 2
  const rx = Math.max(4, ancho / 2)
  const ry = Math.max(4, alto / 2)
  const pts: Punto[] = []
  for (let i = 0; i < lados; i++) {
    const ang = (i * 2 * Math.PI) / lados
    pts.push({ x: redondear(cx + rx * Math.cos(ang)), y: redondear(cy + ry * Math.sin(ang)) })
  }
  return pts
}

// ---------------------------------------------------------------------------
// Imán magnético (snap) y motor anti-encime de lotes
// ---------------------------------------------------------------------------

/** Ajusta un punto al imán de vértices vecinos y/o a la rejilla del plano, devolviendo guías de alineación. */
export function ajustarConIman(
  pt: Punto,
  verticesVecinos: Punto[],
  opciones: { activo: boolean; pasoRejilla: number; tolerancia: number },
): { punto: Punto; guiaX?: number; guiaY?: number } {
  if (!opciones.activo) return { punto: { x: redondear(pt.x), y: redondear(pt.y) } }

  let x = pt.x
  let y = pt.y
  let guiaX: number | undefined
  let guiaY: number | undefined

  // 1. Imán exacto a esquina vecina cercana
  let mejorDist = opciones.tolerancia
  let esquinaSnap: Punto | null = null
  for (const v of verticesVecinos) {
    const d = Math.hypot(v.x - pt.x, v.y - pt.y)
    if (d < mejorDist) {
      mejorDist = d
      esquinaSnap = v
    }
  }
  if (esquinaSnap) {
    return {
      punto: { x: redondear(esquinaSnap.x), y: redondear(esquinaSnap.y) },
      guiaX: esquinaSnap.x,
      guiaY: esquinaSnap.y,
    }
  }

  // 2. Alineación a guías horizontales / verticales de vértices vecinos
  let mejorDx = opciones.tolerancia * 0.85
  let mejorDy = opciones.tolerancia * 0.85
  for (const v of verticesVecinos) {
    const dx = Math.abs(v.x - pt.x)
    if (dx < mejorDx) {
      mejorDx = dx
      x = v.x
      guiaX = v.x
    }
    const dy = Math.abs(v.y - pt.y)
    if (dy < mejorDy) {
      mejorDy = dy
      y = v.y
      guiaY = v.y
    }
  }

  // 3. Rejilla limpia en el eje que no haya hecho snap a vecino
  const paso = Math.max(1, opciones.pasoRejilla)
  if (guiaX === undefined) x = Math.round(x / paso) * paso
  if (guiaY === undefined) y = Math.round(y / paso) * paso

  return {
    punto: { x: redondear(x), y: redondear(y) },
    ...(guiaX !== undefined ? { guiaX } : {}),
    ...(guiaY !== undefined ? { guiaY } : {}),
  }
}

function encogerPoligono(puntos: Punto[], factor = 0.94): Punto[] {
  const caja = cajaEnvolvente(puntos)
  if (!caja) return puntos
  return puntos.map((p) => ({
    x: caja.cx + (p.x - caja.cx) * factor,
    y: caja.cy + (p.y - caja.cy) * factor,
  }))
}

function puntoEnPoligono(pt: Punto, poli: Punto[]): boolean {
  let dentro = false
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const a = poli[i]!
    const b = poli[j]!
    const cruza = a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y + 1e-9) + a.x
    if (cruza) dentro = !dentro
  }
  return dentro
}

function orientacion(a: Punto, b: Punto, c: Punto): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}

function segmentosCruzanEstrictamente(a1: Punto, a2: Punto, b1: Punto, b2: Punto): boolean {
  const o1 = orientacion(a1, a2, b1)
  const o2 = orientacion(a1, a2, b2)
  const o3 = orientacion(b1, b2, a1)
  const o4 = orientacion(b1, b2, a2)
  return o1 * o2 < 0 && o3 * o4 < 0
}

/**
 * Determina si dos polígonos se enciman realmente en área (encogiendo un 6 % interior
 * para permitir que lotes colindantes compartan lindero sin disparar falsos positivos).
 */
export function poligonosSeEnciman(a: Punto[], b: Punto[]): boolean {
  if (a.length < 3 || b.length < 3) return false
  const boxA = cajaEnvolvente(a)
  const boxB = cajaEnvolvente(b)
  if (!boxA || !boxB) return false
  if (boxA.maxX <= boxB.minX + 1 || boxB.maxX <= boxA.minX + 1 || boxA.maxY <= boxB.minY + 1 || boxB.maxY <= boxA.minY + 1) {
    return false
  }

  const ai = encogerPoligono(a, 0.94)
  const bi = encogerPoligono(b, 0.94)

  // Centroide dentro del otro polígono
  if (puntoEnPoligono({ x: boxA.cx, y: boxA.cy }, bi) || puntoEnPoligono({ x: boxB.cx, y: boxB.cy }, ai)) {
    return true
  }
  // Cualquier vértice interior dentro del otro
  for (const p of ai) {
    if (puntoEnPoligono(p, bi)) return true
  }
  for (const p of bi) {
    if (puntoEnPoligono(p, ai)) return true
  }
  // Cruce estricto de aristas interiores
  for (let i = 0; i < ai.length; i++) {
    const a1 = ai[i]!
    const a2 = ai[(i + 1) % ai.length]!
    for (let j = 0; j < bi.length; j++) {
      const b1 = bi[j]!
      const b2 = bi[(j + 1) % bi.length]!
      if (segmentosCruzanEstrictamente(a1, a2, b1, b2)) return true
    }
  }
  return false
}

/** Devuelve el conjunto de IDs de figuras de lote que actualmente se enciman entre sí. */
export function detectarFigurasEncimadas(figuras: { id: string; d: string }[]): Set<string> {
  const encimadas = new Set<string>()
  const poligonos: { id: string; pts: Punto[] }[] = []
  for (const f of figuras) {
    if (esFiguraDecorativa(f.id)) continue
    const pts = pathAPuntos(f.d)
    if (pts) poligonos.push({ id: f.id, pts })
  }
  for (let i = 0; i < poligonos.length; i++) {
    for (let j = i + 1; j < poligonos.length; j++) {
      if (poligonosSeEnciman(poligonos[i]!.pts, poligonos[j]!.pts)) {
        encimadas.add(poligonos[i]!.id)
        encimadas.add(poligonos[j]!.id)
      }
    }
  }
  return encimadas
}

/**
 * Encuentra la posición más cercana sin encimarse con ningún otro lote (ideal al duplicar o auto-acomodar).
 */
export function encontrarPosicionLibre(
  puntos: Punto[],
  otrosPoligonos: Punto[][],
  separacion = 8,
): Punto[] {
  const caja = cajaEnvolvente(puntos)
  if (!caja) return puntos
  const pasoX = Math.max(12, caja.ancho + separacion)
  const pasoY = Math.max(12, caja.alto + separacion)

  // Probar derecha, abajo, izquierda, arriba y luego anillos cercanos
  const candidatos: [number, number][] = [
    [pasoX, 0],
    [0, pasoY],
    [-pasoX, 0],
    [0, -pasoY],
    [pasoX, pasoY],
    [pasoX * 2, 0],
    [0, pasoY * 2],
    [-pasoX, pasoY],
    [pasoX, -pasoY],
    [pasoX * 2, pasoY],
    [pasoX * 3, 0],
    [0, pasoY * 3],
  ]

  for (const [dx, dy] of candidatos) {
    const movido = trasladarPuntos(puntos, dx, dy)
    const choca = otrosPoligonos.some((otro) => poligonosSeEnciman(movido, otro))
    if (!choca) return movido
  }
  return trasladarPuntos(puntos, pasoX, 0)
}

// ---------------------------------------------------------------------------
// Identificadores y generador de manzanas sin encimes
// ---------------------------------------------------------------------------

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

/** Genera un ID único en el mapa (ej. `A-1`, `A-2`, `vialidad-1`...). */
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

/** Genera una cuadrícula editable limpia de lotes para una manzana con separación configurable y chaflán opcional. */
export function generarCuadriculaManzana(params: {
  x: number
  y: number
  ancho: number
  alto: number
  filas: number
  columnas: number
  manzana: string
  numeroInicial: number
  separacion?: number
  chaflanEsquinas?: boolean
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
  const sepDefault = Math.max(2, Math.min(pasoX, pasoY) * 0.08)
  const sep = params.separacion !== undefined ? Math.max(0, Math.min(Math.min(pasoX, pasoY) * 0.4, params.separacion)) : sepDefault
  const margen = sep / 2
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

      let pts: Punto[]
      if (params.chaflanEsquinas && filas >= 1 && columnas >= 2) {
        if (f === 0 && c === 0) pts = crearEsquinaChaflan(lx, ly, lw, lh, 'no')
        else if (f === 0 && c === columnas - 1) pts = crearEsquinaChaflan(lx, ly, lw, lh, 'ne')
        else if (f === filas - 1 && c === 0) pts = crearEsquinaChaflan(lx, ly, lw, lh, 'so')
        else if (f === filas - 1 && c === columnas - 1) pts = crearEsquinaChaflan(lx, ly, lw, lh, 'se')
        else pts = crearRectangulo(lx, ly, lw, lh)
      } else {
        pts = crearRectangulo(lx, ly, lw, lh)
      }
      resultado.push({ id, d: puntosAPath(pts) })
    }
  }
  return resultado
}

// ---------------------------------------------------------------------------
// Carga y conversión de imágenes / PDF en navegador (100 % CSP-safe)
// ---------------------------------------------------------------------------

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
