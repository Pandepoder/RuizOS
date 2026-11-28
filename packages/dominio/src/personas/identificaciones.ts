/**
 * @module @ruiz/dominio/personas/identificaciones
 * Validación sintáctica y normalización de CURP, RFC y clave de elector, además de enmascarado seguro.
 */
import { ErrorDeNegocio } from '../errores'

const limpiar = (v: string) => v.trim().toUpperCase().replace(/[\s-]/g, '')

const RE_CURP = /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/
// Persona física (13) o moral (12).
const RE_RFC = /^[A-ZÑ&]{3,4}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[A-Z\d]{2}[A\d]$/
const RE_CLAVE_ELECTOR = /^[A-Z]{6}\d{8}[HM]\d{3}$/

/** Valida el FORMATO (no consulta RENAPO ni el SAT) y devuelve el valor normalizado en mayúsculas. */
export function normalizarCurp(valor: string): string {
  const v = limpiar(valor)
  if (!RE_CURP.test(v)) throw new ErrorDeNegocio('curp_invalida', 'La CURP no tiene un formato válido (18 caracteres).')
  return v
}

export function normalizarRfc(valor: string): string {
  const v = limpiar(valor)
  if (!RE_RFC.test(v)) throw new ErrorDeNegocio('rfc_invalido', 'El RFC no tiene un formato válido (12 o 13 caracteres).')
  return v
}

export function normalizarClaveElector(valor: string): string {
  const v = limpiar(valor)
  if (!RE_CLAVE_ELECTOR.test(v)) throw new ErrorDeNegocio('clave_elector_invalida', 'La clave de elector no tiene un formato válido (18 caracteres).')
  return v
}

/** Para mostrar que el dato existe sin revelarlo: "••••••••••••••1234". */
export function enmascarar(valor: string, visibles = 4): string {
  return '•'.repeat(Math.max(0, valor.length - visibles)) + valor.slice(-visibles)
}
