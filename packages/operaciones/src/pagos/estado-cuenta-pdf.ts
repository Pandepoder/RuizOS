/**
 * @module @ruiz/operaciones/pagos/estado-cuenta-pdf
 * Ensamblado de datos y renderizado PDF de estados de cuenta oficiales para
 * administración y portal de clientes (`obtenerPdfEstadoCuenta`).
 */

import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { hoyMx } from '@ruiz/dominio'
import { id } from '../catalogo/esquemas'
import type { Contexto } from '../contexto'
import { exigirDentroDeLimite } from '../infra/limites'
import { generarPdfEstadoCuenta } from '../infra/pdf/estado-cuenta'
import { construirMarcaCustodiaPdf } from '../privacidad/antifiltracion'
import { ETIQUETA_FORMA_PAGO, calcularSelloComprobante } from './caja'
import { cargarEstadoCuentaEnDb } from './estado-cuenta'

const ETIQUETA_ESTADO_VENTA: Record<string, string> = {
  apartada: 'Apartada',
  en_enganche: 'En enganche',
  activa: 'Activa',
  liquidada: 'Liquidada',
  cancelada: 'Cancelada',
}

const ETIQUETA_AJUSTE: Record<string, string> = {
  condonacion_recargo: 'Condonación de recargo',
  descuento: 'Descuento',
}

/**
 * Genera el estado de cuenta PDF de una venta con límite de tasa por actor y fechas en zona de México (PQ-19 / A-06).
 */
export async function generarEstadoCuentaVentaPdf(ctx: Contexto, entrada: unknown): Promise<{ pdf: Uint8Array; nombreArchivo: string }> {
  const ventaId = id.parse(entrada)
  if (ctx.actor.tipo === 'cliente') {
    await exigirDentroDeLimite({ db: ctx.db, clave: `pdf_cuenta:cliente:${ctx.actor.clienteId}`, ventanaSegundos: 60, maximo: 15, ahora: ctx.ahora })
  } else if (ctx.actor.tipo === 'staff') {
    await exigirDentroDeLimite({ db: ctx.db, clave: `pdf_cuenta:staff:${ctx.actor.usuarioId}`, ventanaSegundos: 60, maximo: 30, ahora: ctx.ahora })
  }
  const cuenta = await cargarEstadoCuentaEnDb(ctx.db, ventaId, ctx.ahora)

  if (ctx.actor.tipo === 'cliente') {
    if (cuenta.venta.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('ver_estado_cuenta')
  } else {
    autorizar(ctx.actor, 'ver_estado_cuenta', { propietarioUsuarioId: cuenta.venta.vendedorUsuarioId })
  }

  const selloDigital = calcularSelloComprobante({
    tipo: 'estado_cuenta',
    folioId: cuenta.venta.id,
    referenciaId: cuenta.venta.loteId,
    montoCentavos: cuenta.resumen.saldoTotalRestanteCentavos,
    fechaISO: cuenta.fechaCalculo,
    estado: cuenta.venta.estado,
  })

  const pdf = await generarPdfEstadoCuenta({
    ventaId: cuenta.venta.id,
    estadoVentaEtiqueta: ETIQUETA_ESTADO_VENTA[cuenta.venta.estado] ?? cuenta.venta.estado,
    fechaCalculo: cuenta.fechaCalculo,
    clienteNombre: cuenta.clienteNombre,
    desarrolloNombre: cuenta.desarrollo.nombre,
    loteClave: cuenta.lote.clave,
    superficieM2: cuenta.lote.superficieM2,
    precioListaCentavos: cuenta.venta.precioListaCentavos,
    descuentoCentavos: cuenta.venta.descuentoCentavos,
    motivoDescuento: cuenta.venta.descuentoMotivo,
    precioCentavos: cuenta.resumen.precioCentavos,
    totalPagadoCentavos: cuenta.resumen.totalPagadoVigenteCentavos,
    exigibleHoyCentavos: cuenta.resumen.saldoExigibleHoyCentavos,
    saldoTotalRestanteCentavos: cuenta.resumen.saldoTotalRestanteCentavos,
    cuotasVencidas: cuenta.resumen.cuotasVencidas,
    saldos: cuenta.saldos,
    pagos: cuenta.pagos.map((p) => ({
      id: p.id,
      fechaPago: p.fechaPago,
      formaPago: ETIQUETA_FORMA_PAGO[p.formaPago],
      referenciaExterna: p.referenciaExterna,
      montoCentavos: p.montoCentavos,
      estado: p.estado,
    })),
    ajustes: cuenta.ajustes
      .filter((a) => a.estado === 'vigente')
      .map((a) => ({
        id: a.id,
        fecha: hoyMx(a.createdAt),
        tipoEtiqueta: ETIQUETA_AJUSTE[a.tipo] ?? a.tipo,
        motivo: a.motivo,
        montoCentavos: a.montoCentavos,
      })),
    contacto: { telefono: '33 3502 1654', email: 'ventas@ruizinmobiliaria.com' },
    selloDigital,
    marcaCustodia: construirMarcaCustodiaPdf(ctx),
  })

  return { pdf, nombreArchivo: `estado-cuenta-venta-${cuenta.venta.id}.pdf` }
}
