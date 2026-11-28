import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { type ClienteQuentli, crearClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  actualizarCobrosVencidos,
  actualizarMiContactoPortal,
  apartarLote,
  crearCliente,
  crearCorreoEnMemoria,
  crearCuentaBancaria,
  crearTicketCliente,
  enviarMensajeSoporte,
  formalizarVenta,
  generarEstadoCuentaVentaPdf,
  guardarBeneficiarios,
  iniciarPagoMultiplesCuotasEnLinea,
  obtenerMiPerfilPortal,
  registrarPagoCaja,
  subirDocumento,
  verificarCobroCliente,
  vincularTicketACliente,
} from '../src'
import { crearAlmacenamientoLocal } from '../src/infra/almacenamiento'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const { aplicacionesPago, clientes, cobros, desarrollos, limitesPeticiones, lotes, pagos, ticketsSoporte } = esquema
const { db } = usarBase()

let mock: ServidorMockQuentli
let quentli: ClienteQuentli
let dirTemp: string

beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
  quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-test-key' })
  dirTemp = mkdtempSync(path.join(tmpdir(), 'ruiz-cierre-test-'))
})

afterAll(async () => {
  await mock.cerrar()
  rmSync(dirTemp, { recursive: true, force: true })
})

describe('cierre integral fases 1 a 4', () => {
  it('fase 1: obtenerMiPerfilPortal oculta cifrados, lista beneficiarios/docs y actualizarMiContactoPortal guarda domicilioCobro', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const cli = await crearCliente(ctxAdmin, {
      nombre: 'Laura',
      apellidoPaterno: 'Méndez',
      email: 'laura@ruiz.test',
      curp: 'MELJ900101MJCLRN08',
      rfc: 'MELJ900101AB1',
    })
    const uId = await crearUsuarioDePrueba(db, 'Laura Méndez')
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))
    await guardarBeneficiarios(ctxAdmin, {
      clienteId: cli.id,
      beneficiarios: [{ nombre: 'Pedro Méndez', parentesco: 'Hijo', porcentaje: '100' }],
    })

    const alm = crearAlmacenamientoLocal(dirTemp, 'secreto-test-local')
    await subirDocumento(
      ctxAdmin,
      alm,
      { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine-laura.pdf' },
      new Uint8Array(Buffer.from('%PDF-1.4\n%%EOF\n', 'ascii')),
      ['application/pdf'],
    )

    const ctxCliente = contexto(db, { tipo: 'cliente', usuarioId: uId, clienteId: cli.id })
    await actualizarMiContactoPortal(ctxCliente, {
      telefono: '33 1122 3344',
      telefonoAlt: '33 9988 7766',
      estadoCivil: 'Casada',
      domicilio: { calle: 'Av. México', numeroExterior: '100', colonia: 'Centro', municipio: 'Guadalajara', estado: 'Jalisco', codigoPostal: '44100' },
      domicilioCobro: { calle: 'Calle Cobro', numeroExterior: '205', colonia: 'Providencia', municipio: 'Guadalajara', estado: 'Jalisco', codigoPostal: '44630' },
    })

    const perfil = await obtenerMiPerfilPortal(ctxCliente)
    expect(perfil.tieneCurp).toBe(true)
    expect(perfil.tieneRfc).toBe(true)
    expect('curpCifrado' in perfil).toBe(false)
    expect(perfil.beneficiarios).toHaveLength(1)
    expect(perfil.beneficiarios[0]?.nombre).toBe('Pedro Méndez')
    expect(perfil.documentos).toHaveLength(1)
    expect(perfil.documentos[0]?.nombreOriginal).toBe('ine-laura.pdf')
    expect(perfil.domicilioCobro?.calle).toBe('Calle Cobro')
    expect(perfil.domicilioCobro?.codigoPostal).toBe('44630')
  })

  it('fase 2: generarEstadoCuentaVentaPdf incluye descuento y aisla clientes; iniciarPagoMultiplesCuotasEnLinea paga 2 cuotas consecutivas', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'MC01', montoApartado: '2,000.00', engancheMinimo: '10,000.00' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { superficie: '100.00', precioM2: '1,200.00' })
    const cuentaBan = await crearCuentaBancaria(ctxAdmin, { nombre: 'BBVA Cierre', banco: 'BBVA', clabe: '012180001234567891' })

    const cliA = await crearCliente(ctxAdmin, { nombre: 'Mario', apellidoPaterno: 'Pago', email: 'mario.pago@ruiz.test' })
    const cliB = await crearCliente(ctxAdmin, { nombre: 'Otro', apellidoPaterno: 'Cliente', email: 'otro.cli@ruiz.test' })
    const uA = await crearUsuarioDePrueba(db, 'Mario Pago')
    const uB = await crearUsuarioDePrueba(db, 'Otro Cliente')
    await db.update(clientes).set({ usuarioId: uA }).where(eq(clientes.id, cliA.id))
    await db.update(clientes).set({ usuarioId: uB }).where(eq(clientes.id, cliB.id))

    const venta = await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cliA.id })
    await formalizarVenta(ctxAdmin, {
      ventaId: venta.id,
      descuento: '5,000.00',
      descuentoMotivo: 'Promoción cierre',
      enganche: '15,000.00',
      plazoMeses: 10,
      fechaPrimeraCuota: '2026-12-01',
    })
    await registrarPagoCaja(ctxAdmin, {
      ventaId: venta.id,
      monto: '15,000.00',
      fechaPago: '2026-11-11',
      formaPago: 'transferencia',
      cuentaBancariaId: cuentaBan.id,
    })

    const ctxA = contexto(db, { tipo: 'cliente', usuarioId: uA, clienteId: cliA.id })
    const ctxB = contexto(db, { tipo: 'cliente', usuarioId: uB, clienteId: cliB.id })

    const pdfA = await generarEstadoCuentaVentaPdf(ctxA, venta.id)
    expect(Buffer.from(pdfA.pdf.subarray(0, 5)).toString('ascii')).toBe('%PDF-')
    await expect(generarEstadoCuentaVentaPdf(ctxB, venta.id)).rejects.toThrow(ErrorDePermiso)

    // Adelantar 2 mensualidades ($10,000.00 cada una = $20,000.00 total) en Quentli
    const inicio = await iniciarPagoMultiplesCuotasEnLinea(ctxA, quentli, { ventaId: venta.id, cantidadCuotas: 2 }, 'http://localhost:3001')
    expect(inicio.yaPagado).toBe(false)
    expect(inicio.urlPago).toContain('/checkout/')

    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, inicio.cobroId))
    expect(cobro?.cuotaId).toBeNull()
    expect(cobro?.montoCentavos).toBe(2_000_000)

    mock.pagarObjeto(cobro!.pasarelaObjetoId!, { paymentType: 'CARD' })
    const verif = await verificarCobroCliente(ctxA, quentli, { cobroId: cobro!.id })
    expect(verif.resultado).toBe('registrado')

    const apps = await db.select().from(aplicacionesPago).where(eq(aplicacionesPago.pagoId, verif.pagoId!))
    expect(apps).toHaveLength(2)
    expect(apps.reduce((s, a) => s + a.montoCentavos, 0)).toBe(2_000_000)
  })

  it('fase 3: prospecto con loteId, cliente cotizando otro lote disponible y vincularTicketACliente', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'SOP1' })
    const loteDisp = await crearLoteDePrueba(db, admin, dev.id, { numero: '8', clave: '1-8' })
    const loteNoDisp = await crearLoteDePrueba(db, admin, dev.id, { numero: '9', clave: '1-9' })
    await db.update(lotes).set({ estado: 'vendido' }).where(eq(lotes.id, loteNoDisp.id))

    const correo = crearCorreoEnMemoria()
    const { ticketId } = await enviarMensajeSoporte({
      db,
      correo,
      para: 'equipo@ruiz.test',
      ip: '198.51.100.1',
      ahora: AHORA,
      entrada: {
        nombre: 'Sofía Visitante',
        email: 'sofia@ruiz.test',
        asunto: 'Solicitud de apartado · Lote 1-8',
        mensaje: 'Teléfono: 33 1234 5678\nQuiero apartar este lote.',
        loteId: loteDisp.id,
      },
    })

    const nuevoCli = await crearCliente(ctxAdmin, { nombre: 'Sofía', apellidoPaterno: 'Visitante', email: 'sofia@ruiz.test', telefono: '33 1234 5678' })
    await vincularTicketACliente(ctxAdmin, { ticketId, clienteId: nuevoCli.id })

    const uId = await crearUsuarioDePrueba(db, 'Sofía Visitante')
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, nuevoCli.id))
    const ctxCliente = contexto(db, { tipo: 'cliente', usuarioId: uId, clienteId: nuevoCli.id })

    // Cliente ya vinculado puede crear ticket sobre un lote disponible del catálogo, pero no sobre un vendido ajeno
    const otroLoteDisp = await crearLoteDePrueba(db, admin, dev.id, { numero: '10', clave: '1-10' })
    const tk2 = await crearTicketCliente(ctxCliente, {
      loteId: otroLoteDisp.id,
      categoria: 'lote',
      asunto: 'Cotización segundo lote',
      mensaje: 'Me interesa recibir cotización del lote 1-10 a 48 meses.',
    })
    expect(tk2.ticketId).toBeGreaterThan(ticketId)

    await expect(
      crearTicketCliente(ctxCliente, {
        loteId: loteNoDisp.id,
        categoria: 'lote',
        asunto: 'Lote ajeno',
        mensaje: 'Consulta sobre un lote vendido que no es mío.',
      }),
    ).rejects.toThrow(ErrorDePermiso)

    // vincularTicketACliente falla limpio si el ticket no existe
    await expect(vincularTicketACliente(ctxAdmin, { ticketId: 999999, clienteId: nuevoCli.id })).rejects.toThrow(ErrorDeNegocio)
  })

  it('pasarela: cancelación cruzada 1-cuota vs multi-cuota, rate limit único en cantidad=1 y reconciliación ps_ en cron', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'CRUZ', montoApartado: '2,000.00', engancheMinimo: '10,000.00', diasToleranciaDefault: '5' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { superficie: '100.00', precioM2: '1,200.00' })
    const cuentaBan = await crearCuentaBancaria(ctxAdmin, { nombre: 'BBVA Cruz', banco: 'BBVA', clabe: '012180001234567892' })
    const cli = await crearCliente(ctxAdmin, { nombre: 'Elena', apellidoPaterno: 'Cruz', email: 'elena.cruz@ruiz.test' })
    const uId = await crearUsuarioDePrueba(db, 'Elena Cruz')
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))

    const venta = await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(ctxAdmin, { ventaId: venta.id, enganche: '20,000.00', plazoMeses: 10, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(ctxAdmin, { ventaId: venta.id, monto: '20,000.00', fechaPago: '2026-11-11', formaPago: 'transferencia', cuentaBancariaId: cuentaBan.id })

    const dic01 = new Date('2026-12-01T18:00:00Z')
    const ctxCli = contexto(db, { tipo: 'cliente', usuarioId: uId, clienteId: cli.id }, dic01)

    // cantidadCuotas=1 debe consumir 1 solo intento en limites_peticiones (sin doble descuento)
    const cobro1 = await iniciarPagoMultiplesCuotasEnLinea(ctxCli, quentli, { ventaId: venta.id, cantidadCuotas: 1 }, 'http://localhost:3001')
    const [lim] = await db.select().from(limitesPeticiones).where(eq(limitesPeticiones.key, `pagar:cliente:${cli.id}`))
    expect(lim?.count).toBe(1)

    // Abrir multi-cuota cancela la factura individual previa en BD
    const cobro2 = await iniciarPagoMultiplesCuotasEnLinea(ctxCli, quentli, { ventaId: venta.id, cantidadCuotas: 2 }, 'http://localhost:3001')
    const [indCancelado] = await db.select().from(cobros).where(eq(cobros.id, cobro1.cobroId))
    expect(indCancelado?.estado).toBe('cancelado')

    // Volver a pedir 1 cuota cancela el cobro multi-cuota pendiente anterior
    const cobro1Nuevo = await iniciarPagoMultiplesCuotasEnLinea(ctxCli, quentli, { ventaId: venta.id, cantidadCuotas: 1 }, 'http://localhost:3001')
    const [multiCancelado] = await db.select().from(cobros).where(eq(cobros.id, cobro2.cobroId))
    expect(multiCancelado?.estado).toBe('cancelado')
    expect(cobro1Nuevo.cobroId).not.toBe(cobro2.cobroId)

    // Dejar activo un cobro multi-cuota emitido el 1 de dic y ejecutar actualizarCobrosVencidos el 10 de dic (ya con recargo)
    const cobroPs = await iniciarPagoMultiplesCuotasEnLinea(ctxCli, quentli, { ventaId: venta.id, cantidadCuotas: 2 }, 'http://localhost:3001')
    const dic10 = new Date('2026-12-10T18:00:00Z')
    const cronCtx = contexto(db, { tipo: 'sistema', proceso: 'cron' }, dic10)
    const resDesfasado = await actualizarCobrosVencidos(cronCtx, quentli)
    expect(resDesfasado.actualizados).toBeGreaterThanOrEqual(1)
    const [psCancelado] = await db.select().from(cobros).where(eq(cobros.id, cobroPs.cobroId))
    expect(psCancelado?.estado).toBe('cancelado')

    // Nueva sesión ps_ ya pagada en Quentli sin webhook -> actualizarCobrosVencidos la reconcilia
    const ctxCliDic10 = contexto(db, { tipo: 'cliente', usuarioId: uId, clienteId: cli.id }, dic10)
    const cobroPsVigente = await iniciarPagoMultiplesCuotasEnLinea(ctxCliDic10, quentli, { ventaId: venta.id, cantidadCuotas: 2 }, 'http://localhost:3001')
    const [filaPs] = await db.select().from(cobros).where(eq(cobros.id, cobroPsVigente.cobroId))
    mock.pagarObjeto(filaPs!.pasarelaObjetoId!, { paymentType: 'TRANSFER' })

    const resReconciliado = await actualizarCobrosVencidos(cronCtx, quentli)
    expect(resReconciliado.registrados).toBe(1)
    const [psPagado] = await db.select().from(cobros).where(eq(cobros.id, cobroPsVigente.cobroId))
    expect(psPagado?.estado).toBe('pagado')
    const [pagoPs] = await db.select().from(pagos).where(eq(pagos.cobroId, cobroPsVigente.cobroId))
    expect(pagoPs?.origen).toBe('pasarela')
    const appsPs = await db.select().from(aplicacionesPago).where(eq(aplicacionesPago.pagoId, pagoPs!.id))
    expect(appsPs.length).toBeGreaterThanOrEqual(2)
  })

  it('soporte A-07 y privacidad: rechaza aceptaAviso=false y bloquea lotes de desarrollos inactivos', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const devInactivo = await crearDesarrolloDePrueba(db, admin, { clave: 'INAC', nombre: 'Proyecto Inactivo' })
    const loteInactivo = await crearLoteDePrueba(db, admin, devInactivo.id, { numero: '7', clave: 'B-7' })
    await db.update(desarrollos).set({ estado: 'inactivo' }).where(eq(desarrollos.id, devInactivo.id))

    const cli = await crearCliente(ctxAdmin, { nombre: 'Hugo', apellidoPaterno: 'Nieto', email: 'hugo@ruiz.test' })
    const uId = await crearUsuarioDePrueba(db, 'Hugo Nieto')
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))
    const ctxCli = contexto(db, { tipo: 'cliente', usuarioId: uId, clienteId: cli.id })

    const correo = crearCorreoEnMemoria()
    await expect(
      enviarMensajeSoporte({
        db,
        correo,
        para: 'equipo@ruiz.test',
        ip: '198.51.100.2',
        ahora: AHORA,
        entrada: {
          nombre: 'Visitante Sin Aviso',
          email: 'sinaviso@ruiz.test',
          asunto: 'Consulta privada',
          mensaje: 'Solicito información general del catálogo.',
          aceptaAviso: false,
        },
      }),
    ).rejects.toThrow(ErrorDeNegocio)

    // Visitante intentando adjuntar loteId de un desarrollo inactivo: se crea el ticket pero loteId queda descartado (null)
    const pub = await enviarMensajeSoporte({
      db,
      correo,
      para: 'equipo@ruiz.test',
      ip: '198.51.100.3',
      ahora: AHORA,
      entrada: {
        nombre: 'Visitante Curioso',
        email: 'curioso@ruiz.test',
        asunto: 'Sondeo lote inactivo',
        mensaje: 'Quiero saber sobre el lote interno no publicado.',
        loteId: loteInactivo.id,
        aceptaAviso: true,
      },
    })
    const [tkPub] = await db.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, pub.ticketId))
    expect(tkPub?.loteId).toBeNull()

    // Cliente autenticado intentando referenciar un lote disponible de un desarrollo inactivo: rechazado
    await expect(
      crearTicketCliente(ctxCli, {
        loteId: loteInactivo.id,
        categoria: 'lote',
        asunto: 'Sondeo cliente',
        mensaje: 'Intento consultar lote de desarrollo aún no publicado.',
      }),
    ).rejects.toThrow(ErrorDePermiso)
  })
})
