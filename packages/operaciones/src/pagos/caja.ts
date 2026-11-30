/**
 * @module @ruiz/operaciones/pagos/caja
 * Registro presencial de pagos en caja, transferencia o cheque (`registrarPago`),
 * aplicación en cascada por antigüedad sobre recargos/cargos/capital (`A-05..A-17`),
 * emisión de recibos foliados y cancelación/reversión auditada de pagos.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '@ruiz/config/env'
import { ErrorDePermiso, alcanceDe, autorizar, puede } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import {
  type EstadoVenta,
  ErrorDeNegocio,
  type FechaISO,
  esFechaISO,
  formatearMxn,
  hoyMx,
  repartirPagoEnCuotas,
  sumarDias,
  validarTransicionVenta,
} from '@ruiz/dominio'
import type { ClienteQuentli } from '@ruiz/quentli'
import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, pesos, texto, textoLargo } from '../catalogo/esquemas'
import { restriccionDe } from '../catalogo/lotes'
import { obtenerConfiguracionPublica } from '../configuracion/sistema'
import { type Contexto, idDelActor } from '../contexto'
import type { ServicioCorreo } from '../infra/correo'
import { generarPdfReciboPago } from '../infra/pdf/recibo-pago'
import { construirMarcaCustodiaPdf } from '../privacidad/antifiltracion'
import { enTransaccion } from '../transaccion'
import { cargarEstadoCuentaEnDb } from './estado-cuenta'
import { cancelarFacturasQuentli, enviarCorreoConfirmacionPago } from './soporte-pasarela'

const { ajustes, aplicacionesPago, clientes, cobros, cotizaciones, cuentasBancarias, cuotas, desarrollos, lotes, pagos, ventas } = esquema

export type Pago = typeof pagos.$inferSelect

const fecha = z.string().refine(esFechaISO, 'La fecha no es válida.') as unknown as z.ZodType<FechaISO>

export const ETIQUETA_FORMA_PAGO: Record<Pago['formaPago'], string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  cheque: 'Cheque',
  tarjeta: 'Tarjeta',
  deposito: 'Depósito',
  ruta_cobranza: 'Ruta de cobranza',
}

/**
 * Recalcula el estado de la venta según lo cubierto por pagos vigentes:
 * apartada → en_enganche (apartado pagado) → activa (formalizada y enganche cubierto) → liquidada (saldo 0).
 * Con `permitirReversion: true` (usado al cancelar un pago), puede retroceder una venta si el pago cancelado
 * deja saldo pendiente.
 */
export async function actualizarEstadoVentaPorPagos(
  tx: Tx,
  ctx: Contexto,
  ventaId: number,
  opciones: { permitirReversion?: boolean } = {},
): Promise<EstadoVenta> {
  const cuenta = await cargarEstadoCuentaEnDb(tx, ventaId, ctx.ahora)
  let actual = cuenta.venta.estado
  if (actual === 'cancelada') return actual
  if (!opciones.permitirReversion && actual === 'liquidada') return actual

  const apartadoPendiente = cuenta.saldos.filter((c) => c.tipo === 'apartado').reduce((s, c) => s + c.pendienteTotalCentavos, 0)
  const enganchePendiente = cuenta.saldos.filter((c) => c.tipo === 'enganche').reduce((s, c) => s + c.pendienteTotalCentavos, 0)

  if (opciones.permitirReversion) {
    const deseado: EstadoVenta =
      apartadoPendiente > 0
        ? 'apartada'
        : !cuenta.venta.formalizadaAt || enganchePendiente > 0
          ? 'en_enganche'
          : cuenta.resumen.saldoTotalRestanteCentavos > 0 || cuenta.saldos.length === 0
            ? 'activa'
            : 'liquidada'
    if (deseado !== actual) {
      await tx
        .update(ventas)
        .set({
          estado: deseado,
          ...(deseado === 'en_enganche' && !cuenta.venta.engancheVenceFecha
            ? { engancheVenceFecha: sumarDias(hoyMx(ctx.ahora), cuenta.desarrollo.diasEnganche) }
            : {}),
          updatedAt: ctx.ahora,
        })
        .where(eq(ventas.id, ventaId))
    }
    return deseado
  }

  const updates: Partial<typeof ventas.$inferInsert> = {}

  if (actual === 'apartada' && apartadoPendiente === 0) {
    validarTransicionVenta(actual, 'en_enganche')
    actual = 'en_enganche'
    updates.estado = 'en_enganche'
    if (!cuenta.venta.engancheVenceFecha) {
      updates.engancheVenceFecha = sumarDias(hoyMx(ctx.ahora), cuenta.desarrollo.diasEnganche)
    }
  }

  if (actual === 'en_enganche' && cuenta.venta.formalizadaAt !== null && enganchePendiente === 0) {
    validarTransicionVenta(actual, 'activa')
    actual = 'activa'
    updates.estado = 'activa'
  }

  if (actual === 'activa' && cuenta.venta.formalizadaAt !== null && cuenta.resumen.saldoTotalRestanteCentavos === 0 && cuenta.saldos.length > 0) {
    validarTransicionVenta(actual, 'liquidada')
    actual = 'liquidada'
    updates.estado = 'liquidada'
  }

  if (updates.estado || updates.engancheVenceFecha) {
    await tx.update(ventas).set({ ...updates, updatedAt: ctx.ahora }).where(eq(ventas.id, ventaId))
  }
  return actual
}

/** Formas de pago que pasan por un banco: en ventanilla exigen cuenta receptora y referencia (F-04). */
const FORMAS_CON_REFERENCIA: ReadonlySet<string> = new Set(['transferencia', 'deposito', 'cheque'])

const EntradaPagoCaja = z.strictObject({
  ventaId: id,
  monto: pesos.refine((c) => c > 0, 'El monto debe ser mayor que cero.'),
  formaPago: z.enum(esquema.formaPago.enumValues),
  fechaPago: opcional(fecha),
  cuotaObjetivoId: opcional(id),
  cuentaBancariaId: opcional(id),
  referenciaExterna: opcional(texto(120)),
  llaveIdempotencia: opcional(texto(80)),
  notas: opcional(textoLargo(400)),
})

/**
 * Registra un pago presencial/transferencia en caja con bloqueo pesimista `FOR UPDATE` sobre
 * venta y cuotas (`A-14`), idempotencia opcional (`llaveIdempotencia`), bloqueo de referencias
 * bancarias duplicadas en la misma cuenta, reparto en cascada (`repartirPagoEnCuotas`) y envío
 * de recibo por correo al cliente cuando hay dirección disponible.
 */
export async function registrarPagoCaja(
  ctx: Contexto,
  entrada: unknown,
  correo?: ServicioCorreo,
  quentli?: ClienteQuentli | null,
  /**
   * `ventanilla: true` = el registro viene del formulario de caja del admin (F-04). Exige la llave de
   * idempotencia y, en transferencia/depósito/cheque, la cuenta que recibió el dinero y la referencia.
   * Los llamadores programáticos (seed, pruebas) no lo activan.
   */
  opciones: { ventanilla?: boolean } = {},
): Promise<{ pago: Pago; estadoVenta: EstadoVenta }> {
  const datos = EntradaPagoCaja.parse(entrada)
  autorizar(ctx.actor, 'registrar_pago')
  const responsable = idDelActor(ctx.actor)
  if (!responsable) throw new ErrorDePermiso('registrar_pago')
  if (opciones.ventanilla) {
    if (!datos.llaveIdempotencia) {
      throw new ErrorDeNegocio('llave_requerida', 'No se pudo verificar el envío del pago. Recarga la página e intenta de nuevo.')
    }
    if (FORMAS_CON_REFERENCIA.has(datos.formaPago) && (!datos.cuentaBancariaId || !datos.referenciaExterna?.trim())) {
      throw new ErrorDeNegocio(
        'referencia_requerida',
        'Para transferencia, depósito o cheque selecciona la cuenta que recibió el dinero y captura la referencia o folio.',
      )
    }
  }

  const hoy = hoyMx(ctx.ahora)
  const fechaPago = datos.fechaPago ?? hoy
  if (fechaPago > hoy) throw new ErrorDeNegocio('fecha_futura', 'La fecha del pago no puede ser futura.')

  let resultado: {
    pago: Pago
    estadoVenta: EstadoVenta
    idempotente: boolean
    facturasCancelarIds: (string | null)[]
    clienteEmail: string | null
    clienteNombre: string
    desarrolloNombre: string
    loteClave: string
  }

  try {
    resultado = await enTransaccion(ctx, async (tx) => {
      // Bloquea la venta ANTES de revisar la llave (F-04): dos envíos simultáneos con la misma llave
      // se forman en fila; el segundo ve el pago del primero y recibe la misma respuesta.
      const cuenta = await cargarEstadoCuentaEnDb(tx, datos.ventaId, ctx.ahora, { bloquear: true, fechaCalculo: fechaPago })
      if (datos.llaveIdempotencia) {
        const [previo] = await tx.select().from(pagos).where(eq(pagos.llaveIdempotencia, datos.llaveIdempotencia))
        if (previo) {
          if (previo.ventaId !== datos.ventaId || previo.montoCentavos !== datos.monto) {
            throw new ErrorDeNegocio('idempotencia_conflicto', 'La llave de idempotencia ya fue utilizada en otra operación.')
          }
          const [vPrev] = await tx.select({ estado: ventas.estado }).from(ventas).where(eq(ventas.id, previo.ventaId))
          return {
            pago: previo,
            estadoVenta: vPrev?.estado ?? 'apartada',
            idempotente: true,
            facturasCancelarIds: [],
            clienteEmail: null,
            clienteNombre: '',
            desarrolloNombre: '',
            loteClave: '',
          }
        }
      }

      if (fechaPago < hoy && !puede(ctx.actor, 'condonar_recargo')) {
        const cuentaHoy = await cargarEstadoCuentaEnDb(tx, datos.ventaId, ctx.ahora, { fechaCalculo: hoy })
        if (cuenta.resumen.recargoPendienteCentavos < cuentaHoy.resumen.recargoPendienteCentavos) {
          throw new ErrorDePermiso('condonar_recargo')
        }
      }
      if (cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada') {
        throw new ErrorDeNegocio('venta_cerrada', `No se pueden registrar pagos en una venta ${cuenta.venta.estado}.`)
      }
      if (datos.monto > cuenta.resumen.saldoTotalRestanteCentavos) {
        throw new ErrorDeNegocio('monto_excede_saldo_venta', 'El monto supera el saldo total pendiente de la venta.')
      }

      if (datos.cuentaBancariaId) {
        const [cb] = await tx
          .select({ id: cuentasBancarias.id, activa: cuentasBancarias.activa })
          .from(cuentasBancarias)
          .where(eq(cuentasBancarias.id, datos.cuentaBancariaId))
        if (!cb || !cb.activa) throw new ErrorDeNegocio('cuenta_invalida', 'La cuenta bancaria seleccionada no está activa.')

        if (datos.referenciaExterna) {
          const refNorm = datos.referenciaExterna.trim().toLowerCase()
          const [dup] = await tx
            .select({ id: pagos.id })
            .from(pagos)
            .where(
              and(
                eq(pagos.estado, 'vigente'),
                eq(pagos.cuentaBancariaId, datos.cuentaBancariaId),
                sql`lower(trim(${pagos.referenciaExterna})) = ${refNorm}`,
              ),
            )
            .limit(1)
          if (dup) {
            throw new ErrorDeNegocio('referencia_duplicada', 'Esta referencia bancaria ya fue registrada en otro pago vigente.')
          }
        }
      }

      const aplicaciones = repartirPagoEnCuotas({
        montoCentavos: datos.monto,
        saldosOrdenados: cuenta.saldos,
        cuotaObjetivoId: datos.cuotaObjetivoId ?? undefined,
        permitirServiciosExcedente: false,
      })

      const [pago] = await tx
        .insert(pagos)
        .values({
          ventaId: cuenta.venta.id,
          clienteId: cuenta.venta.clienteId,
          fechaPago,
          montoCentavos: datos.monto,
          formaPago: datos.formaPago,
          origen: 'caja',
          cuentaBancariaId: datos.cuentaBancariaId,
          referenciaExterna: datos.referenciaExterna,
          llaveIdempotencia: datos.llaveIdempotencia,
          cobradorUsuarioId: datos.formaPago === 'ruta_cobranza' ? responsable : null,
          notas: datos.notas,
          registradoPor: responsable,
          createdAt: ctx.ahora,
        })
        .returning()

      await tx.insert(aplicacionesPago).values(
        aplicaciones.map((a) => ({
          pagoId: pago!.id,
          cuotaId: a.cuotaId,
          concepto: a.concepto,
          montoCentavos: a.montoCentavos,
          cargoExtraId: a.cargoExtraId,
          createdAt: ctx.ahora,
        })),
      )

      const cuotasIds = [...new Set(aplicaciones.map((a) => a.cuotaId).filter((x): x is number => x !== null))]
      const cobrosCancelados = await tx
        .update(cobros)
        .set({ estado: 'cancelado', motivoRevision: 'Cuota modificada por pago en caja', updatedAt: ctx.ahora })
        .where(
          and(
            eq(cobros.ventaId, cuenta.venta.id),
            eq(cobros.estado, 'pendiente'),
            cuotasIds.length > 0 ? or(inArray(cobros.cuotaId, cuotasIds), isNull(cobros.cuotaId)) : isNull(cobros.cuotaId),
          ),
        )
        .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })

      const estadoVenta = await actualizarEstadoVentaPorPagos(tx, ctx, cuenta.venta.id)
      const [cli] = await tx.select({ email: clientes.email }).from(clientes).where(eq(clientes.id, cuenta.venta.clienteId))
      return {
        pago: pago!,
        estadoVenta,
        idempotente: false,
        facturasCancelarIds: cobrosCancelados.map((c) => c.pasarelaObjetoId),
        clienteEmail: cli?.email ?? null,
        clienteNombre: cuenta.clienteNombre,
        desarrolloNombre: cuenta.desarrollo.nombre,
        loteClave: cuenta.lote.clave,
      }
    })
  } catch (e) {
    const restriccion = restriccionDe(e)
    if (restriccion === 'pagos_referencia_bancaria_unica') {
      throw new ErrorDeNegocio('referencia_duplicada', 'Esta referencia bancaria ya fue registrada en otro pago vigente.')
    }
    throw e
  }

  if (!resultado.idempotente) {
    await cancelarFacturasQuentli(quentli, resultado.facturasCancelarIds)
    await enviarCorreoConfirmacionPago(
      correo,
      {
        pagoId: resultado.pago.id,
        clienteEmail: resultado.clienteEmail,
        clienteNombre: resultado.clienteNombre,
        desarrolloNombre: resultado.desarrolloNombre,
        loteClave: resultado.loteClave,
        montoCentavos: resultado.pago.montoCentavos,
        formaPagoEtiqueta: ETIQUETA_FORMA_PAGO[resultado.pago.formaPago],
        fechaPago: resultado.pago.fechaPago,
      },
      ctx.db,
    )
  }

  return { pago: resultado.pago, estadoVenta: resultado.estadoVenta }
}

/** Cancela un pago vigente (excepto en ventas ya canceladas), marca reembolso si provino de pasarela y recalcula el estado de la venta. */
export async function cancelarPago(ctx: Contexto, entrada: unknown): Promise<Pago> {
  const datos = z.strictObject({ pagoId: id, motivo: texto(300).min(5, 'Explica el motivo de la cancelación.') }).parse(entrada)
  autorizar(ctx.actor, 'cancelar_pago')

  return enTransaccion(ctx, async (tx) => {
    const [pago] = await tx.select().from(pagos).where(eq(pagos.id, datos.pagoId)).for('update')
    if (!pago) throw new ErrorDeNegocio('pago_no_encontrado', 'El pago no existe.')
    if (pago.estado === 'cancelado') throw new ErrorDeNegocio('pago_ya_cancelado', 'Este pago ya está cancelado.')

    const [venta] = await tx.select().from(ventas).where(eq(ventas.id, pago.ventaId)).for('update')
    if (venta && venta.estado === 'cancelada') {
      throw new ErrorDeNegocio('venta_cerrada', 'No se puede cancelar un pago de una venta cancelada.')
    }

    // F-03: si el pago cubrió cuotas que un convenio ya reemplazó, el convenio se calculó
    // descontándolo. Cancelarlo ahora haría desaparecer esa deuda (el estado de cuenta solo calcula
    // cuotas vigentes). Primero se cancela el convenio (restaura las cuotas) y después el pago.
    const [enCuotaReemplazada] = await tx
      .select({ cuotaId: aplicacionesPago.cuotaId })
      .from(aplicacionesPago)
      .innerJoin(cuotas, eq(cuotas.id, aplicacionesPago.cuotaId))
      .where(and(eq(aplicacionesPago.pagoId, pago.id), ne(cuotas.estado, 'vigente')))
      .limit(1)
    if (enCuotaReemplazada) {
      throw new ErrorDeNegocio(
        'pago_en_cuota_reemplazada',
        'Este pago se aplicó a cuotas que un convenio reemplazó. Cancela primero el convenio y después el pago.',
      )
    }

    const [cancelado] = await tx
      .update(pagos)
      .set({
        estado: 'cancelado',
        canceladoMotivo: datos.motivo,
        canceladoPor: idDelActor(ctx.actor),
        canceladoAt: ctx.ahora,
      })
      .where(eq(pagos.id, pago.id))
      .returning()

    if (pago.cobroId) {
      await tx
        .update(cobros)
        .set({
          revisarReembolso: true,
          motivoRevision: `Pago #${pago.id} cancelado manualmente: ${datos.motivo}`,
          updatedAt: ctx.ahora,
        })
        .where(eq(cobros.id, pago.cobroId))
    }

    await actualizarEstadoVentaPorPagos(tx, ctx, pago.ventaId, { permitirReversion: true })
    return cancelado!
  })
}

/** Registra una condonación parcial o total sobre el recargo moratorio acumulado de una cuota. */
export async function condonarRecargo(
  ctx: Contexto,
  entrada: unknown,
  quentli?: ClienteQuentli | null,
): Promise<typeof ajustes.$inferSelect> {
  const datos = z
    .strictObject({
      ventaId: id,
      cuotaId: id,
      monto: pesos.refine((c) => c > 0, 'El monto a condonar debe ser mayor que cero.'),
      motivo: texto(300).min(5, 'Explica el motivo de la condonación.'),
    })
    .parse(entrada)
  autorizar(ctx.actor, 'condonar_recargo')
  const responsable = idDelActor(ctx.actor)
  if (!responsable) throw new ErrorDePermiso('condonar_recargo')

  const { ajuste, facturasCancelarIds } = await enTransaccion(ctx, async (tx) => {
    const cuenta = await cargarEstadoCuentaEnDb(tx, datos.ventaId, ctx.ahora, { bloquear: true })
    if (cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada') {
      throw new ErrorDeNegocio('venta_cerrada', `No se pueden condonar recargos de una venta ${cuenta.venta.estado}.`)
    }
    const saldo = cuenta.saldos.find((s) => s.cuotaId === datos.cuotaId)
    if (!saldo) throw new ErrorDeNegocio('cuota_no_encontrada', 'La cuota no existe o no está vigente en esta venta.')
    if (datos.monto > saldo.recargoPendienteCentavos) {
      throw new ErrorDeNegocio('condonacion_excede_recargo', 'El monto a condonar excede el recargo pendiente de la cuota.')
    }

    const [creado] = await tx
      .insert(ajustes)
      .values({
        ventaId: cuenta.venta.id,
        cuotaId: saldo.cuotaId,
        tipo: 'condonacion_recargo',
        montoCentavos: datos.monto,
        motivo: datos.motivo,
        autorizadoPor: responsable,
        createdAt: ctx.ahora,
      })
      .returning()

    const cancelados = await tx
      .update(cobros)
      .set({ estado: 'cancelado', motivoRevision: 'Recargo condonado en caja', updatedAt: ctx.ahora })
      .where(and(eq(cobros.ventaId, cuenta.venta.id), eq(cobros.estado, 'pendiente'), or(eq(cobros.cuotaId, saldo.cuotaId), isNull(cobros.cuotaId))))
      .returning({ pasarelaObjetoId: cobros.pasarelaObjetoId })

    await actualizarEstadoVentaPorPagos(tx, ctx, cuenta.venta.id)
    return { ajuste: creado!, facturasCancelarIds: cancelados.map((c) => c.pasarelaObjetoId) }
  })
  await cancelarFacturasQuentli(quentli, facturasCancelarIds)
  return ajuste
}

export interface PagoEnLista {
  id: number
  ventaId: number
  clienteId: number
  clienteNombre: string
  loteClave: string
  desarrolloNombre: string
  fechaPago: string
  montoCentavos: number
  formaPago: Pago['formaPago']
  origen: Pago['origen']
  referenciaExterna: string | null
  estado: Pago['estado']
}

export async function listarPagos(ctx: Contexto, filtro?: unknown): Promise<PagoEnLista[]> {
  const f = z.strictObject({ ventaId: id.optional(), estado: z.enum(esquema.estadoPago.enumValues).optional() }).parse(filtro ?? {})
  const alcance = alcanceDe(ctx.actor, 'ver_pagos')
  if (alcance === 'ninguno') throw new ErrorDePermiso('ver_pagos')

  return ctx.db
    .select({
      id: pagos.id,
      ventaId: pagos.ventaId,
      clienteId: pagos.clienteId,
      clienteNombre: sql<string>`concat_ws(' ', ${clientes.nombre}, ${clientes.apellidoPaterno}, ${clientes.apellidoMaterno})`,
      loteClave: lotes.clave,
      desarrolloNombre: desarrollos.nombre,
      fechaPago: pagos.fechaPago,
      montoCentavos: pagos.montoCentavos,
      formaPago: pagos.formaPago,
      origen: pagos.origen,
      referenciaExterna: pagos.referenciaExterna,
      estado: pagos.estado,
    })
    .from(pagos)
    .innerJoin(clientes, eq(clientes.id, pagos.clienteId))
    .innerJoin(ventas, eq(ventas.id, pagos.ventaId))
    .innerJoin(lotes, eq(lotes.id, ventas.loteId))
    .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
    .where(
      and(
        alcance === 'propios' ? eq(ventas.vendedorUsuarioId, idDelActor(ctx.actor) ?? '') : undefined,
        f.ventaId ? eq(pagos.ventaId, f.ventaId) : undefined,
        f.estado ? eq(pagos.estado, f.estado) : undefined,
      ),
    )
    .orderBy(desc(pagos.fechaPago), desc(pagos.id))
    .limit(200)
}

const ETIQUETA_CONCEPTO: Record<(typeof aplicacionesPago.$inferSelect)['concepto'], string> = {
  apartado: 'Apartado',
  enganche: 'Enganche',
  capital: 'Mensualidad / Capital',
  recargo: 'Recargo por mora',
  cargo_extra: 'Cargo extra',
  servicios: 'Servicios / Saldo a favor',
}

function resolverLlaveHmacComprobante(llaveHmacBase64?: string): Buffer {
  const candidata = llaveHmacBase64 ?? process.env.LLAVE_HMAC
  if (candidata) {
    const buf = Buffer.from(candidata, 'base64')
    if (buf.length === 32) return buf
  }
  if (process.env.NODE_ENV === 'test') {
    return Buffer.alloc(32, 9)
  }
  return Buffer.from(env().LLAVE_HMAC, 'base64')
}

export interface ParametrosSelloComprobante {
  tipo: 'recibo' | 'estado_cuenta' | 'cotizacion'
  folioId: number
  referenciaId: number
  montoCentavos: number
  fechaISO: string
  estado: string
}

/**
 * Calcula un sello digital verificable HMAC-SHA256 de 16 caracteres (`XXXX-XXXX-XXXX-XXXX`)
 * sobre la cadena canónica del comprobante emitido en PDF.
 */
export function calcularSelloComprobante(p: ParametrosSelloComprobante, llaveHmacBase64?: string): string {
  const llave = resolverLlaveHmacComprobante(llaveHmacBase64)
  const payload = `${p.tipo}|${p.folioId}|${p.referenciaId}|${p.montoCentavos}|${p.fechaISO}|${p.estado}`
  const hex = createHmac('sha256', llave).update(payload, 'utf8').digest('hex').slice(0, 16).toUpperCase()
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`
}

export interface ResultadoVerificacionSello {
  valido: boolean
  tipo: 'recibo' | 'cotizacion' | 'estado_cuenta'
  folioId: number
  resumen: string | null
}

/**
 * Verifica la autenticidad criptográfica de un sello digital impreso en un recibo de pago,
 * cotización o estado de cuenta PDF contrastando contra los registros oficiales de PostgreSQL.
 */
export async function verificarSelloComprobante(
  ctx: Contexto,
  entrada: unknown,
  llaveHmacBase64?: string,
): Promise<ResultadoVerificacionSello> {
  if (alcanceDe(ctx.actor, 'ver_pagos') === 'ninguno' && alcanceDe(ctx.actor, 'ver_bitacora') === 'ninguno') {
    throw new ErrorDePermiso('ver_pagos')
  }
  const datos = z
    .strictObject({
      tipo: z.enum(['recibo', 'cotizacion', 'estado_cuenta']),
      folioId: id,
      sello: texto(40).min(8, 'Captura el sello digital de verificación.'),
      fechaCalculo: opcional(fecha),
    })
    .parse(entrada)

  const recibidoClean = datos.sello.replace(/[\s-]+/g, '').toUpperCase()
  const comparar = (esperadoFormateado: string): boolean => {
    const esperadoClean = esperadoFormateado.replace(/[\s-]+/g, '').toUpperCase()
    const a = Buffer.from(esperadoClean, 'utf8')
    const b = Buffer.from(recibidoClean, 'utf8')
    return a.length === b.length && timingSafeEqual(a, b)
  }

  if (datos.tipo === 'recibo') {
    const [fila] = await ctx.db
      .select({
        pago: pagos,
        loteClave: lotes.clave,
        clienteNombre: sql<string>`concat_ws(' ', ${clientes.nombre}, ${clientes.apellidoPaterno}, ${clientes.apellidoMaterno})`,
      })
      .from(pagos)
      .innerJoin(ventas, eq(ventas.id, pagos.ventaId))
      .innerJoin(lotes, eq(lotes.id, ventas.loteId))
      .innerJoin(clientes, eq(clientes.id, pagos.clienteId))
      .where(eq(pagos.id, datos.folioId))
    if (!fila) return { valido: false, tipo: 'recibo', folioId: datos.folioId, resumen: null }

    const esperado = calcularSelloComprobante(
      {
        tipo: 'recibo',
        folioId: fila.pago.id,
        referenciaId: fila.pago.ventaId,
        montoCentavos: fila.pago.montoCentavos,
        fechaISO: fila.pago.fechaPago,
        estado: fila.pago.estado,
      },
      llaveHmacBase64,
    )
    const valido = comparar(esperado)
    return {
      valido,
      tipo: 'recibo',
      folioId: fila.pago.id,
      resumen: valido
        ? `Recibo #${fila.pago.id} (${fila.pago.estado}) · ${formatearMxn(fila.pago.montoCentavos)} · ${fila.clienteNombre} · Lote ${fila.loteClave} · Fecha ${fila.pago.fechaPago}`
        : `El sello no coincide con los registros del recibo #${fila.pago.id}.`,
    }
  }

  if (datos.tipo === 'estado_cuenta') {
    let cuenta
    try {
      cuenta = await cargarEstadoCuentaEnDb(
        ctx.db,
        datos.folioId,
        ctx.ahora,
        datos.fechaCalculo ? { fechaCalculo: datos.fechaCalculo } : {},
      )
    } catch {
      return { valido: false, tipo: 'estado_cuenta', folioId: datos.folioId, resumen: null }
    }
    const esperado = calcularSelloComprobante(
      {
        tipo: 'estado_cuenta',
        folioId: cuenta.venta.id,
        referenciaId: cuenta.venta.loteId,
        montoCentavos: cuenta.resumen.saldoTotalOperacionCentavos,
        fechaISO: cuenta.fechaCalculo,
        estado: cuenta.venta.estado,
      },
      llaveHmacBase64,
    )
    const valido = comparar(esperado)
    return {
      valido,
      tipo: 'estado_cuenta',
      folioId: cuenta.venta.id,
      resumen: valido
        ? `Estado de cuenta Venta #${cuenta.venta.id} (${cuenta.venta.estado}) · Saldo ${formatearMxn(cuenta.resumen.saldoTotalOperacionCentavos)} · ${cuenta.clienteNombre} · Lote ${cuenta.lote.clave} · Corte ${cuenta.fechaCalculo}`
        : `El sello no coincide con el estado de cuenta de la venta #${cuenta.venta.id} al ${cuenta.fechaCalculo}.`,
    }
  }

  const [cot] = await ctx.db
    .select({
      cotizacion: cotizaciones,
      loteClave: lotes.clave,
    })
    .from(cotizaciones)
    .innerJoin(lotes, eq(lotes.id, cotizaciones.loteId))
    .where(eq(cotizaciones.id, datos.folioId))
  if (!cot) return { valido: false, tipo: 'cotizacion', folioId: datos.folioId, resumen: null }

  const c = cot.cotizacion
  const esperado = calcularSelloComprobante(
    {
      tipo: 'cotizacion',
      folioId: c.id,
      referenciaId: c.loteId,
      montoCentavos: c.precioFinalCentavos,
      fechaISO: c.vigenciaHasta,
      estado: String(c.engancheCentavos),
    },
    llaveHmacBase64,
  )
  const valido = comparar(esperado)
  return {
    valido,
    tipo: 'cotizacion',
    folioId: c.id,
    resumen: valido
      ? `Cotización #${c.id} (${c.estado}) · ${formatearMxn(c.precioFinalCentavos)} · ${c.nombreCliente} ${c.apellidoPaternoCliente} · Lote ${cot.loteClave} · Vigente al ${c.vigenciaHasta}`
      : `El sello no coincide con los términos emitidos en la cotización #${c.id}.`,
  }
}

/** Emite el PDF foliado del comprobante de pago aplicando validación de acceso por cliente o staff autorizado. */
export async function generarReciboPagoPdf(ctx: Contexto, entrada: unknown): Promise<{ pdf: Uint8Array; nombreArchivo: string }> {
  const pagoId = id.parse(entrada)
  const [fila] = await ctx.db
    .select({
      pago: pagos,
      clienteNombre: sql<string>`concat_ws(' ', ${clientes.nombre}, ${clientes.apellidoPaterno}, ${clientes.apellidoMaterno})`,
      loteClave: lotes.clave,
      desarrolloNombre: desarrollos.nombre,
      vendedorUsuarioId: ventas.vendedorUsuarioId,
    })
    .from(pagos)
    .innerJoin(clientes, eq(clientes.id, pagos.clienteId))
    .innerJoin(ventas, eq(ventas.id, pagos.ventaId))
    .innerJoin(lotes, eq(lotes.id, ventas.loteId))
    .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
    .where(eq(pagos.id, pagoId))

  if (!fila) throw new ErrorDeNegocio('pago_no_encontrado', 'El pago no existe.')
  if (ctx.actor.tipo === 'cliente') {
    if (fila.pago.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('ver_pagos')
  } else {
    autorizar(ctx.actor, 'ver_pagos', { propietarioUsuarioId: fila.vendedorUsuarioId })
  }

  const apps = await ctx.db.select().from(aplicacionesPago).where(eq(aplicacionesPago.pagoId, pagoId))
  const cuotaIds = [...new Set(apps.map((a) => a.cuotaId).filter((x): x is number => x !== null))]
  const mapaCuotas = new Map<number, { tipo: string; numero: number }>()
  if (cuotaIds.length > 0) {
    const cs = await ctx.db.select({ id: esquema.cuotas.id, tipo: esquema.cuotas.tipo, numero: esquema.cuotas.numero }).from(esquema.cuotas).where(inArray(esquema.cuotas.id, cuotaIds))
    for (const c of cs) mapaCuotas.set(c.id, c)
  }

  const selloDigital = calcularSelloComprobante({
    tipo: 'recibo',
    folioId: fila.pago.id,
    referenciaId: fila.pago.ventaId,
    montoCentavos: fila.pago.montoCentavos,
    fechaISO: fila.pago.fechaPago,
    estado: fila.pago.estado,
  })

  const cfg = await obtenerConfiguracionPublica(ctx.db)
  const pdf = await generarPdfReciboPago({
    pagoId: fila.pago.id,
    fechaPago: fila.pago.fechaPago,
    estado: fila.pago.estado,
    formaPago: ETIQUETA_FORMA_PAGO[fila.pago.formaPago],
    origen: fila.pago.origen === 'pasarela' ? 'Pago en línea (Quentli)' : fila.pago.origen === 'migracion' ? 'Migración' : 'Caja',
    referencia: fila.pago.referenciaExterna,
    montoCentavos: fila.pago.montoCentavos,
    clienteNombre: fila.clienteNombre,
    desarrolloNombre: fila.desarrolloNombre,
    loteClave: fila.loteClave,
    ventaId: fila.pago.ventaId,
    aplicaciones: apps.map((a) => {
      const c = a.cuotaId ? mapaCuotas.get(a.cuotaId) : undefined
      const sufijo = c && c.tipo === 'mensualidad' ? ` (Mensualidad ${c.numero})` : c && c.tipo === 'convenio' ? ` (Convenio ${c.numero})` : ''
      return { descripcion: `${ETIQUETA_CONCEPTO[a.concepto]}${sufijo}`, montoCentavos: a.montoCentavos }
    }),
    contacto: { telefono: cfg.contacto.telefonoPrincipal, email: cfg.contacto.correoVentas },
    marca: { nombreComercial: cfg.identidad.nombreComercial, razonSocial: cfg.identidad.razonSocial },
    selloDigital,
    marcaCustodia: construirMarcaCustodiaPdf(ctx),
  })

  return { pdf, nombreArchivo: `recibo-pago-${fila.pago.id}.pdf` }
}
