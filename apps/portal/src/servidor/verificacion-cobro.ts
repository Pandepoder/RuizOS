/**
 * @module portal/servidor/verificacion-cobro
 * Conciliación síncrona al retorno desde Quentli (`?cobro=<id>` en `/mis-lotes`) que confirma
 * el pago contra la API de pasarela incluso si el webhook aún no arriba (`PQ-12`/`N-01`).
 */

import 'server-only'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { type Contexto, ErrorDePasarela, exigirQuentli, infra, verificarCobroCliente, verificarCobrosPendientesCliente } from '@ruiz/operaciones'

export interface AvisoCobro {
  tono: 'exito' | 'aviso' | 'error'
  mensaje: string
}

export async function verificarCobroDesdeQuery(ctx: Contexto, cobroParam: string | undefined): Promise<AvisoCobro | null> {
  if (!cobroParam || !/^\d+$/.test(cobroParam.trim())) return null
  try {
    const { correo } = infra()
    const r = await verificarCobroCliente(ctx, exigirQuentli(), { cobroId: cobroParam.trim() }, correo)
    if (r.resultado === 'registrado') {
      return { tono: 'exito', mensaje: `Pago confirmado y registrado (#${r.pagoId ?? ''}). Tu estado de cuenta ya fue actualizado.` }
    }
    if (r.resultado === 'ya_cerrado') {
      return { tono: 'exito', mensaje: 'Este cobro ya había sido confirmado anteriormente.' }
    }
    if (r.resultado === 'revisar_reembolso') {
      return { tono: 'aviso', mensaje: 'Tu pago se recibió cuando la operación ya estaba cerrada. Un asesor se pondrá en contacto para revisar el reembolso.' }
    }
    if (r.resultado === 'en_revision') {
      return { tono: 'aviso', mensaje: 'El pago se encuentra en revisión de validación por administración.' }
    }
    return { tono: 'aviso', mensaje: 'El cobro aún aparece pendiente en la pasarela. Si ya pagaste, espera unos segundos y recarga esta página.' }
  } catch (e) {
    if (e instanceof ErrorDePasarela || e instanceof ErrorDeNegocio) {
      return { tono: 'error', mensaje: e.message }
    }
    return { tono: 'error', mensaje: 'No pudimos verificar el cobro en este momento.' }
  }
}

/**
 * Conciliación silenciosa al visitar `/mis-lotes` o `/mis-pagos` sin `?cobro=`:
 * si algún cobro pendiente del cliente ya fue liquidado en Quentli (p. ej. cerró la pestaña),
 * lo registra automáticamente y devuelve un aviso de confirmación sin bloquear la carga si Quentli falla.
 */
export async function autoConciliarCobrosPendientesPortal(ctx: Contexto): Promise<AvisoCobro | null> {
  const { correo, quentli } = infra()
  if (!quentli) return null
  try {
    const res = await verificarCobrosPendientesCliente(ctx, quentli, correo)
    if (res.registrados.length === 1) {
      return {
        tono: 'exito',
        mensaje: `Pago confirmado y registrado (#${res.registrados[0]!.pagoId}). Tu estado de cuenta ya fue actualizado.`,
      }
    }
    if (res.registrados.length > 1) {
      return {
        tono: 'exito',
        mensaje: `Se confirmaron y registraron ${res.registrados.length} pagos en línea recientes. Tu estado de cuenta ya fue actualizado.`,
      }
    }
    return null
  } catch {
    return null
  }
}
