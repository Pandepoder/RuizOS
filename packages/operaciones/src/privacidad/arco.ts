/**
 * @module @ruiz/operaciones/privacidad/arco
 * Atención a solicitudes ARCO (Acceso, Rectificación, Cancelación, Oposición y Revocación)
 * conforme a LFPDPPP, incluyendo portabilidad JSON y anonimización/retención programada.
 */

import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import { ErrorDeNegocio, hoyMx, sumarDias } from '@ruiz/dominio'
import { and, asc, desc, eq, gt, inArray, lte, ne, notExists, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { id, textoLargo } from '../catalogo/esquemas'
import { type Contexto, idDelActor, normalizarIp } from '../contexto'
import type { ServicioAlmacenamiento } from '../infra/almacenamiento'
import { exigirDentroDeLimite } from '../infra/limites'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { AVISO_PRIVACIDAD_ACTUAL, obtenerAvisoPrivacidadPorVersion, obtenerAvisoPrivacidadVigente } from './aviso'

const {
  beneficiarios,
  clientes,
  consentimientos,
  contratos,
  convenios,
  cotizaciones,
  cuentas,
  cuotas,
  devoluciones,
  documentos,
  dosFactores,
  invitacionesPortal,
  mensajesSoporte,
  pagos,
  prospectos,
  sesiones,
  solicitudesArco,
  ticketsSoporte,
  traspasos,
  usuarios,
  ventas,
  verificaciones,
} = esquema

export type SolicitudArco = typeof solicitudesArco.$inferSelect

const PLAZO_DIAS_ARCO = 28 // ~20 días hábiles, configurable según confirmación legal

function omitirStaffInterno<T extends Record<string, unknown>>(obj: T, campos: readonly string[]): Record<string, unknown> {
  const copia: Record<string, unknown> = { ...obj }
  for (const c of campos) delete copia[c]
  return copia
}

async function anonimizarClienteEnTx(
  tx: Tx,
  ctx: Contexto,
  c: { id: number; usuarioId: string | null; email: string | null },
  motivo: string,
): Promise<string[]> {
  const emailAnon = `anonimizado-${c.id}@retencion.invalid`

  const docsCliente = await tx
    .select({ id: documentos.id, storageKey: documentos.storageKey })
    .from(documentos)
    .where(and(eq(documentos.entidad, 'cliente'), eq(documentos.entidadId, c.id)))
  const clavesAEliminar = docsCliente.map((d) => d.storageKey)

  await tx.delete(beneficiarios).where(eq(beneficiarios.clienteId, c.id))
  await tx
    .update(invitacionesPortal)
    .set({ email: emailAnon, revocadaAt: ctx.ahora })
    .where(eq(invitacionesPortal.clienteId, c.id))
  await tx
    .update(documentos)
    .set({ estado: 'cancelado', nombreOriginal: 'documento-anonimizado' })
    .where(and(eq(documentos.entidad, 'cliente'), eq(documentos.entidadId, c.id)))

  const ticketsCli = await tx.select({ id: ticketsSoporte.id }).from(ticketsSoporte).where(eq(ticketsSoporte.clienteId, c.id))
  if (ticketsCli.length > 0) {
    const ticketIds = ticketsCli.map((t) => t.id)
    await tx
      .update(ticketsSoporte)
      .set({ nombre: 'TITULAR ANONIMIZADO', email: emailAnon, asunto: 'Ticket anonimizado', updatedAt: ctx.ahora })
      .where(inArray(ticketsSoporte.id, ticketIds))
    await tx
      .update(mensajesSoporte)
      .set({ autorNombre: 'TITULAR ANONIMIZADO', cuerpo: '[Contenido anonimizado por retención/ARCO]' })
      .where(and(inArray(mensajesSoporte.ticketId, ticketIds), eq(mensajesSoporte.autorTipo, 'cliente')))
  }

  const cotsCli = await tx.select({ prospectoId: cotizaciones.prospectoId }).from(cotizaciones).where(eq(cotizaciones.clienteId, c.id))
  const prospectosCotIds = [...new Set(cotsCli.map((x) => x.prospectoId).filter((x): x is number => x !== null))]
  const filtroProspectos = [
    eq(prospectos.clienteConvertidoId, c.id),
    ...(prospectosCotIds.length > 0 ? [inArray(prospectos.id, prospectosCotIds)] : []),
    ...(c.email ? [sql`lower(${prospectos.email}) = ${c.email.toLowerCase()}`] : []),
  ]
  await tx
    .update(prospectos)
    .set({ nombre: 'TITULAR ANONIMIZADO', email: emailAnon, telefono: null, notas: null, motivoDescarte: null, updatedAt: ctx.ahora })
    .where(filtroProspectos.length === 1 ? filtroProspectos[0]! : or(...filtroProspectos))

  await tx
    .update(cotizaciones)
    .set({
      nombreCliente: 'TITULAR',
      apellidoPaternoCliente: `ANONIMIZADO-${c.id}`,
      apellidoMaternoCliente: null,
      emailCliente: null,
      telefonoCliente: '0000000000',
      notas: null,
      updatedAt: ctx.ahora,
    })
    .where(eq(cotizaciones.clienteId, c.id))

  if (c.usuarioId) {
    await tx.delete(sesiones).where(eq(sesiones.userId, c.usuarioId))
    await tx.delete(cuentas).where(eq(cuentas.userId, c.usuarioId))
    await tx.delete(dosFactores).where(eq(dosFactores.userId, c.usuarioId))
    await tx.delete(verificaciones).where(eq(verificaciones.value, c.usuarioId))
    await tx
      .update(usuarios)
      .set({
        name: 'TITULAR ANONIMIZADO',
        email: emailAnon,
        twoFactorEnabled: false,
        updatedAt: ctx.ahora,
      })
      .where(eq(usuarios.id, c.usuarioId))
  }

  await tx
    .update(clientes)
    .set({
      nombre: 'TITULAR',
      apellidoPaterno: `ANONIMIZADO-${c.id}`,
      apellidoMaterno: null,
      email: null,
      telefono: null,
      telefonoAlt: null,
      domicilio: null,
      domicilioCobro: null,
      estadoCivil: null,
      regimenMatrimonial: null,
      conyugeNombre: null,
      lugarNacimiento: null,
      curpCifrado: null,
      curpIndice: null,
      rfcCifrado: null,
      rfcIndice: null,
      claveElectorCifrada: null,
      quentliCustomerId: null,
      estado: 'anonimizado',
      anonimizadoAt: ctx.ahora,
      anonimizadoMotivo: motivo,
      updatedAt: ctx.ahora,
    })
    .where(eq(clientes.id, c.id))

  return clavesAEliminar
}

async function borrarArchivosStorage(almacenamiento: ServicioAlmacenamiento | undefined, claves: string[]): Promise<void> {
  if (!almacenamiento || claves.length === 0) return
  await Promise.allSettled(claves.map((k) => almacenamiento.eliminar(k)))
}

/**
 * Registra una solicitud LFPDPPP (Acceso, Rectificación, Cancelación, Oposición o Revocación)
 * con plazo legal de respuesta de 28 días y rate limit de 5 peticiones/minuto en portal.
 */
export async function crearSolicitudArco(ctx: Contexto, entrada: unknown): Promise<SolicitudArco> {
  const datos = z
    .strictObject({
      clienteId: id.optional(),
      tipo: z.enum(esquema.tipoArco.enumValues),
      descripcion: textoLargo(1000).min(5, 'Describe la solicitud.'),
    })
    .parse(entrada)

  let clienteId: number
  if (ctx.actor.tipo === 'cliente') {
    clienteId = ctx.actor.clienteId
    await exigirDentroDeLimite({ db: ctx.db, clave: `arco_crear:cliente:${clienteId}`, ventanaSegundos: 60, maximo: 5, ahora: ctx.ahora })
  } else {
    autorizar(ctx.actor, 'gestionar_arco')
    if (!datos.clienteId) throw new ErrorDeNegocio('cliente_requerido', 'Indica el cliente titular.')
    clienteId = datos.clienteId
  }

  const venceAt = sumarDias(hoyMx(ctx.ahora), PLAZO_DIAS_ARCO)
  return enTransaccion(ctx, async (tx) => {
    const [cli] = await tx.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, clienteId))
    if (!cli) throw new ErrorDeNegocio('cliente_no_encontrado', 'El cliente no existe.')
    const [creada] = await tx
      .insert(solicitudesArco)
      .values({
        clienteId,
        tipo: datos.tipo,
        descripcion: datos.descripcion,
        recibidaAt: ctx.ahora,
        venceAt,
        createdBy: idDelActor(ctx.actor),
      })
      .returning()
    return creada!
  })
}

/** Lista solicitudes ARCO restringiendo al cliente titular a las propias o al staff autorizado. */
export async function listarSolicitudesArco(ctx: Contexto): Promise<SolicitudArco[]> {
  if (ctx.actor.tipo === 'cliente') {
    return ctx.db.select().from(solicitudesArco).where(eq(solicitudesArco.clienteId, ctx.actor.clienteId)).orderBy(desc(solicitudesArco.id))
  }
  autorizar(ctx.actor, 'gestionar_arco')
  return ctx.db.select().from(solicitudesArco).orderBy(desc(solicitudesArco.id)).limit(200)
}

/**
 * Dictamina una solicitud ARCO (`en_proceso`, `atendida` o `rechazada`) dejando responsable y respuesta.
 * Cuando se atiende una solicitud de `oposicion` o `revocacion`, registra el consentimiento con
 * `aceptaFinalidadesSecundarias = false` para bloquear de inmediato comunicaciones comerciales.
 */
export async function atenderSolicitudArco(
  ctx: Contexto,
  entrada: unknown,
  avisoVersionVigente: string = AVISO_PRIVACIDAD_ACTUAL.version,
): Promise<SolicitudArco> {
  const datos = z
    .strictObject({
      solicitudId: id,
      estado: z.enum(['en_proceso', 'atendida', 'rechazada']),
      respuesta: textoLargo(2000).min(5, 'Captura la respuesta a la solicitud.'),
    })
    .parse(entrada)
  autorizar(ctx.actor, 'gestionar_arco')

  return enTransaccion(ctx, async (tx) => {
    const [actual] = await tx.select().from(solicitudesArco).where(eq(solicitudesArco.id, datos.solicitudId)).for('update')
    if (!actual) throw new ErrorDeNegocio('solicitud_no_encontrada', 'La solicitud ARCO no existe.')
    if (datos.estado === 'atendida' && actual.tipo === 'cancelacion') {
      throw new ErrorDeNegocio(
        'usar_flujo_cancelacion_arco',
        'Las solicitudes ARCO de cancelación deben resolverse ejecutando la cancelación y anonimización del expediente.',
      )
    }

    const [actualizada] = await tx
      .update(solicitudesArco)
      .set({
        estado: datos.estado,
        respuesta: datos.respuesta,
        atendidaPor: idDelActor(ctx.actor),
        atendidaAt: ctx.ahora,
      })
      .where(eq(solicitudesArco.id, actual.id))
      .returning()

    if (datos.estado === 'atendida' && (actual.tipo === 'oposicion' || actual.tipo === 'revocacion')) {
      const [cli] = await tx.select({ usuarioId: clientes.usuarioId }).from(clientes).where(eq(clientes.id, actual.clienteId))
      const aviso = (await obtenerAvisoPrivacidadPorVersion(tx, avisoVersionVigente)) ?? (await obtenerAvisoPrivacidadVigente(tx, avisoVersionVigente))
      await tx.insert(consentimientos).values({
        clienteId: actual.clienteId,
        usuarioId: cli?.usuarioId ?? null,
        avisoVersion: avisoVersionVigente,
        avisoHash: aviso.contenidoHash,
        aceptaFinalidadesSecundarias: false,
        origen: 'actualizacion_aviso',
        ip: normalizarIp(ctx.ip) ?? null,
        aceptadoAt: ctx.ahora,
      })
    }

    return actualizada!
  })
}

/** Consulta si el cliente autenticado autorizó finalidades secundarias comerciales en su último consentimiento. */
export async function obtenerPreferenciaComercialPortal(ctx: Contexto): Promise<{ aceptaFinalidadesSecundarias: boolean }> {
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_clientes')
  const [ultimo] = await ctx.db
    .select({ aceptaFinalidadesSecundarias: consentimientos.aceptaFinalidadesSecundarias })
    .from(consentimientos)
    .where(eq(consentimientos.clienteId, ctx.actor.clienteId))
    .orderBy(desc(consentimientos.aceptadoAt), desc(consentimientos.id))
    .limit(1)
  return { aceptaFinalidadesSecundarias: ultimo?.aceptaFinalidadesSecundarias === true }
}

/**
 * Permite al cliente autenticado ejercer de forma directa su derecho de oposición o revocación
 * sobre finalidades secundarias (comunicaciones comerciales), registrando fila inmutable en `consentimientos`.
 */
export async function actualizarPreferenciaComercialPortal(
  ctx: Contexto,
  entrada: unknown,
  avisoVersionVigente: string = AVISO_PRIVACIDAD_ACTUAL.version,
): Promise<{ aceptaFinalidadesSecundarias: boolean }> {
  const datos = z
    .strictObject({
      aceptaFinalidadesSecundarias: z.boolean(),
      userAgent: z.string().max(400).optional(),
    })
    .parse(entrada)
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_clientes')
  const { clienteId, usuarioId } = ctx.actor

  await enTransaccion(ctx, async (tx) => {
    const aviso = (await obtenerAvisoPrivacidadPorVersion(tx, avisoVersionVigente)) ?? (await obtenerAvisoPrivacidadVigente(tx, avisoVersionVigente))
    await tx.insert(consentimientos).values({
      clienteId,
      usuarioId,
      avisoVersion: avisoVersionVigente,
      avisoHash: aviso.contenidoHash,
      aceptaFinalidadesSecundarias: datos.aceptaFinalidadesSecundarias,
      origen: 'actualizacion_aviso',
      ip: normalizarIp(ctx.ip) ?? null,
      userAgent: datos.userAgent ?? null,
      aceptadoAt: ctx.ahora,
    })
  })

  return { aceptaFinalidadesSecundarias: datos.aceptaFinalidadesSecundarias }
}

/**
 * Ejecuta bajo demanda el derecho ARCO de cancelación / supresión (bloqueo y anonimización)
 * cuando el titular no tiene operaciones vigentes, devoluciones pendientes ni otras solicitudes abiertas.
 */
export async function ejecutarCancelacionArco(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento | undefined,
  entrada: unknown,
): Promise<{ clienteId: number; archivosEliminados: number }> {
  const datos = z
    .strictObject({
      clienteId: id,
      solicitudId: id.optional(),
      motivo: textoLargo(500).min(5, 'Captura el motivo fundado de la cancelación ARCO.'),
    })
    .parse(entrada)
  autorizar(ctx.actor, 'gestionar_arco')

  const claves = await enTransaccion(ctx, async (tx) => {
    const [cli] = await tx.select().from(clientes).where(eq(clientes.id, datos.clienteId)).for('update')
    if (!cli) throw new ErrorDeNegocio('cliente_no_encontrado', 'El cliente no existe.')
    if (cli.estado === 'anonimizado') throw new ErrorDeNegocio('cliente_ya_anonimizado', 'El expediente ya fue anonimizado.')

    const [ventaActiva] = await tx
      .select({ id: ventas.id })
      .from(ventas)
      .where(and(eq(ventas.clienteId, cli.id), inArray(ventas.estado, ['apartada', 'en_enganche', 'activa'])))
      .limit(1)
    if (ventaActiva) {
      throw new ErrorDeNegocio('venta_vigente', 'No procede la cancelación ARCO mientras exista una venta vigente.')
    }

    const [devPendiente] = await tx
      .select({ id: devoluciones.id })
      .from(devoluciones)
      .innerJoin(ventas, eq(ventas.id, devoluciones.ventaId))
      .where(and(eq(ventas.clienteId, cli.id), inArray(devoluciones.estado, ['pendiente', 'parcial'])))
      .limit(1)
    if (devPendiente) {
      throw new ErrorDeNegocio('devolucion_pendiente', 'No procede la cancelación ARCO mientras exista una devolución pendiente.')
    }

    const condicionesArco = [eq(solicitudesArco.clienteId, cli.id), inArray(solicitudesArco.estado, ['pendiente', 'en_proceso'])]
    if (datos.solicitudId) condicionesArco.push(ne(solicitudesArco.id, datos.solicitudId))
    const [otraAbierta] = await tx
      .select({ id: solicitudesArco.id })
      .from(solicitudesArco)
      .where(and(...condicionesArco))
      .limit(1)
    if (otraAbierta) {
      throw new ErrorDeNegocio('arco_abierta', 'Existen otras solicitudes ARCO abiertas pendientes de resolución.')
    }

    if (datos.solicitudId) {
      const [sol] = await tx.select().from(solicitudesArco).where(eq(solicitudesArco.id, datos.solicitudId)).for('update')
      if (!sol || sol.clienteId !== cli.id || sol.tipo !== 'cancelacion') {
        throw new ErrorDeNegocio('solicitud_invalida', 'La solicitud ARCO indicada no corresponde a una cancelación del cliente.')
      }
      await tx
        .update(solicitudesArco)
        .set({
          estado: 'atendida',
          respuesta: datos.motivo,
          atendidaPor: idDelActor(ctx.actor),
          atendidaAt: ctx.ahora,
        })
        .where(eq(solicitudesArco.id, sol.id))
    }

    const llaves = await anonimizarClienteEnTx(tx, ctx, { id: cli.id, usuarioId: cli.usuarioId, email: cli.email }, datos.motivo)
    await registrarBitacora(tx, ctx, {
      accion: 'cancelacion_arco',
      tabla: 'clientes',
      registroId: cli.id,
      detalle: { solicitudId: datos.solicitudId ?? null, motivo: datos.motivo },
    })
    return llaves
  })

  await borrarArchivosStorage(almacenamiento, claves)
  return { clienteId: datos.clienteId, archivosEliminados: claves.length }
}

/** Genera el paquete completo de datos personales para ejercer el derecho ARCO de acceso. */
export async function exportarPaqueteArco(ctx: Contexto, entrada: unknown): Promise<Record<string, unknown>> {
  const clienteId = ctx.actor.tipo === 'cliente' ? ctx.actor.clienteId : id.parse(entrada)
  if (ctx.actor.tipo !== 'cliente') autorizar(ctx.actor, 'gestionar_arco')

  await exigirDentroDeLimite({
    db: ctx.db,
    clave: `arco_export:${idDelActor(ctx.actor) ?? clienteId}`,
    ventanaSegundos: 60,
    maximo: 15,
    ahora: ctx.ahora,
  })

  return enTransaccion(ctx, async (tx) => {
    const [cli] = await tx.select().from(clientes).where(eq(clientes.id, clienteId))
    if (!cli) throw new ErrorDeNegocio('cliente_no_encontrado', 'El cliente no existe.')

    const vts = await tx.select().from(ventas).where(eq(ventas.clienteId, clienteId))
    const ventaIds = vts.map((v) => v.id)

    const [bens, cons, pgs, docs, arcos, cts, convs, devs, trs, tickets, ctros] = await Promise.all([
      tx.select().from(beneficiarios).where(eq(beneficiarios.clienteId, clienteId)),
      tx.select().from(consentimientos).where(eq(consentimientos.clienteId, clienteId)),
      tx.select().from(pagos).where(eq(pagos.clienteId, clienteId)),
      tx
        .select({ id: documentos.id, tipo: documentos.tipo, nombreOriginal: documentos.nombreOriginal, createdAt: documentos.createdAt })
        .from(documentos)
        .where(and(eq(documentos.entidad, 'cliente'), eq(documentos.entidadId, clienteId))),
      tx.select().from(solicitudesArco).where(eq(solicitudesArco.clienteId, clienteId)),
      ventaIds.length > 0 ? tx.select().from(cuotas).where(inArray(cuotas.ventaId, ventaIds)) : Promise.resolve([]),
      ventaIds.length > 0 ? tx.select().from(convenios).where(inArray(convenios.ventaId, ventaIds)) : Promise.resolve([]),
      ventaIds.length > 0 ? tx.select().from(devoluciones).where(inArray(devoluciones.ventaId, ventaIds)) : Promise.resolve([]),
      tx
        .select()
        .from(traspasos)
        .where(
          ventaIds.length > 0
            ? or(inArray(traspasos.ventaId, ventaIds), eq(traspasos.clienteAnteriorId, clienteId), eq(traspasos.clienteNuevoId, clienteId))
            : or(eq(traspasos.clienteAnteriorId, clienteId), eq(traspasos.clienteNuevoId, clienteId)),
        ),
      tx.select().from(ticketsSoporte).where(eq(ticketsSoporte.clienteId, clienteId)),
      ventaIds.length > 0 ? tx.select().from(contratos).where(inArray(contratos.ventaId, ventaIds)) : Promise.resolve([]),
    ])

    const ticketIds = tickets.map((t) => t.id)
    const msgsTickets =
      ticketIds.length > 0
        ? await tx
            .select({
              id: mensajesSoporte.id,
              ticketId: mensajesSoporte.ticketId,
              autorTipo: mensajesSoporte.autorTipo,
              autorNombre: mensajesSoporte.autorNombre,
              cuerpo: mensajesSoporte.cuerpo,
              createdAt: mensajesSoporte.createdAt,
            })
            .from(mensajesSoporte)
            .where(inArray(mensajesSoporte.ticketId, ticketIds))
        : []

    const cortesPorVenta = new Map<number, Date>()
    for (const t of trs) {
      if (t.clienteNuevoId === clienteId) {
        const previa = cortesPorVenta.get(t.ventaId)
        if (!previa || t.createdAt > previa) cortesPorVenta.set(t.ventaId, t.createdAt)
      }
    }

    await registrarBitacora(tx, ctx, { accion: 'lectura_sensible', tabla: 'clientes', registroId: clienteId, detalle: { motivo: 'paquete_arco_acceso' } })

    const abrir = (v: string | null) => (v ? ctx.cifrado.descifrar(v) : null)
    const {
      curpCifrado,
      curpIndice: _ci,
      rfcCifrado,
      rfcIndice: _ri,
      claveElectorCifrada,
      vendedorUsuarioId: _vui,
      createdBy: _cb,
      ...expedienteBase
    } = cli

    return {
      generadoAt: ctx.ahora.toISOString(),
      titular: {
        ...expedienteBase,
        curp: abrir(curpCifrado),
        rfc: abrir(rfcCifrado),
        claveElector: abrir(claveElectorCifrada),
      },
      beneficiarios: bens,
      consentimientos: cons.map((c) => omitirStaffInterno(c, ['usuarioId'])),
      ventas: vts.map((v) => omitirStaffInterno(v, ['vendedorUsuarioId', 'descuentoAutorizadoPor', 'formalizadaPor', 'canceladaPor', 'createdBy'])),
      contratos: ctros
        .filter((ct) => {
          if (ct.estado === 'cancelado') return false
          const corte = cortesPorVenta.get(ct.ventaId)
          return !corte || ct.createdAt >= corte
        })
        .map((ct) => omitirStaffInterno(ct, ['pdfStorageKey', 'pdfSha256', 'generadoPor', 'canceladoPor'])),
      cuotas: cts,
      convenios: convs.map((cv) => omitirStaffInterno(cv, ['autorizadoPor', 'canceladoPor'])),
      devoluciones: devs.map((d) => omitirStaffInterno(d, ['autorizadoPor'])),
      traspasos: trs.map((t) => ({
        id: t.id,
        ventaId: t.ventaId,
        fecha: t.fecha,
        notas: t.notas,
        rolTitular: t.clienteNuevoId === clienteId ? 'nuevo_titular' : 'titular_anterior',
        createdAt: t.createdAt,
      })),
      pagos: pgs.map((p) => omitirStaffInterno(p, ['registradoPor', 'cobradorUsuarioId', 'canceladoPor', 'llaveIdempotencia'])),
      documentos: docs,
      ticketsSoporte: tickets.map((tk) => omitirStaffInterno(tk, ['asignadoA'])),
      mensajesSoporte: msgsTickets,
      solicitudesArco: arcos.map((a) => omitirStaffInterno(a, ['atendidaPor', 'createdBy'])),
    }
  })
}

/**
 * Retención y anonimización programada (privacidad-datos-ruiz regla 10):
 * el plazo viene de configuración (pendiente del abogado). Sin plazo configurado, no anonimiza nada.
 */
export async function anonimizarClientesPorRetencion(
  ctx: Contexto,
  mesesInactividad: number | undefined,
  almacenamiento?: ServicioAlmacenamiento,
): Promise<{ configurado: boolean; anonimizados: number }> {
  if (ctx.actor.tipo !== 'sistema' || ctx.actor.proceso !== 'cron') throw new ErrorDePermiso('gestionar_arco')
  if (!mesesInactividad || mesesInactividad <= 0) {
    return { configurado: false, anonimizados: 0 }
  }

  const fechaLimite = new Date(ctx.ahora.getTime() - mesesInactividad * 30 * 86_400_000)
  const candidatos = await ctx.db
    .select({ id: clientes.id, updatedAt: clientes.updatedAt, usuarioId: clientes.usuarioId, email: clientes.email })
    .from(clientes)
    .where(
      and(
        inArray(clientes.estado, ['activo', 'inactivo']),
        lte(clientes.updatedAt, fechaLimite),
        notExists(
          ctx.db
            .select({ id: ventas.id })
            .from(ventas)
            .where(and(eq(ventas.clienteId, clientes.id), or(inArray(ventas.estado, ['apartada', 'en_enganche', 'activa']), gt(ventas.updatedAt, fechaLimite)))),
        ),
        notExists(
          ctx.db
            .select({ id: solicitudesArco.id })
            .from(solicitudesArco)
            .where(and(eq(solicitudesArco.clienteId, clientes.id), inArray(solicitudesArco.estado, ['pendiente', 'en_proceso']))),
        ),
        notExists(
          ctx.db
            .select({ id: devoluciones.id })
            .from(devoluciones)
            .innerJoin(ventas, eq(ventas.id, devoluciones.ventaId))
            .where(and(eq(ventas.clienteId, clientes.id), inArray(devoluciones.estado, ['pendiente', 'parcial']))),
        ),
      ),
    )
    .orderBy(asc(clientes.id))
    .limit(200)

  let anonimizados = 0
  for (const c of candidatos) {
    const claves = await enTransaccion(ctx, async (tx) => {
      const [cli] = await tx
        .select({ id: clientes.id, estado: clientes.estado, usuarioId: clientes.usuarioId, email: clientes.email })
        .from(clientes)
        .where(eq(clientes.id, c.id))
        .for('update')
      if (!cli || cli.estado === 'anonimizado') return null

      const ventasActivas = await tx
        .select({ id: ventas.id })
        .from(ventas)
        .where(and(eq(ventas.clienteId, cli.id), inArray(ventas.estado, ['apartada', 'en_enganche', 'activa'])))
        .limit(1)
      if (ventasActivas.length > 0) return null

      const ventasCerradasRecientes = await tx.select({ updatedAt: ventas.updatedAt }).from(ventas).where(eq(ventas.clienteId, cli.id))
      if (ventasCerradasRecientes.some((v) => v.updatedAt.getTime() > fechaLimite.getTime())) return null

      const arcosAbiertas = await tx
        .select({ id: solicitudesArco.id })
        .from(solicitudesArco)
        .where(and(eq(solicitudesArco.clienteId, cli.id), inArray(solicitudesArco.estado, ['pendiente', 'en_proceso'])))
        .limit(1)
      if (arcosAbiertas.length > 0) return null

      const devsPendientes = await tx
        .select({ id: devoluciones.id })
        .from(devoluciones)
        .innerJoin(ventas, eq(ventas.id, devoluciones.ventaId))
        .where(and(eq(ventas.clienteId, cli.id), inArray(devoluciones.estado, ['pendiente', 'parcial'])))
        .limit(1)
      if (devsPendientes.length > 0) return null

      return anonimizarClienteEnTx(tx, ctx, cli, `Retención vencida (${mesesInactividad} meses sin relación activa)`)
    })

    if (claves) {
      await borrarArchivosStorage(almacenamiento, claves)
      anonimizados++
    }
  }

  return { configurado: true, anonimizados }
}
