/**
 * @module portal/api/pasarela/quentli/webhook
 * Endpoint `POST /api/pasarela/quentli/webhook`: receptor oficial de webhooks Quentli (`PQ-01..PQ-04`),
 * aplica límite por IP, tope de bytes, verificación HMAC/timestamp sobre payload crudo e idempotencia.
 */

import { MAX_BYTES_WEBHOOK, exigirDentroDeLimite, exigirQuentli, extraerIpDeHeaders, infra, procesarWebhookQuentli } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function POST(peticion: Request) {
  const contentLength = Number(peticion.headers.get('content-length') ?? '0')
  if (Number.isFinite(contentLength) && contentLength > MAX_BYTES_WEBHOOK) {
    return Response.json({ error: 'Carga demasiado grande' }, { status: 413 })
  }

  const { db, cifrado, correo, env } = infra()
  const ip = extraerIpDeHeaders(peticion.headers)
  const ahora = new Date()

  try {
    await exigirDentroDeLimite({ db, clave: `webhook:ip:${ip ?? 'webhook'}`, ventanaSegundos: 60, maximo: 300, ahora })
  } catch {
    return Response.json({ error: 'Demasiadas peticiones' }, { status: 429 })
  }

  // C-02 / PQ-01: leer bytes CRUDOS antes de verificar firma HMAC y nunca usar body parseado como fuente.
  const cuerpoCrudo = await peticion.text()
  if (Buffer.byteLength(cuerpoCrudo, 'utf8') > MAX_BYTES_WEBHOOK) {
    return Response.json({ error: 'Carga demasiado grande' }, { status: 413 })
  }
  const firmaHeader =
    peticion.headers.get('x-quentli-signature') ??
    peticion.headers.get('x-webhook-signature') ??
    peticion.headers.get('x-signature')
  const timestampHeader = peticion.headers.get('x-quentli-timestamp') ?? peticion.headers.get('x-webhook-timestamp')

  const ctx = { db, cifrado, actor: { tipo: 'sistema', proceso: 'webhook' } as const, ahora, ip }
  const exigirTimestamp =
    env.NODE_ENV === 'production' && !env.QUENTLI_API_URL?.includes('127.0.0.1') && !env.QUENTLI_API_URL?.includes('localhost')
  const r = await procesarWebhookQuentli(
    ctx,
    exigirQuentli(),
    {
      cuerpoCrudo,
      firmaHeader,
      timestampHeader,
      secretoWebhook: env.QUENTLI_WEBHOOK_SECRET,
      exigirTimestamp,
    },
    correo,
  )
  return Response.json(r.body, { status: r.status })
}
