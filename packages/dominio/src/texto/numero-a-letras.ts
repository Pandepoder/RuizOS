/**
 * @module @ruiz/dominio/texto/numero-a-letras
 * Conversión de importes en centavos a redacción jurídica mexicana para contratos PDF y recibos.
 */
import { type Centavos, centavos } from '../dinero'

const UNIDADES = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'] as const
const ESPECIALES = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'] as const
// M-03: del 21 al 29 llevan acento (VEINTIÚN, VEINTIDÓS, VEINTITRÉS, VEINTISÉIS).
const VEINTIS = ['VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'] as const
const DECENAS = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'] as const
const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'] as const

/** Un billón de pesos: a partir de aquí no se escribe en letras (ningún contrato llega). */
const LIMITE_PESOS = 1_000_000_000_000

function grupo(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'CIEN'
  const c = Math.floor(n / 100)
  const r = n % 100
  const partes: string[] = []
  if (c > 0) partes.push(CENTENAS[c]!)
  if (r >= 10 && r <= 19) partes.push(ESPECIALES[r - 10]!)
  else if (r >= 20 && r < 30) partes.push(VEINTIS[r - 20]!)
  else {
    const d = Math.floor(r / 10)
    const u = r % 10
    if (d > 0 && u > 0) partes.push(`${DECENAS[d]} Y ${UNIDADES[u]}`)
    else if (d > 0) partes.push(DECENAS[d]!)
    else if (u > 0) partes.push(UNIDADES[u]!)
  }
  return partes.join(' ')
}

/** De 1 a 999,999. */
function menorQueUnMillon(n: number): string {
  const miles = Math.floor(n / 1_000)
  const unidades = n % 1_000
  const partes: string[] = []
  if (miles === 1) partes.push('MIL')
  else if (miles > 1) partes.push(`${grupo(miles)} MIL`)
  if (unidades > 0) partes.push(grupo(unidades))
  return partes.join(' ')
}

function enteroALetras(n: number): string {
  if (n === 0) return 'CERO'
  // M-03: antes, desde mil millones se escribía "undefined MILLONES".
  if (n >= LIMITE_PESOS) throw new RangeError('El monto es demasiado grande para escribirlo en letras.')
  const millones = Math.floor(n / 1_000_000)
  const resto = n % 1_000_000
  const partes: string[] = []
  if (millones === 1) partes.push('UN MILLÓN')
  else if (millones > 1) partes.push(`${menorQueUnMillon(millones)} MILLONES`)
  if (resto > 0) partes.push(menorQueUnMillon(resto))
  return partes.join(' ')
}

/** Convierte centavos enteros a texto legal mexicano: `TRESCIENTOS MIL PESOS 00/100 M.N.`. */
export function centavosALetrasMxn(monto: Centavos): string {
  const m = centavos(monto)
  const negativo = m < 0
  const abs = Math.abs(m)
  const pesos = Math.floor(abs / 100)
  const cts = String(abs % 100).padStart(2, '0')
  const palabraPesos = pesos === 1 ? 'PESO' : 'PESOS'
  // M-03: con millones exactos va "DE" ("UN MILLÓN DE PESOS"); con algo más, no ("UN MILLÓN QUINIENTOS MIL PESOS").
  const de = pesos >= 1_000_000 && pesos % 1_000_000 === 0 ? 'DE ' : ''
  const texto = `${enteroALetras(pesos)} ${de}${palabraPesos} ${cts}/100 M.N.`
  return negativo ? `MENOS ${texto}` : texto
}
