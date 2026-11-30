/**
 * @module @ruiz/operaciones/infra/operacion
 * Consultas y gestión operativa sobre tablas de control (`job_runs`, `eventos_pasarela`
 * y `migracion_incidencias`) con verificación RBAC estricta (`ver_bitacora` / `administrar_usuarios`).
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, desc, eq, isNotNull, isNull, or } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, texto, textoLargo } from '../catalogo/esquemas'
import type { Contexto } from '../contexto'
import { enTransaccion, registrarBitacora } from '../transaccion'

const { eventosPasarela, jobRuns, migracionIncidencias } = esquema

export type JobRun = typeof jobRuns.$inferSelect
export type IncidenciaMigracion = typeof migracionIncidencias.$inferSelect

export interface EventoPasarelaSeguro {
  id: number
  pasarela: string
  eventoId: string
  tipo: string
  objetoId: string | null
  firmaValida: boolean
  recibidoAt: Date
  procesadoAt: Date | null
  intentos: number
  resultado: string | null
  error: string | null
}

const FiltroJobsSchema = z.strictObject({
  job: opcional(texto(80)),
  estado: opcional(z.enum(['corriendo', 'ok', 'parcial', 'error'])),
  limite: z.coerce.number().int().min(1).max(200).default(60),
})

/** Lista las corridas registradas en `job_runs` ordenadas por ejecución más reciente. */
export async function listarJobRuns(ctx: Contexto, filtro?: unknown): Promise<JobRun[]> {
  autorizar(ctx.actor, 'ver_bitacora')
  const f = FiltroJobsSchema.parse(filtro ?? {})
  return ctx.db
    .select()
    .from(jobRuns)
    .where(and(f.job ? eq(jobRuns.job, f.job) : undefined, f.estado ? eq(jobRuns.estado, f.estado) : undefined))
    .orderBy(desc(jobRuns.iniciadoAt), desc(jobRuns.id))
    .limit(f.limite)
}

const FiltroEventosSchema = z.strictObject({
  soloPendientes: z.boolean().optional(),
  soloFallidos: z.boolean().optional(),
  limite: z.coerce.number().int().min(1).max(200).default(60),
})

function extraerObjetoIdEvento(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Record<string, unknown>
  if (typeof p.object_id === 'string') return p.object_id
  const data = p.data && typeof p.data === 'object' ? (p.data as Record<string, unknown>) : null
  if (data) {
    if (typeof data.invoiceId === 'string') return data.invoiceId
    if (typeof data.sessionId === 'string') return data.sessionId
    const inv = data.invoice && typeof data.invoice === 'object' ? (data.invoice as Record<string, unknown>) : null
    if (inv && typeof inv.id === 'string') return inv.id
    const ses = data.session && typeof data.session === 'object' ? (data.session as Record<string, unknown>) : null
    if (ses && typeof ses.id === 'string') return ses.id
  }
  if (typeof p.id === 'string' && /^(inv|ps)_/.test(p.id)) return p.id
  return null
}

/** Lista eventos de webhooks recibidos en `eventos_pasarela` sin exponer payloads crudos completos. */
export async function listarEventosPasarela(ctx: Contexto, filtro?: unknown): Promise<EventoPasarelaSeguro[]> {
  autorizar(ctx.actor, 'ver_bitacora')
  const f = FiltroEventosSchema.parse(filtro ?? {})
  const filas = await ctx.db
    .select()
    .from(eventosPasarela)
    .where(
      and(
        f.soloPendientes ? isNull(eventosPasarela.procesadoAt) : undefined,
        f.soloFallidos ? or(isNotNull(eventosPasarela.error), eq(eventosPasarela.firmaValida, false)) : undefined,
      ),
    )
    .orderBy(desc(eventosPasarela.recibidoAt), desc(eventosPasarela.id))
    .limit(f.limite)

  return filas.map((ev) => {
    const rawObj = extraerObjetoIdEvento(ev.payload)
    return {
      id: ev.id,
      pasarela: ev.pasarela,
      eventoId: ev.eventoId,
      tipo: ev.tipo,
      objetoId: rawObj,
      firmaValida: ev.firmaValida,
      recibidoAt: ev.recibidoAt,
      procesadoAt: ev.procesadoAt,
      intentos: ev.intentos,
      resultado: ev.resultado,
      error: ev.error,
    }
  })
}

const FiltroIncidenciasSchema = z.strictObject({
  corridaId: opcional(texto(120)),
  severidad: opcional(z.enum(['advertencia', 'cuarentena'])),
  soloPendientes: z.boolean().optional(),
  limite: z.coerce.number().int().min(1).max(200).default(100),
})

/** Lista incidencias y cuarentenas registradas por el motor de migración `@ruiz/migracion`. */
export async function listarIncidenciasMigracion(ctx: Contexto, filtro?: unknown): Promise<IncidenciaMigracion[]> {
  autorizar(ctx.actor, 'ver_bitacora')
  const f = FiltroIncidenciasSchema.parse(filtro ?? {})
  return ctx.db
    .select()
    .from(migracionIncidencias)
    .where(
      and(
        f.corridaId ? eq(migracionIncidencias.corridaId, f.corridaId) : undefined,
        f.severidad ? eq(migracionIncidencias.severidad, f.severidad) : undefined,
        f.soloPendientes ? eq(migracionIncidencias.resuelta, false) : undefined,
      ),
    )
    .orderBy(desc(migracionIncidencias.id))
    .limit(f.limite)
}

const EntradaResolverIncidencia = z.strictObject({
  incidenciaId: id,
  resuelta: z.boolean(),
  nota: opcional(textoLargo(300)),
})

/** Marca o reabre una incidencia de migración en cuarentena/advertencia dejando rastro en `audit_log`. */
export async function marcarIncidenciaMigracionResuelta(ctx: Contexto, entrada: unknown): Promise<IncidenciaMigracion> {
  const datos = EntradaResolverIncidencia.parse(entrada)
  autorizar(ctx.actor, 'ver_bitacora')
  autorizar(ctx.actor, 'administrar_usuarios')

  return enTransaccion(ctx, async (tx) => {
    const [actual] = await tx
      .select()
      .from(migracionIncidencias)
      .where(eq(migracionIncidencias.id, datos.incidenciaId))
      .for('update')
    if (!actual) throw new ErrorDeNegocio('incidencia_no_encontrada', 'La incidencia de migración no existe.')

    const [actualizada] = await tx
      .update(migracionIncidencias)
      .set({ resuelta: datos.resuelta })
      .where(eq(migracionIncidencias.id, actual.id))
      .returning()

    await registrarBitacora(tx, ctx, {
      accion: 'incidencia_migracion_resuelta',
      tabla: 'migracion_incidencias',
      registroId: actual.id,
      detalle: {
        corridaId: actual.corridaId,
        tablaOrigen: actual.tabla,
        idViejo: actual.idViejo,
        resueltaAnterior: actual.resuelta,
        resuelta: datos.resuelta,
        ...(datos.nota ? { nota: datos.nota } : {}),
      },
    })

    return actualizada!
  })
}
