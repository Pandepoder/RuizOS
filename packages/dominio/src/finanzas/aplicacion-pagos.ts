/**
 * @module @ruiz/dominio/finanzas/aplicacion-pagos
 * Fuente única de cálculo de saldos y reparto explícito de pagos (`recargo → cargo_extra → capital → siguiente cuota`).
 * Garantiza paridad exacta entre Admin, Portal y conciliación con Quentli (A-03, N-05).
 */
import { type Centavos, centavos } from '../dinero'
import { ErrorDeNegocio } from '../errores'
import { type FechaISO, diasEntre } from '../fechas'
import { POLITICA_FINANCIERA_VIGENTE, type PoliticaFinanciera } from './politicas'
import { type PoliticaRecargo, calcularRecargo } from './recargos'

export type TipoCuota = 'apartado' | 'enganche' | 'mensualidad' | 'convenio'
export type ConceptoAplicacion = 'recargo' | 'cargo_extra' | 'capital' | 'servicios' | 'apartado' | 'enganche'
export type EstadoCuotaDerivado = 'pagada' | 'parcial' | 'vencida' | 'por_vencer' | 'pendiente'

export interface CuotaParaCalculo {
  id: number
  tipo: TipoCuota
  numero: number
  fechaVencimiento: FechaISO
  montoCentavos: Centavos
}

export interface CargoExtraParaCalculo {
  id: number
  concepto: string
  montoCentavos: Centavos
  fechaInicio: FechaISO
  fechaFin: FechaISO | null
}

export interface AplicacionParaCalculo {
  cuotaId: number | null
  concepto: ConceptoAplicacion
  montoCentavos: Centavos
  cargoExtraId: number | null
  fechaPago?: FechaISO
}

export interface AjusteParaCalculo {
  cuotaId: number | null
  tipo: 'condonacion_recargo' | 'descuento'
  montoCentavos: Centavos
}

export interface CargoPendienteDetalle {
  cargoExtraId: number
  concepto: string
  montoOriginalCentavos: Centavos
  pagadoCentavos: Centavos
  pendienteCentavos: Centavos
}

export interface SaldoCuota {
  cuotaId: number
  tipo: TipoCuota
  numero: number
  fechaVencimiento: FechaISO
  capitalOriginalCentavos: Centavos
  capitalPagadoCentavos: Centavos
  capitalDescontadoCentavos: Centavos
  capitalPendienteCentavos: Centavos
  cargosDetalle: CargoPendienteDetalle[]
  cargosTotalCentavos: Centavos
  cargosPagadosCentavos: Centavos
  cargosPendientesCentavos: Centavos
  recargoDevengadoCentavos: Centavos
  recargoPagadoCentavos: Centavos
  recargoCondonadoCentavos: Centavos
  recargoPendienteCentavos: Centavos
  totalPagadoCentavos: Centavos
  pendienteTotalCentavos: Centavos
  estaVencida: boolean
  estado: EstadoCuotaDerivado
}

export interface PropuestaAplicacion {
  cuotaId: number | null
  concepto: ConceptoAplicacion
  montoCentavos: Centavos
  cargoExtraId: number | null
}

/** Cargos extra activos cuya vigencia cubre la fecha de vencimiento de la mensualidad. */
export function cargosAplicablesACuota(cuota: CuotaParaCalculo, cargos: readonly CargoExtraParaCalculo[]): CargoExtraParaCalculo[] {
  if (cuota.tipo !== 'mensualidad') return []
  return cargos.filter((c) => c.fechaInicio <= cuota.fechaVencimiento && (c.fechaFin === null || c.fechaFin >= cuota.fechaVencimiento))
}

export function conceptoPrincipalDeCuota(tipo: TipoCuota): Extract<ConceptoAplicacion, 'apartado' | 'enganche' | 'capital'> {
  if (tipo === 'apartado') return 'apartado'
  if (tipo === 'enganche') return 'enganche'
  return 'capital'
}

/**
 * ÚNICA fuente de verdad para calcular cuánto se debe de una cuota en una fecha dada.
 * La usan el panel admin, el portal de clientes y la pasarela Quentli (paridad A-03).
 */
export function calcularSaldoCuota(p: {
  cuota: CuotaParaCalculo
  hoy: FechaISO
  diasTolerancia: number
  politicaRecargo: PoliticaRecargo
  cargosExtra?: readonly CargoExtraParaCalculo[]
  aplicaciones?: readonly AplicacionParaCalculo[]
  ajustes?: readonly AjusteParaCalculo[]
  politicaFinanciera?: PoliticaFinanciera
}): SaldoCuota {
  const { cuota, hoy, diasTolerancia, politicaRecargo } = p
  const politica = p.politicaFinanciera ?? POLITICA_FINANCIERA_VIGENTE
  const aplicaciones = (p.aplicaciones ?? []).filter((a) => a.cuotaId === cuota.id)
  const ajustes = (p.ajustes ?? []).filter((a) => a.cuotaId === cuota.id)

  const capitalPagadoCentavos = aplicaciones
    .filter((a) => a.concepto === 'capital' || a.concepto === 'apartado' || a.concepto === 'enganche')
    .reduce((s, a) => s + centavos(a.montoCentavos), 0)
  const capitalDescontadoCentavos = ajustes.filter((a) => a.tipo === 'descuento').reduce((s, a) => s + centavos(a.montoCentavos), 0)
  const capitalPendienteCentavos = Math.max(0, centavos(cuota.montoCentavos) - capitalPagadoCentavos - capitalDescontadoCentavos)

  const cargosAplicables = cargosAplicablesACuota(cuota, p.cargosExtra ?? [])
  const cargosDetalle: CargoPendienteDetalle[] = cargosAplicables.map((cargo) => {
    const pagado = aplicaciones
      .filter((a) => a.concepto === 'cargo_extra' && a.cargoExtraId === cargo.id)
      .reduce((s, a) => s + centavos(a.montoCentavos), 0)
    const pendiente = Math.max(0, centavos(cargo.montoCentavos) - pagado)
    return {
      cargoExtraId: cargo.id,
      concepto: cargo.concepto,
      montoOriginalCentavos: cargo.montoCentavos,
      pagadoCentavos: pagado,
      pendienteCentavos: pendiente,
    }
  })

  // Aplicaciones a cargo_extra sin cargoExtraId específico (p. ej. migración histórica)
  const cargosSinIdPagados = aplicaciones
    .filter((a) => a.concepto === 'cargo_extra' && a.cargoExtraId === null)
    .reduce((s, a) => s + centavos(a.montoCentavos), 0)

  if (cargosSinIdPagados > 0) {
    let porAplicar = cargosSinIdPagados
    for (const detalle of cargosDetalle) {
      if (porAplicar <= 0) break
      const aplicar = Math.min(porAplicar, detalle.pendienteCentavos)
      detalle.pagadoCentavos += aplicar
      detalle.pendienteCentavos -= aplicar
      porAplicar -= aplicar
    }
  }

  const cargosTotalCentavos = cargosDetalle.reduce((s, c) => s + c.montoOriginalCentavos, 0)
  const cargosPagadosCentavos = Math.min(
    cargosTotalCentavos,
    cargosDetalle.reduce((s, c) => s + c.pagadoCentavos, 0),
  )
  const cargosPendientesCentavos = cargosDetalle.reduce((s, c) => s + c.pendienteCentavos, 0)

  const recargoPagadoCentavos = aplicaciones.filter((a) => a.concepto === 'recargo').reduce((s, a) => s + centavos(a.montoCentavos), 0)
  const recargoCondonadoCentavos = ajustes.filter((a) => a.tipo === 'condonacion_recargo').reduce((s, a) => s + centavos(a.montoCentavos), 0)

  let recargoDevengadoCentavos = 0
  if (cuota.tipo === 'mensualidad') {
    const liquidadoPrincipal = capitalPendienteCentavos === 0 && cargosPendientesCentavos === 0
    const fechaReferenciaRecargo = (() => {
      if (liquidadoPrincipal) {
        const fechas = aplicaciones.map((a) => a.fechaPago).filter((f): f is FechaISO => Boolean(f))
        if (fechas.length > 0) return fechas.reduce((max, f) => (f > max ? f : max))
        return cuota.fechaVencimiento
      }
      if (politica.recargoEnAbonosParciales === 'congelar_en_primer_abono' && aplicaciones.length > 0) {
        const fechas = aplicaciones.map((a) => a.fechaPago).filter((f): f is FechaISO => Boolean(f))
        if (fechas.length > 0) return fechas.reduce((min, f) => (f < min ? f : min))
      }
      return hoy
    })()

    recargoDevengadoCentavos = calcularRecargo({
      vencimiento: cuota.fechaVencimiento,
      hoy: fechaReferenciaRecargo,
      diasTolerancia,
      politica: politicaRecargo,
    })
  }

  const recargoPendienteCentavos = Math.max(0, recargoDevengadoCentavos - recargoPagadoCentavos - recargoCondonadoCentavos)
  const totalPagadoCentavos = capitalPagadoCentavos + cargosPagadosCentavos + recargoPagadoCentavos
  const pendienteTotalCentavos = capitalPendienteCentavos + cargosPendientesCentavos + recargoPendienteCentavos
  const estaVencida = pendienteTotalCentavos > 0 && diasEntre(cuota.fechaVencimiento, hoy) > diasTolerancia

  const estado = derivarEstadoCuota({
    cuota,
    hoy,
    diasTolerancia,
    pendienteTotalCentavos,
    totalPagadoYAjustado: totalPagadoCentavos + capitalDescontadoCentavos,
    diasPorVencer: politica.diasPorVencer,
  })

  return {
    cuotaId: cuota.id,
    tipo: cuota.tipo,
    numero: cuota.numero,
    fechaVencimiento: cuota.fechaVencimiento,
    capitalOriginalCentavos: cuota.montoCentavos,
    capitalPagadoCentavos,
    capitalDescontadoCentavos,
    capitalPendienteCentavos,
    cargosDetalle,
    cargosTotalCentavos,
    cargosPagadosCentavos,
    cargosPendientesCentavos,
    recargoDevengadoCentavos,
    recargoPagadoCentavos,
    recargoCondonadoCentavos,
    recargoPendienteCentavos,
    totalPagadoCentavos,
    pendienteTotalCentavos,
    estaVencida,
    estado,
  }
}

export function derivarEstadoCuota(p: {
  cuota: CuotaParaCalculo
  hoy: FechaISO
  diasTolerancia: number
  pendienteTotalCentavos: Centavos
  totalPagadoYAjustado: Centavos
  diasPorVencer?: number
}): EstadoCuotaDerivado {
  if (p.pendienteTotalCentavos === 0) return 'pagada'
  if (p.totalPagadoYAjustado > 0) return 'parcial'
  const diasAtraso = diasEntre(p.cuota.fechaVencimiento, p.hoy)
  if (diasAtraso > p.diasTolerancia) return 'vencida'
  const diasFaltantes = diasEntre(p.hoy, p.cuota.fechaVencimiento)
  if (diasFaltantes <= (p.diasPorVencer ?? 7)) return 'por_vencer'
  return 'pendiente'
}

const PRIORIDAD_TIPO: Record<TipoCuota, number> = {
  apartado: 0,
  enganche: 1,
  convenio: 2,
  mensualidad: 3,
}

/** Apartado y enganche siempre primero; convenio y mensualidad compiten por fecha (grupo 2). */
function grupoDeCobro(tipo: TipoCuota): number {
  return tipo === 'apartado' ? 0 : tipo === 'enganche' ? 1 : 2
}

/**
 * Orden en que un pago cubre las cuotas (decisión D1, 29 nov 2026, hallazgo F-01):
 * 1. apartado, 2. enganche, 3. convenio y mensualidad **por fecha de vencimiento** (lo más antiguo
 * primero). El tipo solo desempata la misma fecha (convenio antes que mensualidad), y después el número.
 * Antes el tipo iba primero y las cuotas de convenio, incluso futuras, se cobraban antes que una
 * mensualidad vencida.
 */
export function ordenarCuotasParaCobro(cuotas: readonly CuotaParaCalculo[]): CuotaParaCalculo[] {
  return [...cuotas].sort((a, b) => {
    const g = grupoDeCobro(a.tipo) - grupoDeCobro(b.tipo)
    if (g !== 0) return g
    if (a.fechaVencimiento !== b.fechaVencimiento) return a.fechaVencimiento < b.fechaVencimiento ? -1 : 1
    const p = PRIORIDAD_TIPO[a.tipo] - PRIORIDAD_TIPO[b.tipo]
    if (p !== 0) return p
    return a.numero - b.numero
  })
}

/**
 * Reparte un monto pagado en aplicaciones explícitas (`recargo → cargo_extra → capital → siguiente cuota`).
 * La suma de aplicaciones siempre es exactamente igual a `montoCentavos`.
 */
export function repartirPagoEnCuotas(p: {
  montoCentavos: Centavos
  saldosOrdenados: readonly SaldoCuota[]
  cuotaObjetivoId?: number
  permitirServiciosExcedente?: boolean
  politicaFinanciera?: PoliticaFinanciera
}): PropuestaAplicacion[] {
  const monto = centavos(p.montoCentavos)
  if (monto <= 0) throw new ErrorDeNegocio('monto_invalido', 'El monto del pago debe ser mayor que cero.')
  const politica = p.politicaFinanciera ?? POLITICA_FINANCIERA_VIGENTE

  let cola = p.saldosOrdenados.filter((s) => s.pendienteTotalCentavos > 0)
  if (p.cuotaObjetivoId !== undefined) {
    const objetivo = cola.find((s) => s.cuotaId === p.cuotaObjetivoId)
    if (!objetivo) throw new ErrorDeNegocio('cuota_sin_saldo', 'La cuota indicada no tiene saldo pendiente.')
    cola = [objetivo, ...cola.filter((s) => s.cuotaId !== p.cuotaObjetivoId)]
  }

  if (cola.length === 0) {
    if (!p.permitirServiciosExcedente) throw new ErrorDeNegocio('venta_sin_saldo', 'La venta no tiene saldo pendiente por cubrir.')
    return [{ cuotaId: null, concepto: 'servicios', montoCentavos: monto, cargoExtraId: null }]
  }

  const aplicaciones: PropuestaAplicacion[] = []
  let restante = monto

  for (let idx = 0; idx < cola.length && restante > 0; idx++) {
    if (idx > 0 && politica.excedentePago === 'saldo_a_favor') break
    const saldo = cola[idx]!
    const tomar = (disponible: Centavos) => {
      const aplicado = Math.min(restante, disponible)
      restante -= aplicado
      return aplicado
    }

    if (politica.ordenAplicacion === 'capital_primero') {
      const cap = tomar(saldo.capitalPendienteCentavos)
      if (cap > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: conceptoPrincipalDeCuota(saldo.tipo), montoCentavos: cap, cargoExtraId: null })
      for (const cargo of saldo.cargosDetalle) {
        if (restante === 0) break
        const c = tomar(cargo.pendienteCentavos)
        if (c > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: 'cargo_extra', montoCentavos: c, cargoExtraId: cargo.cargoExtraId })
      }
      if (restante > 0 && saldo.cargosPendientesCentavos > 0) {
        const cubiertoDetalle = aplicaciones.filter((a) => a.cuotaId === saldo.cuotaId && a.concepto === 'cargo_extra').reduce((s, a) => s + a.montoCentavos, 0)
        const cRest = tomar(Math.max(0, saldo.cargosPendientesCentavos - cubiertoDetalle))
        if (cRest > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: 'cargo_extra', montoCentavos: cRest, cargoExtraId: null })
      }
      const rec = tomar(saldo.recargoPendienteCentavos)
      if (rec > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: 'recargo', montoCentavos: rec, cargoExtraId: null })
    } else {
      // Orden por defecto: recargo → cargos extra → capital
      const rec = tomar(saldo.recargoPendienteCentavos)
      if (rec > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: 'recargo', montoCentavos: rec, cargoExtraId: null })

      for (const cargo of saldo.cargosDetalle) {
        if (restante === 0) break
        const c = tomar(cargo.pendienteCentavos)
        if (c > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: 'cargo_extra', montoCentavos: c, cargoExtraId: cargo.cargoExtraId })
      }
      if (restante > 0 && saldo.cargosPendientesCentavos > 0) {
        const cubiertoDetalle = aplicaciones.filter((a) => a.cuotaId === saldo.cuotaId && a.concepto === 'cargo_extra').reduce((s, a) => s + a.montoCentavos, 0)
        const cRest = tomar(Math.max(0, saldo.cargosPendientesCentavos - cubiertoDetalle))
        if (cRest > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: 'cargo_extra', montoCentavos: cRest, cargoExtraId: null })
      }

      const cap = tomar(saldo.capitalPendienteCentavos)
      if (cap > 0) aplicaciones.push({ cuotaId: saldo.cuotaId, concepto: conceptoPrincipalDeCuota(saldo.tipo), montoCentavos: cap, cargoExtraId: null })
    }
  }

  if (restante > 0) {
    if (!p.permitirServiciosExcedente) {
      throw new ErrorDeNegocio('pago_excede_saldo', 'El monto ingresado supera el saldo pendiente de la venta.')
    }
    aplicaciones.push({ cuotaId: null, concepto: 'servicios', montoCentavos: restante, cargoExtraId: null })
  }

  return aplicaciones
}
