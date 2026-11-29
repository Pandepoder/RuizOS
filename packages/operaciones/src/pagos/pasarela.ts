/**
 * @module @ruiz/operaciones/pagos/pasarela
 * Integración transaccional con pasarela Quentli (`PQ-01..PQ-20`, `N-01..N-09`):
 * inicio de cobro individual y multi-cuota, cancelación cruzada de cobros pendientes,
 * recepción idempotente de webhooks firmados y verificación de pagos en línea.
 */

import { randomUUID } from 'node:crypto'
import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import {
  type Centavos,
  ErrorDeNegocio,
  type EstadoVenta,
  conceptoPrincipalDeCuota,
  estadoEfectivoLote,
  hoyMx,
  repartirPagoEnCuotas,
} from '@ruiz/dominio'
import {
  type ClienteQuentli,
  ErrorDePasarela,
  type FacturaQuentli,
  type SesionQuentli,
  parsearEventoWebhookQuentli,
  validarIdQuentli,
  verificarFirmaWebhookQuentli,
} from '@ruiz/quentli'
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { id, textoLargo } from '../catalogo/esquemas'
import { restriccionDe } from '../catalogo/lotes'
import { type Contexto } from '../contexto'
import type { ServicioCorreo } from '../infra/correo'
import { exigirDentroDeLimite } from '../infra/limites'
import { logger } from '../infra/logger'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { ETIQUETA_FORMA_PAGO, actualizarEstadoVentaPorPagos } from './caja'
import { cargarEstadoCuentaEnDb } from './estado-cuenta'
import { type DatosCorreoConfirmacionPago, cancelarFacturasQuentli, enviarCorreoConfirmacionPago } from './soporte-pasarela'

const { aplicacionesPago, clientes, cobros, cuotas, desarrollos, eventosPasarela, lotes, pagos, ventas } = esquema

export type Cobro = typeof cobros.$inferSelect

function construirAplicacionesDeCobro(cobro: Cobro, cuotaTipo: 'apartado' | 'enganche' | 'mensualidad' | 'convenio' | null) {
  const apps: { cuotaId: number | null; concepto: (typeof aplicacionesPago.$inferSelect)['concepto']; montoCentavos: Centavos; cargoExtraId: number | null }[] = []
  const d = cobro.desglose

  if (d.recargo > 0) {
    apps.push({ cuotaId: cobro.cuotaId, concepto: 'recargo', montoCentavos: d.recargo, cargoExtraId: null })
  }
  if (d.cargosExtra > 0) {
    if (d.cargosDetalle && d.cargosDetalle.length > 0) {
      let acumulado = 0
      for (const det of d.cargosDetalle) {
        if (det.montoCentavos > 0) {
          apps.push({ cuotaId: cobro.cuotaId, concepto: 'cargo_extra', montoCentavos: det.montoCentavos, cargoExtraId: det.cargoExtraId })
          acumulado += det.montoCentavos
        }
      }
      if (d.cargosExtra - acumulado > 0) {
        apps.push({ cuotaId: cobro.cuotaId, concepto: 'cargo_extra', montoCentavos: d.cargosExtra - acumulado, cargoExtraId: null })
      }
    } else {
      apps.push({ cuotaId: cobro.cuotaId, concepto: 'cargo_extra', montoCentavos: d.cargosExtra, cargoExtraId: null })
    }
  }
  if (d.capital > 0) {
    const concepto = cobro.tipo === 'apartado' ? 'apartado' : cobro.tipo === 'enganche' ? 'enganche' : cuotaTipo ? conceptoPrincipalDeCuota(cuotaTipo) : 'capital'
    apps.push({ cuotaId: cobro.cuotaId, concepto, montoCentavos: d.capital, cargoExtraId: null })
  }
  return apps
}

async function consultarObjetoEnQuentli(
  quentli: ClienteQuentli,
  pasarelaObjetoId: string,
): Promise<
  | { existe: false }
  | {
      existe: true
      pagado: boolean
      cancelado: boolean
      customerId: string | null
      montoPagadoCentavos: Centavos
      formaPago: 'efectivo' | 'transferencia' | 'tarjeta'
      metadata: Record<string, string>
    }
> {
  validarIdQuentli(pasarelaObjetoId)
  if (pasarelaObjetoId.startsWith('inv_')) {
    const f: FacturaQuentli | null = await quentli.obtenerFactura(pasarelaObjetoId)
    if (!f) return { existe: false }
    return {
      existe: true,
      pagado: f.isPaid,
      cancelado: f.canceledAt !== null,
      customerId: f.customerId,
      montoPagadoCentavos: f.amountPaidCentavos,
      formaPago: f.paymentType,
      metadata: f.metadata,
    }
  }
  if (pasarelaObjetoId.startsWith('ps_')) {
    const s: SesionQuentli | null = await quentli.obtenerSesionPago(pasarelaObjetoId)
    if (!s) return { existe: false }
    return {
      existe: true,
      pagado: s.pagada,
      cancelado: s.status === 'CANCELED' || s.status === 'CANCELLED' || s.status === 'EXPIRED',
      customerId: null,
      montoPagadoCentavos: s.amountPaidCentavos,
      formaPago: s.paymentType,
      metadata: s.metadata,
    }
  }
  throw new ErrorDePasarela('id_no_soportado', 'Tipo de objeto de pasarela no soportado.')
}

export interface ResultadoRegistroPasarela {
  resultado: 'registrado' | 'ya_cerrado' | 'objeto_no_encontrado' | 'no_pagado' | 'en_revision' | 'revisar_reembolso'
  pagoId: number | null
  estadoVenta?: EstadoVenta
}

interface EfectosPostPagoPasarela {
  facturasCancelarIds: (string | null)[]
  datosCorreo: DatosCorreoConfirmacionPago | null
}

interface ResultadoRegistroPasarelaInterno extends ResultadoRegistroPasarela {
  efectos?: EfectosPostPagoPasarela
}

async function aplicarEfectosPostPagoPasarela(
  db: Contexto['db'],
  quentli: ClienteQuentli,
  correo: ServicioCorreo | undefined,
  efectos?: EfectosPostPagoPasarela,
): Promise<void> {
  if (!efectos) return
  await cancelarFacturasQuentli(quentli, efectos.facturasCancelarIds)
  await enviarCorreoConfirmacionPago(correo, efectos.datosCorreo, db)
}

/**
 * Operación ÚNICA e idempotente para registrar en nuestra contabilidad un cobro pagado en Quentli.
 * La invocan tanto el webhook como `verificarCobroCliente`, `verificarCobroStaff` y `iniciarPagoCuota` (PQ-04, PQ-05, PQ-06).
 */
export async function registrarPagoDePasarela(
  ctx: Contexto,
  quentli: ClienteQuentli,
  cobroId: number,
  correo?: ServicioCorreo,
): Promise<ResultadoRegistroPasarela> {
  const interno = await enTransaccion(ctx, async (tx) => registrarPagoDePasarelaEnTx(tx, ctx, quentli, cobroId))
  await aplicarEfectosPostPagoPasarela(ctx.db, quentli, correo, interno.efectos)
  return { resultado: interno.resultado, pagoId: interno.pagoId, ...(interno.estadoVenta ? { estadoVenta: interno.estadoVenta } : {}) }
}

async function registrarPagoDePasarelaEnTx(
  tx: Tx,
  ctx: Contexto,
  quentli: ClienteQuentli,
  cobroId: number,
  verificadoPreviamente?: Awaited<ReturnType<typeof consultarObjetoEnQuentli>>,
): Promise<ResultadoRegistroPasarelaInterno> {
  const [cobro] = await tx.select().from(cobros).where(eq(cobros.id, cobroId)).for('update')
  if (!cobro) throw new ErrorDeNegocio('cobro_no_encontrado', 'El cobro no existe.')

  // PQ-06 / N-03: un cobro pagado o reembolsado jamás genera otro pago; en_revision requiere atención manual.
  if (cobro.estado === 'pagado' || cobro.estado === 'reembolsado') {
    return { resultado: 'ya_cerrado', pagoId: null }
  }
  if (cobro.estado === 'en_revision') {
    return { resultado: 'en_revision', pagoId: null }
  }
  if (cobro.estado === 'cancelado') {
    if (cobro.revisarReembolso) return { resultado: 'ya_cerrado', pagoId: null }
    // PQ-14 / C-06: si el cobro fue cancelado (p. ej. venció el apartado o enganche) pero el cliente igual pagó en Quentli,
    // no reactivamos la venta ni el lote y marcamos revisarReembolso.
    if (cobro.pasarelaObjetoId) {
      const qCancelado = verificadoPreviamente ?? (await consultarObjetoEnQuentli(quentli, cobro.pasarelaObjetoId))
      if (qCancelado.existe && qCancelado.pagado) {
        const [v] = await tx.select({ estado: ventas.estado }).from(ventas).where(eq(ventas.id, cobro.ventaId))
        await tx
          .update(cobros)
          .set({
            revisarReembolso: true,
            motivoRevision: `Pago recibido en Quentli tras cancelar cobro (venta #${cobro.ventaId} ${v?.estado ?? 'cerrada'})`,
            updatedAt: ctx.ahora,
          })
          .where(eq(cobros.id, cobro.id))
        logger.warn({ cobroId: cobro.id, ventaId: cobro.ventaId }, 'Cobro cancelado pagado en Quentli; marcado para revisión de reembolso')
        return { resultado: 'revisar_reembolso', pagoId: null, estadoVenta: v?.estado }
      }
    }
    return { resultado: 'ya_cerrado', pagoId: null }
  }
  if (!cobro.pasarelaObjetoId) return { resultado: 'objeto_no_encontrado', pagoId: null }

  const q = verificadoPreviamente ?? (await consultarObjetoEnQuentli(quentli, cobro.pasarelaObjetoId))
  if (!q.existe) return { resultado: 'objeto_no_encontrado', pagoId: null }
  if (!q.pagado) return { resultado: 'no_pagado', pagoId: null }

  // PQ-11: metadata cobro_id debe coincidir exactamente con el cobro esperado.
  if (q.metadata.cobro_id !== String(cobro.id)) {
    await tx
      .update(cobros)
      .set({ estado: 'en_revision', motivoRevision: `Metadata cobro_id (${q.metadata.cobro_id ?? 'ausente'}) no coincide con cobro #${cobro.id}`, updatedAt: ctx.ahora })
      .where(eq(cobros.id, cobro.id))
    logger.warn({ cobroId: cobro.id }, 'Discrepancia de metadata en cobro de Quentli')
    return { resultado: 'en_revision', pagoId: null }
  }

  // PQ-10: el monto pagado en Quentli debe coincidir al centavo con cobro.montoCentavos.
  if (q.montoPagadoCentavos !== cobro.montoCentavos) {
    await tx
      .update(cobros)
      .set({ estado: 'en_revision', motivoRevision: `Monto en pasarela (${q.montoPagadoCentavos}) distinto al cobro (${cobro.montoCentavos})`, updatedAt: ctx.ahora })
      .where(eq(cobros.id, cobro.id))
    logger.warn({ cobroId: cobro.id }, 'Discrepancia de monto en cobro de Quentli')
    return { resultado: 'en_revision', pagoId: null }
  }

  const [venta] = await tx.select().from(ventas).where(eq(ventas.id, cobro.ventaId)).for('update')
  if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta del cobro no existe.')

  // PQ-14 / C-06: si la venta expiró o fue cancelada (o ya liquidada), NO se reactiva.
  if (venta.estado === 'cancelada' || venta.estado === 'liquidada') {
    await tx
      .update(cobros)
      .set({
        estado: 'pagado',
        pagadoAt: ctx.ahora,
        revisarReembolso: true,
        motivoRevision: `Pago recibido cuando la venta #${venta.id} ya estaba ${venta.estado}`,
        updatedAt: ctx.ahora,
      })
      .where(eq(cobros.id, cobro.id))
    logger.warn({ cobroId: cobro.id, ventaId: venta.id }, 'Cobro pagado sobre venta cerrada; marcado para revisión de reembolso')
    return { resultado: 'revisar_reembolso', pagoId: null, estadoVenta: venta.estado }
  }

  const cuenta = await cargarEstadoCuentaEnDb(tx, venta.id, ctx.ahora, { bloquear: true })
  if (cobro.montoCentavos > cuenta.resumen.saldoTotalRestanteCentavos) {
    await tx
      .update(cobros)
      .set({
        estado: 'pagado',
        pagadoAt: ctx.ahora,
        revisarReembolso: true,
        motivoRevision: 'El pago recibido excede el saldo restante de la venta',
        updatedAt: ctx.ahora,
      })
      .where(eq(cobros.id, cobro.id))
    logger.warn({ cobroId: cobro.id, ventaId: venta.id }, 'Cobro en línea excede saldo restante; marcado para revisión de reembolso')
    return { resultado: 'revisar_reembolso', pagoId: null, estadoVenta: venta.estado }
  }

  let cuotaTipo: 'apartado' | 'enganche' | 'mensualidad' | 'convenio' | null = null
  if (cobro.cuotaId) {
    const [cuota] = await tx.select({ tipo: cuotas.tipo }).from(cuotas).where(eq(cuotas.id, cobro.cuotaId))
    cuotaTipo = cuota?.tipo ?? null
  }

  const saldoObjetivo = cobro.cuotaId ? cuenta.saldos.find((s) => s.cuotaId === cobro.cuotaId) : undefined
  const cargosDetalleCoinciden =
    !cobro.desglose.cargosDetalle ||
    cobro.desglose.cargosDetalle.every((det) => {
      if (det.montoCentavos <= 0) return true
      const pendiente = saldoObjetivo?.cargosDetalle.find((c) => c.cargoExtraId === det.cargoExtraId)?.pendienteCentavos ?? 0
      return pendiente >= det.montoCentavos
    })
  const desgloseAplicableEnObjetivo =
    saldoObjetivo !== undefined &&
    saldoObjetivo.pendienteTotalCentavos >= cobro.montoCentavos &&
    saldoObjetivo.recargoPendienteCentavos === cobro.desglose.recargo &&
    saldoObjetivo.cargosPendientesCentavos === cobro.desglose.cargosExtra &&
    saldoObjetivo.capitalPendienteCentavos >= cobro.desglose.capital &&
    cargosDetalleCoinciden

  const aplicaciones = desgloseAplicableEnObjetivo
    ? construirAplicacionesDeCobro(cobro, cuotaTipo)
    : repartirPagoEnCuotas({
      montoCentavos: cobro.montoCentavos,
      saldosOrdenados: cuenta.saldos,
      cuotaObjetivoId: saldoObjetivo && saldoObjetivo.pendienteTotalCentavos > 0 ? saldoObjetivo.cuotaId : undefined,
      permitirServiciosExcedente: false,
    })
  const fechaPago = hoyMx(ctx.ahora) // PQ-19 / A-06: fecha de México
  let pagoId: number
  try {
    const [pago] = await tx
      .insert(pagos)
      .values({
        ventaId: venta.id,
        clienteId: cobro.clienteId,
        fechaPago,
        montoCentavos: cobro.montoCentavos,
        formaPago: q.formaPago, // N-09: forma real reportada por Quentli
        origen: 'pasarela',
        cobroId: cobro.id,
        referenciaExterna: cobro.pasarelaObjetoId,
        notas: `Pago en línea verificado (${cobro.pasarelaObjetoId})`,
        createdAt: ctx.ahora,
      })
      .returning()
    pagoId = pago!.id
  } catch (e) {
    if (restriccionDe(e) === 'pagos_un_cobro') return { resultado: 'ya_cerrado', pagoId: null }
    throw e
  }

  await tx.insert(aplicacionesPago).values(
    aplicaciones.map((a) => ({
      pagoId,
      cuotaId: a.cuotaId,
      concepto: a.concepto,
      montoCentavos: a.montoCentavos,
      cargoExtraId: a.cargoExtraId,
      createdAt: ctx.ahora,
    })),
  )

  await tx.update(cobros).set({ estado: 'pagado', pagadoAt: ctx.ahora, updatedAt: ctx.ahora }).where(eq(cobros.id, cobro.id))

  const cuotasAfectadas = [...new Set(aplicaciones.map((a) => a.cuotaId).filter((x): x is number => x !== null))]
  const otrosCancelados = await tx
    .update(cobros)
    .set({
      estado: 'cancelado',
      motivoRevision: `Cancelado automáticamente tras pago en línea #${pagoId}`,
      updatedAt: ctx.ahora,
    })
    .where(
      and(
        eq(cobros.ventaId, venta.id),
        eq(cobros.estado, 'pendiente'),
        ne(cobros.id, cobro.id),
        cuotasAfectadas.length > 0 ? or(inArray(cobros.cuotaId, cuotasAfectadas), isNull(cobros.cuotaId)) : isNull(cobros.cuotaId),
      ),
    )
    .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })

  const estadoVenta = await actualizarEstadoVentaPorPagos(tx, ctx, venta.id)
  const [cli] = await tx.select({ email: clientes.email }).from(clientes).where(eq(clientes.id, cobro.clienteId))

  return {
    resultado: 'registrado',
    pagoId,
    estadoVenta,
    efectos: {
      facturasCancelarIds: otrosCancelados.map((c) => c.pasarelaObjetoId),
      datosCorreo: {
        pagoId,
        clienteEmail: cli?.email ?? null,
        clienteNombre: cuenta.clienteNombre,
        desarrolloNombre: cuenta.desarrollo.nombre,
        loteClave: cuenta.lote.clave,
        montoCentavos: cobro.montoCentavos,
        formaPagoEtiqueta: ETIQUETA_FORMA_PAGO[q.formaPago],
        fechaPago,
      },
    },
  }
}

/**
 * Apartado en línea desde el portal (PQ-15, PQ-16, C-09).
 * El desarrollo y el monto salen SIEMPRE del lote en la base, nunca de la entrada.
 */
export async function apartarLoteEnLinea(
  ctx: Contexto,
  quentli: ClienteQuentli,
  entrada: unknown,
  portalUrlBase: string,
): Promise<{ ventaId: number; cobroId: number; urlPago: string }> {
  const datos = z.strictObject({ loteId: id }).parse(entrada)
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('apartar_lote')
  const clienteId = ctx.actor.clienteId

  // C-09: límite por cliente y por IP en Postgres.
  await exigirDentroDeLimite({ db: ctx.db, clave: `apartar:cliente:${clienteId}`, ventanaSegundos: 60, maximo: 5, ahora: ctx.ahora })
  if (ctx.ip) {
    await exigirDentroDeLimite({ db: ctx.db, clave: `apartar:ip:${ctx.ip}`, ventanaSegundos: 60, maximo: 10, ahora: ctx.ahora })
  }

  try {
    return await enTransaccion(ctx, async (tx) => {
      const [cliente] = await tx.select().from(clientes).where(eq(clientes.id, clienteId)).for('update')
      if (!cliente || cliente.estado !== 'activo') throw new ErrorDeNegocio('cliente_inactivo', 'Tu cuenta no está activa.')

      // PQ-15 / C-09: máximo una venta apartada vigente por cliente.
      const apartadosVigentes = await tx
        .select({ id: ventas.id })
        .from(ventas)
        .where(and(eq(ventas.clienteId, clienteId), eq(ventas.estado, 'apartada')))
        .limit(1)
      if (apartadosVigentes.length > 0) {
        throw new ErrorDeNegocio('limite_apartados', 'Ya tienes un apartado pendiente de pago o formalización. Complétalo antes de apartar otro lote.')
      }

      // Anti-acaparamiento: si dejó vencer un apartado online reciente sin pagar y el personal lo canceló, esperar 72 horas.
      const hace72h = new Date(ctx.ahora.getTime() - 72 * 3_600_000)
      const [apartadoVencidoReciente] = await tx
        .select({ id: ventas.id })
        .from(ventas)
        .where(
          and(
            eq(ventas.clienteId, clienteId),
            eq(ventas.loteId, datos.loteId),
            eq(ventas.estado, 'cancelada'),
            eq(ventas.origen, 'portal'),
            isNull(ventas.formalizadaAt),
            gte(ventas.canceladaAt, hace72h),
            lte(ventas.apartadoVenceAt, ventas.canceladaAt),
            sql`NOT EXISTS (SELECT 1 FROM pagos p WHERE p.venta_id = ${ventas.id} AND p.estado = 'vigente')`,
          ),
        )
        .limit(1)
      if (apartadoVencidoReciente) {
        throw new ErrorDeNegocio(
          'enfriamiento_apartado',
          'Dejaste vencer un apartado reciente sobre este lote. Espera 72 horas o solicita apoyo a un asesor para apartarlo.',
        )
      }

      const [lote] = await tx.select().from(lotes).where(eq(lotes.id, datos.loteId)).for('update')
      if (!lote) throw new ErrorDeNegocio('lote_no_encontrado', 'El lote no existe.')
      if (estadoEfectivoLote(lote, ctx.ahora) !== 'disponible') throw new ErrorDeNegocio('lote_no_disponible', 'El lote ya no está disponible.')

      const [desarrollo] = await tx.select().from(desarrollos).where(eq(desarrollos.id, lote.desarrolloId))
      if (!desarrollo || desarrollo.estado !== 'activo') throw new ErrorDeNegocio('desarrollo_inactivo', 'El desarrollo no está activo.')
      if (desarrollo.montoApartadoCentavos >= lote.precioCentavos) throw new ErrorDeNegocio('apartado_invalido', 'El apartado del desarrollo es inválido para este lote.')

      const vence = new Date(ctx.ahora.getTime() + desarrollo.horasApartado * 3_600_000)
      const [venta] = await tx
        .insert(ventas)
        .values({
          loteId: lote.id,
          clienteId,
          origen: 'portal',
          precioListaCentavos: lote.precioCentavos,
          precioCentavos: lote.precioCentavos,
          apartadoCentavos: desarrollo.montoApartadoCentavos,
          apartadoVenceAt: vence,
          createdBy: ctx.actor.tipo === 'cliente' ? ctx.actor.usuarioId : null,
          createdAt: ctx.ahora,
          updatedAt: ctx.ahora,
        })
        .returning()

      const [cuotaApartado] = await tx
        .insert(cuotas)
        .values({
          ventaId: venta!.id,
          tipo: 'apartado',
          numero: 1,
          fechaVencimiento: hoyMx(vence),
          montoCentavos: desarrollo.montoApartadoCentavos,
          createdAt: ctx.ahora,
        })
        .returning()

      await tx.update(lotes).set({ estado: 'apartado', bloqueadoPor: null, bloqueadoHasta: null, motivoBloqueo: null, updatedAt: ctx.ahora }).where(eq(lotes.id, lote.id))

      const [cobro] = await tx
        .insert(cobros)
        .values({
          ventaId: venta!.id,
          clienteId,
          tipo: 'apartado',
          cuotaId: cuotaApartado!.id,
          montoCentavos: desarrollo.montoApartadoCentavos,
          desglose: { capital: desarrollo.montoApartadoCentavos, recargo: 0, cargosExtra: 0 },
          venceAt: vence,
          createdBy: ctx.actor.tipo === 'cliente' ? ctx.actor.usuarioId : null,
          createdAt: ctx.ahora,
          updatedAt: ctx.ahora,
        })
        .returning()

      const base = portalUrlBase.replace(/\/+$/, '')
      const sesion = await quentli.crearSesionPago({
        items: [{ nombre: `Apartado Lote ${lote.clave} · ${desarrollo.nombre}`, montoCentavos: desarrollo.montoApartadoCentavos }],
        metadata: { cobro_id: String(cobro!.id), venta_id: String(venta!.id), cliente_id: String(clienteId) },
        successUrl: `${base}/mis-lotes?cobro=${cobro!.id}`,
        cancelUrl: `${base}/mis-lotes`,
      })

      await tx.update(cobros).set({ pasarelaObjetoId: sesion.id, urlPago: sesion.url, updatedAt: ctx.ahora }).where(eq(cobros.id, cobro!.id))
      return { ventaId: venta!.id, cobroId: cobro!.id, urlPago: sesion.url }
    })
  } catch (e) {
    if (restriccionDe(e) === 'ventas_un_lote_vigente') throw new ErrorDeNegocio('lote_no_disponible', 'El lote ya no está disponible.')
    if (e instanceof ErrorDePasarela) {
      logger.error({ codigo: e.codigo, detalle: e.detalleInterno }, 'Fallo al crear sesión de apartado en Quentli')
      throw new ErrorDeNegocio('pasarela_error', e.message)
    }
    throw e
  }
}

/** Inicia o reutiliza un cobro en Quentli para pagar una cuota (apartado, enganche, mensualidad o convenio). */
export async function iniciarPagoCuotaEnLinea(
  ctx: Contexto,
  quentli: ClienteQuentli,
  entrada: unknown,
  portalUrlBase: string,
  correo?: ServicioCorreo,
): Promise<{ yaPagado: boolean; cobroId: number; urlPago: string | null; pagoId?: number | null }> {
  const datos = z.strictObject({ cuotaId: id }).parse(entrada)
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_pagos')
  const clienteId = ctx.actor.clienteId

  await exigirDentroDeLimite({ db: ctx.db, clave: `pagar:cliente:${clienteId}`, ventanaSegundos: 60, maximo: 20, ahora: ctx.ahora })

  let efectosPostPago: EfectosPostPagoPasarela | undefined
  let respuesta: { yaPagado: boolean; cobroId: number; urlPago: string | null; pagoId?: number | null }
  try {
    respuesta = await enTransaccion(ctx, async (tx) => {
      const [cuota] = await tx.select().from(cuotas).where(eq(cuotas.id, datos.cuotaId))
      if (!cuota || cuota.estado !== 'vigente') throw new ErrorDeNegocio('cuota_no_encontrada', 'La cuota no existe o no está vigente.')

      const cuenta = await cargarEstadoCuentaEnDb(tx, cuota.ventaId, ctx.ahora, { bloquear: true })
      if (cuenta.venta.clienteId !== clienteId) throw new ErrorDePermiso('ver_pagos')
      if (cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada') {
        throw new ErrorDeNegocio('venta_cerrada', `La venta ya está ${cuenta.venta.estado}.`)
      }

      const saldo = cuenta.saldos.find((s) => s.cuotaId === cuota.id)
      if (!saldo || saldo.pendienteTotalCentavos <= 0) {
        throw new ErrorDeNegocio('cuota_pagada', 'Esta cuota ya está pagada.')
      }
      const primeraPendiente = cuenta.saldos.find((s) => s.pendienteTotalCentavos > 0)
      if (primeraPendiente && primeraPendiente.cuotaId !== cuota.id) {
        throw new ErrorDeNegocio('orden_cuotas', 'Debes cubrir primero la cuota anterior pendiente antes de pagar una cuota posterior.')
      }

      const desglose = {
        capital: saldo.capitalPendienteCentavos,
        recargo: saldo.recargoPendienteCentavos,
        cargosExtra: saldo.cargosPendientesCentavos,
        cargosDetalle: saldo.cargosDetalle.filter((c) => c.pendienteCentavos > 0).map((c) => ({ cargoExtraId: c.cargoExtraId, montoCentavos: c.pendienteCentavos })),
      }

      // Cancelación cruzada: si hay cobros multi-cuota pendientes (cuotaId IS NULL) en esta venta,
      // verificar si ya fueron pagados antes de cancelarlos para evitar cobros concurrentes.
      const multiPendientes = await tx
        .select()
        .from(cobros)
        .where(and(eq(cobros.ventaId, cuenta.venta.id), isNull(cobros.cuotaId), eq(cobros.estado, 'pendiente')))
        .for('update')
      for (const cm of multiPendientes) {
        if (cm.pasarelaObjetoId) {
          const qMulti = await consultarObjetoEnQuentli(quentli, cm.pasarelaObjetoId)
          if (qMulti.existe && qMulti.pagado) {
            const r = await registrarPagoDePasarelaEnTx(tx, ctx, quentli, cm.id, qMulti)
            efectosPostPago = r.efectos
            return { yaPagado: true, cobroId: cm.id, urlPago: null, pagoId: r.pagoId }
          }
        }
        await tx.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, cm.id))
      }

      // Buscar cobro pendiente existente para esta cuota (con FOR UPDATE).
      const pendientes = await tx
        .select()
        .from(cobros)
        .where(and(eq(cobros.cuotaId, cuota.id), eq(cobros.estado, 'pendiente')))
        .for('update')

      const existente = pendientes[0]
      if (existente?.pasarelaObjetoId) {
        const q = await consultarObjetoEnQuentli(quentli, existente.pasarelaObjetoId)
        // PQ-12 / N-01: si ya estaba pagada en Quentli (webhook no llegó aún), regístrala y NO crees otra factura.
        if (q.existe && q.pagado) {
          const r = await registrarPagoDePasarelaEnTx(tx, ctx, quentli, existente.id, q)
          efectosPostPago = r.efectos
          return { yaPagado: true, cobroId: existente.id, urlPago: null, pagoId: r.pagoId }
        }
        if (q.existe && !q.pagado && !q.cancelado) {
          if (existente.montoCentavos === saldo.pendienteTotalCentavos && existente.urlPago) {
            return { yaPagado: false, cobroId: existente.id, urlPago: existente.urlPago }
          }
          // Si cambió el recargo y es factura, actualízala en Quentli.
          if (existente.pasarelaObjetoId.startsWith('inv_')) {
            await quentli.actualizarFactura(existente.pasarelaObjetoId, [
              { nombre: `${cuota.tipo === 'mensualidad' ? `Mensualidad ${cuota.numero}` : cuota.tipo} · Lote ${cuenta.lote.clave}`, montoCentavos: saldo.pendienteTotalCentavos },
            ])
            const urlActualizada = existente.urlPago ?? (await quentli.obtenerLinkFactura(existente.pasarelaObjetoId))
            await tx
              .update(cobros)
              .set({ montoCentavos: saldo.pendienteTotalCentavos, desglose, urlPago: urlActualizada, updatedAt: ctx.ahora })
              .where(eq(cobros.id, existente.id))
            return { yaPagado: false, cobroId: existente.id, urlPago: urlActualizada }
          }
          await tx.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, existente.id))
        } else {
          await tx.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, existente.id))
        }
      }

      const tipoCobro = cuota.tipo === 'apartado' ? 'apartado' : cuota.tipo === 'enganche' ? 'enganche' : 'cuota'
      const [nuevoCobro] = await tx
        .insert(cobros)
        .values({
          ventaId: cuenta.venta.id,
          clienteId,
          tipo: tipoCobro,
          cuotaId: cuota.id,
          montoCentavos: saldo.pendienteTotalCentavos,
          desglose,
          createdBy: ctx.actor.tipo === 'cliente' ? ctx.actor.usuarioId : null,
          createdAt: ctx.ahora,
          updatedAt: ctx.ahora,
        })
        .returning()

      const base = portalUrlBase.replace(/\/+$/, '')
      const meta = { cobro_id: String(nuevoCobro!.id), cuota_id: String(cuota.id), venta_id: String(cuenta.venta.id), cliente_id: String(clienteId) }

      if (tipoCobro === 'apartado' || tipoCobro === 'enganche') {
        const sesion = await quentli.crearSesionPago({
          items: [{ nombre: `${tipoCobro === 'apartado' ? 'Apartado' : 'Enganche'} Lote ${cuenta.lote.clave}`, montoCentavos: saldo.pendienteTotalCentavos }],
          metadata: meta,
          successUrl: `${base}/mis-lotes?cobro=${nuevoCobro!.id}`,
          cancelUrl: `${base}/mis-lotes`,
        })
        await tx.update(cobros).set({ pasarelaObjetoId: sesion.id, urlPago: sesion.url, updatedAt: ctx.ahora }).where(eq(cobros.id, nuevoCobro!.id))
        return { yaPagado: false, cobroId: nuevoCobro!.id, urlPago: sesion.url }
      }

      const [cli] = await tx.select().from(clientes).where(eq(clientes.id, clienteId))
      let quentliCustomerId = cli?.quentliCustomerId ?? null
      if (!quentliCustomerId) {
        quentliCustomerId = await quentli.buscarOCrearCliente({
          externalId: String(clienteId),
          nombre: cuenta.clienteNombre,
          email: cli?.email,
          telefono: cli?.telefono,
        })
        await tx.update(clientes).set({ quentliCustomerId, updatedAt: ctx.ahora }).where(eq(clientes.id, clienteId))
      }

      const factura = await quentli.crearFactura({
        customerId: quentliCustomerId,
        dueDateISO: cuota.fechaVencimiento,
        items: [{ nombre: `Cuota ${cuota.numero} · Lote ${cuenta.lote.clave} (Venta #${cuenta.venta.id})`, montoCentavos: saldo.pendienteTotalCentavos }],
        metadata: meta,
      })
      await tx.update(cobros).set({ pasarelaObjetoId: factura.id, urlPago: factura.url, updatedAt: ctx.ahora }).where(eq(cobros.id, nuevoCobro!.id))
      return { yaPagado: false, cobroId: nuevoCobro!.id, urlPago: factura.url }
    })
  } catch (e) {
    if (e instanceof ErrorDePasarela) {
      logger.error({ codigo: e.codigo, detalle: e.detalleInterno }, 'Error de Quentli al iniciar cobro')
      throw new ErrorDeNegocio('pasarela_error', e.message)
    }
    throw e
  }
  await aplicarEfectosPostPagoPasarela(ctx.db, quentli, correo, efectosPostPago)
  return respuesta
}

/**
 * Inicia o reutiliza una sesión de pago en Quentli para adelantar N cuotas consecutivas
 * (incluida liquidación total de una venta formalizada o en enganche).
 */
export async function iniciarPagoMultiplesCuotasEnLinea(
  ctx: Contexto,
  quentli: ClienteQuentli,
  entrada: unknown,
  portalUrlBase: string,
  correo?: ServicioCorreo,
): Promise<{ yaPagado: boolean; cobroId: number; urlPago: string | null; pagoId?: number | null }> {
  const datos = z
    .strictObject({
      ventaId: id,
      cantidadCuotas: z.coerce.number().int().min(1, 'Elige al menos 1 cuota.').max(120, 'Máximo 120 cuotas por exhibición.'),
    })
    .parse(entrada)
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_pagos')
  const { clienteId, usuarioId } = ctx.actor

  if (datos.cantidadCuotas === 1) {
    const cuentaPre = await cargarEstadoCuentaEnDb(ctx.db, datos.ventaId, ctx.ahora)
    if (cuentaPre.venta.clienteId !== clienteId) throw new ErrorDePermiso('ver_pagos')
    const primera = cuentaPre.saldos.find((s) => s.pendienteTotalCentavos > 0)
    if (!primera) throw new ErrorDeNegocio('cuota_pagada', 'Esta venta no tiene cuotas pendientes.')
    return iniciarPagoCuotaEnLinea(ctx, quentli, { cuotaId: primera.cuotaId }, portalUrlBase, correo)
  }

  await exigirDentroDeLimite({ db: ctx.db, clave: `pagar:cliente:${clienteId}`, ventanaSegundos: 60, maximo: 20, ahora: ctx.ahora })

  let efectosPostPago: EfectosPostPagoPasarela | undefined
  let respuesta: { yaPagado: boolean; cobroId: number; urlPago: string | null; pagoId?: number | null }
  try {
    respuesta = await enTransaccion(ctx, async (tx) => {
      const cuenta = await cargarEstadoCuentaEnDb(tx, datos.ventaId, ctx.ahora, { bloquear: true })
      if (cuenta.venta.clienteId !== clienteId) throw new ErrorDePermiso('ver_pagos')
      if (cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada') {
        throw new ErrorDeNegocio('venta_cerrada', `La venta ya está ${cuenta.venta.estado}.`)
      }

      const pendientes = cuenta.saldos.filter((s) => s.pendienteTotalCentavos > 0)
      if (pendientes.length === 0) throw new ErrorDeNegocio('cuota_pagada', 'Esta venta no tiene cuotas pendientes.')
      if (datos.cantidadCuotas > pendientes.length) {
        throw new ErrorDeNegocio('cantidad_invalida', `Solo quedan ${pendientes.length} cuotas pendientes en esta venta.`)
      }

      const seleccionadas = pendientes.slice(0, datos.cantidadCuotas)
      const montoTotalCentavos = seleccionadas.reduce((acc, s) => acc + s.pendienteTotalCentavos, 0)
      const desglose = {
        capital: seleccionadas.reduce((acc, s) => acc + s.capitalPendienteCentavos, 0),
        recargo: seleccionadas.reduce((acc, s) => acc + s.recargoPendienteCentavos, 0),
        cargosExtra: seleccionadas.reduce((acc, s) => acc + s.cargosPendientesCentavos, 0),
      }

      // Bloqueo de todos los cobros pendientes de la venta para evitar pagos concurrentes entre 1 cuota y multi-cuota.
      const todosPendientes = await tx
        .select()
        .from(cobros)
        .where(and(eq(cobros.ventaId, cuenta.venta.id), eq(cobros.estado, 'pendiente')))
        .for('update')

      for (const ind of todosPendientes.filter((c) => c.cuotaId !== null)) {
        if (ind.pasarelaObjetoId) {
          const qInd = await consultarObjetoEnQuentli(quentli, ind.pasarelaObjetoId)
          if (qInd.existe && qInd.pagado) {
            const r = await registrarPagoDePasarelaEnTx(tx, ctx, quentli, ind.id, qInd)
            efectosPostPago = r.efectos
            return { yaPagado: true, cobroId: ind.id, urlPago: null, pagoId: r.pagoId }
          }
          if (ind.pasarelaObjetoId.startsWith('inv_')) {
            await quentli.cancelarFactura(ind.pasarelaObjetoId).catch(() => {})
          }
        }
        await tx.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, ind.id))
      }

      const existentes = todosPendientes.filter((c) => c.cuotaId === null)
      const existente = existentes[0]
      if (existente?.pasarelaObjetoId) {
        const q = await consultarObjetoEnQuentli(quentli, existente.pasarelaObjetoId)
        if (q.existe && q.pagado) {
          const r = await registrarPagoDePasarelaEnTx(tx, ctx, quentli, existente.id, q)
          efectosPostPago = r.efectos
          return { yaPagado: true, cobroId: existente.id, urlPago: null, pagoId: r.pagoId }
        }
        if (q.existe && !q.pagado && !q.cancelado && existente.montoCentavos === montoTotalCentavos && existente.urlPago) {
          for (const extra of existentes.slice(1)) {
            await tx.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, extra.id))
          }
          return { yaPagado: false, cobroId: existente.id, urlPago: existente.urlPago }
        }
      }
      for (const viejo of existentes) {
        await tx.update(cobros).set({ estado: 'cancelado', updatedAt: ctx.ahora }).where(eq(cobros.id, viejo.id))
      }

      const [nuevoCobro] = await tx
        .insert(cobros)
        .values({
          ventaId: cuenta.venta.id,
          clienteId,
          tipo: 'cuota',
          cuotaId: null,
          montoCentavos: montoTotalCentavos,
          desglose,
          createdBy: usuarioId,
          createdAt: ctx.ahora,
          updatedAt: ctx.ahora,
        })
        .returning()

      const base = portalUrlBase.replace(/\/+$/, '')
      const sesion = await quentli.crearSesionPago({
        items: seleccionadas.map((s) => ({
          nombre: `${s.tipo === 'mensualidad' ? `Mensualidad ${s.numero}` : s.tipo === 'convenio' ? `Convenio ${s.numero}` : s.tipo} · Lote ${cuenta.lote.clave}`,
          montoCentavos: s.pendienteTotalCentavos,
        })),
        metadata: {
          cobro_id: String(nuevoCobro!.id),
          venta_id: String(cuenta.venta.id),
          cliente_id: String(clienteId),
          cuotas: String(seleccionadas.length),
        },
        successUrl: `${base}/mis-pagos?cobro=${nuevoCobro!.id}`,
        cancelUrl: `${base}/mis-pagos`,
      })

      await tx.update(cobros).set({ pasarelaObjetoId: sesion.id, urlPago: sesion.url, updatedAt: ctx.ahora }).where(eq(cobros.id, nuevoCobro!.id))
      return { yaPagado: false, cobroId: nuevoCobro!.id, urlPago: sesion.url }
    })
  } catch (e) {
    if (e instanceof ErrorDePasarela) {
      logger.error({ codigo: e.codigo, detalle: e.detalleInterno }, 'Error de Quentli al iniciar cobro múltiple')
      throw new ErrorDeNegocio('pasarela_error', e.message)
    }
    throw e
  }
  await aplicarEfectosPostPagoPasarela(ctx.db, quentli, correo, efectosPostPago)
  return respuesta
}

/**
 * Verificación explícita desde el portal al regresar del checkout (`?cobro=<id>`).
 * PQ-08: solo acepta `cobroId`; nunca recibe un id de Quentli del navegador.
 */
export async function verificarCobroCliente(
  ctx: Contexto,
  quentli: ClienteQuentli,
  entrada: unknown,
  correo?: ServicioCorreo,
): Promise<ResultadoRegistroPasarela> {
  const datos = z.strictObject({ cobroId: id }).parse(entrada)
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_pagos')

  await exigirDentroDeLimite({ db: ctx.db, clave: `verif_cobro:cliente:${ctx.actor.clienteId}`, ventanaSegundos: 60, maximo: 30, ahora: ctx.ahora })

  const [cobro] = await ctx.db.select({ id: cobros.id, clienteId: cobros.clienteId }).from(cobros).where(eq(cobros.id, datos.cobroId))
  if (!cobro || cobro.clienteId !== ctx.actor.clienteId) {
    // PQ-07: el cliente B no puede verificar cobros del cliente A (ni distinguir si existe).
    throw new ErrorDePermiso('ver_pagos')
  }

  try {
    return await registrarPagoDePasarela(ctx, quentli, cobro.id, correo)
  } catch (e) {
    if (e instanceof ErrorDePasarela) {
      logger.error({ codigo: e.codigo, detalle: e.detalleInterno, cobroId: cobro.id }, 'Error de Quentli al verificar cobro')
      throw new ErrorDeNegocio('pasarela_error', e.message)
    }
    throw e
  }
}

/**
 * Procesa webhooks entrantes de Quentli validando firma HMAC-SHA256 sobre payload crudo (`C-02`),
 * persistiendo deduplicación por `[pasarela, eventoId]` (`PQ-04`) y registrando el pago contra API Quentli.
 */
export async function procesarWebhookQuentli(
  ctx: Contexto,
  quentli: ClienteQuentli,
  p: { cuerpoCrudo: string; firmaHeader: string | null; timestampHeader?: string | null; secretoWebhook: string | undefined; exigirTimestamp?: boolean },
  correo?: ServicioCorreo,
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (ctx.actor.tipo !== 'sistema' || ctx.actor.proceso !== 'webhook') throw new ErrorDePermiso('registrar_pago')

  const verif = verificarFirmaWebhookQuentli({
    cuerpoCrudo: p.cuerpoCrudo,
    firmaHeader: p.firmaHeader,
    timestampHeader: p.timestampHeader,
    secreto: p.secretoWebhook,
    ahora: ctx.ahora,
    exigirTimestamp: p.exigirTimestamp,
  })
  if (!verif.valida) {
    logger.warn({ motivo: verif.motivo }, 'Webhook de Quentli rechazado por firma inválida')
    await ctx.db
      .insert(eventosPasarela)
      .values({
        pasarela: 'quentli',
        eventoId: `rechazado:${randomUUID()}`,
        tipo: 'webhook.rechazado',
        payload: { motivo: verif.motivo ?? 'firma_invalida' },
        firmaValida: false,
        recibidoAt: ctx.ahora,
        procesadoAt: ctx.ahora,
        intentos: 1,
        resultado: 'firma_invalida',
        error: (verif.motivo ?? 'Firma inválida').slice(0, 400),
      })
      .catch((e) => {
        logger.warn({ err: e instanceof Error ? e.message : 'error' }, 'No se pudo auditar webhook rechazado')
      })
    return { status: 401, body: { error: 'Firma inválida' } }
  }

  let evento
  try {
    evento = parsearEventoWebhookQuentli(p.cuerpoCrudo)
  } catch {
    await ctx.db
      .insert(eventosPasarela)
      .values({
        pasarela: 'quentli',
        eventoId: `invalido:${randomUUID()}`,
        tipo: 'webhook.invalido',
        payload: { motivo: 'payload_invalido' },
        firmaValida: true,
        recibidoAt: ctx.ahora,
        procesadoAt: ctx.ahora,
        intentos: 1,
        resultado: 'payload_invalido',
        error: 'El cuerpo del webhook no cumple el esquema esperado.',
      })
      .catch((e) => {
        logger.warn({ err: e instanceof Error ? e.message : 'error' }, 'No se pudo auditar webhook con payload inválido')
      })
    return { status: 400, body: { error: 'Evento inválido' } }
  }

  const insertado = await ctx.db
    .insert(eventosPasarela)
    .values({
      pasarela: 'quentli',
      eventoId: evento.eventoId,
      tipo: evento.eventType,
      payload: evento.crudo,
      firmaValida: true,
      recibidoAt: ctx.ahora,
    })
    .onConflictDoNothing({ target: [eventosPasarela.pasarela, eventosPasarela.eventoId] })
    .returning({ id: eventosPasarela.id })

  if (insertado.length === 0) {
    // PQ-04: evento repetido responde 200 sin hacer nada.
    return { status: 200, body: { ok: true, resultado: 'ya_procesado' } }
  }

  const eventoDbId = insertado[0]!.id
  const marcarEvento = async (resultado: string, error?: string) => {
    await ctx.db
      .update(eventosPasarela)
      .set({ procesadoAt: error ? null : ctx.ahora, intentos: 1, resultado, error: error?.slice(0, 400) ?? null })
      .where(eq(eventosPasarela.id, eventoDbId))
  }

  if (!evento.objetoId) {
    await marcarEvento('ignorado_sin_objeto')
    return { status: 200, body: { ok: true, resultado: 'ignorado' } }
  }

  try {
    const q = await consultarObjetoEnQuentli(quentli, evento.objetoId)
    if (!q.existe) {
      await marcarEvento('objeto_no_encontrado')
      return { status: 200, body: { ok: true, resultado: 'objeto_no_encontrado' } }
    }
    if (!q.pagado) {
      await marcarEvento('no_pagado')
      return { status: 200, body: { ok: true, resultado: 'no_pagado' } }
    }

    const [cobro] = await ctx.db
      .select()
      .from(cobros)
      .where(and(eq(cobros.pasarela, 'quentli'), eq(cobros.pasarelaObjetoId, evento.objetoId)))

    if (!cobro) {
      await marcarEvento('cobro_no_encontrado', 'Cobro no localizado al recibir webhook; pendiente de reproceso')
      return { status: 200, body: { ok: true, resultado: 'cobro_no_encontrado' } }
    }

    const r = await enTransaccion(ctx, async (tx) => registrarPagoDePasarelaEnTx(tx, ctx, quentli, cobro.id, q))
    await aplicarEfectosPostPagoPasarela(ctx.db, quentli, correo, r.efectos)
    await marcarEvento(r.resultado)
    return { status: 200, body: { ok: true, resultado: r.resultado, pagoId: r.pagoId } }
  } catch (e) {
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : 'error desconocido'
    await marcarEvento('error_pendiente', msg)
    logger.error({ eventoId: evento.eventoId, error: msg }, 'Fallo al procesar evento de Quentli; queda pendiente de reproceso')
    return { status: 200, body: { ok: true, resultado: 'pendiente_reproceso' } }
  }
}

export interface CobroEnRevision extends Cobro {
  loteClave: string
  clienteNombre: string
}

export async function listarCobrosRevision(ctx: Contexto): Promise<CobroEnRevision[]> {
  autorizar(ctx.actor, 'ver_pagos')
  // Usa ver_pagos para listar alertas de cobros en revisión o por reembolsar (incluyendo cobros cancelados PQ-14).
  return ctx.db
    .select({
      id: cobros.id,
      ventaId: cobros.ventaId,
      clienteId: cobros.clienteId,
      tipo: cobros.tipo,
      cuotaId: cobros.cuotaId,
      montoCentavos: cobros.montoCentavos,
      desglose: cobros.desglose,
      estado: cobros.estado,
      revisarReembolso: cobros.revisarReembolso,
      motivoRevision: cobros.motivoRevision,
      pasarela: cobros.pasarela,
      pasarelaObjetoId: cobros.pasarelaObjetoId,
      urlPago: cobros.urlPago,
      venceAt: cobros.venceAt,
      pagadoAt: cobros.pagadoAt,
      createdAt: cobros.createdAt,
      createdBy: cobros.createdBy,
      updatedAt: cobros.updatedAt,
      loteClave: lotes.clave,
      clienteNombre: sql<string>`concat_ws(' ', ${clientes.nombre}, ${clientes.apellidoPaterno}, ${clientes.apellidoMaterno})`,
    })
    .from(cobros)
    .innerJoin(ventas, eq(ventas.id, cobros.ventaId))
    .innerJoin(lotes, eq(lotes.id, ventas.loteId))
    .innerJoin(clientes, eq(clientes.id, cobros.clienteId))
    .where(or(eq(cobros.estado, 'en_revision'), eq(cobros.revisarReembolso, true)))
    .orderBy(desc(cobros.id))
    .limit(200)
}

const EntradaResolverCobroRevision = z.strictObject({
  cobroId: id,
  resolucion: z.enum(['marcar_reembolsado', 'cancelar_sin_reembolso', 'cerrar_revision']),
  nota: textoLargo(500).min(5, 'Captura una nota o referencia de resolución (mínimo 5 caracteres).'),
})

/**
 * Resuelve manualmente un cobro marcado como `en_revision` o `revisarReembolso = true` (`cancelar_pago`),
 * dejando trazabilidad inmutable en `audit_log`.
 */
export async function resolverCobroRevision(ctx: Contexto, entrada: unknown): Promise<Cobro> {
  const datos = EntradaResolverCobroRevision.parse(entrada)
  autorizar(ctx.actor, 'cancelar_pago')

  return enTransaccion(ctx, async (tx) => {
    const [actual] = await tx.select().from(cobros).where(eq(cobros.id, datos.cobroId)).for('update')
    if (!actual) throw new ErrorDeNegocio('cobro_no_encontrado', 'El cobro no existe.')
    if (actual.estado !== 'en_revision' && !actual.revisarReembolso) {
      throw new ErrorDeNegocio('cobro_sin_revision', 'Este cobro no está pendiente de revisión ni marcado para reembolso.')
    }

    const [pagoVigente] = await tx
      .select({ id: pagos.id })
      .from(pagos)
      .where(and(eq(pagos.cobroId, actual.id), eq(pagos.estado, 'vigente')))
      .limit(1)

    let estadoNuevo: Cobro['estado']
    let motivoRevision: string

    if (datos.resolucion === 'marcar_reembolsado') {
      estadoNuevo = 'reembolsado'
      motivoRevision = `[Reembolsado] ${datos.nota}`
    } else if (datos.resolucion === 'cancelar_sin_reembolso') {
      if (pagoVigente) {
        throw new ErrorDeNegocio(
          'cobro_con_pago_vigente',
          'Este cobro ya tiene un pago vigente registrado; cancela el pago o márcalo como reembolsado.',
        )
      }
      estadoNuevo = 'cancelado'
      motivoRevision = `[Cancelado tras revisión] ${datos.nota}`
    } else {
      if (pagoVigente) {
        estadoNuevo = 'pagado'
        motivoRevision = `[Revisión cerrada] ${datos.nota}`
      } else if (actual.estado === 'cancelado') {
        estadoNuevo = 'cancelado'
        motivoRevision = `[Revisión cerrada] ${datos.nota}`
      } else {
        throw new ErrorDeNegocio(
          'resolucion_invalida',
          'Este cobro en revisión no tiene pago vigente; elige marcar como reembolsado o cancelar sin reembolso.',
        )
      }
    }

    const [actualizado] = await tx
      .update(cobros)
      .set({
        estado: estadoNuevo,
        revisarReembolso: false,
        motivoRevision,
        updatedAt: ctx.ahora,
      })
      .where(eq(cobros.id, actual.id))
      .returning()

    await registrarBitacora(tx, ctx, {
      accion: 'resolucion_cobro_revision',
      tabla: 'cobros',
      registroId: actual.id,
      detalle: {
        resolucion: datos.resolucion,
        nota: datos.nota,
        estadoAnterior: actual.estado,
        estadoNuevo,
      },
    })

    return actualizado!
  })
}

/** Lista los cobros en línea pendientes de una venta específica para control de caja y portal. */
export async function listarCobrosPendientesVenta(ctx: Contexto, entrada: unknown): Promise<Cobro[]> {
  const datos = z.strictObject({ ventaId: id }).parse(entrada)
  const [venta] = await ctx.db
    .select({ id: ventas.id, clienteId: ventas.clienteId, vendedorUsuarioId: ventas.vendedorUsuarioId })
    .from(ventas)
    .where(eq(ventas.id, datos.ventaId))
  if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta no existe.')

  if (ctx.actor.tipo === 'cliente') {
    if (venta.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('ver_pagos')
  } else {
    autorizar(ctx.actor, 'ver_pagos', { propietarioUsuarioId: venta.vendedorUsuarioId })
  }

  return ctx.db
    .select()
    .from(cobros)
    .where(and(eq(cobros.ventaId, venta.id), eq(cobros.estado, 'pendiente')))
    .orderBy(desc(cobros.id))
    .limit(50)
}

/**
 * Permite al personal autorizado (`registrar_pago`) consultar en Quentli un cobro pendiente
 * específico y reflejarlo de inmediato en la contabilidad sin esperar al cron o webhook.
 */
export async function verificarCobroStaff(
  ctx: Contexto,
  quentli: ClienteQuentli,
  entrada: unknown,
  correo?: ServicioCorreo,
): Promise<ResultadoRegistroPasarela> {
  const datos = z.strictObject({ cobroId: id }).parse(entrada)
  autorizar(ctx.actor, 'registrar_pago')

  const [cobro] = await ctx.db.select({ id: cobros.id }).from(cobros).where(eq(cobros.id, datos.cobroId))
  if (!cobro) throw new ErrorDeNegocio('cobro_no_encontrado', 'El cobro no existe.')

  try {
    return await registrarPagoDePasarela(ctx, quentli, cobro.id, correo)
  } catch (e) {
    if (e instanceof ErrorDePasarela) {
      logger.error({ codigo: e.codigo, detalle: e.detalleInterno, cobroId: cobro.id }, 'Error de Quentli al verificar cobro desde admin')
      throw new ErrorDeNegocio('pasarela_error', e.message)
    }
    throw e
  }
}

/**
 * Conciliación ligera automática al cargar el portal del cliente: revisa hasta 5 cobros
 * `pendiente` recientes del titular autenticado para reflejar pagos ya liquidados en Quentli
 * incluso si el navegador cerró la pestaña antes de volver con `?cobro=`.
 */
export async function verificarCobrosPendientesCliente(
  ctx: Contexto,
  quentli: ClienteQuentli,
  correo?: ServicioCorreo,
): Promise<{ revisados: number; registrados: { cobroId: number; pagoId: number }[]; errores: number }> {
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_pagos')
  const pendientes = await ctx.db
    .select({ id: cobros.id })
    .from(cobros)
    .where(and(eq(cobros.clienteId, ctx.actor.clienteId), eq(cobros.estado, 'pendiente'), isNotNull(cobros.pasarelaObjetoId)))
    .orderBy(desc(cobros.id))
    .limit(5)

  const registrados: { cobroId: number; pagoId: number }[] = []
  let errores = 0
  for (const c of pendientes) {
    try {
      const r = await registrarPagoDePasarela(ctx, quentli, c.id, correo)
      if (r.resultado === 'registrado' && r.pagoId) {
        registrados.push({ cobroId: c.id, pagoId: r.pagoId })
      }
    } catch (e) {
      errores++
      logger.warn(
        { cobroId: c.id, error: e instanceof Error ? e.message : 'error pasarela' },
        'Error no bloqueante al verificar cobro pendiente en portal',
      )
    }
  }
  return { revisados: pendientes.length, registrados, errores }
}
