/**
 * @module @ruiz/dominio/finanzas/devoluciones
 * Cálculo puro de reembolsos al cancelar una venta formalizada conforme a la política de umbral del 20%.
 */
import { type Centavos, centavos, repartir } from '../dinero'
import { ErrorDeNegocio } from '../errores'
import { type FechaISO, sumarMesesAnclado } from '../fechas'
import { POLITICA_FINANCIERA_VIGENTE, type PoliticaDevolucion } from './politicas'

export interface ParcialidadDevolucionPlan {
  numero: number
  fechaProgramada: FechaISO
  montoCentavos: Centavos
}

export interface ResultadoDevolucion {
  aplica: boolean
  montoTotalCentavos: Centavos
  reglaAplicada: string
  parcialidades: ParcialidadDevolucionPlan[]
}

/**
 * Regla parametrizable de devolución al cancelar (pregunta abierta 5):
 * Con la política vigente (`v1: 20% del precio si pagado > 20%`), si lo pagado supera
 * estrictamente el 20% del precio, se devuelve el 20% del precio en N parcialidades mensuales.
 */
export function calcularDevolucion(p: {
  precioCentavos: Centavos
  totalPagadoCentavos: Centavos
  numeroParcialidades?: number
  primeraFecha?: FechaISO
  politica?: PoliticaDevolucion
}): ResultadoDevolucion {
  const precio = centavos(p.precioCentavos)
  const pagado = centavos(p.totalPagadoCentavos)
  if (precio <= 0) throw new ErrorDeNegocio('precio_invalido', 'El precio debe ser mayor que cero.')
  if (pagado < 0) throw new ErrorDeNegocio('monto_invalido', 'El total pagado no puede ser negativo.')

  const pol = p.politica ?? POLITICA_FINANCIERA_VIGENTE.devolucion
  const aplica = pagado * 100 > precio * pol.umbralPctSobrePrecio
  if (!aplica) {
    return { aplica: false, montoTotalCentavos: 0, reglaAplicada: pol.version, parcialidades: [] }
  }

  const base = pol.base === 'pagado' ? pagado : precio
  const montoTotalCentavos = Math.round((base * pol.porcentajeDevolucionSobrePrecio) / 100)
  if (montoTotalCentavos <= 0) {
    return { aplica: false, montoTotalCentavos: 0, reglaAplicada: pol.version, parcialidades: [] }
  }

  const partes = p.numeroParcialidades ?? 1
  if (!Number.isSafeInteger(partes) || partes < 1 || partes > 60) {
    throw new ErrorDeNegocio('parcialidades_invalidas', 'Las parcialidades de devolución deben ser entre 1 y 60.')
  }
  if (!p.primeraFecha) {
    throw new ErrorDeNegocio('fecha_requerida', 'Indica la primera fecha programada de devolución.')
  }

  const montos = repartir(montoTotalCentavos, partes)
  const parcialidades = montos.map((montoCentavos, i) => ({
    numero: i + 1,
    fechaProgramada: sumarMesesAnclado(p.primeraFecha!, i),
    montoCentavos,
  }))

  return { aplica: true, montoTotalCentavos, reglaAplicada: pol.version, parcialidades }
}
