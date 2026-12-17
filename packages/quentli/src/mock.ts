/**
 * @module @ruiz/quentli/mock
 * Servidor HTTP simulado de la pasarela Quentli para desarrollo local y pruebas E2E,
 * emulando sesiones de pago (`ps_*`), facturas (`inv_*`), clientes y firma de webhooks.
 */

import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { firmarWebhookQuentli, firmarWebhookQuentliConTimestamp } from './webhook'

interface ItemMock {
  amount?: number
  concept?: { amount?: number }
  quantity?: number
}

export interface SesionMock {
  id: string
  status: string
  isPaid: boolean
  totalAmount: number
  amountPaid: number
  paymentType: string
  metadata: { key: string; value: string }[]
  successUrl?: string
}

export interface FacturaMock {
  id: string
  customerId: string
  isPaid: boolean
  amountPaid: number
  totalAmount: number
  paymentType: string
  metadata: { key: string; value: string }[]
  canceledAt: string | null
}

function sumarItems(items: ItemMock[] | undefined): number {
  return (items ?? []).reduce((s, i) => s + (i.amount ?? i.concept?.amount ?? 0) * (i.quantity ?? 1), 0)
}

export interface ServidorMockQuentli {
  url: string
  puerto: number
  sesiones: Map<string, SesionMock>
  facturas: Map<string, FacturaMock>
  log: string[]
  simularErrorEnSiguiente: (codigo: number, mensaje?: string) => void
  pagarObjeto: (id: string, opts?: { amountPaid?: number; paymentType?: string; cobroIdOverride?: string }) => void
  generarWebhookFirmado: (opts: { eventoId: string; eventType: string; objetoId: string; secreto: string; timestamp?: string }) => { cuerpo: string; firma: string }
  cerrar: () => Promise<void>
}

export async function iniciarMockQuentli(puerto = 0): Promise<ServidorMockQuentli> {
  const sesiones = new Map<string, SesionMock>()
  const facturas = new Map<string, FacturaMock>()
  const log: string[] = []
  let consecutivo = 0
  let errorSimulado: { codigo: number; mensaje: string } | null = null

  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => {
      body += c
    })
    req.on('end', () => {
      const send = (code: number, obj: unknown) => {
        res.writeHead(code, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(obj))
      }
      const urlCompleta = req.url ?? '/'
      const urlObj = new URL(urlCompleta, 'http://127.0.0.1')
      const ruta = urlObj.pathname
      const paginar = <T>(items: T[]) => {
        const limitRaw = urlObj.searchParams.get('limit')
        const cursorRaw = urlObj.searchParams.get('cursor')
        if (!limitRaw && !cursorRaw) return items
        const limit = Math.max(1, Math.min(200, Number.parseInt(limitRaw ?? '50', 10) || 50))
        const inicio = Math.max(0, Number.parseInt(cursorRaw ?? '0', 10) || 0)
        const slice = items.slice(inicio, inicio + limit)
        const siguiente = inicio + slice.length
        const hasMore = siguiente < items.length
        return { data: slice, nextCursor: hasMore ? String(siguiente) : null, hasMore }
      }
      log.push(`${req.method} ${urlCompleta}`)

      if (errorSimulado && !ruta.startsWith('/__')) {
        const err = errorSimulado
        errorSimulado = null
        return send(err.codigo, { error: err.mensaje })
      }

      const leerJson = (): Record<string, unknown> | null => {
        try {
          return JSON.parse(body || '{}') as Record<string, unknown>
        } catch {
          send(400, { error: 'json invalido' })
          return null
        }
      }
      const input = () => ((leerJson() ?? {}) as { input?: Record<string, unknown> }).input ?? {}

      if (req.method === 'POST' && ruta === '/v1/payment-sessions') {
        const i = input()
        const id = `ps_mock_${++consecutivo}`
        const total = sumarItems(i.items as ItemMock[] | undefined)
        sesiones.set(id, {
          id,
          status: 'PENDING',
          isPaid: false,
          totalAmount: total,
          amountPaid: 0,
          paymentType: 'CARD',
          metadata: (i.metadata as { key: string; value: string }[]) ?? [],
          successUrl: typeof i.successUrl === 'string' ? i.successUrl : undefined,
        })
        return send(200, { id, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/checkout/${id}` })
      }

      if (req.method === 'GET' && ruta === '/v1/payment-sessions') {
        return send(200, paginar([...sesiones.values()]))
      }

      let m: RegExpMatchArray | null
      if (req.method === 'GET' && (m = ruta.match(/^\/v1\/payment-sessions\/([^/?]+)$/))) {
        const s = sesiones.get(decodeURIComponent(m[1]!))
        return s ? send(200, s) : send(404, { error: 'session not found' })
      }

      if (req.method === 'GET' && ruta.startsWith('/v1/customers')) return send(200, [])
      if (req.method === 'POST' && ruta === '/v1/customers') return send(200, { customer: { id: `cus_mock_${++consecutivo}` } })

      if (req.method === 'GET' && ruta === '/v1/invoices') {
        return send(200, paginar([...facturas.values()]))
      }

      if (req.method === 'POST' && ruta === '/v1/invoices') {
        const i = input()
        const id = `inv_mock_${++consecutivo}`
        facturas.set(id, {
          id,
          customerId: String(i.customerId ?? ''),
          isPaid: false,
          amountPaid: 0,
          totalAmount: sumarItems(i.items as ItemMock[] | undefined),
          paymentType: 'CARD',
          metadata: (i.metadata as { key: string; value: string }[]) ?? [],
          canceledAt: null,
        })
        return send(200, { invoice: { id } })
      }

      if (req.method === 'GET' && (m = ruta.match(/^\/v1\/invoices\/([^/?]+)\/payment-link$/))) {
        const inv = facturas.get(decodeURIComponent(m[1]!))
        return inv ? send(200, { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/checkout/${inv.id}` }) : send(404, { error: 'invoice not found' })
      }

      if (req.method === 'POST' && (m = ruta.match(/^\/v1\/invoices\/([^/?]+)\/cancel$/))) {
        const inv = facturas.get(decodeURIComponent(m[1]!))
        if (!inv) return send(404, { error: 'invoice not found' })
        inv.canceledAt = new Date().toISOString()
        return send(200, { invoice: inv })
      }

      if ((m = ruta.match(/^\/v1\/invoices\/([^/?]+)$/))) {
        const inv = facturas.get(decodeURIComponent(m[1]!))
        if (!inv) return send(404, { error: 'invoice not found' })
        if (req.method === 'PATCH') {
          if (inv.canceledAt !== null) return send(409, { error: 'invoice already canceled' })
          const data = (input().data as { items?: ItemMock[] } | undefined) ?? {}
          if (data.items && !inv.isPaid) inv.totalAmount = sumarItems(data.items)
          return send(200, { invoice: inv })
        }
        return send(200, { invoice: inv })
      }

      if (req.method === 'POST' && (m = ruta.match(/^\/__pay\/([^/?]+)$/))) {
        const id = decodeURIComponent(m[1]!)
        const opts = body ? (leerJson() as { amountPaid?: number; paymentType?: string; cobroIdOverride?: string } | null) : {}
        if (!opts) return
        const inv = facturas.get(id)
        if (inv) {
          inv.isPaid = true
          inv.amountPaid = opts.amountPaid ?? inv.totalAmount
          if (opts.paymentType) inv.paymentType = opts.paymentType
          if (opts.cobroIdOverride) inv.metadata = [{ key: 'cobro_id', value: opts.cobroIdOverride }]
          return send(200, { invoice: inv })
        }
        const ses = sesiones.get(id)
        if (ses) {
          ses.status = 'FINALIZED'
          ses.isPaid = true
          ses.amountPaid = opts.amountPaid ?? ses.totalAmount
          if (opts.paymentType) ses.paymentType = opts.paymentType
          if (opts.cobroIdOverride) ses.metadata = [{ key: 'cobro_id', value: opts.cobroIdOverride }]
          return send(200, { session: ses })
        }
        return send(404, { error: 'object not found' })
      }

      if (req.method === 'GET' && (m = ruta.match(/^\/checkout\/([^/?]+)$/))) {
        const id = decodeURIComponent(m[1]!)
        const obj = facturas.get(id) ?? sesiones.get(id)
        if (!obj) return send(404, { error: 'checkout not found' })
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<!doctype html><html lang="es"><body style="font-family:sans-serif;max-width:480px;margin:40px auto">
<h1>Checkout Quentli (Simulador Local)</h1>
<p>Objeto: <code>${id}</code></p>
<p>Monto: $${(obj.totalAmount / 100).toFixed(2)} MXN</p>
<form method="POST" action="/checkout/${encodeURIComponent(id)}">
<button type="submit" style="padding:10px 18px;font-size:16px">Confirmar pago simulado</button>
</form></body></html>`)
        return
      }

      if (req.method === 'POST' && (m = ruta.match(/^\/checkout\/([^/?]+)$/))) {
        const id = decodeURIComponent(m[1]!)
        const inv = facturas.get(id)
        const ses = sesiones.get(id)
        const obj = inv ?? ses
        if (!obj) return send(404, { error: 'checkout not found' })
        obj.isPaid = true
        obj.amountPaid = obj.totalAmount
        if (ses) ses.status = 'FINALIZED'
        const cobroId = obj.metadata.find((x) => x.key === 'cobro_id')?.value ?? ''
        const basePortal = (process.env.PORTAL_URL ?? 'http://localhost:3001').replace(/\/+$/, '')
        const destino = ses?.successUrl ?? `${basePortal}/mis-pagos${cobroId ? `?cobro=${encodeURIComponent(cobroId)}` : ''}`
        res.writeHead(303, { Location: destino })
        res.end()
        return
      }

      if (req.method === 'GET' && ruta === '/__log') return send(200, log)
      return send(404, { error: 'mock: not implemented', url: ruta })
    })
  })

  await new Promise<void>((resolve) => server.listen(puerto, '127.0.0.1', () => resolve()))
  const realPort = (server.address() as AddressInfo).port

  return {
    url: `http://127.0.0.1:${realPort}`,
    puerto: realPort,
    sesiones,
    facturas,
    log,
    simularErrorEnSiguiente(codigo, mensaje = 'Error interno simulado en Quentli (secret_debug_info)') {
      errorSimulado = { codigo, mensaje }
    },
    pagarObjeto(id, opts = {}) {
      const inv = facturas.get(id)
      if (inv) {
        inv.isPaid = true
        inv.amountPaid = opts.amountPaid ?? inv.totalAmount
        if (opts.paymentType) inv.paymentType = opts.paymentType
        if (opts.cobroIdOverride) inv.metadata = [{ key: 'cobro_id', value: opts.cobroIdOverride }]
        return
      }
      const ses = sesiones.get(id)
      if (ses) {
        ses.status = 'FINALIZED'
        ses.isPaid = true
        ses.amountPaid = opts.amountPaid ?? ses.totalAmount
        if (opts.paymentType) ses.paymentType = opts.paymentType
        if (opts.cobroIdOverride) ses.metadata = [{ key: 'cobro_id', value: opts.cobroIdOverride }]
      }
    },
    generarWebhookFirmado({ eventoId, eventType, objetoId, secreto, timestamp }) {
      const payload =
        objetoId.startsWith('inv_')
          ? { id: eventoId, eventType, data: { invoiceId: objetoId } }
          : { id: eventoId, eventType, data: { sessionId: objetoId } }
      const cuerpo = JSON.stringify(payload)
      const firma = timestamp ? firmarWebhookQuentliConTimestamp(cuerpo, timestamp, secreto) : firmarWebhookQuentli(cuerpo, secreto)
      return { cuerpo, firma }
    },
    cerrar: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  }
}
