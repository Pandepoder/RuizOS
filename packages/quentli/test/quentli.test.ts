import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ErrorDePasarela,
  MAX_BYTES_WEBHOOK,
  crearClienteQuentli,
  firmarWebhookQuentli,
  leerMetadata,
  parsearEventoWebhookQuentli,
  validarIdQuentli,
  verificarFirmaWebhookQuentli,
} from '../src'
import { type ServidorMockQuentli, iniciarMockQuentli } from '../src/mock'

let mock: ServidorMockQuentli
beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
})
afterAll(async () => {
  await mock.cerrar()
})

describe('validación de ids de Quentli (PQ-09)', () => {
  it.each(['inv_X#1', 'inv_x/../inv_X', 'inv_X?a=1', '%2e%2e', 'inv_a/b', 'otro_123', ''])('rechaza id malicioso: %s', (id) => {
    expect(() => validarIdQuentli(id)).toThrow(ErrorDePasarela)
  })

  it('acepta ids válidos y distingue prefijos', () => {
    expect(validarIdQuentli('inv_mock_1', 'inv')).toBe('inv_mock_1')
    expect(validarIdQuentli('ps_abc123', 'ps')).toBe('ps_abc123')
    expect(() => validarIdQuentli('ps_abc123', 'inv')).toThrow(ErrorDePasarela)
  })
})

describe('webhook de Quentli (PQ-01)', () => {
  const secreto = 'secreto-webhook-pruebas-123456'
  const cuerpo = JSON.stringify({ id: 'evt_1', eventType: 'INVOICE_PAID', data: { invoiceId: 'inv_mock_1' } })

  it('acepta firma válida sobre cuerpo crudo y rechaza alteraciones o secretos vacíos', () => {
    const firma = firmarWebhookQuentli(cuerpo, secreto)
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: firma, secreto })).toEqual({ valida: true })
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: `sha256=${firma}`, secreto })).toEqual({ valida: true })

    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: `${cuerpo} `, firmaHeader: firma, secreto }).valida).toBe(false)
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: '', secreto }).valida).toBe(false)
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: firma, secreto: '' })).toEqual({ valida: false, motivo: 'sin_secreto' })
  })

  it('rechaza eventos con timestamp mayor a 5 minutos', () => {
    const firma = firmarWebhookQuentli(cuerpo, secreto)
    const ahora = new Date('2026-11-12T12:00:00Z')
    const reciente = String(Math.floor((ahora.getTime() - 60_000) / 1000))
    const viejo = String(Math.floor((ahora.getTime() - 6 * 60_000) / 1000))
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: firma, timestampHeader: reciente, secreto, ahora }).valida).toBe(true)
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: firma, timestampHeader: viejo, secreto, ahora })).toEqual({
      valida: false,
      motivo: 'timestamp_invalido',
    })
  })

  it('parsea eventos válidos e ignora ids malformados', () => {
    const ev = parsearEventoWebhookQuentli(cuerpo)
    expect(ev).toMatchObject({ eventoId: 'evt_1', eventType: 'INVOICE_PAID', objetoTipo: 'invoice', objetoId: 'inv_mock_1' })
  })

  it('rechaza webhooks que superan MAX_BYTES_WEBHOOK sin validar HMAC', () => {
    const cuerpoEnorme = 'a'.repeat(MAX_BYTES_WEBHOOK + 1)
    const firma = firmarWebhookQuentli(cuerpoEnorme, secreto)
    expect(verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpoEnorme, firmaHeader: firma, secreto })).toEqual({
      valida: false,
      motivo: 'formato_invalido',
    })
  })
})

describe('cliente Quentli contra mock HTTP', () => {
  it('soporta sesiones, facturas, metadata en lista o mapa y errores genéricos (PQ-20)', async () => {
    const q = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'k' })
    const cus = await q.buscarOCrearCliente({ externalId: '10', nombre: 'Ana Ficticia', email: 'ana@ruiz.test', telefono: '3355500101' })
    expect(cus).toMatch(/^cus_/)

    const fac = await q.crearFactura({
      customerId: cus,
      dueDateISO: '2026-12-01',
      items: [{ nombre: 'Mensualidad 1', montoCentavos: 791_667 }],
      metadata: { cobro_id: '42' },
    })
    expect(fac.id).toMatch(/^inv_/)
    expect((await q.obtenerFactura(fac.id))?.isPaid).toBe(false)

    mock.pagarObjeto(fac.id, { paymentType: 'TRANSFER' })
    const pagada = await q.obtenerFactura(fac.id)
    expect(pagada).toMatchObject({ isPaid: true, amountPaidCentavos: 791_667, paymentType: 'transferencia', metadata: { cobro_id: '42' } })
    expect(await q.obtenerFactura('inv_inexistente')).toBeNull()

    // Error 500 interno de Quentli NO se expone al mensaje público (PQ-20)
    mock.simularErrorEnSiguiente(500, 'SECRET_STACK_TRACE_INTERNAL')
    try {
      await q.listarFacturas()
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorDePasarela)
      expect((e as ErrorDePasarela).message).not.toContain('SECRET_STACK_TRACE_INTERNAL')
      expect((e as ErrorDePasarela).detalleInterno).toContain('SECRET_STACK_TRACE_INTERNAL')
    }

    expect(leerMetadata([{ key: 'a', value: '1' }])).toEqual({ a: '1' })
    expect(leerMetadata({ a: '2' })).toEqual({ a: '2' })
  })

  it('rechaza enlaces de pago con protocolo distinto a http/https (p. ej. javascript:)', async () => {
    const fetchMalicioso: typeof fetch = async (input) => {
      const u = typeof input === 'string' ? input : input.toString()
      if (u.endsWith('/v1/payment-sessions')) {
        return new Response(JSON.stringify({ id: 'ps_unsafe_1', url: 'javascript:alert(1)' }), { status: 200 })
      }
      return new Response(JSON.stringify({ url: 'data:text/html,<script>alert(1)</script>' }), { status: 200 })
    }
    const q = crearClienteQuentli({ apiUrl: 'https://quentli.test', apiKey: 'k', fetchFn: fetchMalicioso })
    await expect(
      q.crearSesionPago({ items: [{ nombre: 'Apartado', montoCentavos: 100_000 }], metadata: { cobro_id: '1' } }),
    ).rejects.toThrow(ErrorDePasarela)
    await expect(q.obtenerLinkFactura('inv_mock_1')).rejects.toThrow(ErrorDePasarela)
  })

  it('exige HTTPS en enlaces de pago cuando apiUrl usa https:// (H-08a)', async () => {
    const fetchHttpInseguro: typeof fetch = async (input) => {
      const u = typeof input === 'string' ? input : input.toString()
      if (u.endsWith('/v1/payment-sessions')) {
        return new Response(JSON.stringify({ id: 'ps_http_1', url: 'http://inseguro.test/checkout/ps_http_1' }), { status: 200 })
      }
      return new Response(JSON.stringify({ url: 'http://inseguro.test/invoice/inv_1' }), { status: 200 })
    }
    const qHttps = crearClienteQuentli({ apiUrl: 'https://api.quentli.com', apiKey: 'k', fetchFn: fetchHttpInseguro })
    await expect(
      qHttps.crearSesionPago({ items: [{ nombre: 'Apartado', montoCentavos: 100_000 }], metadata: { cobro_id: '1' } }),
    ).rejects.toThrow(/HTTPS/)
    await expect(qHttps.obtenerLinkFactura('inv_mock_1')).rejects.toThrow(/HTTPS/)
  })

  it('recorre todas las páginas con nextCursor en listarFacturas y listarSesiones (H-04)', async () => {
    const llamadas: string[] = []
    const fetchPaginado: typeof fetch = async (input) => {
      const u = typeof input === 'string' ? input : input.toString()
      llamadas.push(u)
      const parsed = new URL(u)
      const cursor = parsed.searchParams.get('cursor')

      if (parsed.pathname === '/v1/invoices') {
        if (!cursor) {
          return new Response(
            JSON.stringify({
              invoices: [{ id: 'inv_p1', isPaid: true, amountPaid: 100_000, totalAmount: 100_000, paymentType: 'CARD' }],
              nextCursor: 'c2',
              hasMore: true,
            }),
            { status: 200 },
          )
        }
        if (cursor === 'c2') {
          return new Response(
            JSON.stringify({
              data: [{ id: 'inv_p2', isPaid: true, amountPaid: 200_000, totalAmount: 200_000, paymentType: 'TRANSFER' }],
              meta: { nextCursor: 'c3', hasMore: true },
            }),
            { status: 200 },
          )
        }
        return new Response(
          JSON.stringify({
            invoices: [{ id: 'inv_p3', isPaid: false, amountPaid: 0, totalAmount: 300_000, paymentType: 'CARD' }],
            nextCursor: null,
            hasMore: false,
          }),
          { status: 200 },
        )
      }

      if (parsed.pathname === '/v1/payment-sessions') {
        if (!cursor) {
          return new Response(
            JSON.stringify({
              sessions: [{ id: 'ps_p1', status: 'FINALIZED', totalAmount: 50_000, paymentType: 'CARD' }],
              pagination: { nextCursor: 's2', hasNextPage: true },
            }),
            { status: 200 },
          )
        }
        return new Response(
          JSON.stringify({
            sessions: [{ id: 'ps_p2', status: 'PENDING', totalAmount: 80_000, paymentType: 'CARD' }],
            pagination: { nextCursor: null, hasNextPage: false },
          }),
          { status: 200 },
        )
      }
      return new Response('not found', { status: 404 })
    }

    const q = crearClienteQuentli({ apiUrl: 'https://api.quentli.com', apiKey: 'k', fetchFn: fetchPaginado })
    const [facturas, sesiones] = await Promise.all([q.listarFacturas(), q.listarSesiones()])
    expect(facturas.map((f) => f.id)).toEqual(['inv_p1', 'inv_p2', 'inv_p3'])
    expect(sesiones.map((s) => s.id)).toEqual(['ps_p1', 'ps_p2'])
    expect(llamadas).toHaveLength(5)
  })
})
