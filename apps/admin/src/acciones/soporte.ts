'use server'

/**
 * @module admin/acciones/soporte
 * Server Actions de mesa de ayuda administrativa (`/soporte`): respuesta con envío
 * de correo al cliente y cambio de estado de tickets.
 */

import { actualizarEstadoTicketSoporte, infra, responderTicketSoporte } from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

export async function responderTicketAdminAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    responderTicketSoporte(
      c,
      {
        ticketId: form.get('ticketId'),
        mensaje: String(form.get('mensaje') ?? ''),
      },
      infra().correo,
    ),
  )
  if (!r.ok) return r
  revalidatePath('/soporte')
  return { ok: true, mensaje: 'Respuesta enviada al cliente.' }
}

export async function cambiarEstadoTicketAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    actualizarEstadoTicketSoporte(c, {
      ticketId: form.get('ticketId'),
      estado: String(form.get('estado') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/soporte')
  return { ok: true, mensaje: 'Estado del ticket actualizado.' }
}
