import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  TRIGGERS_INMUTABLES_REQUERIDOS,
  actualizarSeguimientoProspecto,
  auditarIntegridadSistema,
  calcularSelloComprobante,
  cancelarPago,
  convertirCotizacionEnApartado,
  crearAlmacenamientoLocal,
  crearCliente,
  crearCotizacion,
  crearCuentaBancaria,
  descartarCotizacion,
  formalizarVenta,
  generarCotizacionPdf,
  generarReciboPagoPdf,
  listarCotizaciones,
  listarProspectos,
  obtenerCarteraVendedor,
  registrarPagoCaja,
  simularCotizacionLote,
  verificarSelloComprobante,
} from '../src'
import { contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { aplicacionesPago, clientes, cotizaciones, cuotas, lotes, pagos, prospectos, ventas } = esquema
const { db } = usarBase()

describe('Cotizador patrimonial, cartera por vendedor, blindaje de pagos e integridad', () => {
  it('1. Idempotencia en registrarPagoCaja, bloqueo de sobrepago total y referencias bancarias únicas', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const caja = await crearStaffDePrueba(db, 'cobranza_caja')
    const ctxAdmin = contexto(db, admin)
    const ctxCaja = contexto(db, caja)

    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'BLP1', montoApartado: '2,000.00', engancheMinimo: '20,000.00' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'B', numero: '1', superficie: '100.00', precioM2: '2,000.00' })
    const cli = await crearCliente(ctxAdmin, { nombre: 'Raúl', apellidoPaterno: 'Pagos', email: 'raul.pagos@ruiz.test' })
    const cuenta = await crearCuentaBancaria(ctxAdmin, {
      nombre: 'BBVA Ingresos',
      banco: 'BBVA',
      clabe: '012345678901234567',
      activa: true,
    })

    const cot = await crearCotizacion(ctxAdmin, {
      loteId: lote.id,
      porcentajeEnganche: 15,
      plazoMeses: 12,
      nombreCliente: 'Raúl',
      apellidoPaternoCliente: 'Pagos',
      telefonoCliente: '33 1111 2222',
      clienteId: cli.id,
    })
    const conv = await convertirCotizacionEnApartado(ctxAdmin, { cotizacionId: cot.id })

    // Reintento con la misma llaveIdempotencia regresa exactamente el mismo pago sin duplicar monto.
    const r1 = await registrarPagoCaja(ctxCaja, {
      ventaId: conv.venta.id,
      monto: '2,000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cuenta.id,
      referenciaExterna: 'SPEI-REF-9001',
      llaveIdempotencia: 'idem-apartado-001',
    })
    const r2 = await registrarPagoCaja(ctxCaja, {
      ventaId: conv.venta.id,
      monto: '2,000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cuenta.id,
      referenciaExterna: 'SPEI-REF-9001',
      llaveIdempotencia: 'idem-apartado-001',
    })
    expect(r2.pago.id).toBe(r1.pago.id)
    expect(await db.select().from(pagos).where(eq(pagos.ventaId, conv.venta.id))).toHaveLength(1)

    // Misma llave de idempotencia con monto diferente falla con idempotencia_conflicto.
    await expect(
      registrarPagoCaja(ctxCaja, {
        ventaId: conv.venta.id,
        monto: '1,000.00',
        formaPago: 'efectivo',
        llaveIdempotencia: 'idem-apartado-001',
      }),
    ).rejects.toThrow(ErrorDeNegocio)

    await formalizarVenta(ctxAdmin, {
      ventaId: conv.venta.id,
      enganche: '30,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })

    // Misma referencia bancaria en otro pago vigente (con distinta caja de mayúsculas/espacios) se rechaza.
    await expect(
      registrarPagoCaja(ctxCaja, {
        ventaId: conv.venta.id,
        monto: '28,000.00',
        formaPago: 'transferencia',
        cuentaBancariaId: cuenta.id,
        referenciaExterna: '  spei-ref-9001 ',
      }),
    ).rejects.toThrow('referencia bancaria ya fue registrada')

    // Monto superior al saldo total pendiente de la venta es rechazado antes de aplicar cuotas.
    await expect(
      registrarPagoCaja(ctxCaja, {
        ventaId: conv.venta.id,
        monto: '500,000.00',
        formaPago: 'efectivo',
      }),
    ).rejects.toThrow('saldo total pendiente')

    // Tras cancelar un pago anterior, la referencia bancaria vuelve a quedar libre para registrarse.
    const pagoEng = await registrarPagoCaja(ctxCaja, {
      ventaId: conv.venta.id,
      monto: '28,000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cuenta.id,
      referenciaExterna: 'SPEI-ENG-002',
    })
    await cancelarPago(ctxAdmin, { pagoId: pagoEng.pago.id, motivo: 'Captura errónea para reingreso de referencia' })
    const pagoReingresado = await registrarPagoCaja(ctxCaja, {
      ventaId: conv.venta.id,
      monto: '28,000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cuenta.id,
      referenciaExterna: 'SPEI-ENG-002',
    })
    expect(pagoReingresado.pago.estado).toBe('vigente')
  })

  it('2. El trigger diferido aplicaciones_sin_sobrepago_capital_chk impide sobrepagar el capital de una cuota en SQL', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const caja = await crearStaffDePrueba(db, 'cobranza_caja')
    const ctxAdmin = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'TRG1', montoApartado: '2,000.00', engancheMinimo: '10,000.00' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'T', numero: '1' })
    const cli = await crearCliente(ctxAdmin, { nombre: 'Sofia', apellidoPaterno: 'Trigger', email: 'sofia.trg@ruiz.test' })

    const cot = await crearCotizacion(ctxAdmin, {
      loteId: lote.id,
      enganche: '15,000.00',
      plazoMeses: 6,
      nombreCliente: 'Sofia',
      apellidoPaternoCliente: 'Trigger',
      telefonoCliente: '33 2222 3333',
      clienteId: cli.id,
    })
    const conv = await convertirCotizacionEnApartado(ctxAdmin, { cotizacionId: cot.id })
    const { pago } = await registrarPagoCaja(contexto(db, caja), {
      ventaId: conv.venta.id,
      monto: '2,000.00',
      formaPago: 'efectivo',
    })

    const [cuotaApartado] = await db
      .select()
      .from(cuotas)
      .where(and(eq(cuotas.ventaId, conv.venta.id), eq(cuotas.tipo, 'apartado')))

    await expect(
      db.transaction(async (tx) => {
        await tx.insert(aplicacionesPago).values({
          pagoId: pago.id,
          cuotaId: cuotaApartado!.id,
          concepto: 'apartado',
          montoCentavos: 100,
        })
      }),
    ).rejects.toThrow()
  })

  it('3. Sellos digitales HMAC-SHA256 validan recibos y cotizaciones contra PostgreSQL y detectan alteraciones', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const ctxAdmin = contexto(db, admin)
    const ctxVendedor = contexto(db, vendedor)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'HMAC', montoApartado: '2,000.00', engancheMinimo: '10,000.00' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'H', numero: '1' })

    const cot = await crearCotizacion(ctxVendedor, {
      loteId: lote.id,
      porcentajeEnganche: 20,
      plazoMeses: 24,
      nombreCliente: 'Diego',
      apellidoPaternoCliente: 'Sello',
      telefonoCliente: '33 4444 5555',
      emailCliente: 'diego.sello@ruiz.test',
    })

    const selloCot = calcularSelloComprobante({
      tipo: 'cotizacion',
      folioId: cot.id,
      referenciaId: cot.loteId,
      montoCentavos: cot.precioFinalCentavos,
      fechaISO: cot.vigenciaHasta,
      estado: String(cot.engancheCentavos),
    })

    const vCotOk = await verificarSelloComprobante(ctxAdmin, { tipo: 'cotizacion', folioId: cot.id, sello: selloCot })
    expect(vCotOk.valido).toBe(true)
    expect(vCotOk.resumen).toContain(`Cotización #${cot.id}`)

    const vCotMal = await verificarSelloComprobante(ctxAdmin, { tipo: 'cotizacion', folioId: cot.id, sello: 'AAAA-BBBB-CCCC-DDDD' })
    expect(vCotMal.valido).toBe(false)

    const { pdf: pdfCot } = await generarCotizacionPdf(ctxVendedor, cot.id)
    expect(Buffer.from(pdfCot.slice(0, 5)).toString('ascii')).toBe('%PDF-')

    const conv = await convertirCotizacionEnApartado(ctxVendedor, { cotizacionId: cot.id })
    const { pago } = await registrarPagoCaja(ctxAdmin, {
      ventaId: conv.venta.id,
      monto: '2,000.00',
      formaPago: 'efectivo',
    })

    const selloRec = calcularSelloComprobante({
      tipo: 'recibo',
      folioId: pago.id,
      referenciaId: pago.ventaId,
      montoCentavos: pago.montoCentavos,
      fechaISO: pago.fechaPago,
      estado: pago.estado,
    })

    const vRecOk = await verificarSelloComprobante(ctxAdmin, { tipo: 'recibo', folioId: pago.id, sello: selloRec })
    expect(vRecOk.valido).toBe(true)
    expect(vRecOk.resumen).toContain(`Recibo #${pago.id}`)

    const vRecMal = await verificarSelloComprobante(ctxAdmin, { tipo: 'recibo', folioId: pago.id, sello: '0000-1111-2222-3333' })
    expect(vRecMal.valido).toBe(false)

    const { pdf: pdfRec } = await generarReciboPagoPdf(ctxAdmin, pago.id)
    expect(Buffer.from(pdfRec.slice(0, 5)).toString('ascii')).toBe('%PDF-')
  })

  it('4. Flujo completo de Cotizador, aislamiento RBAC entre vendedores externos y conversión atómica a apartado', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendA = await crearStaffDePrueba(db, 'vendedor_externo')
    const vendB = await crearStaffDePrueba(db, 'vendedor_externo')
    const ctxA = contexto(db, vendA)
    const ctxB = contexto(db, vendB)

    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'CRM1', montoApartado: '3,000.00', engancheMinimo: '20,000.00' })
    const lote1 = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'C', numero: '1', superficie: '100.00', precioM2: '3,000.00' })
    const lote2 = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'C', numero: '2', superficie: '100.00', precioM2: '3,000.00' })

    const sim = await simularCotizacionLote(ctxA, {
      loteId: lote1.id,
      porcentajeEnganche: 20,
      plazoMeses: 24,
      fechaPrimeraCuota: '2026-12-15',
    })
    expect(sim.plan.precio).toBe(30_000_000)
    expect(sim.engancheCentavos).toBe(6_000_000)
    expect(sim.plan.saldoFinanciado).toBe(24_000_000)
    expect(sim.mensualidadBaseCentavos).toBe(1_000_000)

    const cotA = await crearCotizacion(ctxA, {
      loteId: lote1.id,
      porcentajeEnganche: 20,
      plazoMeses: 24,
      fechaPrimeraCuota: '2026-12-15',
      nombreCliente: 'Valeria',
      apellidoPaternoCliente: 'Mendoza',
      telefonoCliente: '33 5555 6666',
      emailCliente: 'valeria.mendoza@ruiz.test',
    })

    // La creación generó automáticamente el prospecto en etapa 'cotizado' para vendA.
    const prosA = await listarProspectos(ctxA)
    expect(prosA).toHaveLength(1)
    expect(prosA[0]?.etapa).toBe('cotizado')

    // Aislamiento estricto hacia vendedor B.
    expect(await listarCotizaciones(ctxB)).toHaveLength(0)
    expect(await listarProspectos(ctxB)).toHaveLength(0)
    const carteraB = await obtenerCarteraVendedor(ctxB)
    expect(carteraB.kpis.cotizacionesVigentes).toBe(0)
    expect(carteraB.kpis.prospectosActivos).toBe(0)

    await expect(generarCotizacionPdf(ctxB, cotA.id)).rejects.toThrow(ErrorDePermiso)
    await expect(convertirCotizacionEnApartado(ctxB, { cotizacionId: cotA.id })).rejects.toThrow(ErrorDePermiso)
    await expect(descartarCotizacion(ctxB, { cotizacionId: cotA.id, motivo: 'Intento cruzado' })).rejects.toThrow(ErrorDePermiso)
    await expect(
      actualizarSeguimientoProspecto(ctxB, { prospectoId: prosA[0]!.id, etapa: 'recorrido', notas: 'No autorizado' }),
    ).rejects.toThrow(ErrorDePermiso)

    // Conversión atómica de vendA -> cliente + venta apartada con términos propuestos + lote apartado + prospecto ganado.
    const conv = await convertirCotizacionEnApartado(ctxA, { cotizacionId: cotA.id })
    expect(conv.venta.estado).toBe('apartada')
    expect(conv.venta.enganchePropuestoCentavos).toBe(6_000_000)
    expect(conv.venta.plazoMesesPropuesto).toBe(24)

    const [cotAct] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, cotA.id))
    const [prosAct] = await db.select().from(prospectos).where(eq(prospectos.id, prosA[0]!.id))
    const [loteAct] = await db.select().from(lotes).where(eq(lotes.id, lote1.id))
    expect(cotAct?.estado).toBe('convertida_apartado')
    expect(cotAct?.ventaConvertidaId).toBe(conv.venta.id)
    expect(prosAct?.etapa).toBe('ganado')
    expect(prosAct?.clienteConvertidoId).toBe(conv.clienteId)
    expect(loteAct?.estado).toBe('apartado')

    // Segunda cotización que luego se descarta no puede convertirse en apartado.
    const cot2 = await crearCotizacion(ctxA, {
      loteId: lote2.id,
      porcentajeEnganche: 15,
      plazoMeses: 12,
      nombreCliente: 'Omar',
      apellidoPaternoCliente: 'Descartado',
      telefonoCliente: '33 7777 8888',
    })
    const desc2 = await descartarCotizacion(ctxA, { cotizacionId: cot2.id, motivo: 'Eligió otro lote' })
    expect(desc2.estado).toBe('descartada')
    await expect(convertirCotizacionEnApartado(ctxA, { cotizacionId: cot2.id })).rejects.toThrow('descartada')

    const carteraA = await obtenerCarteraVendedor(ctxA)
    expect(carteraA.kpis.apartadosVigentes).toBe(1)
    expect(carteraA.kpis.tasaConversionPct).toBe(50)
  })

  it('5. auditarIntegridadSistema valida los 6 frentes en verde y detecta corrupción PII o de inventario', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const almacenamiento = crearAlmacenamientoLocal('/tmp/ruiz-no-docs-test', 'secreto-auditoria-6-frentes-ok')

    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'AUD6', montoApartado: '2,000.00', engancheMinimo: '10,000.00' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'A', numero: '9' })
    const cli = await crearCliente(ctxAdmin, {
      nombre: 'Patricia',
      apellidoPaterno: 'Auditada',
      email: 'patricia.aud6@ruiz.test',
      curp: 'GOPJ900101MJCLLN02',
    })
    const cot = await crearCotizacion(ctxAdmin, {
      loteId: lote.id,
      porcentajeEnganche: 15,
      plazoMeses: 12,
      nombreCliente: 'Patricia',
      apellidoPaternoCliente: 'Auditada',
      telefonoCliente: '33 8888 9999',
      clienteId: cli.id,
    })
    const conv = await convertirCotizacionEnApartado(ctxAdmin, { cotizacionId: cot.id })
    await registrarPagoCaja(ctxAdmin, { ventaId: conv.venta.id, monto: '2,000.00', formaPago: 'efectivo' })

    const sano = await auditarIntegridadSistema(ctxAdmin, almacenamiento)
    expect(sano.ok).toBe(true)
    expect(sano.triggersActivos).toEqual([...TRIGGERS_INMUTABLES_REQUERIDOS])
    expect(sano.triggersFaltantes).toEqual([])
    expect(sano.cuadraturaPagos.pagosVerificados).toBeGreaterThanOrEqual(1)
    expect(sano.cuadraturaPagos.pagosDescuadrados).toEqual([])
    expect(sano.cuadraturaVentas.anomalias).toEqual([])
    expect(sano.coherenciaInventario.lotesConAnomalia).toEqual([])
    expect(sano.criptografiaPii.clientesVerificados).toBe(1)
    expect(sano.criptografiaPii.clientesCorruptos).toEqual([])

    // Corrupción directa en BD: 1) índice HMAC inconsistente en PII + 2) lote disponible con venta vigente.
    await db.update(clientes).set({ curpIndice: 'indice_corrupto_manipulado' }).where(eq(clientes.id, cli.id))
    await db.update(lotes).set({ estado: 'disponible' }).where(eq(lotes.id, lote.id))

    const corrupto = await auditarIntegridadSistema(ctxAdmin, almacenamiento)
    expect(corrupto.ok).toBe(false)
    expect(corrupto.criptografiaPii.clientesCorruptos).toEqual([
      { clienteId: cli.id, campo: 'curp', motivo: 'indice_inconsistente' },
    ])
    expect(corrupto.coherenciaInventario.lotesConAnomalia.length).toBeGreaterThanOrEqual(1)

    // Restaurar ventas para dejar estado consistente antes del cleanup automático.
    expect((await db.select().from(ventas).where(eq(ventas.id, conv.venta.id))).length).toBe(1)
  })
})
