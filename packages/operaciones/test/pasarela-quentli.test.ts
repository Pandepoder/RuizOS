import { ErrorDePermiso } from '@ruiz/auth'
import { leerEnv } from '@ruiz/config/env'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { type ClienteQuentli, ErrorDePasarela, crearClienteQuentli, validarIdQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import {
  actualizarCobrosVencidos,
  apartarLote,
  apartarLoteEnLinea,
  cancelarPago,
  cancelarVenta,
  conciliarQuentli,
  crearCliente,
  ejecutarJob,
  formalizarVenta,
  iniciarPagoCuotaEnLinea,
  prepararCobrosProximos,
  procesarWebhookQuentli,
  registrarPagoCaja,
  registrarPagoDePasarela,
  vencerApartados,
  vencerEnganches,
  verificarCobroCliente,
} from '../src'
import { AHORA, LLAVE_PRUEBA_HMAC, LLAVE_PRUEBA_V1, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { aplicacionesPago, clientes, cobros, cuotas, eventosPasarela, jobRuns, lotes, pagos, ventas } = esquema
const { db } = usarBase()

const SECRETO_WEBHOOK = 'secreto-webhook-pq-test-1234567890'
let mock: ServidorMockQuentli
let quentli: ClienteQuentli

beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
  quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-test-key' })
})

afterAll(async () => {
  await mock.cerrar()
})

let desSeq = 0
async function prepararClientePortal(nombre = 'Ana', apellidoPaterno = 'Portal', email = 'ana.portal@ruiz.test') {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { clave: `PRU${++desSeq}`, montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin), { nombre, apellidoPaterno, email })
  const uId = await crearUsuarioDePrueba(db, `${nombre} ${apellidoPaterno}`)
  await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))
  const actorCliente = { tipo: 'cliente', usuarioId: uId, clienteId: cli.id } as const
  return { admin, des, lote, cli, actorCliente }
}

const actorWebhook = { tipo: 'sistema', proceso: 'webhook' } as const
const actorCron = { tipo: 'sistema', proceso: 'cron' } as const

describe('Pruebas obligatorias de pagos con Quentli (PQ-01 a PQ-20)', () => {
  it('PQ-01, PQ-02 y PQ-03: rechaza firma inválida (401), objeto inexistente y factura no pagada sin crear pagos', async () => {
    const { actorCliente, lote } = await prepararClientePortal()
    const { cobroId } = await apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, cobroId))

    // PQ-01: Firma inválida o ausente
    const rSinFirma = await procesarWebhookQuentli(contexto(db, actorWebhook), quentli, {
      cuerpoCrudo: JSON.stringify({ id: 'evt_bad_1', eventType: 'PAYMENT_FINALIZED', data: { sessionId: cobro!.pasarelaObjetoId } }),
      firmaHeader: null,
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(rSinFirma.status).toBe(401)
    expect(await db.select().from(pagos)).toHaveLength(0)

    const rFirmaMala = await procesarWebhookQuentli(contexto(db, actorWebhook), quentli, {
      cuerpoCrudo: JSON.stringify({ id: 'evt_bad_2', eventType: 'PAYMENT_FINALIZED', data: { sessionId: cobro!.pasarelaObjetoId } }),
      firmaHeader: 'deadbeef',
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(rFirmaMala.status).toBe(401)

    // PQ-02: Firma válida de un objeto que no existe en Quentli
    const evNoExiste = mock.generarWebhookFirmado({
      eventoId: 'evt_no_existe',
      eventType: 'INVOICE_PAID',
      objetoId: 'inv_desconocido_999',
      secreto: SECRETO_WEBHOOK,
      timestamp: String(Math.floor(AHORA.getTime() / 1000)),
    })
    const r2 = await procesarWebhookQuentli(contexto(db, actorWebhook), quentli, {
      cuerpoCrudo: evNoExiste.cuerpo,
      firmaHeader: evNoExiste.firma,
      timestampHeader: String(Math.floor(AHORA.getTime() / 1000)),
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(r2.body.resultado).toBe('objeto_no_encontrado')
    expect(await db.select().from(pagos)).toHaveLength(0)

    // PQ-03: Objeto real NO pagado en Quentli
    const evNoPagado = mock.generarWebhookFirmado({
      eventoId: 'evt_no_pagado',
      eventType: 'PAYMENT_FINALIZED',
      objetoId: cobro!.pasarelaObjetoId!,
      secreto: SECRETO_WEBHOOK,
      timestamp: String(Math.floor(AHORA.getTime() / 1000)),
    })
    const r3 = await procesarWebhookQuentli(contexto(db, actorWebhook), quentli, {
      cuerpoCrudo: evNoPagado.cuerpo,
      firmaHeader: evNoPagado.firma,
      timestampHeader: String(Math.floor(AHORA.getTime() / 1000)),
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(r3.body.resultado).toBe('no_pagado')
    expect(await db.select().from(pagos)).toHaveLength(0)
  })

  it('PQ-04, PQ-05, PQ-06 y N-09: idempotencia, webhooks paralelos, cancelación sin reapertura (N-03) y forma de pago real', async () => {
    const { admin, actorCliente, lote } = await prepararClientePortal()
    const { cobroId, ventaId } = await apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, cobroId))
    const ts = String(Math.floor(AHORA.getTime() / 1000))

    // Marcar pagado con SPEI / TRANSFER (N-09)
    mock.pagarObjeto(cobro!.pasarelaObjetoId!, { paymentType: 'TRANSFER' })

    // PQ-05: Dos eventos distintos del mismo objeto disparados en paralelo
    const ev1 = mock.generarWebhookFirmado({ eventoId: 'evt_par_1', eventType: 'PAYMENT_FINALIZED', objetoId: cobro!.pasarelaObjetoId!, secreto: SECRETO_WEBHOOK, timestamp: ts })
    const ev2 = mock.generarWebhookFirmado({ eventoId: 'evt_par_2', eventType: 'PAYMENT_FINALIZED', objetoId: cobro!.pasarelaObjetoId!, secreto: SECRETO_WEBHOOK, timestamp: ts })

    const [p1, p2] = await Promise.all([
      procesarWebhookQuentli(contexto(db, actorWebhook), quentli, { cuerpoCrudo: ev1.cuerpo, firmaHeader: ev1.firma, timestampHeader: ts, secretoWebhook: SECRETO_WEBHOOK }),
      procesarWebhookQuentli(contexto(db, actorWebhook), quentli, { cuerpoCrudo: ev2.cuerpo, firmaHeader: ev2.firma, timestampHeader: ts, secretoWebhook: SECRETO_WEBHOOK }),
    ])
    expect(p1.status).toBe(200)
    expect(p2.status).toBe(200)

    const listaPagos = await db.select().from(pagos).where(eq(pagos.ventaId, ventaId))
    expect(listaPagos).toHaveLength(1)
    expect(listaPagos[0]?.formaPago).toBe('transferencia') // N-09

    // PQ-04: Reenvío del mismo evento
    const rRep = await procesarWebhookQuentli(contexto(db, actorWebhook), quentli, {
      cuerpoCrudo: ev1.cuerpo,
      firmaHeader: ev1.firma,
      timestampHeader: ts,
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(rRep).toEqual({ status: 200, body: { ok: true, resultado: 'ya_procesado' } })
    expect(await db.select().from(pagos).where(eq(pagos.ventaId, ventaId))).toHaveLength(1)

    // PQ-06 / N-03: Admin cancela el pago y reenvían otro evento; NO crea otro pago ni reabre el anterior
    await cancelarPago(contexto(db, admin), { pagoId: listaPagos[0]!.id, motivo: 'Contracargo reportado por banco' })
    const ev3 = mock.generarWebhookFirmado({ eventoId: 'evt_post_cancel', eventType: 'PAYMENT_FINALIZED', objetoId: cobro!.pasarelaObjetoId!, secreto: SECRETO_WEBHOOK, timestamp: ts })
    const r3 = await procesarWebhookQuentli(contexto(db, actorWebhook), quentli, {
      cuerpoCrudo: ev3.cuerpo,
      firmaHeader: ev3.firma,
      timestampHeader: ts,
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(r3.body.resultado).toBe('ya_cerrado')
    expect(await db.select().from(pagos).where(and(eq(pagos.ventaId, ventaId), eq(pagos.estado, 'vigente')))).toHaveLength(0)
  })

  it('PQ-07, PQ-08 y PQ-09: aislamiento por cliente, rechazo de parámetros extra en Zod e ids maliciosos', async () => {
    const { actorCliente: clienteA, lote } = await prepararClientePortal('Ana', 'Uno', 'a@ruiz.test')
    const { cobroId } = await apartarLoteEnLinea(contexto(db, clienteA), quentli, { loteId: lote.id }, 'http://localhost:3001')

    const { actorCliente: clienteB } = await prepararClientePortal('Beto', 'Dos', 'b@ruiz.test')

    // PQ-07: cliente B no puede verificar cobro de cliente A
    await expect(verificarCobroCliente(contexto(db, clienteB), quentli, { cobroId })).rejects.toThrow(ErrorDePermiso)

    // PQ-08: el navegador intenta enviar sessionId/invoiceId extra -> Zod strictObject rechaza
    await expect(verificarCobroCliente(contexto(db, clienteA), quentli, { cobroId, sessionId: 'ps_hack', invoiceId: 'inv_hack' })).rejects.toThrow(ZodError)

    // PQ-09: ids malformados rechazados antes de hacer fetch
    for (const malo of ['inv_X#1', 'inv_x/../inv_X', 'inv_X?a=1', '%2e%2e']) {
      expect(() => validarIdQuentli(malo)).toThrow(ErrorDePasarela)
    }
  })

  it('PQ-10 y PQ-11: discrepancia de monto o metadata cobro_id deja cobro en_revision sin crear pago', async () => {
    const { admin, actorCliente, des } = await prepararClientePortal()
    const lote1 = await crearLoteDePrueba(db, admin, des.id, { manzana: '2', numero: '1' })
    const lote2 = await crearLoteDePrueba(db, admin, des.id, { manzana: '2', numero: '2' })

    const r1 = await apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote1.id }, 'http://localhost:3001')
    const [c1] = await db.select().from(cobros).where(eq(cobros.id, r1.cobroId))

    // PQ-10: monto distinto
    mock.pagarObjeto(c1!.pasarelaObjetoId!, { amountPaid: 100 })
    const res10 = await registrarPagoDePasarela(contexto(db, actorWebhook), quentli, c1!.id)
    expect(res10.resultado).toBe('en_revision')
    const [c1Despues] = await db.select().from(cobros).where(eq(cobros.id, c1!.id))
    expect(c1Despues?.estado).toBe('en_revision')
    expect(await db.select().from(pagos)).toHaveLength(0)

    // Cancelar venta 1 para que el mismo cliente pueda apartar lote2 (límite 1 apartado)
    await cancelarVenta(contexto(db, admin), { ventaId: r1.ventaId, motivo: 'Cancelación para liberar cupo de apartado' })

    const r2 = await apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote2.id }, 'http://localhost:3001')
    const [c2] = await db.select().from(cobros).where(eq(cobros.id, r2.cobroId))

    // PQ-11: metadata cobro_id alterada
    mock.pagarObjeto(c2!.pasarelaObjetoId!, { cobroIdOverride: '999999' })
    const res11 = await registrarPagoDePasarela(contexto(db, actorWebhook), quentli, c2!.id)
    expect(res11.resultado).toBe('en_revision')
    expect(await db.select().from(pagos)).toHaveLength(0)
  })

  it('PQ-12 y PQ-13 (N-01, N-04): reutiliza factura ya pagada sin duplicar cobro y desglosa recargo + cargo_extra + capital', async () => {
    const { admin, actorCliente, cli, lote } = await prepararClientePortal()
    const apartada = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), {
      ventaId: apartada.id,
      enganche: '60,000.00',
      plazoMeses: 24,
      fechaPrimeraCuota: '2026-12-01',
    })
    // Cubrir apartado ($2,000) y restante de enganche ($58,000) = $60,000 para dejarla activa con mensualidad 1 intacta ($10,000)
    await registrarPagoCaja(contexto(db, admin), { ventaId: apartada.id, monto: '60,000.00', formaPago: 'efectivo' })

    const listaCuotas = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, apartada.id), eq(cuotas.tipo, 'mensualidad')))
    const cuota1 = listaCuotas.sort((a, b) => a.numero - b.numero)[0]!

    // El 10 de diciembre la cuota 1 (vence 2026-12-01, $150 cada 7 días) tiene $10,000 capital + $300 recargo
    const dic10 = new Date('2026-12-10T18:00:00Z')
    const inicio = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, dic10), quentli, { cuotaId: cuota1.id }, 'http://localhost:3001')
    expect(inicio.yaPagado).toBe(false)

    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, inicio.cobroId))
    expect(cobro?.desglose).toMatchObject({ capital: 1_000_000, recargo: 30_000, cargosExtra: 0 })

    // Cliente paga en Quentli pero webhook todavía no llega; cliente vuelve a intentar iniciar pago -> PQ-12 registra el existente sin crear otra factura
    mock.pagarObjeto(cobro!.pasarelaObjetoId!, { paymentType: 'CASH' })
    const reintento = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, dic10), quentli, { cuotaId: cuota1.id }, 'http://localhost:3001')
    expect(reintento.yaPagado).toBe(true)
    expect(reintento.cobroId).toBe(cobro!.id)
    expect(await db.select().from(cobros).where(eq(cobros.cuotaId, cuota1.id))).toHaveLength(1)

    // PQ-13 / N-04: las aplicaciones corresponden exactamente a recargo y capital (no a servicios)
    const apps = await db.select().from(aplicacionesPago).where(eq(aplicacionesPago.pagoId, reintento.pagoId!))
    expect(apps).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ concepto: 'recargo', montoCentavos: 30_000 }),
        expect.objectContaining({ concepto: 'capital', montoCentavos: 1_000_000 }),
      ]),
    )
  })

  it('PQ-14 (C-06): pago tardío sobre apartado cancelado por personal NO reactiva venta ni lote y marca revisar_reembolso', async () => {
    const { admin, actorCliente, lote } = await prepararClientePortal()
    const { ventaId, cobroId } = await apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, cobroId))

    // 25 horas después el cron solo alerta; el personal cancela manualmente el apartado vencido
    const despues = new Date(AHORA.getTime() + 25 * 3_600_000)
    const resCron = await vencerApartados(contexto(db, actorCron, despues))
    expect(resCron).toEqual({ vencidos: 0, alertados: 1, ventasPendientesIds: [ventaId] })
    await cancelarVenta(contexto(db, admin, despues), { ventaId, motivo: 'Apartado vencido cancelado por personal' })

    // Luego Quentli confirma el pago de la sesión anterior
    mock.pagarObjeto(cobro!.pasarelaObjetoId!)
    const ts = String(Math.floor(despues.getTime() / 1000))
    const ev = mock.generarWebhookFirmado({ eventoId: 'evt_tardio', eventType: 'PAYMENT_FINALIZED', objetoId: cobro!.pasarelaObjetoId!, secreto: SECRETO_WEBHOOK, timestamp: ts })
    const rWh = await procesarWebhookQuentli(contexto(db, actorWebhook, despues), quentli, {
      cuerpoCrudo: ev.cuerpo,
      firmaHeader: ev.firma,
      timestampHeader: ts,
      secretoWebhook: SECRETO_WEBHOOK,
    })
    expect(rWh.body.resultado).toBe('revisar_reembolso')

    const [v] = await db.select().from(ventas).where(eq(ventas.id, ventaId))
    const [l] = await db.select().from(lotes).where(eq(lotes.id, lote.id))
    const [c] = await db.select().from(cobros).where(eq(cobros.id, cobroId))
    expect(v?.estado).toBe('cancelada')
    expect(l?.estado).toBe('disponible')
    expect(c?.revisarReembolso).toBe(true)
    expect(await db.select().from(pagos)).toHaveLength(0)
  })

  it('PQ-15, PQ-16 y PQ-19 (C-09, A-06): límite 1 apartado por cliente, desarrollo desde lote y fecha CDMX 23:30', async () => {
    const { admin, actorCliente, des, lote } = await prepararClientePortal()
    const lote2 = await crearLoteDePrueba(db, admin, des.id, { manzana: '3', numero: '1' })

    // PQ-16: intentar pasar desarrolloId distinto en apartarLoteEnLinea es rechazado por Zod strictObject
    await expect(
      apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote.id, desarrolloId: 999 }, 'http://localhost:3001'),
    ).rejects.toThrow(ZodError)

    const { cobroId } = await apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote.id }, 'http://localhost:3001')
    // PQ-15: mismo cliente intenta apartar segundo lote teniendo apartado vigente
    await expect(
      apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote2.id }, 'http://localhost:3001'),
    ).rejects.toThrow(ErrorDeNegocio)

    // PQ-19 / A-06: AHORA es 2026-11-12T05:30:00Z = 2026-11-11 23:30 en CDMX
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, cobroId))
    mock.pagarObjeto(cobro!.pasarelaObjetoId!)
    const { pagoId } = await registrarPagoDePasarela(contexto(db, actorWebhook, AHORA), quentli, cobro!.id)
    const [pago] = await db.select().from(pagos).where(eq(pagos.id, pagoId!))
    expect(pago?.fechaPago).toBe('2026-11-11')
  })

  it('PQ-17: en NODE_ENV=production falla al arrancar si falta QUENTLI_WEBHOOK_SECRET o QUENTLI_API_URL', () => {
    const base = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://app:pass@localhost:5432/ruiz',
      BETTER_AUTH_SECRET: 'secreto-largo-minimo-de-32-caracteres-1234',
      ADMIN_URL: 'https://admin.ruiz.example',
      PORTAL_URL: 'https://portal.ruiz.example',
      LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
      LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
      CRON_SECRET: 'cron-secret-largo-minimo-de-32-caracteres',
      QUENTLI_API_URL: 'https://api.quentli.example',
      QUENTLI_API_KEY: 'qk_live_123',
      QUENTLI_WEBHOOK_SECRET: 'qwh_live_1234567890',
      SMTP_HOST: 'smtp.ruiz.example',
    }
    expect(() => leerEnv(base)).not.toThrow()
    expect(() => leerEnv({ ...base, QUENTLI_WEBHOOK_SECRET: undefined })).toThrow('QUENTLI_WEBHOOK_SECRET')
    expect(() => leerEnv({ ...base, QUENTLI_API_URL: undefined })).toThrow('QUENTLI_API_URL')
  })

  it('PQ-18 y crons de pasarela: prepararCobrosProximos, actualizarCobrosVencidos, vencerEnganches y conciliarQuentli con job_runs', async () => {
    const { admin, cli, lote } = await prepararClientePortal()
    const apartada = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), {
      ventaId: apartada.id,
      enganche: '60,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })
    await registrarPagoCaja(contexto(db, admin), { ventaId: apartada.id, monto: '62,000.00', formaPago: 'efectivo' })

    // 26 nov: cuota del 1 dic está dentro de los próximos 7 días -> prepararCobrosProximos crea factura
    const nov26 = new Date('2026-11-26T18:00:00Z')
    const rPrep = await prepararCobrosProximos(contexto(db, actorCron, nov26), quentli)
    expect(rPrep.creados).toBe(1)

    // 10 dic: cuota vencida sumó recargo -> actualizarCobrosVencidos actualiza la factura en Quentli
    const dic10 = new Date('2026-12-10T18:00:00Z')
    const rAct = await actualizarCobrosVencidos(contexto(db, actorCron, dic10), quentli)
    expect(rAct.actualizados).toBe(1)

    // Insertar pago de pasarela fantasma en transacción (respeta trigger suma aplicaciones) para probar que PQ-18 detecta discrepancia
    await db.transaction(async (tx) => {
      const [pagoFan] = await tx
        .insert(pagos)
        .values({
          ventaId: apartada.id,
          clienteId: cli.id,
          fechaPago: '2026-12-01',
          montoCentavos: 50_000,
          formaPago: 'tarjeta',
          origen: 'pasarela',
          referenciaExterna: 'inv_no_pagada_en_quentli',
          createdAt: dic10,
        })
        .returning()
      await tx.insert(aplicacionesPago).values({
        pagoId: pagoFan!.id,
        cuotaId: null,
        concepto: 'servicios',
        montoCentavos: 50_000,
        createdAt: dic10,
      })
    })

    const reporte = await ejecutarJob(contexto(db, actorCron, dic10), 'conciliar-quentli', () =>
      conciliarQuentli(contexto(db, actorCron, dic10), quentli),
    )
    expect(reporte.ok).toBe(false)
    expect(reporte.registradoNoPagadoEnQuentli.length).toBeGreaterThanOrEqual(1)
    const [jr] = await db.select().from(jobRuns).where(eq(jobRuns.job, 'conciliar-quentli')).orderBy(desc(jobRuns.id)).limit(1)
    expect(jr?.estado).toBe('ok')

    // Probar vencerEnganches sobre una venta en_enganche vencida:
    // Por regla operativa, solo personal puede cancelar y liberar terrenos; el cron solo alerta.
    const loteEng = await crearLoteDePrueba(db, admin, apartada.loteId ? (await db.select().from(lotes).where(eq(lotes.id, lote.id)))[0]!.desarrolloId : 1, {
      manzana: '9',
      numero: '9',
    })
    const v2 = await apartarLote(contexto(db, admin), { loteId: loteEng.id, clienteId: cli.id })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v2.id, monto: '2,000.00', formaPago: 'efectivo' })
    await formalizarVenta(contexto(db, admin), { ventaId: v2.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2027-01-31' })
    // Avanzar 40 días (diasEnganche default = 30)
    const dia40 = new Date(AHORA.getTime() + 40 * 86_400_000)
    const resVencEng = await vencerEnganches(contexto(db, actorCron, dia40))
    expect(resVencEng).toMatchObject({ vencidos: 0, requierenRevisionStaff: 1, ventasPendientesIds: [v2.id] })
    const [v2PostCron] = await db.select().from(ventas).where(eq(ventas.id, v2.id))
    expect(v2PostCron?.estado).toBe('en_enganche')
  })

  it('PQ-20 (M-01): error HTTP 500 de Quentli devuelve mensaje genérico al cliente sin exponer detalle interno', async () => {
    const { actorCliente, lote } = await prepararClientePortal()
    mock.simularErrorEnSiguiente(500, 'SECRET_QUENTLI_STACKTRACE_DB_PASSWORD')
    await expect(apartarLoteEnLinea(contexto(db, actorCliente), quentli, { loteId: lote.id }, 'http://localhost:3001')).rejects.toThrow(
      'La pasarela de pagos no pudo procesar la solicitud en este momento.',
    )
    expect(await db.select().from(eventosPasarela)).toHaveLength(0)
  })
})
