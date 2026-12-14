/**
 * @module @ruiz/operaciones/portal/soporte
 * Gestión de tickets de soporte técnico y atención al cliente entre el portal
 * y el panel administrativo, garantizando aislamiento por titular/asignado.
 */

import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { type Db, esquema } from '@ruiz/db'
import { ErrorDeNegocio, estadoEfectivoLote } from '@ruiz/dominio'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional } from '../catalogo/esquemas'
import { type Contexto, normalizarIp } from '../contexto'
import type { ServicioCorreo } from '../infra/correo'
import { exigirDentroDeLimite } from '../infra/limites'
import { logger } from '../infra/logger'
import { enTransaccion } from '../transaccion'
import { extraerTelefonoDeTexto } from './prospectos'

const { clientes, desarrollos, lotes, mensajesSoporte, prospectos, ticketsSoporte, usuarios, ventas } = esquema

export type CategoriaTicketSoporte = (typeof ticketsSoporte.$inferSelect)['categoria']
export type EstadoTicketSoporte = (typeof ticketsSoporte.$inferSelect)['estado']

export interface MensajeTicket {
  id: number
  autorTipo: (typeof mensajesSoporte.$inferSelect)['autorTipo']
  autorNombre: string
  cuerpo: string
  createdAt: Date
}

export interface TicketSoporteConMensajes {
  id: number
  clienteId: number | null
  loteId: number | null
  loteClave: string | null
  desarrolloNombre: string | null
  asignadoNombre: string | null
  nombre: string
  email: string
  asunto: string
  categoria: CategoriaTicketSoporte
  estado: EstadoTicketSoporte
  createdAt: Date
  updatedAt: Date
  mensajes: MensajeTicket[]
}

const TEXTO_LIMPIO = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/, 'El texto contiene caracteres no permitidos.')

export const TIEMPO_MINIMO_FORMULARIO_MS = 1_500

const EntradaSoporte = z.strictObject({
  nombre: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[^<>\u0000-\u001f\u007f]*$/),
  email: z.email().max(254),
  asunto: z
    .string()
    .trim()
    .min(3)
    .max(160)
    .regex(/^[^<>\u0000-\u001f\u007f]*$/),
  mensaje: TEXTO_LIMPIO(10, 2000),
  loteId: opcional(id),
  aceptaAviso: z.boolean().optional(),
  /** Campo trampa (honeypot): los usuarios reales lo dejan vacío; los bots suelen llenarlo (M-44). */
  sitioWeb: z.string().max(200).optional(),
  /** Marca de tiempo (ms) al abrir el formulario para exigir tiempo humano mínimo (M-44). */
  formularioIniciadoMs: z.coerce.number().int().finite().optional(),
})

/**
 * Envío desde el formulario público (sin sesión): aplica defensa anti-spam (honeypot,
 * tiempo mínimo de llenado y límites por IP + correo electrónico en `limites_peticiones`),
 * valida el consentimiento cuando el formulario lo incluye, verifica que un
 * `loteId` opcional pertenezca a un desarrollo activo y disponible (invariante A-07)
 * y persiste un ticket de visitante notificando por correo al equipo.
 */
export async function enviarMensajeSoporte(p: {
  db: Db
  correo: ServicioCorreo
  para: string
  ip: string
  ahora: Date
  entrada: unknown
  exigirAviso?: boolean
  tiempoMinimoMs?: number
}): Promise<{ ticketId: number }> {
  await exigirDentroDeLimite({
    db: p.db,
    clave: `soporte:ip:${p.ip}`,
    ventanaSegundos: 60,
    maximo: 5,
    ahora: p.ahora,
  })
  await exigirDentroDeLimite({
    db: p.db,
    clave: `soporte:ip-hora:${p.ip}`,
    ventanaSegundos: 3600,
    maximo: 15,
    ahora: p.ahora,
  })

  const r = EntradaSoporte.safeParse(p.entrada)
  if (!r.success) {
    throw new ErrorDeNegocio('soporte_invalido', 'Revisa los datos capturados (sin símbolos < o >).')
  }
  if ((r.data.sitioWeb ?? '').trim().length > 0) {
    throw new ErrorDeNegocio('spam_detectado', 'No se pudo procesar tu solicitud. Intenta nuevamente.')
  }
  const tiempoMinimo = p.tiempoMinimoMs ?? TIEMPO_MINIMO_FORMULARIO_MS
  if (r.data.formularioIniciadoMs !== undefined && tiempoMinimo > 0) {
    const transcurridoMs = p.ahora.getTime() - r.data.formularioIniciadoMs
    if (transcurridoMs < tiempoMinimo || r.data.formularioIniciadoMs > p.ahora.getTime() + 5_000) {
      throw new ErrorDeNegocio('spam_detectado', 'Por favor tómate un momento para revisar tus datos antes de enviar.')
    }
  }
  if ((p.exigirAviso && r.data.aceptaAviso !== true) || r.data.aceptaAviso === false) {
    throw new ErrorDeNegocio('aviso_requerido', 'Debes aceptar el Aviso de Privacidad Integral para enviar tu solicitud.')
  }

  await exigirDentroDeLimite({
    db: p.db,
    clave: `soporte:email:${r.data.email.toLowerCase()}`,
    ventanaSegundos: 600,
    maximo: 3,
    ahora: p.ahora,
  })

  const creado = await p.db.transaction(async (tx) => {
    await tx.execute(sql`
      SELECT set_config('app.actor_id', '', true),
             set_config('app.actor_tipo', 'visitante', true),
             set_config('app.ip', ${normalizarIp(p.ip) ?? ''}, true)`)

    // Invariante A-07: visitantes sin sesión solo pueden asociar lotes disponibles de desarrollos activos.
    let loteIdValido: number | null = null
    if (r.data.loteId) {
      const [loteExistente] = await tx
        .select({
          id: lotes.id,
          estado: lotes.estado,
          bloqueadoHasta: lotes.bloqueadoHasta,
        })
        .from(lotes)
        .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
        .where(and(eq(lotes.id, r.data.loteId), eq(desarrollos.estado, 'activo')))
      if (loteExistente && estadoEfectivoLote(loteExistente, p.ahora) === 'disponible') {
        loteIdValido = loteExistente.id
      }
    }

    const [ticket] = await tx
      .insert(ticketsSoporte)
      .values({
        loteId: loteIdValido,
        nombre: r.data.nombre,
        email: r.data.email.toLowerCase(),
        asunto: r.data.asunto,
        categoria: loteIdValido ? 'lote' : 'otro',
        estado: 'abierto',
        createdAt: p.ahora,
        updatedAt: p.ahora,
      })
      .returning()

    await tx.insert(mensajesSoporte).values({
      ticketId: ticket!.id,
      autorTipo: 'visitante',
      autorNombre: r.data.nombre,
      cuerpo: r.data.mensaje,
      createdAt: p.ahora,
    })

    const origenProspecto = loteIdValido
      ? ('mapa_lote' as const)
      : /simulad|financiamiento|cotiz/i.test(r.data.asunto)
        ? ('simulador' as const)
        : ('contacto_web' as const)
    await tx.insert(prospectos).values({
      nombre: r.data.nombre,
      email: r.data.email.toLowerCase(),
      telefono: extraerTelefonoDeTexto(r.data.mensaje),
      etapa: 'nuevo',
      origen: origenProspecto,
      loteInteresId: loteIdValido,
      ticketOrigenId: ticket!.id,
      notas: r.data.mensaje,
      createdAt: p.ahora,
      updatedAt: p.ahora,
    })
    return ticket!
  })

  try {
    await p.correo.enviar({
      para: p.para,
      asunto: `[Soporte Portal #${creado.id}] ${r.data.asunto}`,
      texto: `Remitente: ${r.data.nombre} <${r.data.email}>\nIP: ${p.ip}\n\n${r.data.mensaje}`,
    })
  } catch (e) {
    logger.warn(
      { ticketId: creado.id, error: e instanceof Error ? e.message : 'error correo' },
      'No se pudo notificar por correo el nuevo ticket de soporte',
    )
  }

  return { ticketId: creado.id }
}

const EntradaTicketCliente = z.strictObject({
  loteId: opcional(id),
  categoria: z.enum(esquema.categoriaTicketSoporte.enumValues).default('otro'),
  asunto: TEXTO_LIMPIO(3, 160),
  mensaje: TEXTO_LIMPIO(10, 2000),
})

/**
 * Permite a un cliente autenticado abrir un ticket ligado opcionalmente a un lote
 * propio (en cualquier estatus) o a un lote disponible de un desarrollo activo (invariante A-07).
 */
export async function crearTicketCliente(ctx: Contexto, entrada: unknown): Promise<{ ticketId: number }> {
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('atender_soporte')
  const { clienteId, usuarioId } = ctx.actor
  const datos = EntradaTicketCliente.parse(entrada)

  await exigirDentroDeLimite({ db: ctx.db, clave: `ticket:cliente:${clienteId}`, ventanaSegundos: 60, maximo: 10, ahora: ctx.ahora })

  return enTransaccion(ctx, async (tx) => {
    const [cli] = await tx.select().from(clientes).where(eq(clientes.id, clienteId))
    if (!cli) throw new ErrorDeNegocio('cliente_no_encontrado', 'Expediente de cliente no encontrado.')

    if (datos.loteId) {
      const [ventaPropia] = await tx
        .select({ id: ventas.id })
        .from(ventas)
        .where(and(eq(ventas.clienteId, clienteId), eq(ventas.loteId, datos.loteId)))
      if (!ventaPropia) {
        const [loteCat] = await tx
          .select({
            id: lotes.id,
            estado: lotes.estado,
            bloqueadoHasta: lotes.bloqueadoHasta,
          })
          .from(lotes)
          .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
          .where(and(eq(lotes.id, datos.loteId), eq(desarrollos.estado, 'activo')))
        if (!loteCat || estadoEfectivoLote(loteCat, ctx.ahora) !== 'disponible') {
          throw new ErrorDePermiso('ver_lotes')
        }
      }
    }

    const nombre = [cli.nombre, cli.apellidoPaterno, cli.apellidoMaterno].filter(Boolean).join(' ')
    const [ticket] = await tx
      .insert(ticketsSoporte)
      .values({
        clienteId,
        loteId: datos.loteId ?? null,
        nombre,
        email: cli.email ?? `${clienteId}@portal.local`,
        asunto: datos.asunto,
        categoria: datos.categoria,
        estado: 'abierto',
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
      .returning()

    await tx.insert(mensajesSoporte).values({
      ticketId: ticket!.id,
      autorTipo: 'cliente',
      autorUsuarioId: usuarioId,
      autorNombre: nombre,
      cuerpo: datos.mensaje,
      createdAt: ctx.ahora,
    })

    return { ticketId: ticket!.id }
  })
}

async function hidratarTickets(
  db: Db,
  tickets: (typeof ticketsSoporte.$inferSelect)[],
): Promise<TicketSoporteConMensajes[]> {
  if (tickets.length === 0) return []
  const ticketIds = tickets.map((t) => t.id)
  const loteIds = [...new Set(tickets.map((t) => t.loteId).filter((x): x is number => x !== null))]
  const asignadoIds = [...new Set(tickets.map((t) => t.asignadoA).filter((x): x is string => x !== null))]

  const [msgs, infoLotes, staffNombres] = await Promise.all([
    db.select().from(mensajesSoporte).where(inArray(mensajesSoporte.ticketId, ticketIds)).orderBy(asc(mensajesSoporte.createdAt), asc(mensajesSoporte.id)),
    loteIds.length > 0
      ? db
          .select({ id: lotes.id, clave: lotes.clave, desarrolloNombre: desarrollos.nombre })
          .from(lotes)
          .innerJoin(desarrollos, eq(desarrollos.id, lotes.desarrolloId))
          .where(inArray(lotes.id, loteIds))
      : Promise.resolve([]),
    asignadoIds.length > 0
      ? db.select({ id: usuarios.id, name: usuarios.name }).from(usuarios).where(inArray(usuarios.id, asignadoIds))
      : Promise.resolve([]),
  ])

  const msgsPorTicket = new Map<number, MensajeTicket[]>()
  for (const m of msgs) {
    const arr = msgsPorTicket.get(m.ticketId) ?? []
    arr.push({ id: m.id, autorTipo: m.autorTipo, autorNombre: m.autorNombre, cuerpo: m.cuerpo, createdAt: m.createdAt })
    msgsPorTicket.set(m.ticketId, arr)
  }

  const lotePorId = new Map(infoLotes.map((l) => [l.id, l]))
  const staffPorId = new Map(staffNombres.map((u) => [u.id, u.name]))

  return tickets.map((t) => {
    const l = t.loteId ? lotePorId.get(t.loteId) : undefined
    return {
      id: t.id,
      clienteId: t.clienteId,
      loteId: t.loteId,
      loteClave: l?.clave ?? null,
      desarrolloNombre: l?.desarrolloNombre ?? null,
      asignadoNombre: t.asignadoA ? (staffPorId.get(t.asignadoA) ?? null) : null,
      nombre: t.nombre,
      email: t.email,
      asunto: t.asunto,
      categoria: t.categoria,
      estado: t.estado,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      mensajes: msgsPorTicket.get(t.id) ?? [],
    }
  })
}

export async function listarMisTicketsSoporte(ctx: Contexto): Promise<TicketSoporteConMensajes[]> {
  if (ctx.actor.tipo !== 'cliente') throw new ErrorDePermiso('atender_soporte')
  const tickets = await ctx.db
    .select()
    .from(ticketsSoporte)
    .where(eq(ticketsSoporte.clienteId, ctx.actor.clienteId))
    .orderBy(desc(ticketsSoporte.updatedAt), desc(ticketsSoporte.id))
    .limit(50)
  return hidratarTickets(ctx.db, tickets)
}

export async function listarTicketsSoporte(ctx: Contexto, filtro?: unknown): Promise<TicketSoporteConMensajes[]> {
  autorizar(ctx.actor, 'atender_soporte')
  const f = z
    .strictObject({
      estado: opcional(z.enum(esquema.estadoTicketSoporte.enumValues)),
      soloVisitantes: z.boolean().optional(),
    })
    .parse(filtro ?? {})
  const condiciones = [
    ...(f.estado ? [eq(ticketsSoporte.estado, f.estado)] : []),
    ...(f.soloVisitantes ? [isNull(ticketsSoporte.clienteId)] : []),
  ]
  const tickets = await ctx.db
    .select()
    .from(ticketsSoporte)
    .where(condiciones.length > 0 ? and(...condiciones) : undefined)
    .orderBy(desc(ticketsSoporte.updatedAt), desc(ticketsSoporte.id))
    .limit(100)
  return hidratarTickets(ctx.db, tickets)
}

/** Agrega un mensaje al hilo de soporte (cliente propietario o staff) y notifica por correo si responde staff. */
export async function responderTicketSoporte(ctx: Contexto, entrada: unknown, correo?: ServicioCorreo): Promise<void> {
  const datos = z.strictObject({ ticketId: id, mensaje: TEXTO_LIMPIO(2, 2000) }).parse(entrada)
  if (ctx.actor.tipo === 'cliente') {
    await exigirDentroDeLimite({ db: ctx.db, clave: `ticket_resp:cliente:${ctx.actor.clienteId}`, ventanaSegundos: 60, maximo: 20, ahora: ctx.ahora })
  }

  const notificacion = await enTransaccion(ctx, async (tx) => {
    const [ticket] = await tx.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, datos.ticketId)).for('update')
    if (!ticket) throw new ErrorDeNegocio('ticket_no_encontrado', 'El ticket de soporte no existe.')

    let autorTipo: (typeof mensajesSoporte.$inferSelect)['autorTipo'] = 'staff'
    let autorUsuarioId: string | null
    let autorNombre = 'Equipo Ruiz Inmobiliaria'

    if (ctx.actor.tipo === 'cliente') {
      if (ticket.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('atender_soporte')
      if (ticket.estado === 'cerrado') throw new ErrorDeNegocio('ticket_cerrado', 'Este ticket ya fue cerrado. Abre un nuevo ticket si necesitas seguimiento adicional.')
      autorTipo = 'cliente'
      autorUsuarioId = ctx.actor.usuarioId
      autorNombre = ticket.nombre
    } else {
      autorizar(ctx.actor, 'atender_soporte')
      autorUsuarioId = ctx.actor.tipo === 'staff' ? ctx.actor.usuarioId : null
      if (autorUsuarioId) {
        const [u] = await tx.select({ name: usuarios.name }).from(usuarios).where(eq(usuarios.id, autorUsuarioId))
        if (u?.name) autorNombre = u.name
      }
    }

    await tx.insert(mensajesSoporte).values({
      ticketId: ticket.id,
      autorTipo,
      autorUsuarioId,
      autorNombre,
      cuerpo: datos.mensaje,
      createdAt: ctx.ahora,
    })

    const nuevoEstado = autorTipo === 'staff' && ticket.estado === 'abierto' ? 'en_revision' : ticket.estado
    await tx.update(ticketsSoporte).set({ estado: nuevoEstado, updatedAt: ctx.ahora }).where(eq(ticketsSoporte.id, ticket.id))

    if (autorTipo === 'staff' && ticket.email) {
      return { email: ticket.email, nombre: ticket.nombre, asunto: ticket.asunto, ticketId: ticket.id, autorNombre }
    }
    return null
  })

  if (correo && notificacion) {
    try {
      await correo.enviar({
        para: notificacion.email,
        asunto: `[Soporte Ruiz #${notificacion.ticketId}] ${notificacion.asunto}`,
        texto: [
          `Hola ${notificacion.nombre},`,
          '',
          `${notificacion.autorNombre} respondió a tu ticket de soporte #${notificacion.ticketId}:`,
          '',
          datos.mensaje,
          '',
          'Puedes dar seguimiento en el Portal de Clientes en la sección de Soporte.',
        ].join('\n'),
      })
    } catch (e) {
      logger.warn(
        { ticketId: notificacion.ticketId, error: e instanceof Error ? e.message : 'error al enviar correo' },
        'No se pudo enviar notificación de respuesta de ticket por correo',
      )
    }
  }
}

export async function actualizarEstadoTicketSoporte(ctx: Contexto, entrada: unknown): Promise<void> {
  const datos = z.strictObject({ ticketId: id, estado: z.enum(esquema.estadoTicketSoporte.enumValues) }).parse(entrada)
  autorizar(ctx.actor, 'atender_soporte')

  await enTransaccion(ctx, async (tx) => {
    const [ticket] = await tx.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, datos.ticketId)).for('update')
    if (!ticket) throw new ErrorDeNegocio('ticket_no_encontrado', 'El ticket de soporte no existe.')
    await tx
      .update(ticketsSoporte)
      .set({ estado: datos.estado, asignadoA: ctx.actor.tipo === 'staff' ? ctx.actor.usuarioId : ticket.asignadoA, updatedAt: ctx.ahora })
      .where(eq(ticketsSoporte.id, ticket.id))
  })
}

/** Vincula un ticket anónimo o prospecto con un expediente de cliente ya creado actualizando su etapa CRM. */
export async function vincularTicketACliente(ctx: Contexto, entrada: unknown): Promise<void> {
  const datos = z.strictObject({ ticketId: id, clienteId: id }).parse(entrada)
  autorizar(ctx.actor, 'atender_soporte')

  await enTransaccion(ctx, async (tx) => {
    const [ticket] = await tx.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, datos.ticketId)).for('update')
    if (!ticket) throw new ErrorDeNegocio('ticket_no_encontrado', 'El ticket de soporte no existe.')
    const [cli] = await tx.select({ id: clientes.id }).from(clientes).where(eq(clientes.id, datos.clienteId))
    if (!cli) throw new ErrorDeNegocio('cliente_no_encontrado', 'El cliente no existe.')
    if (!ticket.clienteId) {
      const asignadoA = ctx.actor.tipo === 'staff' ? ctx.actor.usuarioId : ticket.asignadoA
      await tx
        .update(ticketsSoporte)
        .set({
          clienteId: datos.clienteId,
          asignadoA,
          updatedAt: ctx.ahora,
        })
        .where(eq(ticketsSoporte.id, ticket.id))
      await tx
        .update(prospectos)
        .set({
          etapa: 'ganado',
          clienteConvertidoId: datos.clienteId,
          ...(asignadoA ? { asignadoA } : {}),
          updatedAt: ctx.ahora,
        })
        .where(eq(prospectos.ticketOrigenId, ticket.id))
    }
  })
}
