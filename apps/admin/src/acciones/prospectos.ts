'use server'

/**
 * @module admin/acciones/prospectos
 * Server Actions del pipeline comercial CRM (`/prospectos`): registro manual
 * de prospectos y actualización de etapa, notas y seguimiento.
 */

import { actualizarSeguimientoProspecto, crearProspecto } from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

export async function crearProspectoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const loteId = String(form.get('loteInteresId') ?? '').trim()
  const seguimiento = String(form.get('proximoSeguimientoAt') ?? '').trim()
  const r = await ejecutar(() =>
    crearProspecto(c, {
      nombre: String(form.get('nombre') ?? ''),
      email: String(form.get('email') ?? ''),
      telefono: String(form.get('telefono') ?? '').trim() || null,
      origen: String(form.get('origen') ?? 'manual'),
      loteInteresId: loteId || null,
      notas: String(form.get('notas') ?? '').trim() || null,
      ...(seguimiento ? { proximoSeguimientoAt: seguimiento } : {}),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/prospectos')
  return { ok: true, mensaje: `Prospecto #${r.datos.id} registrado en el pipeline.` }
}

export async function actualizarProspectoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const seguimiento = String(form.get('proximoSeguimientoAt') ?? '').trim()
  const r = await ejecutar(() =>
    actualizarSeguimientoProspecto(c, {
      prospectoId: form.get('prospectoId'),
      etapa: String(form.get('etapa') ?? 'nuevo'),
      notas: String(form.get('notas') ?? '').trim() || null,
      motivoDescarte: String(form.get('motivoDescarte') ?? '').trim() || null,
      ...(seguimiento ? { proximoSeguimientoAt: seguimiento } : {}),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/prospectos')
  revalidatePath('/soporte')
  return { ok: true, mensaje: 'Seguimiento del prospecto actualizado.' }
}
