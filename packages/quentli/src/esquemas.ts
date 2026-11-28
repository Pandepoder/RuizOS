/**
 * @module @ruiz/quentli/esquemas
 * Validación de identificadores externos de pasarela (`cus_`, `inv_`, `ps_`, `sub_`),
 * normalización de formas de pago y tipos de error sin filtrar detalles internos (PQ-09, PQ-20).
 */
import { z } from 'zod'

/**
 * Validación estricta de identificadores de Quentli (PQ-09):
 * rechaza `#`, `../`, `?`, `%2e` y cualquier carácter que altere rutas HTTP en `fetch`.
 */
export const RE_ID_QUENTLI = /^(inv|ps|cus|sub)_[A-Za-z0-9_]+$/

export function validarIdQuentli(id: string, prefijo?: 'inv' | 'ps' | 'cus' | 'sub'): string {
  if (!RE_ID_QUENTLI.test(id)) {
    throw new ErrorDePasarela('id_invalido', 'Identificador de pasarela inválido.')
  }
  if (prefijo && !id.startsWith(`${prefijo}_`)) {
    throw new ErrorDePasarela('id_tipo_invalido', `Se esperaba un identificador ${prefijo}_.`)
  }
  return id
}

export class ErrorDePasarela extends Error {
  override readonly name = 'ErrorDePasarela'
  constructor(
    readonly codigo: string,
    mensajeSeguro: string,
    readonly detalleInterno?: string,
  ) {
    super(mensajeSeguro)
  }
}

export type FormaPagoQuentli = 'efectivo' | 'transferencia' | 'tarjeta'

export function formaPagoDeQuentli(tipo: unknown): FormaPagoQuentli {
  const t = String(tipo ?? '').toUpperCase()
  if (t === 'TRANSFER' || t === 'SPEI' || t === 'BANK_TRANSFER') return 'transferencia'
  if (t === 'CASH' || t === 'OXXO') return 'efectivo'
  return 'tarjeta'
}

/** Quentli puede devolver metadata como arreglo `[{key, value}]` o como mapa plano `{key: value}`. */
export function leerMetadata(source: unknown): Record<string, string> {
  if (Array.isArray(source)) {
    const pares: [string, string][] = []
    for (const entry of source) {
      if (entry && typeof entry === 'object' && 'key' in entry && 'value' in entry) {
        pares.push([String((entry as { key: unknown }).key), String((entry as { value: unknown }).value)])
      }
    }
    return Object.fromEntries(pares)
  }
  if (source && typeof source === 'object') {
    return Object.fromEntries(Object.entries(source as Record<string, unknown>).map(([k, v]) => [k, String(v ?? '')]))
  }
  return {}
}

export const EsquemaItemQuentli = z.object({
  displayName: z.string().min(1).max(200),
  amountCentavos: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
})

export interface FacturaQuentli {
  id: string
  isPaid: boolean
  amountPaidCentavos: number
  totalAmountCentavos: number
  canceledAt: string | null
  customerId: string | null
  paymentType: FormaPagoQuentli
  metadata: Record<string, string>
}

export interface SesionQuentli {
  id: string
  pagada: boolean
  status: string
  amountPaidCentavos: number
  totalAmountCentavos: number
  paymentType: FormaPagoQuentli
  metadata: Record<string, string>
}
