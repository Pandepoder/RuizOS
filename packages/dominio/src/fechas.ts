/**
 * @module @ruiz/dominio/fechas
 * Calendario financiero anclado a `America/Mexico_City` (`YYYY-MM-DD`).
 * Resuelve la deriva de zona horaria UTC al determinar vencimientos y morosidad (A-04, A-06, PQ-19).
 */
import { ErrorDeNegocio } from './errores'

/** Fecha de calendario `YYYY-MM-DD` (un día, no un instante). */
export type FechaISO = string & { readonly __marca: 'FechaISO' }

export const ZONA_MX = 'America/Mexico_City'

const MS_DIA = 86_400_000

function partes(f: FechaISO): [number, number, number] {
  return [Number(f.slice(0, 4)), Number(f.slice(5, 7)), Number(f.slice(8, 10))]
}

function aUtc(f: FechaISO): number {
  const [y, m, d] = partes(f)
  return Date.UTC(y, m - 1, d)
}

function desdeUtc(ms: number): FechaISO {
  const d = new Date(ms)
  const p = (n: number, l = 2) => String(n).padStart(l, '0')
  return `${p(d.getUTCFullYear(), 4)}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}` as FechaISO
}

export function esFechaISO(v: unknown): v is FechaISO {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  return desdeUtc(aUtc(v as FechaISO)) === v // rechaza 2027-02-30
}

export function fechaISO(v: string): FechaISO {
  if (!esFechaISO(v)) throw new ErrorDeNegocio('fecha_invalida', 'La fecha no es válida.')
  return v
}

const formatoMx = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_MX, year: 'numeric', month: '2-digit', day: '2-digit' })

/** La única forma de obtener "hoy": el día de calendario en México para ese instante. */
export function hoyMx(ahora: Date): FechaISO {
  return formatoMx.format(ahora) as FechaISO // en-CA formatea como YYYY-MM-DD
}

/** Días de calendario de `desde` a `hasta` (negativo si `hasta` es anterior). */
export function diasEntre(desde: FechaISO, hasta: FechaISO): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / MS_DIA)
}

export function sumarDias(base: FechaISO, dias: number): FechaISO {
  return desdeUtc(aUtc(base) + dias * MS_DIA)
}

/** Suma meses conservando el día original; si el mes es más corto, usa su último día. */
export function sumarMesesAnclado(base: FechaISO, meses: number): FechaISO {
  const [y, m, d] = partes(base)
  const total = m - 1 + meses
  const anio = y + Math.floor(total / 12)
  const mes = ((total % 12) + 12) % 12
  const ultimoDia = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate()
  return desdeUtc(Date.UTC(anio, mes, Math.min(d, ultimoDia)))
}
