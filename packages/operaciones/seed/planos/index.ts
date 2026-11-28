/**
 * @module @ruiz/operaciones/seed/planos
 * Extractor y calculador geométrico de planimetrías CAD/SVG reales para poblar lotes,
 * polígonos y superficies estimadas durante el seed de desarrollos.
 */

import { readFileSync } from 'node:fs'
import { mapaDesdeSvg } from '../../src/catalogo/mapa-svg'

interface MetricaFigura {
  id: string
  area: number
  cx: number
  cy: number
}

const INF_PUEBLOS_BARRANCA = new Set([
  'path21',
  'path253',
  'zona-donacion',
  'areadereserva',
  'areadereserva-2',
  'zona-verde-1',
  'zona-verde-2',
  'zona-verde-3',
  'zona-verde-4',
  'zona-verde-5',
])

const TOKENS_PATH = /[a-zA-Z]|[-+]?\d*\.?\d+(?:e[-+]?\d+)?/g

/**
 * Calcula área poligonal (fórmula del cordón) y centroide aproximado desde el atributo `d` de un SVG.
 */
function metricasDePath(id: string, d: string): MetricaFigura {
  const tokens = d.match(TOKENS_PATH) ?? []
  let i = 0
  let cmd = ''
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  const pts: [number, number][] = []
  const siguiente = () => Number(tokens[i++] ?? 0)

  while (i < tokens.length) {
    const tk = tokens[i]
    if (!tk) break
    if (/^[a-zA-Z]$/.test(tk)) {
      cmd = tk
      i++
      if (cmd === 'z' || cmd === 'Z') {
        x = sx
        y = sy
        continue
      }
    }
    if (cmd === 'M') {
      x = siguiente()
      y = siguiente()
      sx = x
      sy = y
      pts.push([x, y])
      cmd = 'L'
    } else if (cmd === 'm') {
      x += siguiente()
      y += siguiente()
      sx = x
      sy = y
      pts.push([x, y])
      cmd = 'l'
    } else if (cmd === 'L') {
      x = siguiente()
      y = siguiente()
      pts.push([x, y])
    } else if (cmd === 'l') {
      x += siguiente()
      y += siguiente()
      pts.push([x, y])
    } else if (cmd === 'H') {
      x = siguiente()
      pts.push([x, y])
    } else if (cmd === 'h') {
      x += siguiente()
      pts.push([x, y])
    } else if (cmd === 'V') {
      y = siguiente()
      pts.push([x, y])
    } else if (cmd === 'v') {
      y += siguiente()
      pts.push([x, y])
    } else if (cmd === 'C') {
      siguiente()
      siguiente()
      siguiente()
      siguiente()
      x = siguiente()
      y = siguiente()
      pts.push([x, y])
    } else if (cmd === 'c') {
      siguiente()
      siguiente()
      siguiente()
      siguiente()
      x += siguiente()
      y += siguiente()
      pts.push([x, y])
    } else if (cmd === 'S' || cmd === 'Q') {
      siguiente()
      siguiente()
      x = siguiente()
      y = siguiente()
      pts.push([x, y])
    } else if (cmd === 's' || cmd === 'q') {
      siguiente()
      siguiente()
      x += siguiente()
      y += siguiente()
      pts.push([x, y])
    } else if (cmd === 'A') {
      siguiente()
      siguiente()
      siguiente()
      siguiente()
      siguiente()
      x = siguiente()
      y = siguiente()
      pts.push([x, y])
    } else if (cmd === 'a') {
      siguiente()
      siguiente()
      siguiente()
      siguiente()
      siguiente()
      x += siguiente()
      y += siguiente()
      pts.push([x, y])
    } else {
      break
    }
  }

  if (pts.length < 3) return { id, area: 120, cx: 0, cy: 0 }
  let suma = 0
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (let j = 0; j < pts.length; j++) {
    const p1 = pts[j]
    const p2 = pts[(j + 1) % pts.length]
    if (!p1 || !p2) continue
    const [x1, y1] = p1
    const [x2, y2] = p2
    suma += x1 * y2 - x2 * y1
    if (x1 < minX) minX = x1
    if (x1 > maxX) maxX = x1
    if (y1 < minY) minY = y1
    if (y1 > maxY) maxY = y1
  }
  return { id, area: Math.abs(suma) / 2, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 }
}

/** Genera medidas y colindancias realistas (4 puntos cardinales) congruentes con la superficie en m². */
function linderosDeLote(superficieM2: number, vialidad: string, prefijoLote: string, numeroActual: number): string[] {
  const frente = Math.max(7.5, Math.min(14, Math.round(Math.sqrt(superficieM2 * 0.45) * 2) / 2))
  const fondo = Math.max(12, Math.round((superficieM2 / frente) * 100) / 100)
  const fTxt = frente.toFixed(2)
  const dTxt = fondo.toFixed(2)
  const ant = Math.max(1, numeroActual - 1)
  const sig = numeroActual + 1
  return [
    'OTRU ASOCIADOS S.A. DE C.V.',
    fTxt,
    vialidad,
    fTxt,
    `Lote posterior ${prefijoLote}-${sig + 10}`,
    dTxt,
    `Lote ${prefijoLote}-${sig}`,
    dTxt,
    numeroActual > 1 ? `Lote ${prefijoLote}-${ant}` : 'Área verde y circuito vial',
  ]
}

/**
 * Carga y construye el plano SVG real y el CSV de Pueblos de la Barranca (343 lotes reales).
 */
export function cargarPlanoPueblosBarranca(claveDesarrollo: string, precioBaseM2: number): { svg: string; csv: string } {
  const svg = readFileSync(new URL('./pueblos-barranca.svg', import.meta.url), 'utf8')
  const mapa = mapaDesdeSvg(svg)

  const lotes = mapa.figuras
    .filter((f) => !INF_PUEBLOS_BARRANCA.has(f.id))
    .map((f) => metricasDePath(f.id, f.d))
    .sort((a, b) => a.cy - b.cy || a.cx - b.cx)

  const lineas = [
    'clavedesarrollo,manzana,nolote,superficie,preciopormt2,clavelote,tipolote,estatus,figuramapa,duenio,linderonte,colindanciante,linderosur,colindanciasur,linderoote,colindanciaote,linderopte,colindanciapte',
  ]

  const vialidadesPbar = ['Calle San Antonio', 'Calle San Cristóbal', 'Calle Huaxtla', 'Calle Ixcatán', 'Av. Juanacatlán', 'Av. Huentitán']

  lotes.forEach((lote, idx) => {
    const esPreferente = lote.id.startsWith('N-')
    // Escala real proporcional al polígono dibujado en el plano (aprox. 112 m² a 265 m²).
    const factorArea = esPreferente ? 0.215 : 0.235
    const superficieM2 = Math.max(115, Math.min(295, Math.round(lote.area * factorArea * 10) / 10))
    const manzanaIdx = Math.min(12, Math.floor(lote.cy / 112) + 1)
    const manzana = esPreferente ? 'Norte' : `Mz ${manzanaIdx}`
    const nolote = esPreferente ? lote.id.slice(2) : String(idx + 1).padStart(3, '0')
    const clavelote = esPreferente ? lote.id : `PB-${String(idx + 1).padStart(3, '0')}`
    const tipo = esPreferente ? 'Preferente · Esquina' : idx % 14 === 0 ? 'Comercial' : 'Habitacional'
    const precioM2 = Math.round(precioBaseM2 * (esPreferente ? 1.12 : idx % 14 === 0 ? 1.24 : 1))
    // 10% reservados como segunda etapa ('N'), resto disponible ('D').
    const estatus = idx % 10 === 7 ? 'N' : 'D'
    const vialidad = vialidadesPbar[manzanaIdx % vialidadesPbar.length] ?? 'Calle San Antonio'
    const extrasLote = linderosDeLote(superficieM2, vialidad, 'PB', idx + 1)
    lineas.push([claveDesarrollo, manzana, nolote, superficieM2.toFixed(2), precioM2.toFixed(2), clavelote, tipo, estatus, lote.id, ...extrasLote].join(','))
  })

  return { svg, csv: `${lineas.join('\n')}\n` }
}

/**
 * Carga y construye el plano SVG real y el CSV de Mirador 5B (92 lotes reales sobre traza CAD).
 */
export function cargarPlanoMirador5B(claveDesarrollo: string, precioBaseM2: number): { svg: string; csv: string } {
  const svg = readFileSync(new URL('./mirador-5b.svg', import.meta.url), 'utf8')
  const mapa = mapaDesdeSvg(svg)

  const lotes = mapa.figuras
    .filter((f) => f.id.startsWith('lote-'))
    .map((f) => metricasDePath(f.id, f.d))
    .sort((a, b) => a.id.localeCompare(b.id, 'es'))

  const lineas = [
    'clavedesarrollo,manzana,nolote,superficie,preciopormt2,clavelote,tipolote,estatus,figuramapa,duenio,linderonte,colindanciante,linderosur,colindanciasur,linderoote,colindanciaote,linderopte,colindanciapte',
  ]

  lotes.forEach((lote, idx) => {
    const superficieM2 = Math.max(118, Math.min(370, Math.round(lote.area * 0.0145 * 10) / 10))
    const fila = Math.max(1, Math.min(6, Math.floor(lote.cy / 380) + 1))
    const letraManzana = String.fromCharCode(64 + fila)
    const numTexto = lote.id.replace('lote-', '')
    const esEsquina = superficieM2 >= 210
    const tipo = esEsquina ? 'Comercial · Esquina' : 'Habitacional'
    const precioM2 = Math.round(precioBaseM2 * (esEsquina ? 1.16 : 1))
    const estatus = idx % 9 === 5 ? 'N' : 'D'
    const extrasLote = linderosDeLote(superficieM2, 'Camino a Colimilla · Circuito Mirador', 'M5B', idx + 1)
    lineas.push([claveDesarrollo, `Mz ${letraManzana}`, numTexto, superficieM2.toFixed(2), precioM2.toFixed(2), `M5B-${numTexto}`, tipo, estatus, lote.id, ...extrasLote].join(','))
  })

  return { svg, csv: `${lineas.join('\n')}\n` }
}

/**
 * Plano arquitectónico CAD limpio para Jardines de Demostración (conserva exactamente m1-l1..m4-l6 para E2E).
 */
export function planoCadDemostracion(): string {
  const lotes: string[] = []
  const textos: string[] = []
  for (let m = 1; m <= 4; m++) {
    const x0 = 64 + (m - 1) * 184
    textos.push(`<text x="${x0 + 70}" y="82" font-size="11">MZ. 0${m}</text>`)
    for (let l = 1; l <= 6; l++) {
      const y0 = 96 + (l - 1) * 58
      lotes.push(`<rect id="m${m}-l${l}" x="${x0}" y="${y0}" width="140" height="50" />`)
      textos.push(`<text x="${x0 + 10}" y="${y0 + 29}" font-size="10">${m}-${l}</text>`)
    }
  }
  return [
    '<svg viewBox="0 0 860 510" xmlns="http://www.w3.org/2000/svg">',
    '  <rect id="cad-marco" x="18" y="18" width="824" height="474" />',
    '  <path id="vialidad-acceso" d="M 30,48 H 830 V 74 H 30 Z" />',
    '  <path id="vialidad-central-1" d="M 212,74 H 240 V 454 H 212 Z" />',
    '  <path id="vialidad-central-2" d="M 396,74 H 424 V 454 H 396 Z" />',
    '  <path id="vialidad-central-3" d="M 580,74 H 608 V 454 H 580 Z" />',
    '  <path id="zona-verde-central" d="M 64,454 H 756 V 480 H 64 Z" />',
    ...lotes,
    '  <text x="430" y="65" font-size="10">BLVD. JARDINES DE DEMOSTRACIÓN</text>',
    '  <text x="410" y="471" font-size="9">ÁREA VERDE Y SERVICIOS</text>',
    ...textos,
    '</svg>',
  ].join('\n')
}

/**
 * Plano arquitectónico CAD maestro para Valle Sur Residencial (32 lotes alrededor de circuito central y parque).
 */
export function cargarPlanoValleSur(claveDesarrollo: string, precioBaseM2: number): { svg: string; csv: string } {
  const filas: string[] = [
    'clavedesarrollo,manzana,nolote,superficie,preciopormt2,clavelote,tipolote,estatus,figuramapa,duenio,linderonte,colindanciante,linderosur,colindanciasur,linderoote,colindanciaote,linderopte,colindanciapte',
  ]
  const figuras: string[] = [
    '  <rect id="cad-marco" x="18" y="18" width="904" height="584" />',
    '  <path id="vialidad-paseo" d="M 40,42 H 896 V 76 H 40 Z" />',
    '  <path id="vialidad-circuito" d="M 40,280 H 896 V 318 H 40 Z" />',
    '  <path id="vialidad-retorno" d="M 434,76 H 474 V 570 H 434 Z" />',
    '  <path id="zona-verde-parque" d="M 54,506 H 420 V 572 H 54 Z" />',
    '  <path id="zona-amenidad-club" d="M 488,506 H 882 V 572 H 488 Z" />',
  ]
  const textos: string[] = [
    '  <text x="468" y="63" font-size="10">AV. CUMBRES DEL SUR</text>',
    '  <text x="468" y="303" font-size="10">PASEO DEL PARQUE CENTRAL</text>',
    '  <text x="237" y="544" font-size="10">PARQUE LINEAL · ÁREA VERDE</text>',
    '  <text x="685" y="544" font-size="10">CASA CLUB · AMENIDADES</text>',
  ]

  let indice = 0
  const bloques = [
    { mz: 'A', x0: 54, y0: 92, cols: 4, rows: 2, dx: 92, dy: 86 },
    { mz: 'B', x0: 492, y0: 92, cols: 4, rows: 2, dx: 98, dy: 86 },
    { mz: 'C', x0: 54, y0: 332, cols: 4, rows: 2, dx: 92, dy: 80 },
    { mz: 'D', x0: 492, y0: 332, cols: 4, rows: 2, dx: 98, dy: 80 },
  ]

  for (const b of bloques) {
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        indice++
        const x = b.x0 + c * b.dx
        const y = b.y0 + r * b.dy
        const w = b.dx - 8
        const h = b.dy - 8
        const id = `vs-${b.mz.toLowerCase()}-${r * b.cols + c + 1}`
        const nolote = String(r * b.cols + c + 1)
        const superficieM2 = 152 + (b.mz === 'B' || b.mz === 'D' ? 24 : 0) + (c === 0 || c === 3 ? 18 : 0)
        const tipo = c === 0 && r === 0 ? 'Comercial · Esquina' : 'Residencial'
        const precioM2 = Math.round(precioBaseM2 * (tipo.startsWith('Comercial') ? 1.15 : 1))
        const estatus = indice % 8 === 0 ? 'N' : 'D'
        figuras.push(`  <rect id="${id}" x="${x}" y="${y}" width="${w}" height="${h}" />`)
        textos.push(`  <text x="${x + Math.round(w / 2)}" y="${y + Math.round(h / 2) + 4}" font-size="10">${b.mz}-${nolote}</text>`)
        const extrasLote = linderosDeLote(superficieM2, r === 0 ? 'Av. Cumbres del Sur' : 'Paseo del Parque Central', `VS-${b.mz}`, indice)
        filas.push([claveDesarrollo, b.mz, nolote, superficieM2.toFixed(2), precioM2.toFixed(2), `VS-${b.mz}${nolote}`, tipo, estatus, id, ...extrasLote].join(','))
      }
    }
  }

  return {
    svg: ['<svg viewBox="0 0 940 620" xmlns="http://www.w3.org/2000/svg">', ...figuras, ...textos, '</svg>'].join('\n'),
    csv: `${filas.join('\n')}\n`,
  }
}
