/**
 * @module @ruiz/operaciones/privacidad/recifrado
 * Rotación controlada de llaves de cifrado PII (`recifrarExpedientesDesactualizados`),
 * migrando en transacción registros cifrados con versiones anteriores hacia `LLAVES_CIFRADO` vigente.
 */

import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { type Contexto } from '../contexto'
import type { ServicioAlmacenamiento } from '../infra/almacenamiento'
import { enTransaccion } from '../transaccion'

const { clientes, contratos, documentos } = esquema

/**
 * Recifra identificaciones (CURP, RFC, clave de elector) que usen una versión anterior
 * de `LLAVES_CIFRADO` con la llave vigente (rotación sin apagar el sistema).
 */
export async function recifrarExpedientesDesactualizados(ctx: Contexto): Promise<{ revisados: number; recifrados: number }> {
  if (ctx.actor.tipo === 'staff') autorizar(ctx.actor, 'administrar_usuarios')
  else if (ctx.actor.tipo !== 'sistema' || (ctx.actor.proceso !== 'cron' && ctx.actor.proceso !== 'migracion')) {
    throw new ErrorDePermiso('administrar_usuarios')
  }

  const filas = await ctx.db
    .select({
      id: clientes.id,
      curpCifrado: clientes.curpCifrado,
      rfcCifrado: clientes.rfcCifrado,
      claveElectorCifrada: clientes.claveElectorCifrada,
    })
    .from(clientes)

  let recifrados = 0
  for (const f of filas) {
    const necesitaCurp = f.curpCifrado !== null && ctx.cifrado.estaDesactualizado(f.curpCifrado)
    const necesitaRfc = f.rfcCifrado !== null && ctx.cifrado.estaDesactualizado(f.rfcCifrado)
    const necesitaIne = f.claveElectorCifrada !== null && ctx.cifrado.estaDesactualizado(f.claveElectorCifrada)
    if (!necesitaCurp && !necesitaRfc && !necesitaIne) continue

    await enTransaccion(ctx, async (tx) => {
      const [actual] = await tx.select().from(clientes).where(eq(clientes.id, f.id)).for('update')
      if (!actual) return
      const cambios: Partial<typeof clientes.$inferInsert> = {}
      if (actual.curpCifrado && ctx.cifrado.estaDesactualizado(actual.curpCifrado)) {
        cambios.curpCifrado = ctx.cifrado.cifrar(ctx.cifrado.descifrar(actual.curpCifrado))
      }
      if (actual.rfcCifrado && ctx.cifrado.estaDesactualizado(actual.rfcCifrado)) {
        cambios.rfcCifrado = ctx.cifrado.cifrar(ctx.cifrado.descifrar(actual.rfcCifrado))
      }
      if (actual.claveElectorCifrada && ctx.cifrado.estaDesactualizado(actual.claveElectorCifrada)) {
        cambios.claveElectorCifrada = ctx.cifrado.cifrar(ctx.cifrado.descifrar(actual.claveElectorCifrada))
      }
      if (Object.keys(cambios).length > 0) {
        // Conserva clientes.updatedAt intacto para no reiniciar el plazo legal de retención por rotación técnica.
        await tx.update(clientes).set(cambios).where(eq(clientes.id, actual.id))
        recifrados++
      }
    })
  }

  return { revisados: filas.length, recifrados }
}

/**
 * Cifra o rota la versión `LLAVES_CIFRADO` de archivos binarios en `.storage`/MinIO
 * (documentos activos y contratos PDF) sin modificar sus huellas `sha256` en claro.
 */
export async function recifrarDocumentosEnReposo(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
): Promise<{ revisados: number; recifrados: number }> {
  if (ctx.actor.tipo === 'staff') autorizar(ctx.actor, 'administrar_usuarios')
  else if (ctx.actor.tipo !== 'sistema' || (ctx.actor.proceso !== 'cron' && ctx.actor.proceso !== 'migracion')) {
    throw new ErrorDePermiso('administrar_usuarios')
  }

  const docs = await ctx.db
    .select({ clave: documentos.storageKey, mime: documentos.mime })
    .from(documentos)
    .where(eq(documentos.estado, 'activo'))

  const cts = await ctx.db
    .select({ clave: contratos.pdfStorageKey })
    .from(contratos)
    .where(and(inArray(contratos.estado, ['generado', 'firmado']), isNotNull(contratos.pdfStorageKey)))

  const objetivos: { clave: string; mime: string }[] = [
    ...docs.map((d) => ({ clave: d.clave, mime: d.mime })),
    ...cts.filter((c): c is { clave: string } => c.clave !== null).map((c) => ({ clave: c.clave, mime: 'application/pdf' })),
  ]

  let recifrados = 0
  for (const item of objetivos) {
    const crudo = almacenamiento.leerCrudo ? await almacenamiento.leerCrudo(item.clave) : await almacenamiento.leer(item.clave)
    if (!ctx.cifrado.binarioEstaDesactualizado(crudo)) continue
    const plano = await almacenamiento.leer(item.clave)
    await almacenamiento.guardar({ clave: item.clave, bytes: plano, mime: item.mime })
    recifrados++
  }

  return { revisados: objetivos.length, recifrados }
}

export interface ReporteInspeccionRecifrado {
  clientesRevisados: number
  clientesPendientes: number
  documentosRevisados: number
  documentosPendientes: number
  documentosSinCifrar: number
  documentosVersionAnterior: number
}

/**
 * Audita en modo solo lectura (`--dry-run`) cuántos expedientes PII y archivos binarios
 * están en texto claro o cifrados con una versión anterior de `LLAVES_CIFRADO`.
 */
export async function inspeccionarRecifradoPendiente(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
): Promise<ReporteInspeccionRecifrado> {
  if (ctx.actor.tipo === 'staff') autorizar(ctx.actor, 'administrar_usuarios')
  else if (ctx.actor.tipo !== 'sistema' || (ctx.actor.proceso !== 'cron' && ctx.actor.proceso !== 'migracion')) {
    throw new ErrorDePermiso('administrar_usuarios')
  }

  const filas = await ctx.db
    .select({
      curpCifrado: clientes.curpCifrado,
      rfcCifrado: clientes.rfcCifrado,
      claveElectorCifrada: clientes.claveElectorCifrada,
    })
    .from(clientes)

  let clientesPendientes = 0
  for (const f of filas) {
    const pendiente =
      (f.curpCifrado !== null && ctx.cifrado.estaDesactualizado(f.curpCifrado)) ||
      (f.rfcCifrado !== null && ctx.cifrado.estaDesactualizado(f.rfcCifrado)) ||
      (f.claveElectorCifrada !== null && ctx.cifrado.estaDesactualizado(f.claveElectorCifrada))
    if (pendiente) clientesPendientes++
  }

  const docs = await ctx.db
    .select({ clave: documentos.storageKey })
    .from(documentos)
    .where(eq(documentos.estado, 'activo'))

  const cts = await ctx.db
    .select({ clave: contratos.pdfStorageKey })
    .from(contratos)
    .where(and(inArray(contratos.estado, ['generado', 'firmado']), isNotNull(contratos.pdfStorageKey)))

  const claves = [
    ...docs.map((d) => d.clave),
    ...cts.map((c) => c.clave).filter((c): c is string => c !== null),
  ]

  let documentosSinCifrar = 0
  let documentosVersionAnterior = 0
  for (const clave of claves) {
    const crudo = almacenamiento.leerCrudo ? await almacenamiento.leerCrudo(clave) : await almacenamiento.leer(clave)
    if (!ctx.cifrado.esBinarioCifrado(crudo)) {
      documentosSinCifrar++
    } else if (ctx.cifrado.binarioEstaDesactualizado(crudo)) {
      documentosVersionAnterior++
    }
  }

  return {
    clientesRevisados: filas.length,
    clientesPendientes,
    documentosRevisados: claves.length,
    documentosPendientes: documentosSinCifrar + documentosVersionAnterior,
    documentosSinCifrar,
    documentosVersionAnterior,
  }
}
