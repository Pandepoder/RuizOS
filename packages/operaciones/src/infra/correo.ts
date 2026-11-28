/**
 * @module @ruiz/operaciones/infra/correo
 * Servicio de envío de correo transaccional (`crearServicioCorreo`, `crearCorreoEnMemoria`)
 * con soporte para Resend HTTP API, Nodemailer SMTP y salida segura a consola en desarrollo local.
 */

import 'server-only'
import type { Env } from '@ruiz/config/env'
import nodemailer from 'nodemailer'
import { logger } from './logger'

export interface MensajeCorreo {
  para: string
  asunto: string
  texto: string
}

export interface ServicioCorreo {
  enviar(mensaje: MensajeCorreo): Promise<{ proveedor: string; id?: string }>
}

export function crearServicioCorreo(
  env: Pick<
    Env,
    'NODE_ENV' | 'EMAIL_FROM' | 'ALLOW_CONSOLE_EMAIL' | 'RESEND_API_KEY' | 'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_USER' | 'SMTP_PASS' | 'SMTP_SECURE'
  >,
): ServicioCorreo {
  if (env.RESEND_API_KEY) {
    const apiKey = env.RESEND_API_KEY
    return {
      async enviar(m) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          signal: AbortSignal.timeout(15_000),
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: env.EMAIL_FROM, to: [m.para], subject: m.asunto, text: m.texto }),
        })
        if (!res.ok) {
          logger.error({ status: res.status, proveedor: 'resend' }, 'Error al enviar correo')
          throw new Error(`Resend respondió ${res.status}`)
        }
        const data = (await res.json().catch(() => ({}))) as { id?: string }
        logger.info({ proveedor: 'resend', correoId: data.id }, 'Correo enviado')
        return { proveedor: 'resend', id: data.id }
      },
    }
  }

  if (env.SMTP_HOST) {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure: env.SMTP_SECURE === 'true',
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      ...(env.SMTP_USER && env.SMTP_PASS ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    })
    return {
      async enviar(m) {
        const info = await transporter.sendMail({ from: env.EMAIL_FROM, to: m.para, subject: m.asunto, text: m.texto })
        logger.info({ proveedor: 'smtp', correoId: info.messageId }, 'Correo enviado')
        return { proveedor: 'smtp', id: info.messageId }
      },
    }
  }

  return {
    async enviar(m) {
      if (env.NODE_ENV === 'production' && env.ALLOW_CONSOLE_EMAIL !== 'true') {
        logger.error({ proveedor: 'consola' }, 'Sin proveedor de correo configurado en producción')
        throw new Error('No hay proveedor de correo configurado en producción (define RESEND_API_KEY o SMTP_HOST).')
      }
      if (env.NODE_ENV !== 'test') {
        // Solo desarrollo local o CI E2E controlado: ayuda a probar invitaciones/recuperación sin servidor SMTP.
        console.info(`[correo:local] Asunto="${m.asunto}"\n${m.texto}`)
      }
      return { proveedor: 'consola' }
    },
  }
}

export function crearCorreoEnMemoria(): ServicioCorreo & { enviados: MensajeCorreo[] } {
  const enviados: MensajeCorreo[] = []
  return {
    enviados,
    async enviar(m) {
      enviados.push(m)
      return { proveedor: 'memoria', id: `mem-${enviados.length}` }
    },
  }
}
