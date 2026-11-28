/**
 * @module portal/servidor/verificacion-cobro
 * Conciliación síncrona al retorno desde Quentli (`?cobro=<id>` en `/mis-lotes`) que confirma
 * el pago contra la API de pasarela incluso si el webhook aún no arriba (`PQ-12`/`N-01`).
 */

import 'server-only'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { type Contexto, ErrorDePasarela, exigirQuentli, verificarCobroCliente } from '@ruiz/operaciones'

export interface AvisoCobro {
  tono: 'exito' | 'aviso' | 'error'
  mensaje: string
}

export async function verificarCobroDesdeQuery(ctx: Contexto, cobroParam: string | undefined): Promise<AvisoCobro | null> {
  if (!cobroParam || !/^\d+$/.test(cobroParam.trim())) return null
  try {
    const r = await verificarCobroCliente(ctx, exigirQuentli(), { cobroId: cobroParam.trim() })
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
