'use server'

/**
 * @module admin/acciones/pagos
 * Server Actions de caja, cargos extra, cuentas bancarias, condonaciones,
 * convenios, devoluciones, contratos firmados y traspasos de titularidad.
 */

import type { PlanConvenio } from '@ruiz/dominio'
import {
  cancelarCargoExtra,
  cancelarContrato,
  cancelarConvenio,
  cancelarPago,
  condonarRecargo,
  crearCargoExtra,
  crearConvenio,
  crearCuentaBancaria,
  editarCuentaBancaria,
  exigirQuentli,
  generarContratoVenta,
  infra,
  pagarParcialidadDevolucion,
  registrarPagoCaja,
  resolverCobroRevision,
  subirContratoFirmado,
  traspasarVenta,
  verificarCobroStaff,
} from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

const campos = (form: FormData) => Object.fromEntries([...form].filter((par): par is [string, string] => typeof par[1] === 'string'))

export async function crearCuentaBancariaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const datos = campos(form)
  const r = await ejecutar(() => crearCuentaBancaria(c, { ...datos, activa: datos.activa === 'si' }))
  if (!r.ok) return r
  revalidatePath('/cuentas-bancarias')
  return { ok: true, mensaje: 'Cuenta bancaria registrada.' }
}

export async function editarCuentaBancariaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const datos = campos(form)
  const r = await ejecutar(() => editarCuentaBancaria(c, { ...datos, activa: datos.activa === 'si' }))
  if (!r.ok) return r
  revalidatePath('/cuentas-bancarias')
  return { ok: true, mensaje: 'Cuenta bancaria actualizada.' }
}

export async function crearCargoExtraAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => crearCargoExtra(c, campos(form), infra().quentli))
  if (!r.ok) return r
  revalidatePath('/cargos-extra')
  revalidatePath('/ventas', 'layout')
  return { ok: true, mensaje: 'Cargo extra registrado.' }
}

export async function cancelarCargoExtraAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => cancelarCargoExtra(c, campos(form), infra().quentli))
  if (!r.ok) return r
  revalidatePath('/cargos-extra')
  revalidatePath('/ventas', 'layout')
  return { ok: true, mensaje: 'Cargo extra cancelado.' }
}

export async function registrarPagoCajaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  // F-04: desde la ventanilla se exige la llave de idempotencia y, si aplica, cuenta y referencia.
  const r = await ejecutar(() => registrarPagoCaja(c, campos(form), infra().correo, infra().quentli, { ventanilla: true }))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: `Pago #${r.datos.pago.id} registrado.` }
}

export async function cancelarPagoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => cancelarPago(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: `Pago #${r.datos.id} cancelado.` }
}

export async function resolverCobroRevisionAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => resolverCobroRevision(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: `Cobro #${r.datos.id} actualizado a ${r.datos.estado}.` }
}

export async function verificarCobroStaffAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const { correo, quentli } = infra()
  const r = await ejecutar(() => verificarCobroStaff(c, exigirQuentli(quentli), campos(form), correo))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  if (r.datos.resultado === 'registrado' && r.datos.pagoId) {
    return { ok: true, mensaje: `Pago en línea verificado y registrado (#${r.datos.pagoId}).` }
  }
  if (r.datos.resultado === 'no_pagado') {
    return { ok: true, mensaje: 'El cobro sigue pendiente de pago en Quentli.' }
  }
  if (r.datos.resultado === 'en_revision' || r.datos.resultado === 'revisar_reembolso') {
    return { ok: true, mensaje: 'El cobro quedó marcado para revisión/reembolso en Cobranza.' }
  }
  return { ok: true, mensaje: 'El cobro ya se encontraba cerrado.' }
}

export async function condonarRecargoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => condonarRecargo(c, campos(form), infra().quentli))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Recargo condonado.' }
}

export interface EstadoConvenio extends EstadoForm {
  vistaPrevia?: { plan: PlanConvenio; cuotasCount: number }
}

export async function crearConvenioAccion(form: FormData): Promise<EstadoConvenio> {
  const c = await ctx()
  const { confirmar, ...entrada } = campos(form)
  const soloVistaPrevia = confirmar !== 'si'
  const r = await ejecutar(() => crearConvenio(c, { ...entrada, soloVistaPrevia }, infra().quentli))
  if (!r.ok) return r
  if (soloVistaPrevia) {
    return {
      ok: true,
      mensaje: 'Revisa el plan del convenio. Marca la casilla de confirmación para aplicarlo.',
      vistaPrevia: { plan: r.datos.plan, cuotasCount: r.datos.cuotasIncluidasIds.length },
    }
  }
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Convenio creado y plan de pagos actualizado.' }
}

export async function cancelarConvenioAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => cancelarConvenio(c, campos(form), infra().quentli))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Convenio cancelado y cuotas restauradas.' }
}

export async function pagarParcialidadDevolucionAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => pagarParcialidadDevolucion(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Parcialidad marcada como pagada.' }
}

export async function traspasarVentaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => traspasarVenta(c, campos(form), infra().quentli))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Venta traspasada al nuevo titular.' }
}

export async function generarContratoVentaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => generarContratoVenta(c, infra().almacenamiento, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: `Contrato #${r.datos.contrato.id} generado en PDF.` }
}

export async function subirContratoFirmadoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const archivo = form.get('archivo')
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { ok: false, mensaje: 'Selecciona un PDF firmado válido.' }
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  const r = await ejecutar(() =>
    subirContratoFirmado(c, infra().almacenamiento, { contratoId: form.get('contratoId'), nombreOriginal: archivo.name }, bytes),
  )
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Contrato firmado guardado.' }
}

export async function cancelarContratoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => cancelarContrato(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: `Contrato #${r.datos.id} cancelado.` }
}
