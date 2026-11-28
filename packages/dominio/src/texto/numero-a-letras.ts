/**
 * @module @ruiz/dominio/texto/numero-a-letras
 * Conversión de importes en centavos a redacción jurídica mexicana para contratos PDF y recibos.
 */
import { type Centavos, centavos } from '../dinero'

const UNIDADES = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'] as const
const ESPECIALES = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'] as const
const DECENAS = ['', '', 'VEINTI', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'] as const
const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'] as const

function grupo(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'CIEN'
  const c = Math.floor(n / 100)
  const r = n % 100
  const partes: string[] = []
  if (c > 0) partes.push(CENTENAS[c]!)
  if (r >= 10 && r <= 19) partes.push(ESPECIALES[r - 10]!)
  else if (r === 20) partes.push('VEINTE')
  else if (r > 20 && r < 30) partes.push(`VEINTI${UNIDADES[r - 20]}`)
  else {
    const d = Math.floor(r / 10)
    const u = r % 10
    if (d > 0 && u > 0) partes.push(`${DECENAS[d]} Y ${UNIDADES[u]}`)
    else if (d > 0) partes.push(DECENAS[d]!)
    else if (u > 0) partes.push(UNIDADES[u]!)
  }
  return partes.join(' ')
}

function enteroALetras(n: number): string {
  if (n === 0) return 'CERO'
  const millones = Math.floor(n / 1_000_000)
  const restoMillon = n % 1_000_000
  const miles = Math.floor(restoMillon / 1_000)
  const unidades = restoMillon % 1_000
  const partes: string[] = []

  if (millones === 1) partes.push('UN MILLÓN')
  else if (millones > 1) partes.push(`${grupo(millones)} MILLONES`)

  if (miles === 1) partes.push('MIL')
  else if (miles > 1) partes.push(`${grupo(miles)} MIL`)

  if (unidades > 0) partes.push(grupo(unidades))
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
  const texto = `${enteroALetras(pesos)} ${palabraPesos} ${cts}/100 M.N.`
  return negativo ? `MENOS ${texto}` : texto
}
