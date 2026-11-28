/**
 * @module @ruiz/dominio/finanzas/convenios
 * Reglas puras de reestructura: tabla de amortización del convenio, límite de 3 en 12 meses móviles (A-15)
 * y transición real por cuotas vencidas impagas (A-16).
 */
import { type Centavos, centavos, repartir } from '../dinero'
import { ErrorDeNegocio } from '../errores'
import { type FechaISO, diasEntre, sumarMesesAnclado } from '../fechas'
import type { SaldoCuota } from './aplicacion-pagos'
import { POLITICA_FINANCIERA_VIGENTE, type PoliticaConvenios } from './politicas'

export type EstadoConvenio = 'vigente' | 'cumplido' | 'incumplido' | 'cancelado'

export interface CuotaConvenioPlan {
  numero: number
  fechaVencimiento: FechaISO
  montoCentavos: Centavos
}

export interface PlanConvenio {
  deudaCuotasCentavos: Centavos
  recargoOriginalCentavos: Centavos
  recargoAcordadoCentavos: Centavos
  condonacionRecargoCentavos: Centavos
  deudaTotalCentavos: Centavos
  montoMensualCentavos: Centavos
  fechaFinEstimada: FechaISO
  cuotas: CuotaConvenioPlan[]
}

/**
 * Calcula un convenio de pago para cuotas vencidas (A-15, A-16):
 * deudaTotal = deudaCuotas + recargoAcordado, repartida en `meses` parcialidades
 * con fechas ancladas desde `fechaInicio`. La última cuota absorbe el redondeo.
 */
export function calcularConvenio(p: {
  deudaCuotasCentavos: Centavos
  recargoOriginalCentavos: Centavos
  recargoAcordadoCentavos: Centavos
  meses: number
  fechaInicio: FechaISO
}): PlanConvenio {
  const deuda = centavos(p.deudaCuotasCentavos)
  const recOrig = centavos(p.recargoOriginalCentavos)
  const recAcordado = centavos(p.recargoAcordadoCentavos)
  if (deuda <= 0) throw new ErrorDeNegocio('convenio_sin_deuda', 'No hay deuda vencida para incluir en el convenio.')
  if (recOrig < 0 || recAcordado < 0) throw new ErrorDeNegocio('recargo_invalido', 'El recargo no puede ser negativo.')
  if (recAcordado > recOrig) throw new ErrorDeNegocio('recargo_excede', 'El recargo acordado no puede superar el recargo original.')
  if (!Number.isSafeInteger(p.meses) || p.meses < 1 || p.meses > 60) {
    throw new ErrorDeNegocio('plazo_convenio_invalido', 'El plazo del convenio debe ser de 1 a 60 meses.')
  }

  const deudaTotalCentavos = deuda + recAcordado
  const montos = repartir(deudaTotalCentavos, p.meses)
  const cuotas: CuotaConvenioPlan[] = montos.map((montoCentavos, i) => ({
    numero: i + 1,
    fechaVencimiento: sumarMesesAnclado(p.fechaInicio, i),
    montoCentavos,
  }))

  return {
    deudaCuotasCentavos: deuda,
    recargoOriginalCentavos: recOrig,
    recargoAcordadoCentavos: recAcordado,
    condonacionRecargoCentavos: recOrig - recAcordado,
    deudaTotalCentavos,
    montoMensualCentavos: montos[0]!,
    fechaFinEstimada: cuotas.at(-1)!.fechaVencimiento,
    cuotas,
  }
}

/**
 * Evalúa el límite de convenios en ventana móvil de 12 meses, excluyendo cancelados (A-15).
 */
export function validarLimiteConvenios(p: {
  conveniosExistentes: readonly { fechaInicio: FechaISO; estado: EstadoConvenio }[]
  fechaNuevoConvenio: FechaISO
  politica?: PoliticaConvenios
}): void {
  const pol = p.politica ?? POLITICA_FINANCIERA_VIGENTE.convenios
  const inicioVentana = sumarMesesAnclado(p.fechaNuevoConvenio, -pol.ventanaMesesMoviles)
  const enVentana = p.conveniosExistentes.filter((c) => {
    if (!pol.contarCancelados && c.estado === 'cancelado') return false
    return c.fechaInicio > inicioVentana && c.fechaInicio <= p.fechaNuevoConvenio
  })
  if (enVentana.length >= pol.maxConveniosEnVentana) {
    throw new ErrorDeNegocio(
      'limite_convenios',
      `La venta ya alcanzó el máximo de ${pol.maxConveniosEnVentana} convenios en los últimos ${pol.ventanaMesesMoviles} meses.`,
    )
  }
}

/**
 * Un convenio solo pasa a `incumplido` si tiene cuotas pendientes vencidas más allá de
 * la tolerancia, y a `cumplido` cuando todas sus cuotas quedaron pagadas (corrige A-16).
 */
export function evaluarEstadoConvenio(p: {
  estadoActual: EstadoConvenio
  saldosCuotasConvenio: readonly SaldoCuota[]
  hoy: FechaISO
  diasTolerancia: number
}): EstadoConvenio {
  if (p.estadoActual === 'cancelado') return 'cancelado'
  if (p.saldosCuotasConvenio.length === 0) return p.estadoActual

  const todoPagado = p.saldosCuotasConvenio.every((s) => s.pendienteTotalCentavos === 0)
  if (todoPagado) return 'cumplido'

  const tieneCuotaVencida = p.saldosCuotasConvenio.some(
    (s) => s.pendienteTotalCentavos > 0 && diasEntre(s.fechaVencimiento, p.hoy) > p.diasTolerancia,
  )
  if (tieneCuotaVencida) return 'incumplido'

  return 'vigente'
}
