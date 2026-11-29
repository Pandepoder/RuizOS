/**
 * @module @ruiz/operaciones/catalogo/auditoria
 * Consultas de auditoría legible por desarrollo y motor de diferencias (diffs antes/después)
 * sobre la bitácora inmutable `audit_log`, ocultando automáticamente cualquier clave sensible.
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, esFechaISO } from '@ruiz/dominio'
import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { type Contexto } from '../contexto'
import { id, opcional, texto } from './esquemas'

const { auditLog, desarrollos, lotes, mediosPublicos, usuarios } = esquema

export interface CambioAudit {
  campo: string
  antes: unknown
  despues: unknown
}

const CLAVES_SENSIBLES = /(curp|rfc|clave_elector|password|contrasena|token|secret|llave|hmac|cifrado)/i
const CLAVES_RUIDO = new Set(['updated_at', 'created_at', 'updatedAt', 'createdAt'])

function redactarValor(campo: string, valor: unknown): unknown {
  if (CLAVES_SENSIBLES.test(campo)) return valor == null ? null : '[REDACTADO]'
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const limpio: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      limpio[k] = redactarValor(k, v)
    }
    return limpio
  }
  return valor
}

function aObjeto(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

/** Calcula diferencias campo por campo entre `antes` y `despues` de una fila en `audit_log`. */
export function calcularCambiosAudit(antesCrudo: unknown, despuesCrudo: unknown): CambioAudit[] {
  const antes = aObjeto(antesCrudo)
  const despues = aObjeto(despuesCrudo)
  if (!antes && !despues) return []
  const a = antes ?? {}
  const d = despues ?? {}
  const claves = new Set([...Object.keys(a), ...Object.keys(d)])
  const cambios: CambioAudit[] = []

  for (const campo of [...claves].sort()) {
    if (antes && despues && CLAVES_RUIDO.has(campo)) continue
    const va = a[campo] ?? null
    const vd = d[campo] ?? null
    if (JSON.stringify(va) === JSON.stringify(vd)) continue
    cambios.push({
      campo,
      antes: redactarValor(campo, va),
      despues: redactarValor(campo, vd),
    })
  }
  return cambios
}

export interface EventoAuditoriaCatalogo {
  id: number
  ocurridoAt: Date
  accion: string
  tabla: string | null
  registroId: string | null
  etiquetaEntidad: string
  tipoActor: string
  usuarioId: string | null
  actorNombre: string | null
  actorEmail: string | null
  ip: string | null
  cambios: CambioAudit[]
  detalle: Record<string, unknown> | null
}

export interface ResultadoAuditoriaCatalogo {
  desarrolloId: number
  desarrolloNombre: string
  eventos: EventoAuditoriaCatalogo[]
  total: number
  pagina: number
  porPagina: number
  totalPaginas: number
}

const fechaFiltro = opcional(z.string().refine(esFechaISO, 'La fecha no es válida.'))

const FiltroAuditoriaDesarrollo = z.strictObject({
  desarrolloId: id,
  incluirLotes: z.boolean().default(true),
  incluirMedios: z.boolean().default(true),
  accion: opcional(texto(60)),
  desde: fechaFiltro,
  hasta: fechaFiltro,
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
  porPagina: z.coerce.number().int().min(10).max(100).default(30),
})

/**
 * Consulta la historia auditable de un desarrollo específico (sus cambios directos,
 * mapas SVG, medios públicos y opcionalmente todos sus lotes) con diffs legibles.
 */
export async function listarAuditoriaDesarrollo(ctx: Contexto, entrada: unknown): Promise<ResultadoAuditoriaCatalogo> {
  autorizar(ctx.actor, 'ver_auditoria_catalogo')
  const f = FiltroAuditoriaDesarrollo.parse(entrada)

  const [des] = await ctx.db
    .select({ id: desarrollos.id, nombre: desarrollos.nombre, clave: desarrollos.clave })
    .from(desarrollos)
    .where(eq(desarrollos.id, f.desarrolloId))
  if (!des) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')

  const loteClavePorId = new Map<string, string>()
  const medioTituloPorId = new Map<string, string>()

  if (f.incluirLotes) {
    const ls = await ctx.db
      .select({ id: lotes.id, clave: lotes.clave })
      .from(lotes)
      .where(eq(lotes.desarrolloId, des.id))
    for (const l of ls) loteClavePorId.set(String(l.id), l.clave)
  }

  if (f.incluirMedios) {
    const ms = await ctx.db
      .select({ id: mediosPublicos.id, titulo: mediosPublicos.titulo, rol: mediosPublicos.rol })
      .from(mediosPublicos)
      .where(and(eq(mediosPublicos.entidad, 'desarrollo'), eq(mediosPublicos.entidadId, des.id)))
    for (const m of ms) medioTituloPorId.set(String(m.id), m.titulo ? `${m.rol}: ${m.titulo}` : `${m.rol} #${m.id}`)
  }

  const alcances = [and(eq(auditLog.tabla, 'desarrollos'), eq(auditLog.registroId, String(des.id)))]
  if (loteClavePorId.size > 0) {
    alcances.push(and(eq(auditLog.tabla, 'lotes'), inArray(auditLog.registroId, [...loteClavePorId.keys()])))
  }
  if (medioTituloPorId.size > 0) {
    alcances.push(and(eq(auditLog.tabla, 'medios_publicos'), inArray(auditLog.registroId, [...medioTituloPorId.keys()])))
  }

  const desdeTs = f.desde ? new Date(`${f.desde}T00:00:00-06:00`) : undefined
  const hastaTs = f.hasta ? new Date(`${f.hasta}T23:59:59.999-06:00`) : undefined

  const condicion = and(
    or(...alcances),
    f.accion ? eq(auditLog.accion, f.accion) : undefined,
    desdeTs ? gte(auditLog.ocurridoAt, desdeTs) : undefined,
    hastaTs ? lte(auditLog.ocurridoAt, hastaTs) : undefined,
  )

  const [conteo] = await ctx.db
    .select({ total: sql<number>`count(*)::int` })
    .from(auditLog)
    .where(condicion)

  const total = conteo?.total ?? 0
  const totalPaginas = Math.max(1, Math.ceil(total / f.porPagina))
  const pagina = Math.min(f.pagina, totalPaginas)
  const offset = (pagina - 1) * f.porPagina

  const filas = await ctx.db
    .select({
      id: auditLog.id,
      ocurridoAt: auditLog.ocurridoAt,
      accion: auditLog.accion,
      tabla: auditLog.tabla,
      registroId: auditLog.registroId,
      tipoActor: auditLog.tipoActor,
      usuarioId: auditLog.usuarioId,
      actorNombre: usuarios.name,
      actorEmail: usuarios.email,
      ip: auditLog.ip,
      antes: auditLog.antes,
      despues: auditLog.despues,
    })
    .from(auditLog)
    .leftJoin(usuarios, eq(usuarios.id, auditLog.usuarioId))
    .where(condicion)
    .orderBy(desc(auditLog.id))
    .limit(f.porPagina)
    .offset(offset)

  const eventos: EventoAuditoriaCatalogo[] = filas.map((r) => {
    const etiquetaEntidad =
      r.tabla === 'desarrollos'
        ? `Desarrollo ${des.clave}`
        : r.tabla === 'lotes'
          ? `Lote ${loteClavePorId.get(r.registroId ?? '') ?? `#${r.registroId ?? '?'}`}`
          : r.tabla === 'medios_publicos'
            ? `Imagen (${medioTituloPorId.get(r.registroId ?? '') ?? `#${r.registroId ?? '?'}`})`
            : `${r.tabla ?? 'sistema'} #${r.registroId ?? ''}`
    const antesObj = aObjeto(r.antes)
    const despuesObj = aObjeto(r.despues)
    const esEventoAplicativo = antesObj === null && despuesObj !== null && r.accion !== 'insert'
    return {
      id: r.id,
      ocurridoAt: r.ocurridoAt,
      accion: r.accion,
      tabla: r.tabla,
      registroId: r.registroId,
      etiquetaEntidad,
      tipoActor: r.tipoActor,
      usuarioId: r.usuarioId,
      actorNombre: r.actorNombre,
      actorEmail: r.actorEmail,
      ip: r.ip,
      cambios: esEventoAplicativo ? [] : calcularCambiosAudit(antesObj, despuesObj),
      detalle: esEventoAplicativo ? (redactarValor('detalle', despuesObj) as Record<string, unknown>) : null,
    }
  })

  return {
    desarrolloId: des.id,
    desarrolloNombre: des.nombre,
    eventos,
    total,
    pagina,
    porPagina: f.porPagina,
    totalPaginas,
  }
}
