/**
 * @module @ruiz/dominio/catalogo/precio-lote
 * Conversiones exactas de pesos/superficie y fórmula única de valuación de lotes (`BigInt` sin flotantes).
 */
import { type Centavos, centavos } from '../dinero'
import { ErrorDeNegocio } from '../errores'

/**
 * Convierte un texto capturado ("1,250.50", "$1250", "1250.5") a centavos SIN pasar por
 * punto flotante. Acepta coma como separador de miles y punto decimal (formato es-MX).
 */
export function pesosACentavos(texto: string): Centavos {
  const limpio = texto.replace(/[$\s]/g, '').replace(/,(?=\d{3}(\D|$))/g, '')
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(limpio)
  if (!m) throw new ErrorDeNegocio('monto_invalido', 'El monto no es válido. Usa un número como 1250.50.')
  return centavos(Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')))
}

/** Centavos → "1250.50" (para volver a llenar un campo de formulario; para mostrar usa formatearMxn). */
export function centavosAPesos(monto: Centavos): string {
  centavos(monto)
  const abs = Math.abs(monto)
  return `${monto < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

/** Superficie "120.5" → centésimas de m² (12050). Dos decimales como máximo. */
export function superficieACentesimas(texto: string): number {
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(texto.trim().replace(/,(?=\d{3}(\D|$))/g, ''))
  const centesimas = m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : 0
  if (centesimas <= 0) throw new ErrorDeNegocio('superficie_invalida', 'La superficie debe ser un número mayor que cero, con dos decimales como máximo.')
  return centesimas
}

export function centesimasASuperficie(centesimas: number): string {
  return `${Math.floor(centesimas / 100)}.${String(centesimas % 100).padStart(2, '0')}`
}

/**
 * Precio del lote = superficie × precio por m², redondeado al centavo.
 * Única fórmula para el alta, la edición y la carga masiva.
 */
export function calcularPrecioLote(superficieCentesimas: number, precioM2: Centavos): Centavos {
  centavos(precioM2)
  if (!Number.isSafeInteger(superficieCentesimas) || superficieCentesimas <= 0 || precioM2 <= 0) {
    throw new ErrorDeNegocio('precio_invalido', 'La superficie y el precio por m² deben ser mayores que cero.')
  }
  // BigInt: el producto intermedio puede pasar de 2^53 antes de dividir.
  const producto = BigInt(superficieCentesimas) * BigInt(precioM2)
  const precio = (producto + 50n) / 100n
  if (precio > BigInt(Number.MAX_SAFE_INTEGER)) throw new ErrorDeNegocio('precio_invalido', 'El precio resultante es demasiado grande.')
  return Number(precio)
}
