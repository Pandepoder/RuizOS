import { ErrorDePermiso } from '@ruiz/auth'
import { describe, expect, it } from 'vitest'
import {
  actualizarEstadoTicketSoporte,
  alternarPlantillaContrato,
  apartarLote,
  crearCliente,
  crearCorreoEnMemoria,
  crearCuentaBancaria,
  crearDesarrollo,
  crearPlantillaContrato,
  crearTicketCliente,
  crearYApartarLote,
  enviarMensajeSoporte,
  exportarCuotasPendientesCsv,
  formalizarVenta,
  generarVistaPreviaPlantillaPdf,
  invitarClientesEnLote,
  listarCuotasPendientesYVencidas,
  listarEstadoPortalClientes,
  listarLotesGlobal,
  listarMisTicketsSoporte,
  listarTicketsSoporte,
  obtenerAnaliticaCobranza,
  registrarPagoCaja,
  responderTicketSoporte,
} from '../src'
import { AHORA, DESARROLLO, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { db } = usarBase()

describe('plan de mejoras ruiz-v2 (fases 1 a 4)', () => {
  it('fase 1: listarLotesGlobal filtra entre desarrollos y oculta datos internos al vendedor externo', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const externo = await crearStaffDePrueba(db, 'vendedor_externo')
    const devA = await crearDesarrolloDePrueba(db, admin, { clave: 'GLBA', nombre: 'Zona Norte' })
    const devB = await crearDesarrolloDePrueba(db, admin, { clave: 'GLBB', nombre: 'Zona Sur' })

    await crearLoteDePrueba(db, admin, devA.id, { manzana: '1', numero: '10', clave: 'ZN-10', propietario: 'Dueño Secreto', comentariosInternos: 'Nota privada' })
    await crearLoteDePrueba(db, admin, devB.id, { manzana: '2', numero: '20', clave: 'ZS-20', propietario: 'Otro Dueño' })

    const resAdmin = await listarLotesGlobal(contexto(db, admin), { busqueda: 'ZN-10' })
    expect(resAdmin.totalMostrados).toBe(1)
    expect(resAdmin.lotes[0]).toMatchObject({ clave: 'ZN-10', desarrolloNombre: 'Zona Norte', propietario: 'Dueño Secreto', comentariosInternos: 'Nota privada' })

    const resExt = await listarLotesGlobal(contexto(db, externo), { desarrolloId: String(devA.id) })
    expect(resExt.lotes[0]?.propietario).toBeNull()
    expect(resExt.lotes[0]?.comentariosInternos).toBeNull()
  })

  it('fase 2: analítica de cobranza, cartera pendiente/vencida y CSV protegido contra fórmulas', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const ctx = contexto(db, admin)
    const dev = await crearDesarrollo(ctx, DESARROLLO)
    const lote = await crearLoteDePrueba(db, admin, dev.id)
    const cli = await crearCliente(ctx, { nombre: '=Formula', apellidoPaterno: 'Segura', email: 'rep@test.local' })
    const cuenta = await crearCuentaBancaria(ctx, { nombre: 'BBVA Test', banco: 'BBVA', clabe: '012180001234567890' })

    const venta = await apartarLote(ctx, { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(ctx, {
      ventaId: venta.id,
      enganche: '15000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })
    await registrarPagoCaja(ctx, {
      ventaId: venta.id,
      monto: '2000.00',
      fechaPago: '2026-11-11',
      formaPago: 'transferencia',
      cuentaBancariaId: cuenta.id,
    })

    const analitica = await obtenerAnaliticaCobranza(ctx, { desarrolloId: String(dev.id) })
    expect(analitica.resumen.totalPagos).toBe(1)
    expect(analitica.resumen.montoTotalCentavos).toBe(200_000)
    expect(analitica.porCuenta[0]).toMatchObject({ cuentaNombre: 'BBVA Test', banco: 'BBVA', montoCentavos: 200_000 })

    const cartera = await listarCuotasPendientesYVencidas(ctx, { desarrolloId: String(dev.id) })
    expect(cartera.totalPendienteCentavos).toBeGreaterThan(0)

    const csv = await exportarCuotasPendientesCsv(ctx, { desarrolloId: String(dev.id) })
    expect(csv.csv).toContain("'=Formula Segura")
    await expect(obtenerAnaliticaCobranza(contexto(db, vendedor))).rejects.toThrow(ErrorDePermiso)
  })

  it('fase 3: plantillas de contrato, invitaciones masivas y apartado rápido con alcance propio', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const externo = await crearStaffDePrueba(db, 'vendedor_externo')
    const ctxAdmin = contexto(db, admin)
    const ctxExt = contexto(db, externo)

    const dev = await crearDesarrolloDePrueba(db, admin)
    const loteLibre = await crearLoteDePrueba(db, admin, dev.id, { numero: '5' })

    const plantilla = await crearPlantillaContrato(ctxAdmin, {
      nombre: 'Machote Pueblos',
      desarrolloId: dev.id,
      tipo: 'venta',
      version: 2,
      titulo: 'CONTRATO DE PROMESA PRUEBA',
      vendedorRepresentante: 'OTRU ASOCIADOS',
      vendedorDomicilio: 'Calle Prueba 123',
      vendedorEmail: 'legal@ruiz.test',
      vendedorTelefono: '3300000000',
    })
    const desactivada = await alternarPlantillaContrato(ctxAdmin, { plantillaId: plantilla.id, activa: false })
    expect(desactivada.activa).toBe(false)

    const preview = await generarVistaPreviaPlantillaPdf(ctxAdmin, plantilla.id)
    expect(new TextDecoder().decode(preview.pdf.subarray(0, 5))).toBe('%PDF-')

    // Invitaciones masivas + semáforo
    const c1 = await crearCliente(ctxAdmin, { nombre: 'Lucía', apellidoPaterno: 'Portal', email: 'lucia@portal.test' })
    const c2 = await crearCliente(ctxAdmin, { nombre: 'SinCorreo', apellidoPaterno: 'Uno' })
    const estados = await listarEstadoPortalClientes(ctxAdmin)
    expect(estados.find((e) => e.id === c1.id)?.estadoPortal).toBe('sin_cuenta')
    expect(estados.find((e) => e.id === c2.id)?.estadoPortal).toBe('sin_email')

    const correo = crearCorreoEnMemoria()
    const batch = await invitarClientesEnLote(ctxAdmin, correo, 'http://localhost:3001', { clienteIds: [c1.id, c2.id] })
    expect(batch.enviadas).toBe(1)
    expect(batch.omitidas).toBe(1)
    expect(correo.enviados).toHaveLength(1)

    // Apartado rápido atómico de vendedor_externo
    const { venta } = await crearYApartarLote(ctxExt, {
      loteId: loteLibre.id,
      nombre: 'Prospecto',
      apellidoPaterno: 'Externo',
      email: 'ext.cli@test.local',
      telefono: '33 1234 5678',
    })
    expect(venta.origen).toBe('vendedor_externo')
    expect(venta.vendedorUsuarioId).toBe(externo.usuarioId)
  })

  it('fase 4: tickets persistentes de visitante, cliente autenticado y bandeja staff con ACL', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const externo = await crearStaffDePrueba(db, 'vendedor_externo')
    const ctxAdmin = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, dev.id)
    const cli = await crearCliente(ctxAdmin, { nombre: 'Cliente', apellidoPaterno: 'Ticket', email: 'cli.tk@test.local' })
    const otroCli = await crearCliente(ctxAdmin, { nombre: 'Otro', apellidoPaterno: 'Ticket', email: 'otro.tk@test.local' })
    const uCli = await crearUsuarioDePrueba(db, 'Cliente Ticket')
    const uOtro = await crearUsuarioDePrueba(db, 'Otro Ticket')
    await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cli.id })

    const correo = crearCorreoEnMemoria()
    const pub = await enviarMensajeSoporte({
      db,
      correo,
      para: 'soporte@ruiz.test',
      ip: '127.0.0.1',
      ahora: AHORA,
      entrada: { nombre: 'Visitante', email: 'vis@test.local', asunto: 'Información de lotes', mensaje: 'Quisiera agendar recorrido presencial.' },
    })
    expect(pub.ticketId).toBeGreaterThan(0)

    const ctxCliente = contexto(db, { tipo: 'cliente', usuarioId: uCli, clienteId: cli.id })
    const ctxOtroCliente = contexto(db, { tipo: 'cliente', usuarioId: uOtro, clienteId: otroCli.id })

    const tk = await crearTicketCliente(ctxCliente, {
      loteId: lote.id,
      categoria: 'pagos',
      asunto: 'Duda de estado de cuenta',
      mensaje: 'Por favor confirmar recepción de mi apartado.',
    })
    // Otro cliente no puede abrir ticket ligado a un lote ajeno ni responder ticket ajeno
    await expect(
      crearTicketCliente(ctxOtroCliente, { loteId: lote.id, categoria: 'pagos', asunto: 'Intento ajeno', mensaje: 'No es mi lote.' }),
    ).rejects.toThrow(ErrorDePermiso)
    await expect(responderTicketSoporte(ctxOtroCliente, { ticketId: tk.ticketId, mensaje: 'Intento intruso' })).rejects.toThrow(ErrorDePermiso)

    // Staff responde -> pasa a en_revision automáticamente; vendedor externo no tiene atender_soporte
    await expect(listarTicketsSoporte(contexto(db, externo))).rejects.toThrow(ErrorDePermiso)
    const bandeja = await listarTicketsSoporte(ctxAdmin)
    expect(bandeja.length).toBeGreaterThanOrEqual(2)

    await responderTicketSoporte(ctxAdmin, { ticketId: tk.ticketId, mensaje: 'Apartado confirmado en sistema.' })
    const mis = await listarMisTicketsSoporte(ctxCliente)
    expect(mis[0]?.estado).toBe('en_revision')
    expect(mis[0]?.mensajes).toHaveLength(2)

    await actualizarEstadoTicketSoporte(ctxAdmin, { ticketId: tk.ticketId, estado: 'cerrado' })
    await expect(responderTicketSoporte(ctxCliente, { ticketId: tk.ticketId, mensaje: 'Ya cerrado' })).rejects.toThrow()
  })
})
