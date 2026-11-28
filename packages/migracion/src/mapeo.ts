/**
 * @module @ruiz/migracion/mapeo
 * Funciones puras de transformación de catálogos, estatus y conversión exacta de montos legados a centavos.
 */
import type { Centavos } from '@ruiz/dominio'

/**
 * Convierte un monto `numeric` del sistema viejo (texto o número) a centavos enteros.
 * Rechaza valores con más de 2 decimales (principio 4 de migracion-datos-ruiz).
 */
export function convertirCentavos(valor: string | number | null | undefined): { ok: true; centavos: Centavos } | { ok: false; motivo: string } {
  if (valor === null || valor === undefined || String(valor).trim() === '') {
    return { ok: false, motivo: 'Monto nulo o vacío' }
  }
  const texto = String(valor).trim().replace(/,/g, '')
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(texto)
  if (!m) return { ok: false, motivo: `Formato numérico inválido: "${texto}"` }
  const dec = m[3] ?? ''
  if (dec.length > 2 && !/^0+$/.test(dec.slice(2))) {
    return { ok: false, motivo: `Monto con más de 2 decimales (${texto}): requiere revisión` }
  }
  const pesos = Number(m[2])
  const cts = Number((dec.slice(0, 2)).padEnd(2, '0'))
  const total = (m[1] === '-' ? -1 : 1) * (pesos * 100 + cts)
  if (!Number.isSafeInteger(total)) return { ok: false, motivo: 'Monto fuera de rango entero seguro' }
  return { ok: true, centavos: total }
}

export function mapearEstadoDesarrollo(e: string | null | undefined): 'activo' | 'vendido' | null {
  if (e === 'A') return 'activo'
  if (e === 'V') return 'vendido'
  return null
}

export function mapearEstadoLote(e: string | null | undefined): 'disponible' | 'apartado' | 'vendido' | 'bloqueado' | 'no_disponible' | null {
  switch (e) {
    case 'D':
      return 'disponible'
    case 'A':
      return 'apartado'
    case 'V':
      return 'vendido'
    case 'B':
      return 'bloqueado'
    case 'N':
      return 'no_disponible'
    default:
      return null
  }
}

export function mapearEstadoVenta(e: string | null | undefined): 'apartada' | 'en_enganche' | 'activa' | 'liquidada' | 'cancelada' | null {
  switch (e) {
    case 'P':
      return 'apartada'
    case 'E':
      return 'en_enganche'
    case 'A':
      return 'activa'
    case 'V':
      return 'liquidada'
    case 'C':
      return 'cancelada'
    default:
      return null
  }
}

export function mapearEstadoPago(e: string | null | undefined): 'vigente' | 'cancelado' | null {
  if (e === 'P') return 'vigente'
  if (e === 'C') return 'cancelado'
  return null
}

export function mapearFormaPago(
  f: number | string | null | undefined,
): 'efectivo' | 'transferencia' | 'cheque' | 'tarjeta' | 'deposito' | 'ruta_cobranza' | null {
  if (f === null || f === undefined) return null
  const texto = String(f).trim().toLowerCase()
  if (!texto) return null
  switch (texto) {
    case '1':
    case 'efectivo':
      return 'efectivo'
    case '2':
    case 'transferencia':
      return 'transferencia'
    case '3':
    case 'cheque':
      return 'cheque'
    case '4':
    case 'tarjeta':
      return 'tarjeta'
    case '5':
    case 'deposito':
      return 'deposito'
    case '6':
    case 'ruta_cobranza':
      return 'ruta_cobranza'
    default:
      return null
  }
}

export function mapearEstadoDevolucion(
  e: string | null | undefined,
): { estado: 'pendiente' | 'parcial' | 'pagada' | 'cancelada'; requiereRevision: boolean } {
  const norm = e?.trim().toUpperCase() ?? ''
  if (norm === 'P' || norm === 'PENDIENTE') return { estado: 'pendiente', requiereRevision: false }
  if (norm === 'PARCIAL') return { estado: 'parcial', requiereRevision: false }
  if (norm === 'A' || norm === 'G' || norm === 'PAGADA') return { estado: 'pagada', requiereRevision: false }
  if (norm === 'C' || norm === 'X' || norm === 'CANCELADA') return { estado: 'cancelada', requiereRevision: false }
  return { estado: 'pendiente', requiereRevision: Boolean(norm) }
}

export function normalizarFechaIso(valor: string | null | undefined): string | null {
  if (!valor) return null
  const limpio = valor.trim().slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(limpio) ? limpio : null
}

export function normalizarReferencia(ref: string | null | undefined): string | null {
  const t = ref?.trim()
  return t ? t : null
}

export function mapearEstadoConvenio(e: string | null | undefined): { estado: 'vigente' | 'cumplido' | 'incumplido' | 'cancelado'; requiereRevision: boolean } | null {
  if (e === 'V') return { estado: 'vigente', requiereRevision: false }
  if (e === 'C') return { estado: 'cumplido', requiereRevision: false }
  if (e === 'X') return { estado: 'incumplido', requiereRevision: true } // A-16: X mezclaba incumplido y cancelado
  return null
}

export function contieneHtmlSospechoso(valor: string | null | undefined): boolean {
  return Boolean(valor && /[<>]/.test(valor))
}

export function referenciaSospechosaPasarela(ref: string | null | undefined): boolean {
  if (!ref) return false
  return ref.includes('#') || ref.includes('/') || ref.includes('..') || ref.includes('%')
}
