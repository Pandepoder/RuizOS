'use server'

/**
 * @module admin/acciones/privacidad
 * Server Actions de cumplimiento LFPDPPP: resolución de solicitudes ARCO
 * y rotación/recifrado de expedientes hacia la llave vigente.
 */

import {
  atenderSolicitudArco,
  ejecutarCancelacionArco,
  infra,
  obtenerAvisoPrivacidadVigente,
  recifrarExpedientesDesactualizados,
} from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

export async function atenderSolicitudArcoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const aviso = await obtenerAvisoPrivacidadVigente(c.db, infra().env.AVISO_PRIVACIDAD_VERSION)
  const r = await ejecutar(() =>
    atenderSolicitudArco(
      c,
      {
        solicitudId: form.get('solicitudId'),
        estado: form.get('estado'),
        respuesta: form.get('respuesta'),
      },
      aviso.version,
    ),
  )
  if (!r.ok) return r
  revalidatePath('/privacidad')
  return { ok: true, mensaje: 'Solicitud ARCO actualizada.' }
}

export async function recifrarExpedientesAccion(_form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => recifrarExpedientesDesactualizados(c))
  if (!r.ok) return r
  revalidatePath('/privacidad')
  return {
    ok: true,
    mensaje: `Revisión completa: ${r.datos.revisados} expedientes revisados, ${r.datos.recifrados} actualizados a la llave vigente.`,
  }
}

export async function ejecutarCancelacionArcoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const solicitudIdRaw = String(form.get('solicitudId') ?? '').trim()
  const r = await ejecutar(() =>
    ejecutarCancelacionArco(c, infra().almacenamiento, {
      clienteId: form.get('clienteId'),
      ...(solicitudIdRaw ? { solicitudId: solicitudIdRaw } : {}),
      motivo: form.get('motivo'),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/privacidad')
  revalidatePath('/clientes')
  return {
    ok: true,
    mensaje: `Cancelación ARCO ejecutada: expediente #${r.datos.clienteId} anonimizado (${r.datos.archivosEliminados} archivo(s) eliminados).`,
  }
}
