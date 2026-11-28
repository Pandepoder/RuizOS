/**
 * @module @ruiz/operaciones/documentos
 * Carga, verificación SHA-256, validación de tipo MIME por magic bytes y control de
 * descarga segura de expedientes documentales de clientes y ventas.
 */

import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, desc, eq, gte } from 'drizzle-orm'
import { z } from 'zod'
import { id, texto } from '../catalogo/esquemas'
import { cargarClienteAutorizado } from '../clientes/clientes'
import { type Contexto, idDelActor } from '../contexto'
import {
  LIMITE_BYTES_DOCUMENTO,
  type MimePermitido,
  type ServicioAlmacenamiento,
  generarClaveStorage,
  validarArchivoSubido,
} from '../infra/almacenamiento'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { controlarAccesoSensibleStaff } from '../privacidad/antifiltracion'

const { contratos, documentos, traspasos, ventas } = esquema

export type Documento = typeof documentos.$inferSelect

async function fechaCorteTraspaso(tx: Tx | Contexto['db'], ventaId: number, clienteId: number): Promise<Date | null> {
  const [traspaso] = await tx
    .select({ createdAt: traspasos.createdAt })
    .from(traspasos)
    .where(and(eq(traspasos.ventaId, ventaId), eq(traspasos.clienteNuevoId, clienteId)))
    .orderBy(desc(traspasos.id))
    .limit(1)
  return traspaso?.createdAt ?? null
}

async function verificarAccesoEntidad(
  ctx: Contexto,
  tx: Tx | Contexto['db'],
  entidad: Documento['entidad'],
  entidadId: number,
  escritura: boolean,
): Promise<{ clientePropietarioId: number | null; propietarioUsuarioId: string | null; corteTraspaso: Date | null }> {
  if (entidad === 'cliente') {
    if (ctx.actor.tipo === 'cliente') {
      if (escritura || ctx.actor.clienteId !== entidadId) throw new ErrorDePermiso('ver_clientes')
      return { clientePropietarioId: entidadId, propietarioUsuarioId: null, corteTraspaso: null }
    }
    const cliente = await cargarClienteAutorizado(ctx, tx, entidadId, escritura ? 'editar_clientes' : 'ver_clientes')
    if (escritura && cliente.estado === 'anonimizado') {
      throw new ErrorDeNegocio('cliente_anonimizado', 'Este expediente fue anonimizado y ya no admite documentos.')
    }
    return { clientePropietarioId: entidadId, propietarioUsuarioId: cliente.vendedorUsuarioId, corteTraspaso: null }
  }

  if (entidad === 'venta') {
    const [v] = await tx.select().from(ventas).where(eq(ventas.id, entidadId))
    if (!v) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta no existe.')
    if (ctx.actor.tipo === 'cliente') {
      if (escritura || v.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('ver_ventas')
      const corteTraspaso = await fechaCorteTraspaso(tx, v.id, ctx.actor.clienteId)
      return { clientePropietarioId: v.clienteId, propietarioUsuarioId: v.vendedorUsuarioId, corteTraspaso }
    }
    autorizar(ctx.actor, 'ver_ventas', { propietarioUsuarioId: v.vendedorUsuarioId })
    if (escritura) autorizar(ctx.actor, 'editar_clientes', { propietarioUsuarioId: v.vendedorUsuarioId })
    return { clientePropietarioId: v.clienteId, propietarioUsuarioId: v.vendedorUsuarioId, corteTraspaso: null }
  }

  if (entidad === 'traspaso') {
    const [t] = await tx.select().from(traspasos).where(eq(traspasos.id, entidadId))
    if (!t) throw new ErrorDeNegocio('traspaso_no_encontrado', 'El traspaso no existe.')
    if (ctx.actor.tipo === 'cliente') throw new ErrorDePermiso('traspasar_venta')
    autorizar(ctx.actor, escritura ? 'traspasar_venta' : 'ver_ventas')
    return { clientePropietarioId: t.clienteNuevoId, propietarioUsuarioId: null, corteTraspaso: null }
  }

  // contrato
  const [c] = await tx.select().from(contratos).where(eq(contratos.id, entidadId))
  if (!c) throw new ErrorDeNegocio('contrato_no_encontrado', 'El contrato no existe.')
  if (c.estado === 'cancelado') {
    throw new ErrorDeNegocio('contrato_cancelado', escritura ? 'No se pueden adjuntar documentos a un contrato cancelado.' : 'Este contrato fue cancelado.')
  }
  const [v] = await tx.select().from(ventas).where(eq(ventas.id, c.ventaId))
  if (!v) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta del contrato no existe.')
  if (ctx.actor.tipo === 'cliente') {
    if (escritura || v.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('generar_contrato')
    const corteTraspaso = await fechaCorteTraspaso(tx, v.id, ctx.actor.clienteId)
    if (corteTraspaso && c.createdAt < corteTraspaso) throw new ErrorDePermiso('generar_contrato')
    return { clientePropietarioId: v.clienteId, propietarioUsuarioId: v.vendedorUsuarioId, corteTraspaso }
  }
  autorizar(ctx.actor, escritura ? 'generar_contrato' : 'ver_ventas', { propietarioUsuarioId: v.vendedorUsuarioId })
  return { clientePropietarioId: v.clienteId, propietarioUsuarioId: v.vendedorUsuarioId, corteTraspaso: null }
}

const EntradaSubir = z.strictObject({
  entidad: z.enum(esquema.entidadDocumento.enumValues),
  entidadId: id,
  tipo: texto(60).min(2, 'Indica el tipo de documento.'),
  nombreOriginal: texto(180).min(1),
})

/**
 * Valida magic bytes, MIME permitido, tamaño máximo y huella SHA-256 antes de almacenar
 * un documento ligado a una entidad (`cliente`, `venta`, `contrato` o `pago`).
 */
export async function subirDocumento(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
  bytes: Uint8Array,
  mimesPermitidos?: readonly MimePermitido[],
): Promise<Documento> {
  const datos = EntradaSubir.parse(entrada)
  const archivo = validarArchivoSubido({
    bytes,
    nombreOriginal: datos.nombreOriginal,
    mimesPermitidos,
    maxBytes: LIMITE_BYTES_DOCUMENTO,
  })
  const clave = generarClaveStorage(datos.entidad, archivo.extension)

  return enTransaccion(ctx, async (tx) => {
    await verificarAccesoEntidad(ctx, tx, datos.entidad, datos.entidadId, true)
    await almacenamiento.guardar({ clave, bytes, mime: archivo.mime })
    const [creado] = await tx
      .insert(documentos)
      .values({
        entidad: datos.entidad,
        entidadId: datos.entidadId,
        tipo: datos.tipo,
        storageKey: clave,
        nombreOriginal: archivo.nombreSeguro,
        mime: archivo.mime,
        tamanoBytes: archivo.tamanoBytes,
        sha256: archivo.sha256,
        subidoPor: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()
    return creado!
  })
}

/** Lista documentos activos de una entidad tras validar permisos o titularidad del solicitante. */
export async function listarDocumentos(ctx: Contexto, entrada: unknown): Promise<Documento[]> {
  const datos = z.strictObject({ entidad: z.enum(esquema.entidadDocumento.enumValues), entidadId: id }).parse(entrada)
  const acceso = await verificarAccesoEntidad(ctx, ctx.db, datos.entidad, datos.entidadId, false)
  return ctx.db
    .select()
    .from(documentos)
    .where(
      and(
        eq(documentos.entidad, datos.entidad),
        eq(documentos.entidadId, datos.entidadId),
        eq(documentos.estado, 'activo'),
        acceso.corteTraspaso ? gte(documentos.createdAt, acceso.corteTraspaso) : undefined,
      ),
    )
    .orderBy(desc(documentos.id))
}

/**
 * Genera una URL temporal HMAC (o prefirmada S3) vinculada al actor solicitante y registra
 * `lectura_sensible` en bitácora cuando el documento es identificación o contrato.
 */
export async function obtenerUrlDescargaDocumento(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
): Promise<{ url: string; documento: Documento }> {
  const documentoId = id.parse(entrada)
  const [doc] = await ctx.db.select().from(documentos).where(eq(documentos.id, documentoId))
  if (!doc || doc.estado !== 'activo') throw new ErrorDeNegocio('documento_no_encontrado', 'El documento no existe.')

  const acceso = await verificarAccesoEntidad(ctx, ctx.db, doc.entidad, doc.entidadId, false)
  if (acceso.corteTraspaso && doc.createdAt < acceso.corteTraspaso) {
    throw new ErrorDePermiso('ver_ventas')
  }

  // Identificaciones y contratos firmados son restringidos: exigen `ver_datos_sensibles` en staff y dejan bitácora.
  if (doc.tipo === 'identificacion' || doc.tipo === 'contrato_firmado' || doc.entidad === 'contrato') {
    if (ctx.actor.tipo === 'staff') {
      autorizar(ctx.actor, 'ver_datos_sensibles', { propietarioUsuarioId: acceso.propietarioUsuarioId })
      await controlarAccesoSensibleStaff(ctx, {
        categoria: 'pii_expediente',
        recurso: 'documentos',
        detalle: { operacion: 'obtenerUrlDescargaDocumento', documentoId: doc.id, tipo: doc.tipo },
      })
    }
    await enTransaccion(ctx, (tx) =>
      registrarBitacora(tx, ctx, { accion: 'lectura_sensible', tabla: 'documentos', registroId: doc.id, detalle: { tipo: doc.tipo } }),
    )
  }

  const sujeto =
    ctx.actor.tipo === 'cliente'
      ? `cliente:${ctx.actor.clienteId}`
      : ctx.actor.tipo === 'staff'
        ? `staff:${ctx.actor.usuarioId}`
        : undefined

  const url = await almacenamiento.urlFirmada({
    clave: doc.storageKey,
    nombreDescarga: doc.nombreOriginal,
    mime: doc.mime,
    ahora: ctx.ahora,
    vigenciaSegundos: 300,
    sujeto,
    sha256: doc.sha256,
  })
  return { url, documento: doc }
}
