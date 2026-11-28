import { ErrorDeNegocio } from '@ruiz/dominio'
import { describe, expect, it } from 'vitest'
import { mapaDesdeSvg } from '../src/catalogo/mapa-svg'

const svg = (cuerpo: string, attrs = 'viewBox="0 0 100 50"') => `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${cuerpo}</svg>`

describe('mapaDesdeSvg', () => {
  it('extrae figuras y textos con sus transformaciones (como exporta Inkscape)', () => {
    const mapa = mapaDesdeSvg(
      svg(`
        <g id="g1" transform="translate(1.5,2)">
          <path id="lote-1" d="m 10,10 20,0 0,20 z" style="fill:#ff0000" />
          <g transform="matrix(0.16,0,0,-0.16,18.6,2266.6)"><path id="lote-2" d="M0 0L5 5Z" transform="rotate(-36.2)"/></g>
          <text x="12" y="20" style="font-size:12.03px;fill:none" transform="scale(2)"><tspan x="12" y="20">M-1</tspan> <tspan>L 7</tspan></text>
        </g>
        <polygon id="poli" points="0,0 10,0 10,10" />
        <rect id="caja" x="1" y="2" width="3" height="4" />`),
    )
    expect(mapa.viewBox).toEqual([0, 0, 100, 50])
    expect(mapa.figuras).toEqual([
      { id: 'lote-1', d: 'm 10,10 20,0 0,20 z', transform: 'translate(1.5,2)' },
      { id: 'lote-2', d: 'M0 0L5 5Z', transform: 'translate(1.5,2) matrix(0.16,0,0,-0.16,18.6,2266.6) rotate(-36.2)' },
      { id: 'poli', d: 'M 0,0 L 10,0 L 10,10 Z' },
      { id: 'caja', d: 'M 1,2 h 3 v 4 h -3 Z' },
    ])
    expect(mapa.textos).toEqual([{ x: 12, y: 20, texto: 'M-1 L 7', tamano: 12.03, transform: 'translate(1.5,2) scale(2)' }])
  })

  it('descarta todo lo que no es geometría: scripts, eventos, enlaces, estilos, imágenes (C-08)', () => {
    const mapa = mapaDesdeSvg(
      svg(`
        <script>alert(document.cookie)</script>
        <style>path{fill:url(https://malo.example/x)}</style>
        <path id="ok" d="M0 0L1 1" onclick="alert(1)" onload="alert(2)" style="fill:url(javascript:alert(3))" />
        <a href="javascript:alert(4)"><path id="dentro-de-enlace" d="M0 0L2 2"/></a>
        <image href="https://malo.example/rastreo.png" width="1" height="1"/>
        <foreignObject><iframe src="https://malo.example"/></foreignObject>
        <use href="#ok"/>
        <text x="1" y="1">&lt;img src=x onerror=alert(5)&gt;</text>`),
    )
    const guardado = JSON.stringify(mapa)
    for (const prohibido of ['script', 'alert', 'onclick', 'onload', 'javascript', 'malo.example', 'iframe', 'href', 'style']) {
      expect(guardado).not.toContain(prohibido)
    }
    // Solo lo que cuelga de <svg> o <g>: lo que venía dentro de un <a> no entra.
    expect(mapa.figuras.map((f) => f.id)).toEqual(['ok'])
    expect(Object.keys(mapa.figuras[0]!)).toEqual(['id', 'd'])
    expect(mapa.textos).toEqual([])
  })

  it('una figura con una ruta que no es geometría se descarta; un id raro se reemplaza', () => {
    const mapa = mapaDesdeSvg(svg(`<path id="x" d="M0 0 url(javascript:1)"/><path id="con espacios&quot;>" d="M0 0L1 1"/><path d="M0 0L3 3"/><path id="figura-3" d="M1 1L2 2"/>`))
    expect(mapa.figuras.map((f) => f.id)).toEqual(['figura-1', 'figura-2', 'figura-3'])
  })

  it.each([
    ['DOCTYPE con entidades', '<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 1 1"><path d="M0 0L1 1"/></svg>'],
    ['no es SVG', '<html><body>hola</body></html>'],
    ['sin figuras', svg('<text x="1" y="1">solo texto</text>')],
    ['sin viewBox ni tamaño', svg('<path d="M0 0L1 1"/>', '')],
    ['transform que no es una transformación', svg('<g transform="translate(1) url(#x)"><path d="M0 0L1 1"/></g>')],
    ['más de 2 MB', svg(`<path d="M0 0L1 1"/><!--${'x'.repeat(2 * 1024 * 1024)}-->`)],
  ])('rechaza: %s', (_caso, entrada) => {
    expect(() => mapaDesdeSvg(entrada)).toThrow(ErrorDeNegocio)
  })

  it('acepta width/height cuando no hay viewBox', () => {
    expect(mapaDesdeSvg(svg('<path d="M0 0L1 1"/>', 'width="768" height="1344px"')).viewBox).toEqual([0, 0, 768, 1344])
  })
})
