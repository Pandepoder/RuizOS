/**
 * @module @ruiz/operaciones/privacidad/antifiltracion
 * Controles anti-filtración interna (*insider threat*) sobre PostgreSQL:
 * límites escalonados por ráfaga y por hora para accesos sensibles (PII, INE, contratos)
 * y exportaciones CSV masivas, registro forense inmutable (`alerta_exfiltracion`)
 * y generación de pie de custodia en PDFs descargados desde el panel interno.
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, eq, gte, sql } from 'drizzle-orm'
import type { Contexto } from '../contexto'
import { verificarLimitePeticiones } from '../infra/limites'
import { logger } from '../infra/logger'
import { enTransaccion, registrarBitacora } from '../transaccion'

const { auditLog } = esquema

export type CategoriaAccesoSensible = 'pii_expediente' | 'exportacion_masiva'

export const UMBRALES_ANTIFILTRACION: Record<
  CategoriaAccesoSensible,
  { rafagaSegundos: number; maximoRafaga: number; horaSegundos: number; maximoHora: number }
> = {
  pii_expediente: { rafagaSegundos: 60, maximoRafaga: 15, horaSegundos: 3600, maximoHora: 60 },
  exportacion_masiva: { rafagaSegundos: 900, maximoRafaga: 10, horaSegundos: 3600, maximoHora: 25 },
}

function leerEnteroAcotado(raw: string | undefined, defecto: number, min: number, max: number): number {
  const limpio = raw?.trim()
  if (!limpio || !/^\d+$/.test(limpio)) return defecto
  const n = Number(limpio)
  if (!Number.isSafeInteger(n) || n < min || n > max) return defecto
  return n
}

/**
 * Resuelve los umbrales efectivos combinando los valores seguros por defecto con
 * calibraciones opcionales de entorno (`ANTIFILTRACION_*`) acotadas para evitar
 * desactivar el control por error operativo.
 */
export function resolverUmbralesAntifiltracion(
  fuente: Record<string, string | undefined> = process.env,
): typeof UMBRALES_ANTIFILTRACION {
  const piiMin = leerEnteroAcotado(fuente.ANTIFILTRACION_PII_POR_MIN, UMBRALES_ANTIFILTRACION.pii_expediente.maximoRafaga, 1, 120)
  const piiHora = Math.max(
    piiMin,
    leerEnteroAcotado(fuente.ANTIFILTRACION_PII_POR_HORA, UMBRALES_ANTIFILTRACION.pii_expediente.maximoHora, 1, 600),
  )
  const exp15m = leerEnteroAcotado(fuente.ANTIFILTRACION_EXPORT_POR_15M, UMBRALES_ANTIFILTRACION.exportacion_masiva.maximoRafaga, 1, 100)
  const expHora = Math.max(
    exp15m,
    leerEnteroAcotado(fuente.ANTIFILTRACION_EXPORT_POR_HORA, UMBRALES_ANTIFILTRACION.exportacion_masiva.maximoHora, 1, 250),
  )
  return {
    pii_expediente: {
      rafagaSegundos: UMBRALES_ANTIFILTRACION.pii_expediente.rafagaSegundos,
      maximoRafaga: piiMin,
      horaSegundos: UMBRALES_ANTIFILTRACION.pii_expediente.horaSegundos,
      maximoHora: piiHora,
    },
    exportacion_masiva: {
      rafagaSegundos: UMBRALES_ANTIFILTRACION.exportacion_masiva.rafagaSegundos,
      maximoRafaga: exp15m,
      horaSegundos: UMBRALES_ANTIFILTRACION.exportacion_masiva.horaSegundos,
      maximoHora: expHora,
    },
  }
}

/**
 * Construye el pie de custodia forense para PDFs dinámicos descargados por personal interno.
 * Nunca se adjunta a descargas de clientes en el Portal (respetando privacidad del titular).
 */
export function construirMarcaCustodiaPdf(ctx: Contexto): string | undefined {
  if (ctx.actor.tipo !== 'staff') return undefined
  return `Copia controlada de uso interno · staff:${ctx.actor.usuarioId} (${ctx.actor.rol}) · ${ctx.ahora.toISOString()}`
}

/**
 * Aplica control anti-exfiltración por usuario de staff sobre `limites_peticiones`.
 * Ante exceso, graba una alerta inmutable `alerta_exfiltracion` en `audit_log` antes de
 * rechazar la operación para que el intento quede documentado aunque sea bloqueado.
 */
export async function controlarAccesoSensibleStaff(
  ctx: Contexto,
  p: { categoria: CategoriaAccesoSensible; recurso: string; detalle?: Record<string, unknown> },
): Promise<void> {
  if (ctx.actor.tipo !== 'staff') return
  const u = resolverUmbralesAntifiltracion()[p.categoria]
  const usuarioId = ctx.actor.usuarioId

  const [rRafaga, rHora] = await Promise.all([
    verificarLimitePeticiones({
      db: ctx.db,
      clave: `antifiltracion:${p.categoria}:rafaga:${usuarioId}`,
      ventanaSegundos: u.rafagaSegundos,
      maximo: u.maximoRafaga,
      ahora: ctx.ahora,
    }),
    verificarLimitePeticiones({
      db: ctx.db,
      clave: `antifiltracion:${p.categoria}:hora:${usuarioId}`,
      ventanaSegundos: u.horaSegundos,
      maximo: u.maximoHora,
      ahora: ctx.ahora,
    }),
  ])

  if (!rRafaga.permitido || !rHora.permitido) {
    const ventana = !rRafaga.permitido ? 'rafaga' : 'hora'
    await enTransaccion(ctx, (tx) =>
      registrarBitacora(tx, ctx, {
        accion: 'alerta_exfiltracion',
        tabla: p.recurso,
        detalle: {
          categoria: p.categoria,
          ventana,
          rol: ctx.actor.tipo === 'staff' ? ctx.actor.rol : 'desconocido',
          ...(p.detalle ?? {}),
        },
      }),
    )
    logger.warn(
      {
        categoria: p.categoria,
        recurso: p.recurso,
        ventana,
        usuarioId,
        rol: ctx.actor.rol,
        ip: ctx.ip ?? null,
      },
      'Alerta anti-filtración: límite de acceso o exportación sensible excedido',
    )
    throw new ErrorDeNegocio(
      'limite_seguridad_sensible',
      'Se alcanzó el límite de seguridad para consultas o exportaciones sensibles. El evento quedó registrado en la bitácora.',
    )
  }
}

/** Cuenta alertas `alerta_exfiltracion` recientes en `audit_log` para supervisión en `/integridad`. */
export async function contarAlertasExfiltracionRecientes(
  ctx: Contexto,
): Promise<{ ultimas24h: number; ultimos7Dias: number }> {
  autorizar(ctx.actor, 'ver_bitacora')
  const hace24h = new Date(ctx.ahora.getTime() - 24 * 3600_000)
  const hace7d = new Date(ctx.ahora.getTime() - 7 * 24 * 3600_000)

  const [fila] = await ctx.db
    .select({
      ultimas24h: sql<number>`count(*) FILTER (WHERE ${gte(auditLog.ocurridoAt, hace24h)})::int`,
      ultimos7Dias: sql<number>`count(*)::int`,
    })
    .from(auditLog)
    .where(and(eq(auditLog.accion, 'alerta_exfiltracion'), gte(auditLog.ocurridoAt, hace7d)))

  return {
    ultimas24h: fila?.ultimas24h ?? 0,
    ultimos7Dias: fila?.ultimos7Dias ?? 0,
  }
}
