import { ErrorDePermiso, ROLES_STAFF, alcanceDeRol } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { desc, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  apartarLote,
  asignarRolStaff,
  cancelarCargoExtra,
  cancelarPago,
  condonarRecargo,
  crearCargoExtra,
  crearCliente,
  crearCifrador,
  crearCuentaBancaria,
  editarCuentaBancaria,
  formalizarVenta,
  generarReciboPagoPdf,
  listarCargosExtra,
  listarCuentasBancarias,
  listarPagos,
  obtenerEstadoCuentaVenta,
  recifrarExpedientesDesactualizados,
  registrarPagoCaja,
  restablecer2faStaff,
} from '../src'
import { AHORA, LLAVE_PRUEBA_HMAC, LLAVE_PRUEBA_V1, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { auditLog, clientes, dosFactores, pagos, usuarios } = esquema
const { db } = usarBase()

async function prepararVentaFormalizada(fechaFormaliza = AHORA) {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  // Precio = 120 * 2500 = $300,000.00
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin, fechaFormaliza), {
    nombre: 'María',
    apellidoPaterno: 'López',
    email: 'maria.lopez@ruiz.test',
    curp: 'FIPA900101MJCCRN08',
    rfc: 'FIPA900101AB1',
  })
  const apartada = await apartarLote(contexto(db, admin, fechaFormaliza), { loteId: lote.id, clienteId: cli.id })
  const res = await formalizarVenta(contexto(db, admin, fechaFormaliza), {
    ventaId: apartada.id,
    enganche: '60,000.00', // $60,000 enganche; saldo $240,000 / 24 = $10,000/mes
    plazoMeses: 24,
    fechaPrimeraCuota: '2026-12-01',
  })
  return { admin, des, lote, cli, venta: res.venta! }
}

describe('cuentas bancarias y cargos extra', () => {
  it('gestiona cuentas bancarias y respeta C-10 (CLABE única, clientes y no autorizados bloqueados)', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor_externo')
    const clienteId = 1

    const cb = await crearCuentaBancaria(contexto(db, admin), {
      nombre: 'Cuenta Principal BBVA',
      banco: 'BBVA',
      clabe: '012345678901234567',
      numeroCuenta: '0192837465',
    })
    expect(cb.clabe).toBe('012345678901234567')

    await expect(
      crearCuentaBancaria(contexto(db, admin), { nombre: 'Duplicada', banco: 'BBVA', clabe: '012345678901234567' }),
    ).rejects.toThrow('Ya existe una cuenta registrada con esa CLABE.')

    const editada = await editarCuentaBancaria(contexto(db, admin), {
      id: cb.id,
      nombre: 'Cuenta Principal BBVA Editada',
      banco: 'BBVA',
      clabe: '012345678901234567',
      activa: true,
    })
    expect(editada.nombre).toBe('Cuenta Principal BBVA Editada')

    // C-10: anónimo/cliente y vendedor externo no leen ni crean cuentas internas
    await expect(listarCuentasBancarias(contexto(db, { tipo: 'cliente', usuarioId: 'u_cli', clienteId }))).rejects.toThrow(ErrorDePermiso)
    await expect(listarCuentasBancarias(contexto(db, vendedor))).rejects.toThrow(ErrorDePermiso)
    await expect(
      crearCuentaBancaria(contexto(db, vendedor), { nombre: 'Hack', banco: 'Banco X', clabe: '012345678901234568' }),
    ).rejects.toThrow(ErrorDePermiso)
  })

  it('crea y cancela cargos extra con permiso y refleja en el estado de cuenta', async () => {
    const { admin, lote, venta } = await prepararVentaFormalizada()
    const vendedor = await crearStaffDePrueba(db, 'vendedor_externo')

    await expect(
      crearCargoExtra(contexto(db, vendedor), { loteId: lote.id, ventaId: venta.id, concepto: 'Mantenimiento', monto: '500.00', fechaInicio: '2026-12-01' }),
    ).rejects.toThrow(ErrorDePermiso)

    const cargo = await crearCargoExtra(contexto(db, admin), {
      loteId: lote.id,
      ventaId: venta.id,
      concepto: 'Agua potable diciembre',
      monto: '500.00',
      fechaInicio: '2026-12-01',
    })
    expect(cargo.montoCentavos).toBe(50_000)
    expect(await listarCargosExtra(contexto(db, admin), { loteId: lote.id })).toHaveLength(1)

    const estadoConCargo = await obtenerEstadoCuentaVenta(contexto(db, admin, new Date('2026-12-02T18:00:00Z')), venta.id)
    const dic = estadoConCargo.saldos.find((c) => c.tipo === 'mensualidad' && c.numero === 1)
    expect(dic?.cargosPendientesCentavos).toBe(50_000)

    const cancelado = await cancelarCargoExtra(contexto(db, admin), { cargoId: cargo.id, motivo: 'Cobrado por error en lote distinto' })
    expect(cancelado.estado).toBe('cancelado')
  })
})

describe('caja, recibos PDF, recargos (N-05), condonación y cancelación (A-09)', () => {
  it('avanza venta apartada → en_enganche → activa → liquidada, genera recibo PDF válido y respeta N-05 en abonos parciales', async () => {
    const { admin, venta } = await prepararVentaFormalizada(new Date('2026-11-12T18:00:00Z'))
    const cb = await crearCuentaBancaria(contexto(db, admin), { nombre: 'Santander', banco: 'Santander', clabe: '014180000000000001' })

    // 1. Pagar apartado ($2,000) -> pasa a en_enganche
    const r1 = await registrarPagoCaja(contexto(db, admin, new Date('2026-11-12T18:00:00Z')), {
      ventaId: venta.id,
      monto: '2,000.00',
      formaPago: 'efectivo',
    })
    expect(r1.estadoVenta).toBe('en_enganche')

    // 2. Pagar restante de enganche ($58,000 -> apartado $2k + $58k = $60k enganche completo) -> pasa a activa
    const r2 = await registrarPagoCaja(contexto(db, admin, new Date('2026-11-12T18:05:00Z')), {
      ventaId: venta.id,
      monto: '58,000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cb.id,
      referenciaExterna: 'SPEI-001',
    })
    expect(r2.estadoVenta).toBe('activa')

    // Recibo PDF válido
    const recibo = await generarReciboPagoPdf(contexto(db, admin), r2.pago.id)
    expect(Buffer.from(recibo.pdf.slice(0, 5)).toString('ascii')).toBe('%PDF-')
    expect(recibo.nombreArchivo).toBe(`recibo-pago-${r2.pago.id}.pdf`)

    // 3. Simular atraso en la cuota 1 (vence 2026-12-01; con defaults de desarrollo: 0 tolerancia, $150 cada 7 días -> 2026-12-05 genera $150 de recargo)
    const dic05 = new Date('2026-12-05T18:00:00Z')
    const ecVencido = await obtenerEstadoCuentaVenta(contexto(db, admin, dic05), venta.id)
    const m1 = ecVencido.saldos.find((s) => s.tipo === 'mensualidad' && s.numero === 1)!
    expect(m1.recargoPendienteCentavos).toBe(15_000)

    // Abono parcial de $5,000 el 5 dic: cubre $150 recargo y $4,850 de capital (quedan $5,150 de capital).
    await registrarPagoCaja(contexto(db, admin, dic05), { ventaId: venta.id, monto: '5,000.00', formaPago: 'efectivo' })

    // N-05: El 10 de diciembre (segundo periodo de 7 días sobre saldo vencido impago), el recargo vuelve a generarse sobre el saldo vencido impago.
    const dic10 = new Date('2026-12-10T18:00:00Z')
    const ecDic10 = await obtenerEstadoCuentaVenta(contexto(db, admin, dic10), venta.id)
    const m1Dic10 = ecDic10.saldos.find((s) => s.tipo === 'mensualidad' && s.numero === 1)!
    expect(m1Dic10.capitalPendienteCentavos).toBe(515_000)
    expect(m1Dic10.recargoPendienteCentavos).toBe(15_000)

    // Condonación parcial del recargo:
    await expect(
      condonarRecargo(contexto(db, admin, dic10), { ventaId: venta.id, cuotaId: m1Dic10.cuotaId, monto: '999.00', motivo: 'Excede recargo' }),
    ).rejects.toThrow(ErrorDeNegocio)
    await condonarRecargo(contexto(db, admin, dic10), {
      ventaId: venta.id,
      cuotaId: m1Dic10.cuotaId,
      monto: '150.00',
      motivo: 'Autorizado por gerencia de cobranza',
    })

    // 4. Liquidar toda la deuda restante en un adelanto de un solo pago el 11 dic:
    const ecAntesLiquidar = await obtenerEstadoCuentaVenta(contexto(db, admin, new Date('2026-12-11T18:00:00Z')), venta.id)
    const totalRestanteCentavos = ecAntesLiquidar.resumen.saldoTotalRestanteCentavos
    const rLiq = await registrarPagoCaja(contexto(db, admin, new Date('2026-12-11T18:00:00Z')), {
      ventaId: venta.id,
      monto: (totalRestanteCentavos / 100).toFixed(2),
      formaPago: 'transferencia',
      cuentaBancariaId: cb.id,
    })
    expect(rLiq.estadoVenta).toBe('liquidada')
  })

  it('cancelarPago nunca borra filas (A-09), deja bitácora y respeta permisos por rol', async () => {
    const { admin, venta } = await prepararVentaFormalizada()
    const caja = await crearStaffDePrueba(db, 'cobranza_caja')
    const vendedor = await crearStaffDePrueba(db, 'vendedor_externo')

    await expect(
      registrarPagoCaja(contexto(db, vendedor), { ventaId: venta.id, monto: '2,000.00', formaPago: 'efectivo' }),
    ).rejects.toThrow(ErrorDePermiso)

    const { pago } = await registrarPagoCaja(contexto(db, caja), { ventaId: venta.id, monto: '2,000.00', formaPago: 'efectivo' })

    // Vendedor o caja no pueden cancelar pago; solo finanzas/admin (según matriz).
    await expect(cancelarPago(contexto(db, vendedor), { pagoId: pago.id, motivo: 'Intento sin permiso' })).rejects.toThrow(ErrorDePermiso)

    const cancelado = await cancelarPago(contexto(db, admin), { pagoId: pago.id, motivo: 'Error de captura en monto' })
    expect(cancelado.estado).toBe('cancelado')

    // El pago sigue existiendo en la tabla `pagos` y queda registrado en `audit_log`
    const todos = await listarPagos(contexto(db, admin), { ventaId: venta.id })
    expect(todos).toHaveLength(1)
    expect(todos[0]?.estado).toBe('cancelado')

    const [log] = await db.select().from(auditLog).where(eq(auditLog.tabla, 'pagos')).orderBy(desc(auditLog.id)).limit(1)
    expect(log?.accion).toBe('update')

    // Verificar matriz exacta de roles para listarPagos:
    for (const r of ROLES_STAFF) {
      const u = await crearStaffDePrueba(db, r)
      if (alcanceDeRol(r, 'ver_pagos') === 'ninguno') {
        await expect(listarPagos(contexto(db, u), { ventaId: venta.id })).rejects.toThrow(ErrorDePermiso)
      } else {
        const lista = await listarPagos(contexto(db, u), { ventaId: venta.id })
        expect(lista).toHaveLength(1)
      }
    }
    expect(await db.select().from(pagos)).toHaveLength(1)
  })
})

describe('rotación de llaves de cifrado y restablecimiento de 2FA', () => {
  it('recifra expedientes cifrados con v1 hacia v2 sin perder el texto plano', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Pedro',
      apellidoPaterno: 'Rotación',
      curp: 'FIPA900101MJCCRN08',
      rfc: 'FIPA900101AB1',
    })

    const LLAVE_V2 = Buffer.alloc(32, 2).toString('base64')
    const cifradoV2 = crearCifrador({ llaves: [['v1', LLAVE_PRUEBA_V1], ['v2', LLAVE_V2]], llaveHmac: LLAVE_PRUEBA_HMAC })

    const r1 = await recifrarExpedientesDesactualizados({ db, actor: admin, ahora: AHORA, cifrado: cifradoV2, ip: '127.0.0.1' })
    expect(r1).toEqual({ revisados: 1, recifrados: 1 })

    const [actualizado] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
    expect(actualizado?.curpCifrado?.startsWith('v2.')).toBe(true)
    expect(cifradoV2.descifrar(actualizado!.curpCifrado!)).toBe('FIPA900101MJCCRN08')

    const r2 = await recifrarExpedientesDesactualizados({ db, actor: admin, ahora: AHORA, cifrado: cifradoV2, ip: '127.0.0.1' })
    expect(r2).toEqual({ revisados: 1, recifrados: 0 })
  })

  it('restablecer2faStaff limpia dos_factores, pone twoFactorEnabled=false y no permite auto-reset', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const colaboradorId = await crearUsuarioDePrueba(db, 'Finanzas 2FA')
    await asignarRolStaff(contexto(db, admin), { usuarioId: colaboradorId, rol: 'finanzas' })
    await db.update(usuarios).set({ twoFactorEnabled: true }).where(eq(usuarios.id, colaboradorId))
    await db.insert(dosFactores).values({ id: 'df_1', secret: 'sec', backupCodes: '[]', userId: colaboradorId })

    await expect(restablecer2faStaff(contexto(db, admin), { usuarioId: admin.usuarioId })).rejects.toThrow(ErrorDeNegocio)
    await restablecer2faStaff(contexto(db, admin), { usuarioId: colaboradorId })

    const [u] = await db.select().from(usuarios).where(eq(usuarios.id, colaboradorId))
    expect(u?.twoFactorEnabled).toBe(false)
    expect(await db.select().from(dosFactores).where(eq(dosFactores.userId, colaboradorId))).toHaveLength(0)
  })
})
