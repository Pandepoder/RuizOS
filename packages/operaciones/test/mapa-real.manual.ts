/**
 * Comprobación manual (no corre en CI): pasa un SVG real por el lector y resume el resultado.
 * Uso: pnpm --filter @ruiz/operaciones exec tsx test/mapa-real.manual.ts <ruta.svg>
 */
import { readFileSync } from 'node:fs'
import { mapaDesdeSvg } from '../src/catalogo/mapa-svg'

const ruta = process.argv[2]
if (!ruta) throw new Error('Falta la ruta del SVG')
const mapa = mapaDesdeSvg(readFileSync(ruta, 'utf8'))
console.log({
  viewBox: mapa.viewBox,
  figuras: mapa.figuras.length,
  conTransform: mapa.figuras.filter((f) => f.transform).length,
  textos: mapa.textos.length,
  ejemploFigura: mapa.figuras[0]?.id,
  ejemploTextos: mapa.textos.slice(0, 5).map((t) => t.texto),
  bytesJson: JSON.stringify(mapa).length,
})
