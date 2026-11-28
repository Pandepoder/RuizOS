import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ErrorDePermiso, type Actor } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, estadoEfectivoLote, hoyMx } from '@ruiz/dominio'
import { crearClienteQuentli, verificarFirmaWebhookQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  AVISO_PRIVACIDAD_ACTUAL,
  aceptarInvitacionPortal,
  actualizarMiContactoPortal,
  alternarPlantillaContrato,
  apartarLote,
  atenderSolicitudArco,
  auditarIntegridadSistema,
  bloquearLote,
  cancelarCargoExtra,
  crearAlmacenamientoLocal,
  crearCargoExtra,
  crearCliente,
  crearConvenio,
  crearCorreoEnMemoria,
  crearCotizacion,
  crearOpcionesLogger,
  crearPlantillaContrato,
  crearProspecto,
  crearSolicitudArco,
  crearTicketCliente,
  crearInvitacionPortal,
  convertirCotizacionEnApartado,
  desbloquearLote,
  ejecutarCancelacionArco,
  exportarPaqueteArco,
  extenderVigenciaBloqueo,
  extenderVigenciaCotizacion,
  extenderVigenciaVenta,
  formalizarVenta,
  generarContratoVenta,
  iniciarPagoMultiplesCuotasEnLinea,
  listarCotizaciones,
  listarLotesGlobal,
  listarMisPagosPortal,
  obtenerCatalogoPublico,
  obtenerLote,
  obtenerLotePublicoDisponible,
  registrarPagoCaja,
  subirContratoFirmado,
  subirDocumento,
  traspasarVenta,
  vencerApartados,
} from '../src'
import {
  AHORA,
  LLAVE_PRUEBA_HMAC,
  contexto,
  crearDesarrolloDePrueba,
  crearLoteDePrueba,
  crearStaffDePrueba,
  crearUsuarioDePrueba,
  usarBase,
} from './apoyo'

const {
  auditLog,
  clientes,
  cobros,
  cotizaciones,
  desarrollos,
  documentos,
  invitacionesPortal,
  limitesPeticiones,
  lotes,
  mensajesSoporte,
  prospectos,
  ticketsSoporte,
  ventas,
  verificaciones,
} = esquema

describe('Oleada 2.5 — Estabilización integral, solo personal libera lotes, saldos pendientes y solo admin vigencias', () => {
  const { db } = usarBase()
  let mock: ServidorMockQuentli

  beforeAll(async () => {
    mock = await iniciarMockQuentli(0)
  })

  afterAll(async () => {
    await mock.cerrar()
  })

  it('1. Bloqueos y vigencias: solo admin desbloquea o aprueba extensiones/días, bloqueos vencidos no se liberan solos', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const vendedorExt = await crearStaffDePrueba(db, 'vendedor_externo')
    const des = await crearDesarrolloDePrueba(db, admin)
    const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'B', numero: '1' })
    const l2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'B', numero: '2' })

    // Vendedor no puede fijar vigencia (`dias`) ni extenderla ni desbloquear
    await expect(
      bloquearLote(contexto(db, vendedor), { loteId: l1.id, motivo: 'Cliente en revisión documental', dias: 5 }),
    ).rejects.toThrow(ErrorDePermiso)

    // Vendedor sí puede bloquear indefinidamente (sin `dias`)
    const b1 = await bloquearLote(contexto(db, vendedor), { loteId: l1.id, motivo: 'Apartado verbal en oficina' })
    expect(b1.estado).toBe('bloqueado')
    expect(b1.bloqueadoHasta).toBeNull()

    // Admin bloquea l2 con 1 día de vigencia; cuando expira sigue 'bloqueado' sin auto-liberarse
    const b2 = await bloquearLote(contexto(db, admin), { loteId: l2.id, motivo: 'Reserva temporal admin', dias: 1 })
    expect(b2.bloqueadoHasta).not.toBeNull()

    const tresDiasDespues = new Date(AHORA.getTime() + 3 * 86_400_000)
    expect(estadoEfectivoLote({ estado: 'bloqueado', bloqueadoHasta: b2.bloqueadoHasta }, tresDiasDespues)).toBe('bloqueado')

    const leido = await obtenerLote(contexto(db, admin, tresDiasDespues), l2.id)
    expect(leido.estado).toBe('bloqueado')

    // Catálogo público lo mantiene como no_disponible
    const pub = await obtenerCatalogoPublico(db, des.id, tresDiasDespues)
    expect(pub).not.toBeNull()
    const lotePub = pub!.lotes.find((x) => x.id === l2.id)
    expect(lotePub?.estado).toBe('no_disponible')
    expect(await obtenerLotePublicoDisponible(db, l2.id, tresDiasDespues)).toBeNull()

    // Solo admin puede extender vigencia y dejar bitácora; vendedor falla
    await expect(
      extenderVigenciaBloqueo(contexto(db, vendedor, tresDiasDespues), {
        loteId: l2.id,
        dias: 7,
        motivo: 'Intento sin permiso',
      }),
    ).rejects.toThrow(ErrorDePermiso)

    const extendido = await extenderVigenciaBloqueo(contexto(db, admin, tresDiasDespues), {
      loteId: l2.id,
      dias: 7,
      motivo: 'Autorizado por dirección comercial',
    })
    expect(extendido.bloqueadoHasta!.getTime()).toBeGreaterThan(tresDiasDespues.getTime())

    // Vendedor y finanzas tampoco pueden desbloquear; admin sí
    await expect(desbloquearLote(contexto(db, vendedor, tresDiasDespues), { loteId: l2.id })).rejects.toThrow(ErrorDePermiso)
    const desbloq = await desbloquearLote(contexto(db, admin, tresDiasDespues), { loteId: l2.id })
    expect(desbloq.estado).toBe('disponible')

    // Lista global expone bloqueoVencido sobre l1 según permiso (sin auto-liberar)
    await db
      .update(lotes)
      .set({ bloqueadoHasta: new Date(AHORA.getTime() - 60_000) })
      .where(eq(lotes.id, l1.id))
    const listaAdmin = await listarLotesGlobal(contexto(db, admin), {})
    expect(listaAdmin.lotes.some((x) => x.id === l1.id && x.bloqueoVencido && !x.saldoPendiente && x.motivoSaldoPendiente === null)).toBe(true)

    const listaExt = await listarLotesGlobal(contexto(db, vendedorExt), {})
    const itemExt = listaExt.lotes.find((x) => x.id === l1.id)
    expect(itemExt?.bloqueoVencido).toBe(false)
    expect(itemExt?.saldoPendiente).toBe(false)
    expect(itemExt?.motivoSaldoPendiente).toBeNull()
  })

  it('2. vencerApartados solo alerta sin liberar terreno, saldos pendientes visibles y extenderVigenciaVenta/Cotizacion solo admin', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const vendedorExt = await crearStaffDePrueba(db, 'vendedor_externo')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '30,000.00' })
    const lote = await crearLoteDePrueba(db, admin, des.id, { manzana: 'V', numero: '1' })
    const cli = await crearCliente(contexto(db, vendedor), { nombre: 'Ana', apellidoPaterno: 'Solis' })

    const cot = await crearCotizacion(contexto(db, vendedor), {
      loteId: lote.id,
      clienteId: cli.id,
      nombreCliente: 'Ana',
      apellidoPaternoCliente: 'Solis',
      telefonoCliente: '5512345678',
      enganche: '30,000.00',
      plazoMeses: 12,
      diasVigencia: 3,
    })

    const venta = await apartarLote(contexto(db, vendedor), { loteId: lote.id, clienteId: cli.id })
    const diezDiasDespues = new Date(AHORA.getTime() + 10 * 86_400_000)

    // Cron vencerApartados alerta pero NUNCA cancela ni libera el lote
    const resCron = await vencerApartados(contexto(db, { tipo: 'sistema', proceso: 'cron' }, diezDiasDespues))
    expect(resCron.vencidos).toBe(0)
    expect(resCron.alertados).toBe(1)
    expect(resCron.ventasPendientesIds).toContain(venta.id)

    const [lotePostCron] = await db.select().from(lotes).where(eq(lotes.id, lote.id))
    const [ventaPostCron] = await db.select().from(ventas).where(eq(ventas.id, venta.id))
    expect(lotePostCron?.estado).toBe('apartado')
    expect(ventaPostCron?.estado).toBe('apartada')

    // Lote aparece marcado como saldo pendiente por apartado vencido para staff con permiso interno y enmascarado para externo
    const globalAdmin = await listarLotesGlobal(contexto(db, admin, diezDiasDespues), { soloSaldoPendiente: true })
    const filaLote = globalAdmin.lotes.find((x) => x.id === lote.id)
    expect(filaLote?.saldoPendiente).toBe(true)
    expect(filaLote?.motivoSaldoPendiente).toBe('apartado_vencido')
    expect(filaLote?.ventaVigenteId).toBe(venta.id)

    const globalExt = await listarLotesGlobal(contexto(db, vendedorExt, diezDiasDespues), {})
    const filaExt = globalExt.lotes.find((x) => x.id === lote.id)
    expect(filaExt?.saldoPendiente).toBe(false)
    expect(filaExt?.motivoSaldoPendiente).toBeNull()

    // Solo admin aprueba extensión de vigencia en venta y cotización
    await expect(
      extenderVigenciaVenta(contexto(db, vendedor, diezDiasDespues), {
        ventaId: venta.id,
        tipo: 'apartado',
        horasAdicionales: 48,
        motivo: 'Intento de vendedor',
      }),
    ).rejects.toThrow(ErrorDePermiso)

    const vExt = await extenderVigenciaVenta(contexto(db, admin, diezDiasDespues), {
      ventaId: venta.id,
      tipo: 'apartado',
      horasAdicionales: 48,
      motivo: 'Prórroga aprobada por dirección',
    })
    expect(vExt.apartadoVenceAt.getTime()).toBeGreaterThan(diezDiasDespues.getTime())

    await expect(
      extenderVigenciaCotizacion(contexto(db, vendedor, diezDiasDespues), {
        cotizacionId: cot.id,
        nuevaVigenciaHasta: '2026-12-15',
        motivo: 'Intento sin permiso',
      }),
    ).rejects.toThrow(ErrorDePermiso)

    const cExt = await extenderVigenciaCotizacion(contexto(db, admin, diezDiasDespues), {
      cotizacionId: cot.id,
      nuevaVigenciaHasta: '2026-12-15',
      motivo: 'Extensión aprobada por administración',
    })
    expect(cExt.estado).toBe('vigente')
    expect(cExt.vigenciaHasta).toBe('2026-12-15')

    const bitacora = await db
      .select()
      .from(auditLog)
      .orderBy(desc(auditLog.id))
      .limit(20)
    expect(bitacora.some((b) => b.accion === 'extension_vigencia_apartado')).toBe(true)
    expect(bitacora.some((b) => b.accion === 'extension_vigencia_cotizacion')).toBe(true)
  })

  it('3. Finanzas, cotizaciones, convenios, cargos y contratos: guardas transaccionales completas', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-o25-contratos-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-o25-contratos')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const otroDes = await crearDesarrolloDePrueba(db, admin, { clave: 'OTR', nombre: 'Otro', montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'F', numero: '1' })
      const l2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'F', numero: '2' })
      const l3 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'F', numero: '3' })
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Luis', apellidoPaterno: 'Mora' })

      // Cotización vencida por fecha aparece en filtro SQL estado: 'vencida' y convertirla persiste 'vencida'
      const cotExpirada = await crearCotizacion(contexto(db, admin), {
        loteId: l1.id,
        clienteId: cli.id,
        nombreCliente: 'Luis',
        apellidoPaternoCliente: 'Mora',
        telefonoCliente: '5512345678',
        enganche: '60,000.00',
        plazoMeses: 12,
        diasVigencia: 2,
      })
      const unMesDespues = new Date(AHORA.getTime() + 30 * 86_400_000)
      const vencidas = await listarCotizaciones(contexto(db, admin, unMesDespues), { estado: 'vencida' })
      expect(vencidas.some((c) => c.id === cotExpirada.id && c.estado === 'vencida')).toBe(true)

      await expect(convertirCotizacionEnApartado(contexto(db, admin, unMesDespues), { cotizacionId: cotExpirada.id })).rejects.toThrow(
        ErrorDeNegocio,
      )
      const [cotPersistida] = await db.select().from(cotizaciones).where(eq(cotizaciones.id, cotExpirada.id))
      expect(cotPersistida?.estado).toBe('vencida')

      // Apartado >= precioLote rechazado al convertir
      const desCaro = await crearDesarrolloDePrueba(db, admin, { clave: 'CARO', nombre: 'Caro', montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const lCaro = await crearLoteDePrueba(db, admin, desCaro.id, { manzana: 'C', numero: '1' })
      const cotCara = await crearCotizacion(contexto(db, admin), {
        loteId: lCaro.id,
        clienteId: cli.id,
        nombreCliente: 'Luis',
        apellidoPaternoCliente: 'Mora',
        telefonoCliente: '5512345678',
        enganche: '60,000.00',
        plazoMeses: 6,
      })
      await db.update(desarrollos).set({ montoApartadoCentavos: 35_000_000 }).where(eq(desarrollos.id, desCaro.id))
      await expect(convertirCotizacionEnApartado(contexto(db, admin), { cotizacionId: cotCara.id })).rejects.toThrow(ErrorDeNegocio)

      // Convenio rechaza fechaInicio pasada; cancela cobro multi-cuota pendiente ps_*; registrarPagoCaja también cancela ps_*
      const oct1 = new Date('2026-10-01T18:00:00Z')
      const v = await apartarLote(contexto(db, admin, oct1), { loteId: l1.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin, oct1), { ventaId: v.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-10-01' })
      await registrarPagoCaja(contexto(db, admin, oct1), { ventaId: v.id, monto: '60,000.00', formaPago: 'efectivo' })

      const [cobroMulti1] = await db
        .insert(cobros)
        .values({
          ventaId: v.id,
          cuotaId: null,
          clienteId: cli.id,
          tipo: 'cuota',
          montoCentavos: 20_000,
          desglose: { capital: 20_000, recargo: 0, cargosExtra: 0 },
          estado: 'pendiente',
          pasarela: 'quentli',
          pasarelaObjetoId: 'ps_cancelable_caja',
        })
        .returning()

      await registrarPagoCaja(contexto(db, admin), { ventaId: v.id, monto: '20,000.00', formaPago: 'efectivo' })
      const [postCaja] = await db.select().from(cobros).where(eq(cobros.id, cobroMulti1!.id))
      expect(postCaja?.estado).toBe('cancelado')

      await expect(
        crearConvenio(contexto(db, admin, new Date('2026-11-20T18:00:00Z')), {
          ventaId: v.id,
          meses: 6,
          fechaInicio: '2026-11-10',
          recargoAcordado: '0',
          motivo: 'Intento con fecha pasada',
        }),
      ).rejects.toThrow(ErrorDeNegocio)

      const [cobroMulti2] = await db
        .insert(cobros)
        .values({
          ventaId: v.id,
          cuotaId: null,
          clienteId: cli.id,
          tipo: 'cuota',
          montoCentavos: 40_000,
          desglose: { capital: 40_000, recargo: 0, cargosExtra: 0 },
          estado: 'pendiente',
          pasarela: 'quentli',
          pasarelaObjetoId: 'ps_cancelable_convenio',
        })
        .returning()

      await crearConvenio(contexto(db, admin, new Date('2026-11-20T18:00:00Z')), {
        ventaId: v.id,
        meses: 6,
        fechaInicio: '2026-11-25',
        recargoAcordado: '0',
        motivo: 'Reestructura autorizada',
      })
      const [postConv] = await db.select().from(cobros).where(eq(cobros.id, cobroMulti2!.id))
      expect(postConv?.estado).toBe('cancelado')

      // Cargo extra por lote sobre venta liquidada rechazado; cancelarCargoExtra con pago aplicado rechazado
      const vLiq = await apartarLote(contexto(db, admin), { loteId: l2.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: vLiq.id, enganche: '60,000.00', plazoMeses: 2, fechaPrimeraCuota: '2026-12-01' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: vLiq.id, monto: '300,000.00', formaPago: 'efectivo' })

      await expect(
        crearCargoExtra(contexto(db, admin), {
          loteId: l2.id,
          concepto: 'Limpieza tardía',
          monto: '500.00',
          fechaInicio: hoyMx(AHORA),
        }),
      ).rejects.toThrow(ErrorDeNegocio)

      const vAct = await apartarLote(contexto(db, admin), { loteId: l3.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: vAct.id, enganche: '60,000.00', plazoMeses: 3, fechaPrimeraCuota: hoyMx(AHORA) })
      await registrarPagoCaja(contexto(db, admin), { ventaId: vAct.id, monto: '60,000.00', formaPago: 'efectivo' })
      const cargo = await crearCargoExtra(contexto(db, admin), {
        loteId: l3.id,
        ventaId: vAct.id,
        concepto: 'Agua potable',
        monto: '1,000.00',
        fechaInicio: hoyMx(AHORA),
      })
      await registrarPagoCaja(contexto(db, admin), { ventaId: vAct.id, monto: '81,000.00', formaPago: 'efectivo' })
      await expect(
        cancelarCargoExtra(contexto(db, admin), { cargoId: cargo.id, motivo: 'Ya tiene pago aplicado' }),
      ).rejects.toThrow(ErrorDeNegocio)

      // Plantilla de otro desarrollo o inactiva rechazada en generarContratoVenta; subirContratoFirmado rechaza doble firmado
      const plOtro = await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Otro Desarrollo',
        desarrolloId: otroDes.id,
        tipo: 'venta',
        version: 1,
        titulo: 'Contrato Otro',
        vendedorRepresentante: 'Rep Legal',
        vendedorDomicilio: 'Calle 1 Col Centro',
        vendedorEmail: 'legal@prueba.invalid',
        vendedorTelefono: '5511223344',
      })
      await expect(
        generarContratoVenta(contexto(db, admin), alm, { ventaId: vAct.id, plantillaId: plOtro.id }),
      ).rejects.toThrow(ErrorDeNegocio)

      const plOk = await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Principal',
        desarrolloId: des.id,
        tipo: 'venta',
        version: 1,
        titulo: 'Contrato Principal',
        vendedorRepresentante: 'Rep Legal',
        vendedorDomicilio: 'Calle 1 Col Centro',
        vendedorEmail: 'legal@prueba.invalid',
        vendedorTelefono: '5511223344',
      })
      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: vAct.id, plantillaId: plOk.id })
      await alternarPlantillaContrato(contexto(db, admin), { plantillaId: plOk.id, activa: false })
      await expect(
        generarContratoVenta(contexto(db, admin), alm, { ventaId: vAct.id, plantillaId: plOk.id }),
      ).rejects.toThrow(ErrorDeNegocio)

      const pdfBytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF')
      await subirContratoFirmado(contexto(db, admin), alm, { contratoId: gen.contrato.id, nombreOriginal: 'firmado1.pdf' }, pdfBytes)
      await expect(
        subirContratoFirmado(contexto(db, admin), alm, { contratoId: gen.contrato.id, nombreOriginal: 'firmado2.pdf' }, pdfBytes),
      ).rejects.toThrow(ErrorDeNegocio)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('4. Quentli timestamp estricto + ps_* cancelada + portal post-traspaso + preservar campos contacto', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
    const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'Q', numero: '1' })

    const cli1 = await crearCliente(contexto(db, admin), {
      nombre: 'TitularUno',
      apellidoPaterno: 'Lopez',
      telefono: '5511223344',
      telefonoAlt: '5599887766',
      estadoCivil: 'casado',
    })
    const u2 = await crearUsuarioDePrueba(db, 'Titular Dos')
    const cli2 = await crearCliente(contexto(db, admin), { nombre: 'TitularDos', apellidoPaterno: 'Perez', email: 't2@prueba.invalid' })
    await db.update(clientes).set({ usuarioId: u2 }).where(eq(clientes.id, cli2.id))
    const actorCli2: Actor = { tipo: 'cliente', usuarioId: u2, clienteId: cli2.id }

    // verificarFirmaWebhookQuentli con exigirTimestamp: true rechaza firma directa sin prefijo timestamp
    const ts = String(Math.floor(AHORA.getTime() / 1000))
    const cuerpo = JSON.stringify({ event_id: 'evt_1', event_type: 'PAYMENT_FINALIZED', object_id: 'inv_1' })
    const whSinPrefijo = mock.generarWebhookFirmado({
      eventoId: 'evt_1',
      eventType: 'PAYMENT_FINALIZED',
      objetoId: 'inv_1',
      secreto: 'secreto_ts_123456',
    })
    const resRechazado = verificarFirmaWebhookQuentli({
      cuerpoCrudo: whSinPrefijo.cuerpo,
      firmaHeader: whSinPrefijo.firma,
      timestampHeader: ts,
      secreto: 'secreto_ts_123456',
      ahora: AHORA,
      exigirTimestamp: true,
    })
    expect(resRechazado.valida).toBe(false)
    const whConPrefijo = mock.generarWebhookFirmado({
      eventoId: 'evt_2',
      eventType: 'PAYMENT_FINALIZED',
      objetoId: 'inv_1',
      secreto: 'secreto_ts_123456',
      timestamp: ts,
    })
    expect(
      verificarFirmaWebhookQuentli({
        cuerpoCrudo: whConPrefijo.cuerpo,
        firmaHeader: whConPrefijo.firma,
        timestampHeader: ts,
        secreto: 'secreto_ts_123456',
        ahora: AHORA,
        exigirTimestamp: true,
      }).valida,
    ).toBe(true)
    expect(cuerpo.length).toBeGreaterThan(10)

    // Titular 1 aparta, formaliza, paga mensualidad 1 y luego se traspasa a Titular 2
    const v = await apartarLote(contexto(db, admin), { loteId: l1.id, clienteId: cli1.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '60,000.00', plazoMeses: 4, fechaPrimeraCuota: '2026-12-01' })
    const pagoTitular1 = await registrarPagoCaja(contexto(db, admin), { ventaId: v.id, monto: '60,000.00', formaPago: 'efectivo' })

    await traspasarVenta(contexto(db, admin), { ventaId: v.id, clienteNuevoId: cli2.id, notas: 'Cesión notarial completa' })

    // listarMisPagosPortal para Titular 2 filtra pagos anteriores pertenecientes a Titular 1
    const misPagos = await listarMisPagosPortal(contexto(db, actorCli2))
    const cuenta = misPagos.cuentas.find((c) => c.venta.id === v.id)
    expect(cuenta).toBeDefined()
    expect(cuenta!.pagos.some((p) => p.id === pagoTitular1.pago.id)).toBe(false)

    // iniciarPagoMultiplesCuotasEnLinea descarta sesión ps_* cancelada en Quentli
    const quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'mock-key-o25' })
    const s1 = await iniciarPagoMultiplesCuotasEnLinea(contexto(db, actorCli2), quentli, { ventaId: v.id, cantidadCuotas: 2 }, 'http://localhost:3001')
    const [c1] = await db.select().from(cobros).where(and(eq(cobros.ventaId, v.id), isNull(cobros.cuotaId), eq(cobros.estado, 'pendiente')))
    mock.sesiones.set(c1!.pasarelaObjetoId!, {
      ...mock.sesiones.get(c1!.pasarelaObjetoId!)!,
      status: 'CANCELED',
    })
    const s2 = await iniciarPagoMultiplesCuotasEnLinea(contexto(db, actorCli2), quentli, { ventaId: v.id, cantidadCuotas: 2 }, 'http://localhost:3001')
    expect(s2.cobroId).not.toBe(s1.cobroId)

    // actualizarMiContactoPortal sin enviar telefonoAlt/estadoCivil conserva los previos del cliente
    await db.update(clientes).set({ telefonoAlt: '5599887766', estadoCivil: 'casado' }).where(eq(clientes.id, cli2.id))
    await actualizarMiContactoPortal(contexto(db, actorCli2), { telefono: '5510203040' })
    const [cli2Act] = await db.select().from(clientes).where(eq(clientes.id, cli2.id))
    expect(cli2Act?.telefono).toBe('5510203040')
    expect(cli2Act?.telefonoAlt).toBe('5599887766')
    expect(cli2Act?.estadoCivil).toBe('casado')
  })

  it('5. Invitaciones persistentes, ARCO supresión/exportación, logger, auditoría convenio+cargo y respaldo CLI', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-o25-arco-'))
    const dirBackups = await mkdtemp(path.join(os.tmpdir(), 'ruiz-o25-backups-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-o25-arco')
      const correo = crearCorreoEnMemoria()
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const lote = await crearLoteDePrueba(db, admin, des.id, { manzana: 'A', numero: '1' })

      // Invitaciones: intentosFallidos persiste incluso si limites_peticiones se purga entre intentos, y revoca al 3er fallo
      const cliInv = await crearCliente(contexto(db, admin), {
        nombre: 'Invitado',
        apellidoPaterno: 'Prueba',
        email: 'invitado@prueba.invalid',
        telefono: '5512349876',
      })
      const inv = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cliInv.id })
      const tokenInv = new URL(inv.urlInvitacion).searchParams.get('token')!
      const stubAuth = { api: {} } as never

      for (const codigoMalo of ['0001', '0002']) {
        await expect(
          aceptarInvitacionPortal(contexto(db, { tipo: 'sistema', proceso: 'migracion' }, AHORA), stubAuth, {
            token: tokenInv,
            password: 'ClaveSegura#2026',
            telefonoUltimos4: codigoMalo,
            aceptaAviso: true,
            aceptaFinalidadesSecundarias: false,
            avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
          }),
        ).rejects.toThrow(ErrorDeNegocio)
        // Simula purga de limites_peticiones por cron mantenimiento o expiración de Better Auth
        await db.delete(limitesPeticiones)
      }

      await expect(
        aceptarInvitacionPortal(contexto(db, { tipo: 'sistema', proceso: 'migracion' }, AHORA), stubAuth, {
          token: tokenInv,
          password: 'ClaveSegura#2026',
          telefonoUltimos4: '0003',
          aceptaAviso: true,
          aceptaFinalidadesSecundarias: false,
          avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
        }),
      ).rejects.toThrow(ErrorDeNegocio)

      const [invRow] = await db.select().from(invitacionesPortal).where(eq(invitacionesPortal.id, inv.invitacionId))
      expect(invRow?.intentosFallidos).toBe(3)
      expect(invRow?.revocadaAt).not.toBeNull()

      // Venta con convenio + cargo extra activo pasa auditarIntegridadSistema sin falso positivo de sobrepago
      const uArco = await crearUsuarioDePrueba(db, 'Cliente Arco')
      const cliArco = await crearCliente(contexto(db, admin), {
        nombre: 'Arco',
        apellidoPaterno: 'Titular',
        email: 'arco@prueba.invalid',
        telefono: '5544332211',
      })
      await db.update(clientes).set({ usuarioId: uArco, quentliCustomerId: 'cus_arco_1234' }).where(eq(clientes.id, cliArco.id))
      await db.insert(verificaciones).values({
        id: 'verif_arco_1',
        identifier: 'arco@prueba.invalid',
        value: 'arco@prueba.invalid',
        expiresAt: new Date(AHORA.getTime() + 3_600_000),
      })

      const oct1 = new Date('2026-10-01T18:00:00Z')
      const vArco = await apartarLote(contexto(db, admin, oct1), { loteId: lote.id, clienteId: cliArco.id })
      await formalizarVenta(contexto(db, admin, oct1), { ventaId: vArco.id, enganche: '60,000.00', plazoMeses: 4, fechaPrimeraCuota: '2026-10-01' })
      await registrarPagoCaja(contexto(db, admin, oct1), { ventaId: vArco.id, monto: '60,000.00', formaPago: 'efectivo' })
      await crearCargoExtra(contexto(db, admin, oct1), {
        loteId: lote.id,
        ventaId: vArco.id,
        concepto: 'Cuota vigilancia extraordinaria',
        monto: '10,000.00',
        fechaInicio: '2026-10-01',
        fechaFin: '2026-10-31',
      })
      await crearConvenio(contexto(db, admin, new Date('2026-11-20T18:00:00Z')), {
        ventaId: vArco.id,
        meses: 2,
        fechaInicio: '2026-11-25',
        recargoAcordado: '0',
        motivo: 'Convenio incluye cargo',
      })
      // Pagar toda la deuda restante del lote (capital + cargo convenido)
      await registrarPagoCaja(contexto(db, admin, new Date('2026-11-20T18:00:00Z')), {
        ventaId: vArco.id,
        monto: '250,000.00',
        formaPago: 'efectivo',
      })
      const repIntegro = await auditarIntegridadSistema(contexto(db, admin), alm)
      expect(repIntegro.ok).toBe(true)

      // Exportación ARCO omite campos internos de staff / idempotencia
      const paquete = await exportarPaqueteArco(contexto(db, admin), cliArco.id)
      const jsonPaquete = JSON.stringify(paquete)
      expect(jsonPaquete).not.toContain('registradoPor')
      expect(jsonPaquete).not.toContain('cobradorUsuarioId')
      expect(jsonPaquete).not.toContain('canceladoPor')
      expect(jsonPaquete).not.toContain('llaveIdempotencia')

      // Crear documento, ticket, mensaje y prospecto para probar supresión integral en ejecutarCancelacionArco
      await subirDocumento(contexto(db, admin), alm, {
        entidad: 'cliente',
        entidadId: cliArco.id,
        tipo: 'comprobante_domicilio',
        nombreOriginal: 'recibo-luz-secreto.pdf',
      }, new TextEncoder().encode('%PDF-1.4\n%%EOF'))
      const actorArco: Actor = { tipo: 'cliente', usuarioId: uArco, clienteId: cliArco.id }
      const ticket = await crearTicketCliente(contexto(db, actorArco), { asunto: 'Duda confidencial de domicilio', mensaje: 'Mi calle privada es Calle Secreta 99' })
      await crearProspecto(contexto(db, admin), {
        nombre: 'Arco Titular',
        email: 'arco@prueba.invalid',
        telefono: '5544332211',
        origen: 'manual',
      })

      // atenderSolicitudArco NO permite marcar cancelación como 'atendida' sin ejecutarCancelacionArco
      const solCancel = await crearSolicitudArco(contexto(db, admin), {
        clienteId: cliArco.id,
        tipo: 'cancelacion',
        descripcion: 'Solicito supresión total de mis datos personales',
      })
      await expect(
        atenderSolicitudArco(contexto(db, admin), {
          solicitudId: solCancel.id,
          estado: 'atendida',
          respuesta: 'Intento sin ejecutar supresión',
        }),
      ).rejects.toThrow(ErrorDeNegocio)

      await ejecutarCancelacionArco(contexto(db, admin), alm, {
        clienteId: cliArco.id,
        solicitudId: solCancel.id,
        motivo: 'Datos personales suprimidos y bloqueados conforme a LFPDPPP.',
      })

      const [cliAnon] = await db.select().from(clientes).where(eq(clientes.id, cliArco.id))
      expect(cliAnon?.estado).toBe('anonimizado')
      expect(cliAnon?.quentliCustomerId).toBeNull()

      const [docAnon] = await db.select().from(documentos).where(eq(documentos.entidadId, cliArco.id))
      expect(docAnon?.nombreOriginal).toBe('documento-anonimizado')

      const [tAnon] = await db.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, ticket.ticketId))
      expect(tAnon?.asunto).toBe('Ticket anonimizado')
      const [mAnon] = await db.select().from(mensajesSoporte).where(eq(mensajesSoporte.ticketId, ticket.ticketId))
      expect(mAnon?.cuerpo).toBe('[Contenido anonimizado por retención/ARCO]')

      const [pAnon] = await db.select().from(prospectos).where(eq(prospectos.email, `anonimizado-${cliArco.id}@retencion.invalid`))
      expect(pAnon?.motivoDescarte).toBeNull()

      // Logger con LOG_LEVEL="" fuera de test cae en 'info'
      const prevEnv = { nodeEnv: process.env.NODE_ENV, logLevel: process.env.LOG_LEVEL }
      try {
        process.env.NODE_ENV = 'production'
        process.env.LOG_LEVEL = ''
        expect(crearOpcionesLogger().level).toBe('info')
      } finally {
        process.env.NODE_ENV = prevEnv.nodeEnv
        if (prevEnv.logLevel === undefined) delete process.env.LOG_LEVEL
        else process.env.LOG_LEVEL = prevEnv.logLevel
      }

      // respaldo-sistema.mjs: ante fallo de pg_dump NO deja carpeta vacía residual y falla verify si manifiesto se altera
      const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
      const falloDump = spawnSync(process.execPath, [path.join(raiz, 'scripts/respaldo-sistema.mjs'), 'respaldar'], {
        cwd: raiz,
        env: {
          ...process.env,
          BACKUP_DIR: dirBackups,
          LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
          DATABASE_URL: 'postgres://invalido:invalido@host-inexistente.invalid:5432/nada',
        },
        encoding: 'utf8',
      })
      expect(falloDump.status).not.toBe(0)
      expect(await readdir(dirBackups)).toEqual([])

      const carpetaAlterada = path.join(dirBackups, 'respaldo-2026-11-26T00-00-00-000Z')
      await mkdir(carpetaAlterada, { recursive: true })
      await writeFile(
        path.join(carpetaAlterada, 'manifiesto-integridad.json'),
        JSON.stringify({ cuerpo: { baseDatos: { archivo: 'base-datos.dump', bytes: 1, sha256: '0'.repeat(64) }, almacenamiento: { archivos: [] } }, hmacSha256: 'a'.repeat(64) }),
      )
      const falloVerify = spawnSync(process.execPath, [path.join(raiz, 'scripts/respaldo-sistema.mjs'), '--verificar-solo'], {
        cwd: raiz,
        env: { ...process.env, BACKUP_DIR: dirBackups, LLAVE_HMAC: LLAVE_PRUEBA_HMAC },
        encoding: 'utf8',
      })
      expect(falloVerify.status).not.toBe(0)
    } finally {
      await rm(dir, { recursive: true, force: true })
      await rm(dirBackups, { recursive: true, force: true })
    }
  })
})
