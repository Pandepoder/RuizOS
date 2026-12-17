/**
 * @module @ruiz/quentli/cliente
 * Implementación HTTP contra la API REST v1 de Quentli con timeout de 15s y parseo seguro de respuestas.
 */
import 'server-only'
import {
  ErrorDePasarela,
  type FacturaQuentli,
  type SesionQuentli,
  formaPagoDeQuentli,
  leerMetadata,
  validarIdQuentli,
} from './esquemas'

export interface OpcionesClienteQuentli {
  apiUrl: string
  apiKey: string
  fetchFn?: typeof fetch
}

export interface ItemCobroQuentli {
  nombre: string
  montoCentavos: number
  cantidad?: number
}

export interface ClienteQuentli {
  crearSesionPago(p: {
    items: ItemCobroQuentli[]
    metadata: Record<string, string>
    successUrl?: string
    cancelUrl?: string
  }): Promise<{ id: string; url: string }>
  obtenerSesionPago(sessionId: string): Promise<SesionQuentli | null>
  buscarOCrearCliente(p: { externalId: string; nombre: string; email?: string | null; telefono?: string | null }): Promise<string>
  crearFactura(p: {
    customerId: string
    dueDateISO: string
    items: ItemCobroQuentli[]
    metadata: Record<string, string>
  }): Promise<{ id: string; url: string }>
  obtenerFactura(invoiceId: string): Promise<FacturaQuentli | null>
  actualizarFactura(invoiceId: string, items: ItemCobroQuentli[]): Promise<FacturaQuentli>
  cancelarFactura(invoiceId: string): Promise<void>
  obtenerLinkFactura(invoiceId: string): Promise<string>
  listarFacturas(): Promise<FacturaQuentli[]>
  listarSesiones(): Promise<SesionQuentli[]>
}

function itemsPayload(items: ItemCobroQuentli[]) {
  return items.map((i) => ({
    concept: { displayName: i.nombre, amount: i.montoCentavos, currency: 'MXN' },
    quantity: i.cantidad ?? 1,
  }))
}

function metadataLista(meta: Record<string, string>) {
  return Object.entries(meta).map(([key, value]) => ({ key, value }))
}

function normalizarFactura(crudo: Record<string, unknown>): FacturaQuentli {
  const id = String(crudo.id ?? '')
  validarIdQuentli(id, 'inv')
  const totalAmountCentavos = Number(crudo.totalAmount ?? 0)
  const amountPaidCentavos = Number(crudo.amountPaid ?? (crudo.isPaid ? totalAmountCentavos : 0))
  const paymentObj = crudo.payment as { type?: unknown } | undefined
  return {
    id,
    isPaid: crudo.isPaid === true,
    amountPaidCentavos: Number.isFinite(amountPaidCentavos) ? Math.round(amountPaidCentavos) : 0,
    totalAmountCentavos: Number.isFinite(totalAmountCentavos) ? Math.round(totalAmountCentavos) : 0,
    canceledAt: crudo.canceledAt ? String(crudo.canceledAt) : null,
    customerId: crudo.customerId ? String(crudo.customerId) : null,
    paymentType: formaPagoDeQuentli(paymentObj?.type ?? crudo.paymentType),
    metadata: leerMetadata(crudo.meta ?? crudo.metadata),
  }
}

function normalizarSesion(crudo: Record<string, unknown>): SesionQuentli {
  const id = String(crudo.id ?? '')
  validarIdQuentli(id, 'ps')
  const status = String(crudo.status ?? 'PENDING')
  const pagada = status === 'FINALIZED' || status === 'PAID' || crudo.isPaid === true
  const totalAmountCentavos = Number(crudo.totalAmount ?? 0)
  const amountPaidCentavos = Number(crudo.amountPaid ?? (pagada ? totalAmountCentavos : 0))
  const paymentObj = crudo.payment as { type?: unknown } | undefined
  return {
    id,
    pagada,
    status,
    amountPaidCentavos: Number.isFinite(amountPaidCentavos) ? Math.round(amountPaidCentavos) : 0,
    totalAmountCentavos: Number.isFinite(totalAmountCentavos) ? Math.round(totalAmountCentavos) : 0,
    paymentType: formaPagoDeQuentli(paymentObj?.type ?? crudo.paymentType),
    metadata: leerMetadata(crudo.meta ?? crudo.metadata),
  }
}

function validarUrlPago(url: string, exigirHttps = false): string {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    throw new ErrorDePasarela('url_invalida', 'La pasarela devolvió un enlace de pago inválido.')
  }
  if (exigirHttps) {
    if (u.protocol !== 'https:') {
      throw new ErrorDePasarela('url_invalida', 'La pasarela devolvió un enlace de pago que no utiliza HTTPS.')
    }
  } else if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new ErrorDePasarela('url_invalida', 'La pasarela devolvió un enlace de pago con protocolo no permitido.')
  }
  return u.toString()
}

const MAX_PAGINAS_LISTADO = 100

interface RespuestaListaQuentli {
  invoices?: Record<string, unknown>[]
  sessions?: Record<string, unknown>[]
  data?: Record<string, unknown>[]
  nextCursor?: string | null
  next_cursor?: string | null
  hasMore?: boolean
  has_more?: boolean
  nextPage?: number | null
  meta?: {
    nextCursor?: string | null
    next_cursor?: string | null
    hasMore?: boolean
    hasNextPage?: boolean
    nextPage?: number | null
  }
  pagination?: {
    nextCursor?: string | null
    next_cursor?: string | null
    hasMore?: boolean
    hasNextPage?: boolean
    nextPage?: number | null
  }
}

function extraerSiguienteCursor(obj: RespuestaListaQuentli): { tipo: 'cursor'; valor: string } | { tipo: 'page'; valor: number } | null {
  const cursor =
    obj.nextCursor ??
    obj.next_cursor ??
    obj.meta?.nextCursor ??
    obj.meta?.next_cursor ??
    obj.pagination?.nextCursor ??
    obj.pagination?.next_cursor
  if (typeof cursor === 'string' && cursor.trim().length > 0) {
    return { tipo: 'cursor', valor: cursor.trim() }
  }
  const hasMore =
    obj.hasMore === true ||
    obj.has_more === true ||
    obj.meta?.hasMore === true ||
    obj.meta?.hasNextPage === true ||
    obj.pagination?.hasMore === true ||
    obj.pagination?.hasNextPage === true
  const nextPage = obj.nextPage ?? obj.meta?.nextPage ?? obj.pagination?.nextPage
  if (typeof nextPage === 'number' && Number.isInteger(nextPage) && nextPage > 1 && (hasMore || nextPage > 1)) {
    return { tipo: 'page', valor: nextPage }
  }
  return null
}

/**
 * Crea el cliente HTTP autenticado contra la API REST de Quentli con timeouts estrictos,
 * normalización monetaria en centavos y validación anti-open-redirect de URLs de pago (`PQ-20`).
 */
export function crearClienteQuentli(opciones: OpcionesClienteQuentli): ClienteQuentli {
  const baseUrl = opciones.apiUrl.replace(/\/+$/, '')
  const exigirHttpsUrlPago = baseUrl.startsWith('https://')
  const f = opciones.fetchFn ?? fetch

  async function pedir<T>(ruta: string, init: RequestInit = {}): Promise<{ status: number; data: T | null }> {
    let res: Response
    try {
      res = await f(`${baseUrl}${ruta}`, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(15_000),
        headers: {
          Authorization: `Bearer ${opciones.apiKey}`,
          'Content-Type': 'application/json',
          ...(init.headers ?? {}),
        },
      })
    } catch (e) {
      throw new ErrorDePasarela('red_pasarela', 'No se pudo comunicar con la pasarela de pagos. Intenta de nuevo.', e instanceof Error ? e.message : 'Error de red')
    }
    if (res.status === 404) return { status: 404, data: null }
    if (!res.ok) {
      const cuerpo = await res.text().catch(() => '')
      // El detalle va solo en detalleInterno (para logs); hacia afuera el mensaje es genérico (PQ-20).
      throw new ErrorDePasarela('error_pasarela', 'La pasarela de pagos no pudo procesar la solicitud en este momento.', `HTTP ${res.status} en ${ruta}: ${cuerpo.slice(0, 300)}`)
    }
    const text = await res.text()
    return { status: res.status, data: text ? (JSON.parse(text) as T) : null }
  }

  return {
    async crearSesionPago(p) {
      const { data } = await pedir<{ id?: string; session?: { id?: string }; url: string }>('/v1/payment-sessions', {
        method: 'POST',
        body: JSON.stringify({
          input: {
            items: itemsPayload(p.items),
            metadata: metadataLista(p.metadata),
            ...(p.successUrl ? { successUrl: p.successUrl } : {}),
            ...(p.cancelUrl ? { cancelUrl: p.cancelUrl } : {}),
          },
        }),
      })
      const id = data?.id ?? data?.session?.id ?? /\/(ps_[A-Za-z0-9_]+)/.exec(data?.url ?? '')?.[1] ?? ''
      validarIdQuentli(id, 'ps')
      if (!data?.url) throw new ErrorDePasarela('respuesta_incompleta', 'La pasarela no devolvió el enlace de pago.')
      return { id, url: validarUrlPago(data.url, exigirHttpsUrlPago) }
    },

    async obtenerSesionPago(sessionId) {
      const idSeguro = validarIdQuentli(sessionId, 'ps')
      const { data } = await pedir<Record<string, unknown>>(`/v1/payment-sessions/${encodeURIComponent(idSeguro)}`)
      if (!data) return null
      const crudo = (data.session as Record<string, unknown> | undefined) ?? data
      return normalizarSesion(crudo)
    },

    async buscarOCrearCliente(p) {
      const filtro = encodeURIComponent(p.externalId)
      const { data: encontrados } = await pedir<unknown>(`/v1/customers?filter[username][equals]=${filtro}`)
      const lista = Array.isArray(encontrados) ? encontrados : ((encontrados as { data?: unknown[] } | null)?.data ?? [])
      const primero = lista[0] as { id?: string } | undefined
      if (primero?.id && /^cus_[A-Za-z0-9_]+$/.test(primero.id)) return primero.id

      const payload: Record<string, unknown> = { username: p.externalId, name: p.nombre }
      if (p.email) payload.email = p.email
      if (p.telefono) {
        const digitos = p.telefono.replace(/\D/g, '')
        if (digitos.length === 10) payload.phoneNumber = `+52${digitos}`
      }
      const { data: creado } = await pedir<{ id?: string; customer?: { id?: string } }>('/v1/customers', {
        method: 'POST',
        body: JSON.stringify({ input: payload }),
      })
      const customerId = creado?.customer?.id ?? creado?.id ?? ''
      return validarIdQuentli(customerId, 'cus')
    },

    async crearFactura(p) {
      const customerId = validarIdQuentli(p.customerId, 'cus')
      const { data } = await pedir<{ invoice?: { id?: string }; id?: string }>('/v1/invoices', {
        method: 'POST',
        body: JSON.stringify({
          input: {
            customerId,
            dueDate: `${p.dueDateISO}T06:00:00.000Z`,
            collectionMethod: 'SEND_REMINDER',
            allowOfftimePayment: true,
            items: itemsPayload(p.items),
            metadata: metadataLista(p.metadata),
          },
        }),
      })
      const id = data?.invoice?.id ?? data?.id ?? ''
      validarIdQuentli(id, 'inv')
      const url = await this.obtenerLinkFactura(id)
      return { id, url }
    },

    async obtenerFactura(invoiceId) {
      const idSeguro = validarIdQuentli(invoiceId, 'inv')
      const { data } = await pedir<Record<string, unknown>>(`/v1/invoices/${encodeURIComponent(idSeguro)}`)
      if (!data) return null
      const crudo = (data.invoice as Record<string, unknown> | undefined) ?? data
      return normalizarFactura(crudo)
    },

    async actualizarFactura(invoiceId, items) {
      const idSeguro = validarIdQuentli(invoiceId, 'inv')
      const { data } = await pedir<Record<string, unknown>>(`/v1/invoices/${encodeURIComponent(idSeguro)}`, {
        method: 'PATCH',
        body: JSON.stringify({ input: { data: { items: itemsPayload(items) } } }),
      })
      if (!data) throw new ErrorDePasarela('factura_no_encontrada', 'No se encontró la factura en la pasarela.')
      const crudo = (data.invoice as Record<string, unknown> | undefined) ?? data
      return normalizarFactura(crudo)
    },

    async cancelarFactura(invoiceId) {
      const idSeguro = validarIdQuentli(invoiceId, 'inv')
      try {
        await pedir(`/v1/invoices/${encodeURIComponent(idSeguro)}/cancel`, { method: 'POST' })
      } catch (e) {
        if (e instanceof ErrorDePasarela && e.detalleInterno?.includes('HTTP 405')) return
        throw e
      }
    },

    async obtenerLinkFactura(invoiceId) {
      const idSeguro = validarIdQuentli(invoiceId, 'inv')
      const { data } = await pedir<{ url?: string }>(`/v1/invoices/${encodeURIComponent(idSeguro)}/payment-link`)
      if (!data?.url) throw new ErrorDePasarela('link_no_disponible', 'No se pudo obtener el enlace de pago.')
      return validarUrlPago(data.url, exigirHttpsUrlPago)
    },

    async listarFacturas() {
      return listarPaginado('/v1/invoices', 'invoices', normalizarFactura)
    },

    async listarSesiones() {
      return listarPaginado('/v1/payment-sessions', 'sessions', normalizarSesion)
    },
  }

  async function listarPaginado<T>(
    rutaBase: string,
    claveLista: 'invoices' | 'sessions',
    normalizar: (crudo: Record<string, unknown>) => T,
  ): Promise<T[]> {
    const acumulados: T[] = []
    const visitados = new Set<string>()
    let rutaActual = rutaBase

    for (let pagina = 0; pagina < MAX_PAGINAS_LISTADO; pagina++) {
      const { data } = await pedir<RespuestaListaQuentli | Record<string, unknown>[]>(rutaActual)
      if (!data) break
      if (Array.isArray(data)) {
        for (const item of data) acumulados.push(normalizar(item))
        break
      }
      const lista = data[claveLista] ?? data.data ?? []
      for (const item of lista) acumulados.push(normalizar(item))
      const siguiente = extraerSiguienteCursor(data)
      if (!siguiente) break
      const llave = `${siguiente.tipo}:${siguiente.valor}`
      if (visitados.has(llave)) break
      visitados.add(llave)
      rutaActual =
        siguiente.tipo === 'cursor'
          ? `${rutaBase}?cursor=${encodeURIComponent(siguiente.valor)}`
          : `${rutaBase}?page=${siguiente.valor}`
    }
    return acumulados
  }
}
