'use server'

/**
 * @module portal/acciones/portal
 * Server Actions del portal de clientes: activación de invitación, consentimiento LFPDPPP,
 * apartados y pagos en línea Quentli, solicitudes ARCO, soporte y perfil de contacto.
 */

import {
  actualizarMiContactoPortal,
  actualizarPreferenciaComercialPortal,
  apartarLoteEnLinea,
  aceptarInvitacionPortal,
  crearSolicitudArco,
  crearTicketCliente,
  enviarMensajeSoporte,
  exigirQuentli,
  extraerIpDeHeaders,
  infra,
  iniciarPagoCuotaEnLinea,
  iniciarPagoMultiplesCuotasEnLinea,
  obtenerAvisoPrivacidadVigente,
  registrarConsentimientoActualizacion,
  responderTicketSoporte,
  verificarCobroCliente,
} from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { RespuestaPagoOnline } from '@/componentes/boton-pago-online'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { actorCliente, auth, contextoDe, requerirCliente } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

export interface EstadoInvitacion extends EstadoForm {
  email?: string
}

export async function aceptarInvitacionAccion(form: FormData): Promise<EstadoInvitacion> {
  const password = String(form.get('password') ?? '')
  const confirmar = String(form.get('confirmar') ?? '')
  if (password !== confirmar) return { ok: false, mensaje: 'Las contraseñas no coinciden.' }

  const h = await headers()
  const ip = extraerIpDeHeaders(h)
  const userAgent = h.get('user-agent') ?? undefined
  const tel4 = String(form.get('telefonoUltimos4') ?? '').trim()
  const { db, cifrado, env } = infra()
  const avisoVersionVigente = (await obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION)).version
  const avisoVersion = String(form.get('avisoVersion') ?? '')
  const avisoHash = String(form.get('avisoHash') ?? '').trim() || undefined
  const ctxSistema = { db, cifrado, actor: { tipo: 'sistema', proceso: 'migracion' } as const, ahora: new Date(), ip }

  const r = await ejecutar(() =>
    aceptarInvitacionPortal(
      ctxSistema,
      auth(),
      {
        token: String(form.get('token') ?? ''),
        password,
        ...(tel4 ? { telefonoUltimos4: tel4 } : {}),
        aceptaAviso: form.get('aceptaAviso') === 'si',
        aceptaFinalidadesSecundarias: form.get('aceptaFinalidadesSecundarias') === 'si',
        avisoVersion,
        ...(avisoHash ? { avisoHash } : {}),
        userAgent,
      },
      avisoVersionVigente,
      { exigirTelefonoSiExiste: true },
    ),
  )
  if (!r.ok) return r
  return { ok: true, email: r.datos.email, mensaje: 'Tu cuenta quedó activada.' }
}

export async function registrarConsentimientoAccion(form: FormData): Promise<EstadoForm> {
  const s = await actorCliente()
  if (s.estado === 'sin_sesion' || s.estado === 'sin_cliente') redirect('/login')
  const h = await headers()
  const userAgent = h.get('user-agent') ?? undefined
  const actor = s.estado === 'ok' ? s.actor : { tipo: 'cliente' as const, usuarioId: s.usuarioId, clienteId: s.clienteId }
  const ctx = await contextoDe(actor)

  const avisoVersionVigente = (await obtenerAvisoPrivacidadVigente(ctx.db, infra().env.AVISO_PRIVACIDAD_VERSION)).version
  const avisoVersion = String(form.get('avisoVersion') ?? '')
  const avisoHash = String(form.get('avisoHash') ?? '').trim() || undefined
  const r = await ejecutar(() =>
    registrarConsentimientoActualizacion(
      ctx,
      {
        aceptaAviso: form.get('aceptaAviso') === 'si',
        aceptaFinalidadesSecundarias: form.get('aceptaFinalidadesSecundarias') === 'si',
        avisoVersion,
        ...(avisoHash ? { avisoHash } : {}),
        userAgent,
      },
      avisoVersionVigente,
    ),
  )
  if (!r.ok) return r
  redirect('/mis-lotes')
}

export async function apartarLoteOnlineAccion(form: FormData): Promise<RespuestaPagoOnline> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const r = await ejecutar(() =>
    apartarLoteEnLinea(ctx, exigirQuentli(), { loteId: form.get('loteId') }, infra().env.PORTAL_URL),
  )
  if (!r.ok) return { ok: false, mensaje: r.mensaje }
  revalidatePath('/', 'layout')
  return { ok: true, urlPago: r.datos.urlPago }
}

export async function iniciarPagoCuotaAccion(form: FormData): Promise<RespuestaPagoOnline> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const { correo, env } = infra()
  const r = await ejecutar(() =>
    iniciarPagoCuotaEnLinea(ctx, exigirQuentli(), { cuotaId: form.get('cuotaId') }, env.PORTAL_URL, correo),
  )
  if (!r.ok) return { ok: false, mensaje: r.mensaje }
  revalidatePath('/', 'layout')
  return { ok: true, urlPago: r.datos.urlPago, yaPagado: r.datos.yaPagado }
}

export async function iniciarPagoMultiplesCuotasAccion(form: FormData): Promise<RespuestaPagoOnline> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const { correo, env } = infra()
  const r = await ejecutar(() =>
    iniciarPagoMultiplesCuotasEnLinea(
      ctx,
      exigirQuentli(),
      { ventaId: form.get('ventaId'), cantidadCuotas: form.get('cantidadCuotas') },
      env.PORTAL_URL,
      correo,
    ),
  )
  if (!r.ok) return { ok: false, mensaje: r.mensaje }
  revalidatePath('/', 'layout')
  return { ok: true, urlPago: r.datos.urlPago, yaPagado: r.datos.yaPagado }
}

export async function verificarCobroPortalAccion(form: FormData): Promise<EstadoForm> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const { correo } = infra()
  const r = await ejecutar(() => verificarCobroCliente(ctx, exigirQuentli(), { cobroId: form.get('cobroId') }, correo))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  if (r.datos.resultado === 'registrado') {
    return { ok: true, mensaje: `Pago confirmado y registrado (#${r.datos.pagoId ?? ''}). Tu estado de cuenta ya fue actualizado.` }
  }
  if (r.datos.resultado === 'ya_cerrado') {
    return { ok: true, mensaje: 'Este cobro ya había sido confirmado anteriormente.' }
  }
  if (r.datos.resultado === 'revisar_reembolso') {
    return { ok: true, mensaje: 'El pago se recibió sobre una operación cerrada; un asesor dará seguimiento al reembolso.' }
  }
  if (r.datos.resultado === 'en_revision') {
    return { ok: true, mensaje: 'El cobro está en revisión administrativa.' }
  }
  return { ok: false, mensaje: 'El cobro aún aparece pendiente en Quentli. Si acabas de pagar, intenta de nuevo en unos segundos.' }
}

export async function crearSolicitudArcoPortalAccion(form: FormData): Promise<EstadoForm> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const r = await ejecutar(() =>
    crearSolicitudArco(ctx, {
      tipo: String(form.get('tipo') ?? ''),
      descripcion: String(form.get('descripcion') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/privacidad')
  return { ok: true, mensaje: `Solicitud ARCO #${r.datos.id} recibida. Fecha límite de respuesta: ${r.datos.venceAt}.` }
}

export async function actualizarPreferenciaComercialAccion(form: FormData): Promise<EstadoForm> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const h = await headers()
  const acepta = form.get('aceptaFinalidadesSecundarias') === 'si'
  const aviso = await obtenerAvisoPrivacidadVigente(ctx.db, infra().env.AVISO_PRIVACIDAD_VERSION)
  const r = await ejecutar(() =>
    actualizarPreferenciaComercialPortal(
      ctx,
      { aceptaFinalidadesSecundarias: acepta, userAgent: h.get('user-agent') ?? undefined },
      aviso.version,
    ),
  )
  if (!r.ok) return r
  revalidatePath('/privacidad')
  return {
    ok: true,
    mensaje: r.datos.aceptaFinalidadesSecundarias
      ? 'Preferencia actualizada: aceptas comunicaciones promocionales opcionales.'
      : 'Oposición registrada: no recibirás comunicaciones promocionales sobre nuevos desarrollos.',
  }
}

export async function enviarSoporteAccion(form: FormData): Promise<EstadoForm> {
  const h = await headers()
  const ip = extraerIpDeHeaders(h) ?? 'anon'
  const { db, correo, env } = infra()
  const telefono = String(form.get('telefono') ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim()
  const mensajeCrudo = String(form.get('mensaje') ?? '')
  const mensaje = telefono && !/Tel[eé]fono\s*:/i.test(mensajeCrudo) ? `Teléfono: ${telefono}\n${mensajeCrudo}` : mensajeCrudo
  const sitioWeb = String(form.get('sitioWeb') ?? '')
  const iniciadoRaw = String(form.get('formularioIniciadoMs') ?? '').trim()
  const formularioIniciadoMs = /^\d+$/.test(iniciadoRaw) ? Number(iniciadoRaw) : undefined

  const r = await ejecutar(() =>
    enviarMensajeSoporte({
      db,
      correo,
      para: env.EMAIL_SOPORTE ?? env.EMAIL_FROM,
      ip,
      ahora: new Date(),
      entrada: {
        nombre: String(form.get('nombre') ?? ''),
        email: String(form.get('email') ?? ''),
        asunto: String(form.get('asunto') ?? ''),
        mensaje,
        loteId: String(form.get('loteId') ?? '').trim() || null,
        aceptaAviso: form.get('aceptaAviso') === 'si',
        sitioWeb,
        ...(formularioIniciadoMs !== undefined ? { formularioIniciadoMs } : {}),
      },
      exigirAviso: true,
    }),
  )
  if (!r.ok) return r
  return { ok: true, mensaje: 'Recibimos tu mensaje. Nuestro equipo te contactará pronto.' }
}

export async function crearTicketPortalAccion(form: FormData): Promise<EstadoForm> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const loteId = String(form.get('loteId') ?? '').trim()
  const r = await ejecutar(() =>
    crearTicketCliente(ctx, {
      loteId: loteId || null,
      categoria: String(form.get('categoria') ?? 'otro'),
      asunto: String(form.get('asunto') ?? ''),
      mensaje: String(form.get('mensaje') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/soporte')
  return { ok: true, mensaje: `Ticket #${r.datos.ticketId} registrado para seguimiento.` }
}

export async function responderTicketPortalAccion(form: FormData): Promise<EstadoForm> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const r = await ejecutar(() =>
    responderTicketSoporte(ctx, {
      ticketId: form.get('ticketId'),
      mensaje: String(form.get('mensaje') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/soporte')
  return { ok: true, mensaje: 'Respuesta agregada al ticket.' }
}

export async function actualizarMiContactoPortalAccion(form: FormData): Promise<EstadoForm> {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const r = await ejecutar(() =>
    actualizarMiContactoPortal(ctx, {
      telefono: form.get('telefono'),
      telefonoAlt: form.get('telefonoAlt'),
      estadoCivil: form.get('estadoCivil'),
      domicilio: {
        calle: form.get('calle'),
        numeroExterior: form.get('numeroExterior'),
        numeroInterior: form.get('numeroInterior'),
        colonia: form.get('colonia'),
        municipio: form.get('municipio'),
        estado: form.get('estado'),
        codigoPostal: form.get('codigoPostal'),
      },
      domicilioCobro: {
        calle: form.get('cobro_calle'),
        numeroExterior: form.get('cobro_numeroExterior'),
        numeroInterior: form.get('cobro_numeroInterior'),
        colonia: form.get('cobro_colonia'),
        municipio: form.get('cobro_municipio'),
        estado: form.get('cobro_estado'),
        codigoPostal: form.get('cobro_codigoPostal'),
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/mi-perfil')
  return { ok: true, mensaje: 'Tus datos de contacto y domicilios quedaron actualizados.' }
}
