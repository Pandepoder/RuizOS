/**
 * @module @ruiz/operaciones/privacidad/invitaciones
 * Emisión, reenvío y canje seguro de invitaciones al portal para clientes (`SHA-256`
 * en BD, caducidad controlada, enmascaramiento de teléfono y verificación opcional).
 */

import { createHash, randomBytes } from 'node:crypto'
import { ErrorDePermiso, alcanceDe, autorizar } from '@ruiz/auth'
import { type Auth, LONGITUD_MINIMA_PASSWORD, crearUsuarioConPassword } from '@ruiz/auth/servidor'
import { type Db, esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { celdaCsv } from '../catalogo/csv'
import { id, opcional, texto } from '../catalogo/esquemas'
import { obtenerConfiguracionCompletaDb, renderizarPlantillaTexto } from '../configuracion/sistema'
import { type Contexto, idDelActor, normalizarIp } from '../contexto'
import type { ServicioCorreo } from '../infra/correo'
import { exigirDentroDeLimite } from '../infra/limites'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { controlarAccesoSensibleStaff } from './antifiltracion'
import { AVISO_PRIVACIDAD_ACTUAL, obtenerAvisoPrivacidadPorVersion, obtenerAvisoPrivacidadVigente } from './aviso'

const { clientes, consentimientos, invitacionesPortal, lotes, usuarios, ventas } = esquema

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/**
 * Invita al portal a un cliente existente (A-11, C-04):
 * nunca crea cuentas para correos sin expediente ni envía invitaciones sin permiso.
 */
export async function crearInvitacionPortal(
  ctx: Contexto,
  correo: ServicioCorreo,
  portalUrlBase: string,
  entrada: unknown,
): Promise<{ invitacionId: number; urlInvitacion: string; expiraAt: Date }> {
  const datos = z.strictObject({ clienteId: id }).parse(entrada)
  autorizar(ctx.actor, 'invitar_cliente_portal')

  const resultado = await enTransaccion(ctx, async (tx) => {
    const [cliente] = await tx.select().from(clientes).where(eq(clientes.id, datos.clienteId)).for('update')
    if (!cliente) throw new ErrorDeNegocio('cliente_no_encontrado', 'El cliente no existe.')
    if (cliente.estado !== 'activo') throw new ErrorDeNegocio('cliente_inactivo', 'El cliente no está activo.')
    if (!cliente.email) throw new ErrorDeNegocio('cliente_sin_email', 'Captura primero el correo electrónico del cliente para invitarlo al portal.')
    if (cliente.usuarioId) throw new ErrorDeNegocio('cliente_ya_tiene_cuenta', 'Este cliente ya activó su acceso al portal.')

    const [usuarioExistente] = await tx
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(sql`lower(${usuarios.email}) = ${cliente.email.toLowerCase()}`)
      .limit(1)
    if (usuarioExistente) {
      throw new ErrorDeNegocio('email_en_uso', 'Ese correo electrónico ya está registrado en otra cuenta del sistema.')
    }

    // Revoca invitaciones previas sin usar del mismo cliente.
    await tx
      .update(invitacionesPortal)
      .set({ revocadaAt: ctx.ahora })
      .where(and(eq(invitacionesPortal.clienteId, cliente.id), isNull(invitacionesPortal.usadaAt), isNull(invitacionesPortal.revocadaAt)))

    const token = randomBytes(32).toString('base64url')
    const expiraAt = new Date(ctx.ahora.getTime() + 72 * 3_600_000)

    const [inv] = await tx
      .insert(invitacionesPortal)
      .values({
        clienteId: cliente.id,
        email: cliente.email,
        tokenHash: hashToken(token),
        expiraAt,
        creadaPor: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()

    const base = portalUrlBase.replace(/\/+$/, '')
    const urlInvitacion = `${base}/aceptar-invitacion?token=${encodeURIComponent(token)}`
    return { invitacionId: inv!.id, email: cliente.email, nombre: cliente.nombre, urlInvitacion, expiraAt }
  })

  const cfg = await obtenerConfiguracionCompletaDb(ctx.db)
  const varsInv = {
    cliente_nombre: resultado.nombre,
    empresa_nombre: cfg.identidad.nombreComercial,
    enlace_activacion: resultado.urlInvitacion,
  }
  await correo.enviar({
    para: resultado.email,
    asunto: renderizarPlantillaTexto(cfg.correos.asuntoInvitacionPortal, varsInv),
    texto: `${renderizarPlantillaTexto(cfg.correos.cuerpoInvitacionPortal, varsInv)}\n\nEnlace de un solo uso (vigente por 72 horas): ${resultado.urlInvitacion}\n\nSi no esperabas este correo, ignóralo.`,
  })

  return { invitacionId: resultado.invitacionId, urlInvitacion: resultado.urlInvitacion, expiraAt: resultado.expiraAt }
}

/**
 * Valida sin revelar datos sensibles un token de invitación (hash SHA-256 en BD) devolviendo
 * nombre, correo y máscara de teléfono (`••• ••••`) cuando es elegible para activación.
 */
export async function validarTokenInvitacion(
  db: Db,
  token: string,
  ahora = new Date(),
): Promise<{ valida: true; nombre: string; email: string; telefonoMascara: string | null } | { valida: false }> {
  const limpio = token.trim()
  if (limpio.length < 16 || limpio.length > 200) return { valida: false }
  const tokenHash = hashToken(limpio)
  const [inv] = await db.select().from(invitacionesPortal).where(eq(invitacionesPortal.tokenHash, tokenHash))
  if (!inv || inv.usadaAt !== null || inv.revocadaAt !== null || inv.expiraAt.getTime() <= ahora.getTime()) {
    return { valida: false }
  }
  const [cliente] = await db
    .select({
      estado: clientes.estado,
      usuarioId: clientes.usuarioId,
      nombre: clientes.nombre,
      apellidoPaterno: clientes.apellidoPaterno,
      telefono: clientes.telefono,
    })
    .from(clientes)
    .where(eq(clientes.id, inv.clienteId))
  if (!cliente || cliente.estado !== 'activo' || cliente.usuarioId) return { valida: false }
  const digitos = (cliente.telefono ?? '').replace(/\D/g, '')
  const telefonoMascara = digitos.length >= 4 ? '••• ••••' : null
  return { valida: true, nombre: `${cliente.nombre} ${cliente.apellidoPaterno}`, email: inv.email, telefonoMascara }
}

const EntradaAceptarInvitacion = z.strictObject({
  token: z.string().trim().min(16).max(200),
  password: z.string().min(LONGITUD_MINIMA_PASSWORD, `La contraseña debe tener al menos ${LONGITUD_MINIMA_PASSWORD} caracteres.`).max(128),
  telefonoUltimos4: z.string().trim().regex(/^\d{4}$/, 'Ingresa exactamente los últimos 4 dígitos de tu teléfono.').optional(),
  aceptaAviso: z.literal(true, { error: 'Debes aceptar el Aviso de Privacidad para continuar.' }),
  aceptaFinalidadesSecundarias: z.boolean(),
  avisoVersion: z.string().trim().min(1).max(60),
  avisoHash: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Huella del Aviso de Privacidad inválida.').optional(),
  userAgent: z.string().max(400).optional(),
})

async function resolverHashAvisoAceptado(db: Db, version: string, hashEnviado?: string): Promise<string> {
  const aviso = (await obtenerAvisoPrivacidadPorVersion(db, version)) ?? (await obtenerAvisoPrivacidadVigente(db, version))
  if (hashEnviado && hashEnviado.toLowerCase() !== aviso.contenidoHash) {
    throw new ErrorDeNegocio('aviso_desactualizado', 'El contenido del Aviso de Privacidad cambió. Recarga la página para revisarlo.')
  }
  return aviso.contenidoHash
}

/**
 * Acepta una invitación de un solo uso (C-04, C-04b, N-06):
 * crea el usuario de Better Auth, registra el consentimiento en el servidor y liga `clientes.usuario_id`.
 */
export async function aceptarInvitacionPortal(
  ctx: Contexto,
  authPortal: Auth,
  entrada: unknown,
  avisoVersionVigente: string = AVISO_PRIVACIDAD_ACTUAL.version,
  opciones?: { exigirTelefonoSiExiste?: boolean },
): Promise<{ usuarioId: string; clienteId: number; email: string }> {
  const datos = EntradaAceptarInvitacion.parse(entrada)
  if (datos.avisoVersion !== avisoVersionVigente) {
    throw new ErrorDeNegocio('aviso_desactualizado', 'La versión del Aviso de Privacidad cambió. Recarga la página para revisarlo.')
  }
  const avisoHash = await resolverHashAvisoAceptado(ctx.db, datos.avisoVersion, datos.avisoHash)

  await exigirDentroDeLimite({ db: ctx.db, clave: `inv:ip:${ctx.ip ?? 'sin-ip'}`, ventanaSegundos: 60, maximo: 10, ahora: ctx.ahora })

  const tokenHash = hashToken(datos.token)
  const preparado = await enTransaccion(ctx, async (tx) => {
    const [inv] = await tx.select().from(invitacionesPortal).where(eq(invitacionesPortal.tokenHash, tokenHash)).for('update')
    if (!inv || inv.usadaAt !== null || inv.revocadaAt !== null || inv.expiraAt.getTime() <= ctx.ahora.getTime()) {
      throw new ErrorDeNegocio('invitacion_invalida', 'La invitación no es válida, ya fue usada o expiró.')
    }

    const [cliente] = await tx.select().from(clientes).where(eq(clientes.id, inv.clienteId)).for('update')
    if (!cliente || cliente.estado !== 'activo') {
      throw new ErrorDeNegocio('cliente_inactivo', 'Este expediente no puede activar acceso al portal.')
    }
    if (cliente.usuarioId) {
      throw new ErrorDeNegocio('invitacion_invalida', 'Esta cuenta ya fue activada anteriormente.')
    }

    const digitos = (cliente.telefono ?? '').replace(/\D/g, '')
    if (opciones?.exigirTelefonoSiExiste && digitos.length >= 4 && !datos.telefonoUltimos4) {
      throw new ErrorDeNegocio('telefono_verificacion_requerido', 'Confirma los últimos 4 dígitos del teléfono registrado en tu expediente.')
    }
    if (datos.telefonoUltimos4 !== undefined) {
      if (digitos.length >= 4 && digitos.slice(-4) !== datos.telefonoUltimos4) {
        const nuevosFallos = inv.intentosFallidos + 1
        if (nuevosFallos >= 3) {
          await tx
            .update(invitacionesPortal)
            .set({ intentosFallidos: nuevosFallos, revocadaAt: ctx.ahora })
            .where(eq(invitacionesPortal.id, inv.id))
          return { estado: 'revocada' as const }
        }
        await tx.update(invitacionesPortal).set({ intentosFallidos: nuevosFallos }).where(eq(invitacionesPortal.id, inv.id))
        return { estado: 'fallo_titular' as const }
      }
    }

    const [usuarioExistente] = await tx
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(sql`lower(${usuarios.email}) = ${inv.email.toLowerCase()}`)
      .limit(1)
    if (usuarioExistente) {
      throw new ErrorDeNegocio('email_en_uso', 'Ese correo electrónico ya está registrado en otra cuenta del sistema.')
    }

    const nombre = [cliente.nombre, cliente.apellidoPaterno, cliente.apellidoMaterno].filter(Boolean).join(' ')
    const usuarioId = await crearUsuarioConPassword(authPortal, { nombre, email: inv.email, password: datos.password })

    await tx.update(invitacionesPortal).set({ usadaAt: ctx.ahora }).where(eq(invitacionesPortal.id, inv.id))
    await tx.update(clientes).set({ usuarioId, updatedAt: ctx.ahora }).where(eq(clientes.id, cliente.id))
    await tx.insert(consentimientos).values({
      clienteId: cliente.id,
      usuarioId,
      avisoVersion: datos.avisoVersion,
      avisoHash,
      aceptaFinalidadesSecundarias: datos.aceptaFinalidadesSecundarias,
      origen: 'invitacion',
      ip: normalizarIp(ctx.ip) ?? null,
      userAgent: datos.userAgent ?? null,
      aceptadoAt: ctx.ahora,
    })

    return { estado: 'ok' as const, usuarioId, clienteId: cliente.id, email: inv.email }
  })

  if (preparado.estado === 'revocada') {
    throw new ErrorDeNegocio('invitacion_revocada_por_intentos', 'La invitación fue revocada por múltiples intentos fallidos de verificación.')
  }
  if (preparado.estado === 'fallo_titular') {
    throw new ErrorDeNegocio('verificacion_titular_fallida', 'Los últimos 4 dígitos del teléfono no coinciden con el expediente del titular.')
  }

  return { usuarioId: preparado.usuarioId, clienteId: preparado.clienteId, email: preparado.email }
}

/** Registra la aceptación de una nueva versión del Aviso de Privacidad por parte del cliente autenticado. */
export async function registrarConsentimientoActualizacion(
  ctx: Contexto,
  entrada: unknown,
  avisoVersionVigente: string = AVISO_PRIVACIDAD_ACTUAL.version,
): Promise<void> {
  const datos = z
    .strictObject({
      aceptaAviso: z.literal(true, { error: 'Debes aceptar el Aviso de Privacidad.' }),
      aceptaFinalidadesSecundarias: z.boolean(),
      avisoVersion: z.string().trim().min(1).max(60),
      avisoHash: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'Huella del Aviso de Privacidad inválida.').optional(),
      userAgent: z.string().max(400).optional(),
    })
    .parse(entrada)
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('ver_clientes')
  if (datos.avisoVersion !== avisoVersionVigente) {
    throw new ErrorDeNegocio('aviso_desactualizado', 'La versión del Aviso de Privacidad cambió. Recarga la página.')
  }
  const avisoHash = await resolverHashAvisoAceptado(ctx.db, datos.avisoVersion, datos.avisoHash)
  const actorCliente = ctx.actor

  await enTransaccion(ctx, async (tx) => {
    await tx.insert(consentimientos).values({
      clienteId: actorCliente.clienteId,
      usuarioId: actorCliente.usuarioId,
      avisoVersion: datos.avisoVersion,
      avisoHash,
      aceptaFinalidadesSecundarias: datos.aceptaFinalidadesSecundarias,
      origen: 'actualizacion_aviso',
      ip: normalizarIp(ctx.ip) ?? null,
      userAgent: datos.userAgent ?? null,
      aceptadoAt: ctx.ahora,
    })
  })
}

/**
 * Regla 3 de privacidad-datos-ruiz: toda comunicación comercial excluye a los clientes
 * que se opusieron a finalidades secundarias en su consentimiento más reciente.
 */
export async function listarClientesParaComunicacionComercial(ctx: Contexto): Promise<{ clienteId: number; email: string; nombre: string }[]> {
  const alcance = alcanceDe(ctx.actor, 'ver_clientes')
  if (alcance === 'ninguno') throw new ErrorDePermiso('ver_clientes')
  const activos = await ctx.db
    .select({ id: clientes.id, email: clientes.email, nombre: clientes.nombre, paterno: clientes.apellidoPaterno })
    .from(clientes)
    .where(and(eq(clientes.estado, 'activo'), alcance === 'propios' ? eq(clientes.vendedorUsuarioId, idDelActor(ctx.actor) ?? '') : undefined))

  const todosConsentimientos = await ctx.db.select().from(consentimientos).orderBy(desc(consentimientos.aceptadoAt), desc(consentimientos.id))
  const ultimoPorCliente = new Map<number, (typeof consentimientos.$inferSelect)>()
  for (const c of todosConsentimientos) {
    if (!ultimoPorCliente.has(c.clienteId)) ultimoPorCliente.set(c.clienteId, c)
  }

  const salida: { clienteId: number; email: string; nombre: string }[] = []
  for (const cli of activos) {
    if (!cli.email) continue
    const ultimo = ultimoPorCliente.get(cli.id)
    if (ultimo?.aceptaFinalidadesSecundarias === true) {
      salida.push({ clienteId: cli.id, email: cli.email, nombre: `${cli.nombre} ${cli.paterno}` })
    }
  }
  return salida
}

/**
 * Exporta en CSV UTF-8 con BOM la audiencia comercial autorizada (solo clientes activos
 * cuyo último consentimiento acepta finalidades secundarias), registrando bitácora.
 */
export async function exportarAudienciaComercialCsv(ctx: Contexto): Promise<{ csv: string; total: number }> {
  autorizar(ctx.actor, 'exportar_datos')
  await controlarAccesoSensibleStaff(ctx, {
    categoria: 'exportacion_masiva',
    recurso: 'consentimientos',
    detalle: { operacion: 'exportarAudienciaComercialCsv' },
  })
  const lista = await listarClientesParaComunicacionComercial(ctx)
  const filas = [
    ['cliente_id', 'nombre', 'email'].map(celdaCsv).join(','),
    ...lista.map((c) => [String(c.clienteId), c.nombre, c.email].map(celdaCsv).join(',')),
  ]
  await enTransaccion(ctx, (tx) =>
    registrarBitacora(tx, ctx, {
      accion: 'exportar_audiencia_comercial',
      tabla: 'consentimientos',
      detalle: { total: lista.length },
    }),
  )
  return { csv: `\uFEFF${filas.join('\r\n')}\r\n`, total: lista.length }
}

export type EstadoPortalCliente = 'activo' | 'invitacion_pendiente' | 'sin_cuenta' | 'sin_email'

export interface ClientePortalEstado {
  id: number
  nombreCompleto: string
  email: string | null
  telefono: string | null
  lotesActivos: number
  estadoPortal: EstadoPortalCliente
  ultimaInvitacionAt: Date | null
  expiraAt: Date | null
}

/**
 * Semáforo de cuentas de clientes para seguimiento e invitación masiva al portal (sin CURP/RFC).
 */
export async function listarEstadoPortalClientes(ctx: Contexto, filtro?: unknown): Promise<ClientePortalEstado[]> {
  autorizar(ctx.actor, 'invitar_cliente_portal')
  const f = z
    .strictObject({
      desarrolloId: opcional(id),
      estadoPortal: opcional(z.enum(['activo', 'invitacion_pendiente', 'sin_cuenta', 'sin_email'])),
      busqueda: opcional(texto(80)),
    })
    .parse(filtro ?? {})

  let idsPorDesarrollo: Set<number> | null = null
  const conteosLote = new Map<number, number>()
  const ventasRows = await ctx.db
    .select({ clienteId: ventas.clienteId, desarrolloId: lotes.desarrolloId })
    .from(ventas)
    .innerJoin(lotes, eq(lotes.id, ventas.loteId))
    .where(inArray(ventas.estado, ['apartada', 'en_enganche', 'activa', 'liquidada']))

  for (const r of ventasRows) {
    if (!f.desarrolloId || r.desarrolloId === f.desarrolloId) {
      conteosLote.set(r.clienteId, (conteosLote.get(r.clienteId) ?? 0) + 1)
      if (f.desarrolloId) {
        if (!idsPorDesarrollo) idsPorDesarrollo = new Set()
        idsPorDesarrollo.add(r.clienteId)
      }
    }
  }
  if (f.desarrolloId && !idsPorDesarrollo) return []

  const listaClientes = await ctx.db
    .select({
      id: clientes.id,
      nombreCompleto: sql<string>`concat_ws(' ', ${clientes.nombre}, ${clientes.apellidoPaterno}, ${clientes.apellidoMaterno})`,
      email: clientes.email,
      telefono: clientes.telefono,
      usuarioId: clientes.usuarioId,
    })
    .from(clientes)
    .where(eq(clientes.estado, 'activo'))
    .orderBy(asc(clientes.apellidoPaterno), asc(clientes.nombre))
    .limit(400)

  const invitaciones = await ctx.db
    .select()
    .from(invitacionesPortal)
    .where(and(isNull(invitacionesPortal.usadaAt), isNull(invitacionesPortal.revocadaAt)))
    .orderBy(desc(invitacionesPortal.createdAt))

  const invPorCliente = new Map<number, typeof invitacionesPortal.$inferSelect>()
  for (const inv of invitaciones) {
    if (!invPorCliente.has(inv.clienteId) && inv.expiraAt.getTime() > ctx.ahora.getTime()) {
      invPorCliente.set(inv.clienteId, inv)
    }
  }

  const q = f.busqueda?.toLowerCase() ?? ''
  return listaClientes
    .filter((c) => !idsPorDesarrollo || idsPorDesarrollo.has(c.id))
    .map((c): ClientePortalEstado => {
      const inv = invPorCliente.get(c.id) ?? null
      const estadoPortal: EstadoPortalCliente = c.usuarioId
        ? 'activo'
        : !c.email
          ? 'sin_email'
          : inv
            ? 'invitacion_pendiente'
            : 'sin_cuenta'
      return {
        id: c.id,
        nombreCompleto: c.nombreCompleto,
        email: c.email,
        telefono: c.telefono,
        lotesActivos: conteosLote.get(c.id) ?? 0,
        estadoPortal,
        ultimaInvitacionAt: inv?.createdAt ?? null,
        expiraAt: inv?.expiraAt ?? null,
      }
    })
    .filter((c) => (!f.estadoPortal || c.estadoPortal === f.estadoPortal) && (!q || c.nombreCompleto.toLowerCase().includes(q) || (c.email ?? '').toLowerCase().includes(q)))
}

/** Envía invitaciones al portal en lote (máximo 40 clientes por operación) registrando bitácora. */
export async function invitarClientesEnLote(
  ctx: Contexto,
  correo: ServicioCorreo,
  portalUrlBase: string,
  entrada: unknown,
): Promise<{ enviadas: number; omitidas: number; errores: string[] }> {
  autorizar(ctx.actor, 'invitar_cliente_portal')
  const { clienteIds } = z.strictObject({ clienteIds: z.array(id).min(1).max(40) }).parse(entrada)
  const unicos = [...new Set(clienteIds)]

  let enviadas = 0
  let omitidas = 0
  const errores: string[] = []

  for (const clienteId of unicos) {
    try {
      await crearInvitacionPortal(ctx, correo, portalUrlBase, { clienteId })
      enviadas++
    } catch (e) {
      omitidas++
      errores.push(`Cliente #${clienteId}: ${e instanceof Error ? e.message : 'No elegible'}`)
    }
  }

  await enTransaccion(ctx, (tx) => registrarBitacora(tx, ctx, { accion: 'invitar_lote', tabla: 'invitaciones_portal', detalle: { solicitadas: unicos.length, enviadas, omitidas } }))
  return { enviadas, omitidas, errores: errores.slice(0, 10) }
}
