/**
 * @module @ruiz/operaciones/catalogo/csv
 * Serialización y parseo estricto de archivos CSV UTF-8 (con BOM para Excel)
 * y saneamiento contra inyección de fórmulas en celdas exportadas.
 */

import { ErrorDeNegocio } from '@ruiz/dominio'

/** Marca de orden de bytes: Excel la necesita para abrir un CSV como UTF-8. */
export const BOM = String.fromCharCode(0xfeff)

/** Decodifica un CSV de Excel: UTF-8 (con o sin BOM) o, si no lo es, Windows-1252. */
export function decodificarCsv(bytes: Uint8Array): string {
  let texto: string
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    texto = new TextDecoder('windows-1252').decode(bytes)
  }
  return texto.replace(/^\uFEFF/, '')
}

/**
 * Lector de CSV (RFC 4180): comillas dobles, comillas escapadas y saltos de línea dentro
 * de un campo. Detecta `,` o `;` por el encabezado. Devuelve filas de texto; no interpreta nada.
 */
export function leerCsv(texto: string, limites: { maxFilas: number; maxColumnas: number }): string[][] {
  const primeraLinea = texto.slice(0, texto.search(/\r?\n|$/))
  const separador = (primeraLinea.match(/;/g)?.length ?? 0) > (primeraLinea.match(/,/g)?.length ?? 0) ? ';' : ','

  const filas: string[][] = []
  let fila: string[] = []
  let campo = ''
  let entreComillas = false

  const cerrarFila = () => {
    fila.push(campo)
    campo = ''
    if (fila.some((c) => c.trim() !== '')) {
      if (fila.length > limites.maxColumnas) throw new ErrorDeNegocio('csv_invalido', `El archivo tiene más de ${limites.maxColumnas} columnas.`)
      filas.push(fila)
      if (filas.length > limites.maxFilas + 1) throw new ErrorDeNegocio('csv_demasiadas_filas', `El archivo tiene más de ${limites.maxFilas} filas.`)
    }
    fila = []
  }

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"'
        i++
      } else if (c === '"') entreComillas = false
      else campo += c
    } else if (c === '"' && campo === '') entreComillas = true
    else if (c === separador) {
      fila.push(campo)
      campo = ''
    } else if (c === '\n') cerrarFila()
    else if (c !== '\r') campo += c
  }
  if (entreComillas) throw new ErrorDeNegocio('csv_invalido', 'El archivo tiene unas comillas sin cerrar.')
  if (campo !== '' || fila.length > 0) cerrarFila()
  return filas
}

/** Texto seguro para escribir en una celda de CSV (también neutraliza fórmulas: =, +, -, @). */
export function celdaCsv(valor: string): string {
  const v = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
  return /[",;\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v
}
