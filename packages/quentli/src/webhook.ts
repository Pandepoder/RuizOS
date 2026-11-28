/**
 * @module @ruiz/quentli/webhook
 * Verificación HMAC-SHA256 en tiempo constante sobre payload crudo, firma canónica con timestamp
 * (`${timestamp}.${cuerpo}`) y validación de ventana anti-replay de 5 minutos (C-02, PQ-01).
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { RE_ID_QUENTLI } from './esquemas'

const MAX_ANTIGUEDAD_MS = 5 * 60 * 1000
export const MAX_BYTES_WEBHOOK = 256 * 1024

/** Calcula el HMAC-SHA256 hexadecimal directo del cuerpo crudo (modo legado/mock). */
export function firmarWebhookQuentli(cuerpoCrudo: string | Buffer, secreto: string): string {
  return createHmac('sha256', secreto).update(cuerpoCrudo).digest('hex')
}

/** Firma canónica vinculando timestamp y cuerpo crudo para mitigar ataques de repetición (`replay`). */
export function firmarWebhookQuentliConTimestamp(cuerpoCrudo: string | Buffer, timestamp: string, secreto: string): string {
  const cuerpoTexto = typeof cuerpoCrudo === 'string' ? cuerpoCrudo : cuerpoCrudo.toString('utf8')
  return createHmac('sha256', secreto).update(`${timestamp.trim()}.${cuerpoTexto}`).digest('hex')
}

export interface ResultadoVerificacionFirma {
  valida: boolean
  motivo?: 'sin_secreto' | 'sin_firma' | 'formato_invalido' | 'timestamp_invalido' | 'firma_incorrecta'
}

/**
 * Verifica la firma HMAC-SHA256 sobre los bytes CRUDOS antes de parsear JSON (C-02, PQ-01).
 * Si viene encabezado de timestamp (`x-quentli-timestamp`) o `exigirTimestamp` está activo,
 * rechaza eventos ausentes o con más de 5 minutos.
 */
export function verificarFirmaWebhookQuentli(p: {
  cuerpoCrudo: string | Buffer
  firmaHeader: string | null | undefined
  timestampHeader?: string | null
  secreto: string | undefined
  ahora?: Date
  exigirTimestamp?: boolean
}): ResultadoVerificacionFirma {
  if (!p.secreto || p.secreto.trim() === '') return { valida: false, motivo: 'sin_secreto' }
  if (!p.firmaHeader) return { valida: false, motivo: 'sin_firma' }
  if (Buffer.byteLength(p.cuerpoCrudo) > MAX_BYTES_WEBHOOK) return { valida: false, motivo: 'formato_invalido' }

  if (p.exigirTimestamp && !p.timestampHeader) {
    return { valida: false, motivo: 'timestamp_invalido' }
  }

  if (p.timestampHeader) {
    const crudoTs = p.timestampHeader.trim()
    const ms = /^\d+$/.test(crudoTs) ? Number(crudoTs) * (crudoTs.length <= 10 ? 1000 : 1) : Date.parse(crudoTs)
    const ref = (p.ahora ?? new Date()).getTime()
    if (!Number.isFinite(ms) || Math.abs(ref - ms) > MAX_ANTIGUEDAD_MS) {
      return { valida: false, motivo: 'timestamp_invalido' }
    }
  }

  const limpia = p.firmaHeader.trim().replace(/^sha256=/i, '')
  if (!/^[0-9a-fA-F]{64}$/.test(limpia)) return { valida: false, motivo: 'formato_invalido' }

  const recibida = Buffer.from(limpia, 'hex')

  if (p.timestampHeader) {
    const cuerpoTexto = typeof p.cuerpoCrudo === 'string' ? p.cuerpoCrudo : p.cuerpoCrudo.toString('utf8')
    const esperadaCanonica = createHmac('sha256', p.secreto).update(`${p.timestampHeader.trim()}.${cuerpoTexto}`).digest()
    if (recibida.length === esperadaCanonica.length && timingSafeEqual(recibida, esperadaCanonica)) {
      return { valida: true }
    }
  }

  // Solo aceptar firma legada sin timestamp cuando `exigirTimestamp` no está activo.
  if (!p.exigirTimestamp) {
    const esperadaCuerpo = createHmac('sha256', p.secreto).update(p.cuerpoCrudo).digest()
    if (recibida.length === esperadaCuerpo.length && timingSafeEqual(recibida, esperadaCuerpo)) {
      return { valida: true }
    }
  }

  return { valida: false, motivo: 'firma_incorrecta' }
}

const EsquemaEventoCrudo = z.object({
  id: z.string().min(1).max(160).optional(),
  eventId: z.string().min(1).max(160).optional(),
  eventType: z.string().min(1).max(120),
  data: z
    .object({
      invoiceId: z.string().optional(),
      sessionId: z.string().optional(),
      invoice: z.object({ id: z.string().optional() }).optional(),
      session: z.object({ id: z.string().optional() }).optional(),
    })
    .passthrough()
    .optional(),
})

export interface EventoWebhookQuentli {
  eventoId: string
  eventType: string
  objetoTipo: 'invoice' | 'session' | null
  objetoId: string | null
  crudo: Record<string, unknown>
}

/** Valida la estructura JSON del webhook Quentli y extrae `eventoId` e ID seguro (`inv_*` o `ps_*`). */
export function parsearEventoWebhookQuentli(cuerpoCrudo: string): EventoWebhookQuentli {
  let json: unknown
  try {
    json = JSON.parse(cuerpoCrudo)
  } catch {
    throw new Error('Cuerpo JSON inválido en webhook de Quentli')
  }
  const parsed = EsquemaEventoCrudo.parse(json)
  const eventoId = parsed.id ?? parsed.eventId ?? ''
  if (!eventoId) throw new Error('Evento de Quentli sin identificador único')

  const candidatoInvoice = parsed.data?.invoiceId ?? parsed.data?.invoice?.id
  const candidatoSession = parsed.data?.sessionId ?? parsed.data?.session?.id
  let objetoTipo: 'invoice' | 'session' | null = null
  let objetoId: string | null = null

  if (candidatoInvoice && RE_ID_QUENTLI.test(candidatoInvoice) && candidatoInvoice.startsWith('inv_')) {
    objetoTipo = 'invoice'
    objetoId = candidatoInvoice
  } else if (candidatoSession && RE_ID_QUENTLI.test(candidatoSession) && candidatoSession.startsWith('ps_')) {
    objetoTipo = 'session'
    objetoId = candidatoSession
  }

  return {
    eventoId,
    eventType: parsed.eventType,
    objetoTipo,
    objetoId,
    crudo: json as Record<string, unknown>,
  }
}
