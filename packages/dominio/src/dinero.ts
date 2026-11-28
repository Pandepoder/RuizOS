/**
 * @module @ruiz/dominio/dinero
 * Primitivas aritméticas en centavos enteros para eliminar errores de punto flotante (M-17).
 * Todas las cantidades financieras del monorepo se calculan y persisten como enteros MXN × 100.
 */
import { ErrorDeNegocio } from './errores'

/** Dinero en centavos enteros. Nunca pesos con decimales. */
export type Centavos = number

export function esCentavos(n: unknown): n is Centavos {
  return typeof n === 'number' && Number.isSafeInteger(n)
}

export function centavos(n: number): Centavos {
  if (!esCentavos(n)) throw new ErrorDeNegocio('monto_invalido', 'El monto debe ser un número entero de centavos.')
  return n
}

export function sumar(montos: readonly Centavos[]): Centavos {
  return centavos(montos.reduce((a, b) => a + centavos(b), 0))
}

/**
 * Reparte `total` en `partes` montos iguales redondeando la base al centavo más
 * cercano; la ÚLTIMA parte absorbe la diferencia. La suma siempre es `total`.
 */
export function repartir(total: Centavos, partes: number): Centavos[] {
  centavos(total)
  if (!Number.isSafeInteger(partes) || partes <= 0) {
    throw new ErrorDeNegocio('partes_invalidas', 'El número de partes debe ser un entero mayor que cero.')
  }
  if (total <= 0) throw new ErrorDeNegocio('monto_invalido', 'El monto a repartir debe ser mayor que cero.')
  const base = Math.round(total / partes)
  const ultima = total - base * (partes - 1)
  if (base <= 0 || ultima <= 0) {
    throw new ErrorDeNegocio('reparto_invalido', 'El monto es demasiado pequeño para repartirlo en tantas partes.')
  }
  return Array.from({ length: partes }, (_, i) => (i === partes - 1 ? ultima : base))
}

const formatoMxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

/** Solo para mostrar. Nunca vuelvas a convertir este texto en número. */
export function formatearMxn(monto: Centavos): string {
  return formatoMxn.format(centavos(monto) / 100)
}
