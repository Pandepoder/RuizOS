import { ErrorDePermiso } from '@ruiz/auth'
import { crearAuth } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, POLITICA_RECARGO_ACTUAL, type FechaISO, calcularSaldoCuota } from '@ruiz/dominio'
import { eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import {
  apartarLote,
  asignarRolStaff,
  cancelarConvenio,
  cancelarPago,
  cancelarVenta,
  cargarEstadoCuentaEnDb,
  crearCliente,
  crearConvenio,
  crearCorreoEnMemoria,
  crearInvitacionPortal,
  editarCliente,
  ejecutarJob,
  formalizarVenta,
  listarClientes,
  normalizarIp,
  obtenerCatalogoPublico,
  registrarPagoCaja,
} from '../../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from '../apoyo'

const { ajustes, clientes, cuotas, desarrollos, jobRuns, ventas } = esquema
const { db } = usarBase()

describe('Regresión de auditorías (C, A, M, N)', () => {
  it('C-03, C-04 y M-04: staff no crea clientes fantasma, usuario no cambia rol, sin registro abierto', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const nuevoU = await crearUsuarioDePrueba(db, 'Colaborador Nuevo')
    await asignarRolStaff(contexto(db, admin), { usuarioId: nuevoU, rol: 'cobranza_caja' })
    expect(await db.select().from(clientes)).toHaveLength(0)

    const cli = await crearCliente(contexto(db, admin), { nombre: 'Cliente', apellidoPaterno: 'Real' })
    await expect(editarCliente(contexto(db, admin), { id: cli.id, rol: 'admin' })).rejects.toThrow(ZodError)

    const authPortal = crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: 'secreto-pruebas-portal-32-caracteres-ok' })
    const res = await authPortal.handler(
      new Request('http://localhost:3001/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'atacante@ejemplo.com', password: 'PasswordSegura1234', name: 'Atacante' }),
      }),
    )
    expect(res.status).toBeGreaterThanOrEqual(400)
  })

  it('C-05, A-11 y A-12: vendedor externo limitado a sus propios expedientes y sin invitación abierta', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor1 = await crearStaffDePrueba(db, 'vendedor_externo')
    const vendedor2 = await crearStaffDePrueba(db, 'vendedor_externo')

    const c1 = await crearCliente(contexto(db, vendedor1), { nombre: 'Propio', apellidoPaterno: 'Uno', email: 'uno@ruiz.test' })
    await crearCliente(contexto(db, vendedor2), { nombre: 'Ajeno', apellidoPaterno: 'Dos', email: 'dos@ruiz.test' })

    const listaV1 = await listarClientes(contexto(db, vendedor1))
    expect(listaV1.map((x) => x.id)).toEqual([c1.id])

    await expect(crearInvitacionPortal(contexto(db, vendedor1), crearCorreoEnMemoria(), 'http://localhost:3001', { clienteId: c1.id })).rejects.toThrow(ErrorDePermiso)
    await expect(crearInvitacionPortal(contexto(db, admin), crearCorreoEnMemoria(), 'http://localhost:3001', { clienteId: 999999 })).rejects.toThrow(ErrorDeNegocio)

    const des = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, des.id)
    const v = await apartarLote(contexto(db, vendedor1), { loteId: lote.id, clienteId: c1.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    await expect(cancelarVenta(contexto(db, vendedor1), { ventaId: v.id, motivo: 'Intento cancelar' })).rejects.toThrow(ErrorDePermiso)
  })

  it('C-07 y A-03: formalización y estado de cuenta nunca mezclan pagos de otra venta; paridad exacta dominio vs DB', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
    const loteA = await crearLoteDePrueba(db, admin, des.id, { manzana: 'A', numero: '1' })
    const loteB = await crearLoteDePrueba(db, admin, des.id, { manzana: 'A', numero: '2' })
    const cliA = await crearCliente(contexto(db, admin), { nombre: 'Cliente', apellidoPaterno: 'Tres' })
    const cliB = await crearCliente(contexto(db, admin), { nombre: 'Cliente', apellidoPaterno: 'TreintaYUno' })

    const v3 = await apartarLote(contexto(db, admin), { loteId: loteA.id, clienteId: cliA.id })
    const v31 = await apartarLote(contexto(db, admin), { loteId: loteB.id, clienteId: cliB.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v3.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    await formalizarVenta(contexto(db, admin), { ventaId: v31.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v31.id, monto: '22,000.00', formaPago: 'efectivo' })

    const dic20 = new Date('2026-12-20T18:00:00Z')
    const ec3 = await cargarEstadoCuentaEnDb(db, v3.id, dic20)
    const dicCuota = ec3.saldos.find((s) => s.tipo === 'mensualidad' && s.numero === 1)!

    const saldoDominio = calcularSaldoCuota({
      cuota: {
        id: dicCuota.cuotaId,
        tipo: 'mensualidad',
        numero: 1,
        fechaVencimiento: '2026-12-01' as FechaISO,
        montoCentavos: dicCuota.capitalOriginalCentavos,
      },
      hoy: '2026-12-20' as FechaISO,
      diasTolerancia: 0,
      politicaRecargo: POLITICA_RECARGO_ACTUAL,
      cargosExtra: [],
      aplicaciones: [],
      ajustes: [],
    })
    expect(dicCuota.recargoPendienteCentavos).toBe(saldoDominio.recargoPendienteCentavos)
    expect(dicCuota.pendienteTotalCentavos).toBe(saldoDominio.pendienteTotalCentavos)
  })

  it('A-07, A-08, A-09 y N-02: catálogo público acotado, rollback completo, sin DELETE físico y job_runs sin secretos', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin)
    await crearLoteDePrueba(db, admin, des.id)

    const pub = (await obtenerCatalogoPublico(db, des.id, AHORA))!
    expect(pub).not.toBeNull()
    expect(Object.keys(pub.desarrollo)).not.toContain('createdBy')
    expect(Object.keys(pub.lotes[0]!)).not.toContain('propietarioId')

    const cli = await crearCliente(contexto(db, admin), { nombre: 'Roll', apellidoPaterno: 'Back' })
    const v = await apartarLote(contexto(db, admin), { loteId: pub.lotes[0]!.id, clienteId: cli.id })
    await expect(
      formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '1.00', plazoMeses: 12, fechaPrimeraCuota: '2027-01-31' }),
    ).rejects.toThrow(ErrorDeNegocio)
    expect(await db.select().from(cuotas).where(eq(cuotas.ventaId, v.id))).toHaveLength(1)

    await registrarPagoCaja(contexto(db, admin), { ventaId: v.id, monto: '2,000.00', formaPago: 'efectivo' })
    await expect(db.execute(sql`DELETE FROM aplicaciones_pago`)).rejects.toThrow()
    await expect(db.execute(sql`DELETE FROM pagos`)).rejects.toThrow()

    await ejecutarJob(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA), 'vencer-apartados', async () => ({ vencidos: 0 }))
    const [jr] = await db.select().from(jobRuns).where(eq(jobRuns.job, 'vencer-apartados')).limit(1)
    expect(JSON.stringify(jr)).not.toContain('SECRET')
    expect((await db.select().from(desarrollos)).length).toBe(1)
  })

  it('regresión: normalizarIp, cancelarConvenio restaura cuotas/ajustes, formalizarVenta y cancelarPago en liquidada', async () => {
    expect(normalizarIp('webhook')).toBeUndefined()
    expect(normalizarIp('unknown')).toBeUndefined()
    expect(normalizarIp('192.168.1.10:54321')).toBe('192.168.1.10')
    expect(normalizarIp('203.0.113.5, 10.0.0.1')).toBe('203.0.113.5')
    expect(normalizarIp('[::1]:8443')).toBe('::1')

    const admin = await crearStaffDePrueba(db, 'admin')
    // Incluso con IP 'webhook', operar con DB/audit_log no falla al convertir a ::inet
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '2,000.00' })
    const lote1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'R', numero: '1' })
    const lote2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'R', numero: '2' })
    const cli = await crearCliente({ ...contexto(db, admin), ip: 'webhook' }, { nombre: 'Regresión', apellidoPaterno: 'Finanzas' })

    // 1. formalizarVenta con enganche cubierto por apartado avanza directo a 'activa'
    const v1 = await apartarLote(contexto(db, admin), { loteId: lote1.id, clienteId: cli.id })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v1.id, monto: '2,000.00', formaPago: 'efectivo' })
    const resForm = await formalizarVenta(contexto(db, admin), {
      ventaId: v1.id,
      enganche: '2,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2026-12-01',
    })
    expect(resForm.venta?.estado).toBe('activa')

    // 2. cancelarPago sobre venta 'liquidada' revierte estado a 'activa'
    const ecLiq = await cargarEstadoCuentaEnDb(db, v1.id, AHORA)
    const ultimoPago = await registrarPagoCaja(contexto(db, admin), {
      ventaId: v1.id,
      monto: (ecLiq.resumen.saldoTotalRestanteCentavos / 100).toFixed(2),
      formaPago: 'efectivo',
    })
    expect(ultimoPago.estadoVenta).toBe('liquidada')
    await cancelarPago(contexto(db, admin), { pagoId: ultimoPago.pago.id, motivo: 'Corrección por cheque devuelto' })
    const [v1Despues] = await db.select({ estado: ventas.estado }).from(ventas).where(eq(ventas.id, v1.id))
    expect(v1Despues?.estado).toBe('activa')

    // 3. cancelarConvenio restaura cuotas reemplazadas y cancela ajuste de condonación
    const v2 = await apartarLote(contexto(db, admin), { loteId: lote2.id, clienteId: cli.id })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v2.id, monto: '2,000.00', formaPago: 'efectivo' })
    await formalizarVenta(contexto(db, admin), { ventaId: v2.id, enganche: '2,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })

    const dic20 = new Date('2026-12-20T18:00:00Z')
    const ecAntes = await cargarEstadoCuentaEnDb(db, v2.id, dic20)
    const saldoAntes = ecAntes.resumen.saldoTotalRestanteCentavos
    const conv = await crearConvenio(contexto(db, admin, dic20), {
      ventaId: v2.id,
      fechaInicio: '2027-01-01',
      meses: 2,
      recargoAcordado: '0',
      motivo: 'Prueba de restauración al cancelar convenio',
    })
    await cancelarConvenio(contexto(db, admin, dic20), { convenioId: conv.convenio!.id, motivo: 'Cliente canceló reestructura' })

    const ecDespues = await cargarEstadoCuentaEnDb(db, v2.id, dic20)
    expect(ecDespues.resumen.saldoTotalRestanteCentavos).toBe(saldoAntes)
    const ajustesActivos = await db.select().from(ajustes).where(eq(ajustes.convenioId, conv.convenio!.id))
    expect(ajustesActivos.every((a) => a.estado === 'cancelado')).toBe(true)
    const mensVig = await db.select().from(cuotas).where(eq(cuotas.ventaId, v2.id))
    expect(mensVig.filter((c) => c.tipo === 'mensualidad' && c.estado === 'vigente')).toHaveLength(12)
  })
})
