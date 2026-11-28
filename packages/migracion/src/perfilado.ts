/**
 * @module @ruiz/migracion/perfilado
 * Diagnóstico previo no destructivo de calidad de datos sobre el origen legado
 * (correos duplicados, HTML sospechoso C-08, estatus inválidos y decimales extra).
 */
import { normalizarCurp } from '@ruiz/dominio'
import {
  contieneHtmlSospechoso,
  convertirCentavos,
  mapearEstadoLote,
  mapearEstadoVenta,
  normalizarReferencia,
  referenciaSospechosaPasarela,
} from './mapeo'
import type { FuenteSistemaViejo } from './tipos'

export interface ReportePerfilado {
  totales: {
    desarrollos: number
    lotes: number
    clientes: number
    ventas: number
    corridas: number
    pagos: number
  }
  correosDuplicados: string[]
  curpsDuplicadas: string[]
  clientesDeStaffSinVentas: number[]
  clientesConHtml: number[]
  lotesEstatusInvalido: number[]
  lotesDuplicadosEnVenta: number[]
  ventasEstatusInvalido: number[]
  ventasActivasSinCorrida: number[]
  pagosSinCorrida: number[]
  pagosConSobreaplicacionCapital: number[]
  referenciasSospechosas: number[]
  referenciasRepetidas: string[]
  montosConMasDeDosDecimales: { tabla: string; id: number }[]
}

export function perfilarFuenteVieja(f: FuenteSistemaViejo): ReportePerfilado {
  const emailsStaff = new Set(f.emailsStaff.map((e) => e.trim().toLowerCase()))
  const ventasPorCliente = new Set(f.ventas.map((v) => v.clienteid))
  const corridasPorVenta = new Set(f.corridas.map((c) => c.ventaid))

  const conteoEmail = new Map<string, number>()
  const conteoCurp = new Map<string, number>()
  const clientesDeStaffSinVentas: number[] = []
  const clientesConHtml: number[] = []
  for (const c of f.clientes) {
    if (c.email) {
      const e = c.email.trim().toLowerCase()
      if (e) {
        conteoEmail.set(e, (conteoEmail.get(e) ?? 0) + 1)
        if (emailsStaff.has(e) && !ventasPorCliente.has(c.clienteid)) clientesDeStaffSinVentas.push(c.clienteid)
      }
    }
    if (c.curp?.trim()) {
      try {
        const curp = normalizarCurp(c.curp)
        conteoCurp.set(curp, (conteoCurp.get(curp) ?? 0) + 1)
      } catch {
        // CURP inválida se detecta en migración con incidencia
      }
    }
    if (
      contieneHtmlSospechoso(c.nombre) ||
      contieneHtmlSospechoso(c.beneficiarios) ||
      contieneHtmlSospechoso(c.nombreconyuge)
    ) {
      clientesConHtml.push(c.clienteid)
    }
  }

  const montosConMasDeDosDecimales: { tabla: string; id: number }[] = []
  const revisarMonto = (tabla: string, id: number, valor: string | number | null | undefined, permitirNulo = false) => {
    if (permitirNulo && (valor === null || valor === undefined || String(valor).trim() === '')) return
    if (!convertirCentavos(valor).ok) montosConMasDeDosDecimales.push({ tabla, id })
  }

  for (const d of f.desarrollos) {
    revisarMonto('desarrollo', d.desarrolloid, d.montominimoapartado)
    revisarMonto('desarrollo', d.desarrolloid, d.enganche, true)
  }
  for (const l of f.lotes) {
    revisarMonto('lote', l.loteid, l.preciopormt2)
    revisarMonto('lote', l.loteid, l.preciolote)
  }
  const ventasPorLote = new Map<number, number>()
  for (const v of f.ventas) {
    revisarMonto('venta', v.ventaid, v.preciolote)
    revisarMonto('venta', v.ventaid, v.enganche, true)
    const est = mapearEstadoVenta(v.estatus)
    if (est && est !== 'cancelada') {
      ventasPorLote.set(v.loteid, (ventasPorLote.get(v.loteid) ?? 0) + 1)
    }
  }
  const montoPorCorrida = new Map<number, number>()
  for (const cf of f.corridas) {
    const res = convertirCentavos(cf.mensualidad)
    if (!res.ok) montosConMasDeDosDecimales.push({ tabla: 'corridafinanciera', id: cf.corridafinancieraid })
    else montoPorCorrida.set(cf.corridafinancieraid, res.centavos)
  }
  for (const ce of f.cargosExtra) revisarMonto('cargos_extra', ce.cargoid, ce.monto)
  for (const cv of f.convenios) {
    revisarMonto('convenios', cv.convenioid, cv.deuda_mensualidades)
    revisarMonto('convenios', cv.convenioid, cv.recargo_original)
    revisarMonto('convenios', cv.convenioid, cv.recargo_acordado)
    revisarMonto('convenios', cv.convenioid, cv.monto_convenio_mensual)
  }
  for (const dv of f.devoluciones) revisarMonto('devoluciones', dv.devolucionid, dv.monto_total)

  const conteoRef = new Map<string, number>()
  const acumuladoCuota = new Map<number, number>()
  const pagosSinCorrida: number[] = []
  const pagosConSobreaplicacionCapital: number[] = []
  const referenciasSospechosas: number[] = []

  for (const p of f.pagos) {
    if (!p.corridafinancieraid) pagosSinCorrida.push(p.pagoid)
    const ref = normalizarReferencia(p.referencia)
    if (p.estatus !== 'C' && ref) {
      const clave = ref.toLowerCase()
      conteoRef.set(clave, (conteoRef.get(clave) ?? 0) + 1)
      if (referenciaSospechosaPasarela(ref)) referenciasSospechosas.push(p.pagoid)
    }
    const m = convertirCentavos(p.montopagado)
    const r = convertirCentavos(p.recargo ?? 0)
    const s = convertirCentavos(p.servicios_extra ?? 0)
    if (!m.ok || !r.ok || !s.ok) {
      montosConMasDeDosDecimales.push({ tabla: 'pagos', id: p.pagoid })
      continue
    }
    if (r.centavos < 0 || s.centavos < 0) {
      pagosConSobreaplicacionCapital.push(p.pagoid)
      continue
    }
    if (p.estatus === 'P' && p.corridafinancieraid) {
      const tope = montoPorCorrida.get(p.corridafinancieraid)
      const cap = m.centavos - Math.min(r.centavos, m.centavos)
      if (tope !== undefined && cap > 0) {
        const previo = acumuladoCuota.get(p.corridafinancieraid) ?? 0
        if (previo + cap > tope) pagosConSobreaplicacionCapital.push(p.pagoid)
        acumuladoCuota.set(p.corridafinancieraid, previo + cap)
      }
    }
  }

  const lotesEstatusInvalido = f.lotes.filter((l) => mapearEstadoLote(l.estatus) === null).map((l) => l.loteid)
  const ventasEstatusInvalido = f.ventas.filter((v) => mapearEstadoVenta(v.estatus) === null).map((v) => v.ventaid)
  const ventasActivasSinCorrida = f.ventas.filter((v) => v.estatus === 'A' && !corridasPorVenta.has(v.ventaid)).map((v) => v.ventaid)

  return {
    totales: {
      desarrollos: f.desarrollos.length,
      lotes: f.lotes.length,
      clientes: f.clientes.length,
      ventas: f.ventas.length,
      corridas: f.corridas.length,
      pagos: f.pagos.length,
    },
    correosDuplicados: [...conteoEmail.entries()].filter(([, n]) => n > 1).map(([e]) => e),
    curpsDuplicadas: [...conteoCurp.entries()].filter(([, n]) => n > 1).map(([c]) => c),
    clientesDeStaffSinVentas,
    clientesConHtml,
    lotesEstatusInvalido,
    lotesDuplicadosEnVenta: [...ventasPorLote.entries()].filter(([, n]) => n > 1).map(([id]) => id),
    ventasEstatusInvalido,
    ventasActivasSinCorrida,
    pagosSinCorrida,
    pagosConSobreaplicacionCapital,
    referenciasSospechosas,
    referenciasRepetidas: [...conteoRef.entries()].filter(([, n]) => n > 1).map(([r]) => r),
    montosConMasDeDosDecimales,
  }
}
