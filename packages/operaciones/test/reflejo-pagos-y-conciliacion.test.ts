import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { hoyMx } from '@ruiz/dominio'
import { type ClienteQuentli, crearClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  apartarLote,
  apartarLoteEnLinea,
  calcularSelloComprobante,
  cancelarPago,
  conciliarQuentli,
  crearCliente,
  crearCorreoEnMemoria,
  crearCuentaBancaria,
  exportarCuotasPendientesCsv,
  formalizarVenta,
  generarEstadoCuentaVentaPdf,
  iniciarPagoCuotaEnLinea,
  iniciarPagoMultiplesCuotasEnLinea,
  listarCobrosPendientesVenta,
  listarEventosPasarela,
  listarMisPagosPortal,
  listarPagosReportePaginado,
  listarVentas,
  obtenerEstadoCuentaVenta,
  obtenerMiVentaPortal,
  obtenerResumenPortal,
  prepararCobrosProximos,
  procesarWebhookQuentli,
  registrarPagoCaja,
  registrarPagoDePasarela,
  resolverCobroRevision,
  traspasarVenta,
  verificarCobroStaff,
  verificarCobrosPendientesCliente,
  verificarSelloComprobante,
} from '../src'
import {
  AHORA,
  contexto,
  crearDesarrolloDePrueba,
  crearLoteDePrueba,
  crearStaffDePrueba,
  crearUsuarioDePrueba,
  usarBase,
} from './apoyo'

const { aplicacionesPago, clientes, cobros, cuotas, pagos } = esquema
const { db } = usarBase()

const SECRETO_WEBHOOK = 'secreto-webhook-reflejo-test-1234567890'
let mock: ServidorMockQuentli
let quentli: ClienteQuentli

beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
  quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-test-key' })
})

afterAll(async () => {
  await mock.cerrar()
})

let seq = 0
async function crearEscenarioPortal(email = `cli.${++seq}@ruiz.test`) {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, {
    clave: `RFL${seq}`,
    montoApartado: '2,000.00',
    engancheMinimo: '30,000.00',
    diasToleranciaDefault: 0,
    recargoTarifa: '500.00',
    recargoPeriodoDias: 30,
  })
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin), { nombre: 'Cliente', apellidoPaterno: `Prueba${seq}`, email })
  const uId = await crearUsuarioDePrueba(db, `Cliente Prueba${seq}`)
  await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))
  const actorCliente = { tipo: 'cliente', usuarioId: uId, clienteId: cli.id } as const
  return { admin, des, lote, cli, actorCliente }
}

const actorWebhook = { tipo: 'sistema', proceso: 'webhook' } as const
const actorCron = { tipo: 'sistema', proceso: 'cron' } as const

describe('Reflejo de pagos, saldos, PDFs y conciliación Quentli', () => {
  it('calcula saldoTotalOperacionCentavos y sella PDF sin mostrar $0.00 en ventas apartadas sin formalizar', async () => {
    const { admin, lote, actorCliente } = await crearEscenarioPortal()
    const venta = await apartarLote(contexto(db, admin, AHORA), { loteId: lote.id, clienteId: actorCliente.clienteId })

    // Pagar el apartado completo ($2,000) antes de formalizar
    await registrarPagoCaja(contexto(db, admin, AHORA), { ventaId: venta.id, monto: '2,000.00', formaPago: 'efectivo' })

    const ec = await obtenerEstadoCuentaVenta(contexto(db, admin, AHORA), venta.id)
    expect(ec.resumen.saldoTotalRestanteCentavos).toBe(0)
    expect(ec.resumen.capitalPagadoVigenteCentavos).toBe(200_000)
    expect(ec.resumen.capitalCubiertoPrecioCentavos).toBe(200_000)
    expect(ec.resumen.saldoPendientePorFormalizarCentavos).toBe(29_800_000)
    expect(ec.resumen.saldoTotalOperacionCentavos).toBe(29_800_000)

    // PDF y sello digital deben usar saldoTotalOperacionCentavos ($298,000.00)
    const { pdf } = await generarEstadoCuentaVentaPdf(contexto(db, actorCliente, AHORA), venta.id)
    expect(Buffer.from(pdf.subarray(0, 5)).toString('ascii')).toBe('%PDF-')

    const selloReal = calcularSelloComprobante({
      tipo: 'estado_cuenta',
      folioId: venta.id,
      referenciaId: lote.id,
      montoCentavos: 29_800_000,
      fechaISO: hoyMx(AHORA),
      estado: 'en_enganche',
    })
    const verifOk = await verificarSelloComprobante(contexto(db, admin, AHORA), {
      tipo: 'estado_cuenta',
      folioId: venta.id,
      sello: selloReal,
      fechaCalculo: hoyMx(AHORA),
    })
    expect(verifOk.valido).toBe(true)
    expect(verifOk.resumen).toContain('$298,000.00')

    // listarVentas y obtenerResumenPortal reflejan los montos reales
    const lista = await listarVentas(contexto(db, admin, AHORA))
    const fila = lista.find((v) => v.id === venta.id)
    expect(fila?.totalPagadoCentavos).toBe(200_000)
    expect(fila?.saldoRestanteCentavos).toBe(29_800_000)
    expect(fila?.saldoPendiente).toBe(true)

    const resumenPortal = await obtenerResumenPortal(contexto(db, actorCliente, AHORA))
    expect(resumenPortal.saldoTotalCentavos).toBe(29_800_000)
  })

  it('aisla pagos de titular anterior tras traspaso en estado de cuenta y cancela factura abierta en Quentli', async () => {
    const { admin, lote, actorCliente: cliA } = await crearEscenarioPortal('titular.a@ruiz.test')
    const cliBEnt = await crearCliente(contexto(db, admin), { nombre: 'Titular', apellidoPaterno: 'Nuevo', email: 'titular.b@ruiz.test' })
    const uB = await crearUsuarioDePrueba(db, 'Titular Nuevo')
    await db.update(clientes).set({ usuarioId: uB }).where(eq(clientes.id, cliBEnt.id))
    const cliB = { tipo: 'cliente', usuarioId: uB, clienteId: cliBEnt.id } as const

    const venta = await apartarLote(contexto(db, admin, AHORA), { loteId: lote.id, clienteId: cliA.clienteId })
    await formalizarVenta(contexto(db, admin, AHORA), { ventaId: venta.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    const pagoA = await registrarPagoCaja(contexto(db, admin, AHORA), {
      ventaId: venta.id,
      monto: '60,000.00',
      formaPago: 'transferencia',
      referenciaExterna: 'REF-TITULAR-A-PRIVADA',
    })

    // Titular A abre factura inv_* para mensualidad 1
    const [m1] = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, venta.id), eq(cuotas.tipo, 'mensualidad'), eq(cuotas.numero, 1)))
    const ini = await iniciarPagoCuotaEnLinea(contexto(db, cliA, AHORA), quentli, { cuotaId: m1!.id }, 'http://localhost:3001')
    const [cobroA] = await db.select().from(cobros).where(eq(cobros.id, ini.cobroId))
    expect(cobroA?.pasarelaObjetoId).toMatch(/^inv_/)

    // Traspaso a Titular B con cliente Quentli: debe cancelar la factura en Quentli
    await traspasarVenta(contexto(db, admin, AHORA), { ventaId: venta.id, clienteNuevoId: cliB.clienteId, notas: 'Cesión notarial de derechos' }, quentli)
    const facA = await quentli.obtenerFactura(cobroA!.pasarelaObjetoId!)
    expect(facA?.canceledAt).not.toBeNull()

    // Titular B realiza un pago
    const pagoB = await registrarPagoCaja(contexto(db, admin, AHORA), {
      ventaId: venta.id,
      monto: '20,000.00',
      formaPago: 'efectivo',
    })

    // Titular B solo ve su pago en obtenerEstadoCuentaVenta y obtenerMiVentaPortal
    const ecB = await obtenerEstadoCuentaVenta(contexto(db, cliB, AHORA), venta.id)
    expect(ecB.pagos.map((p) => p.id)).toEqual([pagoB.pago.id])
    const miVentaB = await obtenerMiVentaPortal(contexto(db, cliB, AHORA), venta.id)
    expect(miVentaB.pagos.map((p) => p.id)).toEqual([pagoB.pago.id])

    // Admin sí ve ambos pagos
    const ecAdmin = await obtenerEstadoCuentaVenta(contexto(db, admin, AHORA), venta.id)
    expect(ecAdmin.pagos.map((p) => p.id)).toContain(pagoA.pago.id)
    expect(ecAdmin.pagos.map((p) => p.id)).toContain(pagoB.pago.id)

    // PDF de Titular B se genera correctamente y no falla
    const { pdf: pdfB } = await generarEstadoCuentaVentaPdf(contexto(db, cliB, AHORA), venta.id)
    expect(Buffer.from(pdfB.subarray(0, 5)).toString('ascii')).toBe('%PDF-')
  })

  it('impide saltar recargos moratorios cuando se liquida una factura creada antes de la mora', async () => {
    const { admin, lote, actorCliente } = await crearEscenarioPortal()
    const sep20 = new Date('2026-09-20T18:00:00Z')
    const oct15 = new Date('2026-10-15T18:00:00Z')

    const venta = await apartarLote(contexto(db, admin, sep20), { loteId: lote.id, clienteId: actorCliente.clienteId })
    await formalizarVenta(contexto(db, admin, sep20), {
      ventaId: venta.id,
      enganche: '60,000.00',
      plazoMeses: 24,
      fechaPrimeraCuota: '2026-10-01',
    })
    await registrarPagoCaja(contexto(db, admin, sep20), { ventaId: venta.id, monto: '60,000.00', formaPago: 'efectivo' })

    // Cliente genera factura el 20 de septiembre (antes del vencimiento -> desglose.recargo === 0, capital === $10,000)
    const [m1] = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, venta.id), eq(cuotas.tipo, 'mensualidad'), eq(cuotas.numero, 1)))
    const ini = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, sep20), quentli, { cuotaId: m1!.id }, 'http://localhost:3001')
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, ini.cobroId))
    expect(cobro?.desglose.recargo).toBe(0)
    expect(cobro?.montoCentavos).toBe(1_000_000)

    // Pasa la fecha límite sin actualizar factura (el 15 de octubre ya hay $500 de recargo) y el cliente paga la factura vieja
    mock.pagarObjeto(cobro!.pasarelaObjetoId!, { paymentType: 'CARD' })
    const res = await registrarPagoDePasarela(contexto(db, actorWebhook, oct15), quentli, cobro!.id)
    expect(res.resultado).toBe('registrado')

    // Debe haberse aplicado PRIMERO $500 a recargo y $9,500 a capital (regla recargo -> cargos -> capital)
    const apps = await db.select().from(aplicacionesPago).where(eq(aplicacionesPago.pagoId, res.pagoId!))
    const recargoApp = apps.find((a) => a.concepto === 'recargo')
    const capitalApp = apps.find((a) => a.concepto === 'capital')
    expect(recargoApp?.montoCentavos).toBe(50_000)
    expect(capitalApp?.montoCentavos).toBe(950_000)
  })

  it('descarta sesiones EXPIRED, evita factura duplicada con multi-cuota y cancela inv_* en Quentli desde caja o pago cruzado', async () => {
    const { admin, lote, actorCliente } = await crearEscenarioPortal()
    const correo = crearCorreoEnMemoria()

    // 1. Sesión EXPIRED en Quentli -> iniciarPagoCuotaEnLinea debe cancelarla y crear nueva sesión
    const ap = await apartarLoteEnLinea(contexto(db, actorCliente, AHORA), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cuotaAp] = await db.select().from(cuotas).where(eq(cuotas.ventaId, ap.ventaId))
    const quentliExpirado: ClienteQuentli = {
      ...quentli,
      async obtenerSesionPago(sessionId) {
        const real = await quentli.obtenerSesionPago(sessionId)
        return real ? { ...real, status: 'EXPIRED', pagada: false } : null
      },
    }
    const reintento = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, AHORA), quentliExpirado, { cuotaId: cuotaAp!.id }, 'http://localhost:3001')
    expect(reintento.cobroId).not.toBe(ap.cobroId)
    const [cobroViejo] = await db.select().from(cobros).where(eq(cobros.id, ap.cobroId))
    expect(cobroViejo?.estado).toBe('cancelado')

    // Completar apartado y formalizar con primera cuota próxima (dentro de 7 días de nov28)
    const nov28 = new Date('2026-11-28T18:00:00Z')
    await registrarPagoCaja(contexto(db, admin, nov28), { ventaId: ap.ventaId, monto: '2,000.00', formaPago: 'efectivo' })
    await formalizarVenta(contexto(db, admin, nov28), {
      ventaId: ap.ventaId,
      enganche: '60,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })
    await registrarPagoCaja(contexto(db, admin, nov28), { ventaId: ap.ventaId, monto: '58,000.00', formaPago: 'efectivo' })

    // 2. Cliente inicia pago multi-cuota (2 cuotas); prepararCobrosProximos NO debe crear factura inv_* duplicada
    const multi = await iniciarPagoMultiplesCuotasEnLinea(
      contexto(db, actorCliente, nov28),
      quentli,
      { ventaId: ap.ventaId, cantidadCuotas: 2 },
      'http://localhost:3001',
    )
    expect(multi.yaPagado).toBe(false)
    const prep = await prepararCobrosProximos(contexto(db, actorCron, nov28), quentli)
    expect(prep.creados).toBe(0)

    // 3. Cancelar el multi-cuota e iniciar cobro individual inv_*, luego cobrar en caja pasando quentli -> inv_* cancelada en Quentli
    const [m1] = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, ap.ventaId), eq(cuotas.tipo, 'mensualidad'), eq(cuotas.numero, 1)))
    const ind = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, nov28), quentli, { cuotaId: m1!.id }, 'http://localhost:3001')
    const [cobroInd] = await db.select().from(cobros).where(eq(cobros.id, ind.cobroId))
    expect(cobroInd?.pasarelaObjetoId).toMatch(/^inv_/)

    await registrarPagoCaja(
      contexto(db, admin, nov28),
      { ventaId: ap.ventaId, monto: '20,000.00', formaPago: 'efectivo' },
      correo,
      quentli,
    )
    const facTrasCaja = await quentli.obtenerFactura(cobroInd!.pasarelaObjetoId!)
    expect(facTrasCaja?.canceledAt).not.toBeNull()

    // 4. Si existen 2 cobros pendientes sobre la misma cuota y se paga uno online, el otro (inv_*) se cancela local y en Quentli
    const [m2] = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, ap.ventaId), eq(cuotas.tipo, 'mensualidad'), eq(cuotas.numero, 2)))
    const c2a = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, nov28), quentli, { cuotaId: m2!.id }, 'http://localhost:3001')
    const [cobro2a] = await db.select().from(cobros).where(eq(cobros.id, c2a.cobroId))
    // Insertar cobro hermano pendiente con otra factura para validar cancelación cruzada al liquidar online
    const facHermana = await quentli.crearFactura({
      customerId: (await db.select().from(clientes).where(eq(clientes.id, actorCliente.clienteId)))[0]!.quentliCustomerId!,
      dueDateISO: '2027-01-01',
      items: [{ nombre: 'Factura paralela', montoCentavos: 2_000_000 }],
      metadata: { venta_id: String(ap.ventaId) },
    })
    const [cobroHermano] = await db
      .insert(cobros)
      .values({
        ventaId: ap.ventaId,
        clienteId: actorCliente.clienteId,
        tipo: 'cuota',
        cuotaId: m2!.id,
        montoCentavos: 2_000_000,
        desglose: { capital: 2_000_000, recargo: 0, cargosExtra: 0 },
        pasarelaObjetoId: facHermana.id,
        urlPago: facHermana.url,
        createdAt: nov28,
        updatedAt: nov28,
      })
      .returning()

    mock.pagarObjeto(cobro2a!.pasarelaObjetoId!, { paymentType: 'CARD' })
    const rCruzado = await registrarPagoDePasarela(contexto(db, actorWebhook, nov28), quentli, cobro2a!.id, correo)
    expect(rCruzado.resultado).toBe('registrado')

    const [hermanoAct] = await db.select().from(cobros).where(eq(cobros.id, cobroHermano!.id))
    expect(hermanoAct?.estado).toBe('cancelado')
    const facHermanaAct = await quentli.obtenerFactura(facHermana.id)
    expect(facHermanaAct?.canceledAt).not.toBeNull()
  })

  it('envía correo de recibo en pagos online y permite verificar cobros desde staff y auto-conciliación del portal', async () => {
    const { admin, lote, actorCliente } = await crearEscenarioPortal('recibos.online@ruiz.test')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const correo = crearCorreoEnMemoria()

    const ap = await apartarLoteEnLinea(contexto(db, actorCliente, AHORA), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cobroAp] = await db.select().from(cobros).where(eq(cobros.id, ap.cobroId))

    // listarCobrosPendientesVenta y listarMisPagosPortal muestran el cobro pendiente
    const pendAdmin = await listarCobrosPendientesVenta(contexto(db, admin, AHORA), { ventaId: ap.ventaId })
    expect(pendAdmin.map((c) => c.id)).toContain(ap.cobroId)
    const misPagosAntes = await listarMisPagosPortal(contexto(db, actorCliente, AHORA))
    expect(misPagosAntes.cuentas[0]?.cobrosPendientes.map((c) => c.id)).toContain(ap.cobroId)

    // Vendedor sin permiso registrar_pago NO puede invocar verificarCobroStaff
    await expect(verificarCobroStaff(contexto(db, vendedor, AHORA), quentli, { cobroId: ap.cobroId }, correo)).rejects.toThrow(ErrorDePermiso)

    // Pagar apartado en Quentli y verificarlo vía verificarCobroStaff -> registra pago y envía correo
    mock.pagarObjeto(cobroAp!.pasarelaObjetoId!, { paymentType: 'SPEI' })
    const resStaff = await verificarCobroStaff(contexto(db, admin, AHORA), quentli, { cobroId: ap.cobroId }, correo)
    expect(resStaff.resultado).toBe('registrado')
    expect(correo.enviados.some((m) => m.para === 'recibos.online@ruiz.test' && m.asunto.includes(`#${resStaff.pagoId}`))).toBe(true)

    // Formalizar, crear cobro de enganche y simular cliente que pagó pero cerró pestaña (sin ?cobro=)
    await formalizarVenta(contexto(db, admin, AHORA), {
      ventaId: ap.ventaId,
      enganche: '30,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })
    const [cuotaEng] = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, ap.ventaId), eq(cuotas.tipo, 'enganche')))
    const iniEng = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, AHORA), quentli, { cuotaId: cuotaEng!.id }, 'http://localhost:3001')
    const [cobroEng] = await db.select().from(cobros).where(eq(cobros.id, iniEng.cobroId))
    mock.pagarObjeto(cobroEng!.pasarelaObjetoId!, { paymentType: 'CARD' })

    const auto = await verificarCobrosPendientesCliente(contexto(db, actorCliente, AHORA), quentli, correo)
    expect(auto.registrados).toHaveLength(1)
    expect(auto.registrados[0]?.cobroId).toBe(iniEng.cobroId)
    expect(correo.enviados.some((m) => m.asunto.includes(`#${auto.registrados[0]!.pagoId}`))).toBe(true)

    const misPagosDespues = await listarMisPagosPortal(contexto(db, actorCliente, AHORA))
    expect(misPagosDespues.cuentas[0]?.cobrosPendientes).toHaveLength(0)
  })

  it('audita webhooks rechazados, extrae objetoId real en listarEventosPasarela y evita falsos positivos en conciliarQuentli tras resolverCobroRevision', async () => {
    const { admin, lote, actorCliente } = await crearEscenarioPortal('webhook.audit@ruiz.test')
    const correo = crearCorreoEnMemoria()

    const ap = await apartarLoteEnLinea(contexto(db, actorCliente, AHORA), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cobroAp] = await db.select().from(cobros).where(eq(cobros.id, ap.cobroId))

    // 1. Webhook rechazado por firma inválida queda auditado en eventos_pasarela
    const rRech = await procesarWebhookQuentli(
      contexto(db, actorWebhook, AHORA),
      quentli,
      {
        cuerpoCrudo: JSON.stringify({ id: 'evt_malo', eventType: 'PAYMENT_FINALIZED', data: { sessionId: cobroAp!.pasarelaObjetoId } }),
        firmaHeader: 'firma_invalida',
        secretoWebhook: SECRETO_WEBHOOK,
      },
      correo,
    )
    expect(rRech.status).toBe(401)
    const fallidos = await listarEventosPasarela(contexto(db, admin, AHORA), { soloFallidos: true })
    expect(fallidos.some((e) => e.firmaValida === false && e.resultado === 'firma_invalida')).toBe(true)

    // 2. Webhook real firmado guarda objetoId real (ps_...), NO evt_...
    mock.pagarObjeto(cobroAp!.pasarelaObjetoId!, { paymentType: 'CARD' })
    const ts = String(Math.floor(AHORA.getTime() / 1000))
    const ev = mock.generarWebhookFirmado({
      eventoId: 'evt_real_ok_1',
      eventType: 'PAYMENT_FINALIZED',
      objetoId: cobroAp!.pasarelaObjetoId!,
      secreto: SECRETO_WEBHOOK,
      timestamp: ts,
    })
    const rOk = await procesarWebhookQuentli(
      contexto(db, actorWebhook, AHORA),
      quentli,
      { cuerpoCrudo: ev.cuerpo, firmaHeader: ev.firma, timestampHeader: ts, secretoWebhook: SECRETO_WEBHOOK },
      correo,
    )
    expect(rOk.status).toBe(200)
    expect(correo.enviados.some((m) => m.para === 'webhook.audit@ruiz.test')).toBe(true)

    const eventos = await listarEventosPasarela(contexto(db, admin, AHORA))
    const evOk = eventos.find((e) => e.eventoId === 'evt_real_ok_1')
    expect(evOk?.objetoId).toBe(cobroAp!.pasarelaObjetoId)
    expect(evOk?.objetoId).not.toBe('evt_real_ok_1')

    // 3. Cobro cancelado pagado tardíamente resuelto con cancelar_sin_reembolso NO dispara falso positivo en conciliarQuentli
    await formalizarVenta(contexto(db, admin, AHORA), {
      ventaId: ap.ventaId,
      enganche: '30,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })
    const [cuotaEng] = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, ap.ventaId), eq(cuotas.tipo, 'enganche')))
    const iniEng = await iniciarPagoCuotaEnLinea(contexto(db, actorCliente, AHORA), quentli, { cuotaId: cuotaEng!.id }, 'http://localhost:3001')
    const [cobroEng] = await db.select().from(cobros).where(eq(cobros.id, iniEng.cobroId))

    // Cancelar localmente (p. ej. porque pagó en caja), pero el cliente paga tardíamente la sesión en Quentli
    await db.update(cobros).set({ estado: 'cancelado', updatedAt: AHORA }).where(eq(cobros.id, cobroEng!.id))
    mock.pagarObjeto(cobroEng!.pasarelaObjetoId!, { paymentType: 'CARD' })
    const tardio = await registrarPagoDePasarela(contexto(db, actorWebhook, AHORA), quentli, cobroEng!.id)
    expect(tardio.resultado).toBe('revisar_reembolso')

    // Staff resuelve como cancelar_sin_reembolso -> conciliarQuentli debe reportar ok: true y clasificarlo en enRevision
    await resolverCobroRevision(contexto(db, admin, AHORA), {
      cobroId: cobroEng!.id,
      resolucion: 'cancelar_sin_reembolso',
      nota: 'Conciliado por fuera con cliente y aplicado en saldo alterno',
    })
    const conc = await conciliarQuentli(contexto(db, actorCron, AHORA), quentli)
    expect(conc.pagadoEnQuentliNoRegistrado.find((x) => x.objetoId === cobroEng!.pasarelaObjetoId)).toBeUndefined()
    expect(conc.enRevision.find((x) => x.objetoId === cobroEng!.pasarelaObjetoId)?.cobroId).toBe(cobroEng!.id)
  })

  it('filtra/pagina pagos, separa capital de recargos en avance, expone cuenta bancaria y honra soloVencidas en CSV', async () => {
    const { admin, des, lote, actorCliente } = await crearEscenarioPortal()
    const cb = await crearCuentaBancaria(contexto(db, admin, AHORA), {
      nombre: 'Concentradora Norte',
      banco: 'BBVA',
      clabe: '012345678901234567',
      desarrolloId: des.id,
      activa: true,
    })

    const oct15 = new Date('2026-10-15T18:00:00Z')
    const venta = await apartarLote(contexto(db, admin, new Date('2026-09-01T18:00:00Z')), {
      loteId: lote.id,
      clienteId: actorCliente.clienteId,
    })
    await formalizarVenta(contexto(db, admin, new Date('2026-09-01T18:00:00Z')), {
      ventaId: venta.id,
      enganche: '60,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-10-01',
    })

    // Pago 1: enganche con cuenta bancaria y referencia SPEI
    const p1 = await registrarPagoCaja(contexto(db, admin, oct15), {
      ventaId: venta.id,
      monto: '60,000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cb.id,
      referenciaExterna: 'SPEI-REF-9911',
    })

    // Pago 2: paga mensualidad 1 vencida ($20,000 capital + $500 recargo)
    await registrarPagoCaja(contexto(db, admin, oct15), {
      ventaId: venta.id,
      monto: '20,500.00',
      formaPago: 'efectivo',
    })

    // Pago 3: parcialidad que luego se cancela
    const p3 = await registrarPagoCaja(contexto(db, admin, oct15), {
      ventaId: venta.id,
      monto: '1,000.00',
      formaPago: 'efectivo',
    })
    await cancelarPago(contexto(db, admin, oct15), { pagoId: p3.pago.id, motivo: 'Error de captura en ventanilla' })

    // Verificar capitalCubiertoPrecioCentavos NO infla progreso con los $500 de recargo
    const ec = await obtenerEstadoCuentaVenta(contexto(db, admin, oct15), venta.id)
    expect(ec.resumen.totalPagadoVigenteCentavos).toBe(8_050_000)
    expect(ec.resumen.capitalCubiertoPrecioCentavos).toBe(8_000_000)
    const p1EnEc = ec.pagos.find((p) => p.id === p1.pago.id)
    expect(p1EnEc?.cuentaBancariaNombre).toBe('Concentradora Norte')
    expect(p1EnEc?.cuentaBanco).toBe('BBVA')

    // Filtros y paginación en listarPagosReportePaginado
    const porRef = await listarPagosReportePaginado(contexto(db, admin, oct15), { busqueda: 'SPEI-REF-9911' })
    expect(porRef.total).toBe(1)
    expect(porRef.pagos[0]?.id).toBe(p1.pago.id)

    const soloCancelados = await listarPagosReportePaginado(contexto(db, admin, oct15), { estado: 'cancelado' })
    expect(soloCancelados.total).toBe(1)
    expect(soloCancelados.pagos[0]?.id).toBe(p3.pago.id)

    const paginado = await listarPagosReportePaginado(contexto(db, admin, oct15), { origen: 'caja', porPagina: 10, pagina: 1 })
    expect(paginado.total).toBe(3)
    expect(paginado.totalPaginas).toBe(1)

    // exportarCuotasPendientesCsv con soloVencidas=true excluye cuotas futuras (nov 2026+)
    const csvTodas = await exportarCuotasPendientesCsv(contexto(db, admin, oct15), { desarrolloId: des.id })
    const csvVencidas = await exportarCuotasPendientesCsv(contexto(db, admin, oct15), { desarrolloId: des.id, soloVencidas: true })
    expect(csvTodas.filas).toBe(11)
    expect(csvVencidas.filas).toBe(0)
    expect(await db.select().from(pagos)).toHaveLength(3)
  })
})
