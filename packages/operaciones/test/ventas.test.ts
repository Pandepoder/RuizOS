import { ErrorDePermiso, ROLES_STAFF, alcanceDeRol } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ESTADOS_VENTA, ErrorDeNegocio } from '@ruiz/dominio'
import { asc, eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { apartarLote, bloquearLote, cancelarVenta, crearCliente, desbloquearLote, editarDesarrollo, editarLote, ejecutarJob, formalizarVenta, listarVentas, obtenerVenta, vencerApartados } from '../src'
import { AHORA, type ActorStaff, DESARROLLO, LOTE, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { cuotas, lotes, ventas } = esquema
const { db } = usarBase()

// AHORA = 23:30 del 11 de noviembre de 2026 en México.
const TERMINOS = { enganche: '15,000.00', plazoMeses: '36', fechaPrimeraCuota: '2027-01-31' }
const estadoLote = async (loteId: number) => (await db.select({ estado: lotes.estado }).from(lotes).where(eq(lotes.id, loteId)))[0]!.estado
const cuotasDe = (ventaId: number) => db.select().from(cuotas).where(eq(cuotas.ventaId, ventaId)).orderBy(asc(cuotas.id))

async function preparar() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const desarrollo = await crearDesarrolloDePrueba(db, admin)
  const lote = await crearLoteDePrueba(db, admin, desarrollo.id) // 120 m² × $2,500 = $300,000
  const cliente = await crearCliente(contexto(db, admin), { nombre: 'Ana', apellidoPaterno: 'Ficticia' })
  return { admin, desarrollo, lote, cliente }
}

async function apartada(p: Awaited<ReturnType<typeof preparar>>, actor: ActorStaff = p.admin) {
  return apartarLote(contexto(db, actor), { loteId: p.lote.id, clienteId: p.cliente.id })
}

describe('esquema', () => {
  it('el enum estado_venta de la base coincide con ESTADOS_VENTA del dominio', async () => {
    const filas = await db.execute<{ e: string }>(sql`SELECT unnest(enum_range(NULL::estado_venta))::text AS e`)
    expect(filas.map((f) => f.e)).toEqual([...ESTADOS_VENTA])
  })
})

describe('apartarLote', () => {
  it('crea la venta, la cuota del apartado y aparta el lote, todo junto', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    expect(venta).toMatchObject({
      estado: 'apartada',
      origen: 'staff',
      precioListaCentavos: 30_000_000,
      precioCentavos: 30_000_000,
      apartadoCentavos: 200_000,
      apartadoVenceAt: new Date('2026-11-13T05:30:00Z'), // 24 h
      formalizadaAt: null,
      createdBy: p.admin.usuarioId,
    })
    expect(await cuotasDe(venta.id)).toMatchObject([{ tipo: 'apartado', numero: 1, fechaVencimiento: '2026-11-12', montoCentavos: 200_000, estado: 'vigente' }])
    expect(await estadoLote(p.lote.id)).toBe('apartado')
  })

  it('nadie fija precio, estado ni vendedor desde la entrada', async () => {
    const p = await preparar()
    for (const extra of [{ precioCentavos: 1 }, { estado: 'activa' }, { vendedorUsuarioId: 'otro' }, { apartadoCentavos: 1 }]) {
      await expect(apartarLote(contexto(db, p.admin), { loteId: p.lote.id, clienteId: p.cliente.id, ...extra })).rejects.toThrow(ZodError)
    }
    expect(await estadoLote(p.lote.id)).toBe('disponible')
  })

  it('un lote apartado, bloqueado o no disponible no se aparta ni al vencer vigencia hasta que admin desbloquea', async () => {
    const p = await preparar()
    const ctx = contexto(db, p.admin)
    await bloquearLote(ctx, { loteId: p.lote.id, motivo: 'Revisión', dias: 2 })
    await expect(apartada(p)).rejects.toThrow('El lote ya no está disponible.')

    const despues = new Date(AHORA.getTime() + 2 * 86_400_000)
    await expect(apartarLote(contexto(db, p.admin, despues), { loteId: p.lote.id, clienteId: p.cliente.id })).rejects.toThrow('El lote ya no está disponible.')

    await desbloquearLote(contexto(db, p.admin, despues), { loteId: p.lote.id })
    const venta = await apartarLote(contexto(db, p.admin, despues), { loteId: p.lote.id, clienteId: p.cliente.id })
    expect(venta.estado).toBe('apartada')
    const [lote] = await db.select().from(lotes).where(eq(lotes.id, p.lote.id))
    expect(lote).toMatchObject({ estado: 'apartado', bloqueadoPor: null, motivoBloqueo: null, bloqueadoHasta: null })

    await expect(apartarLote(contexto(db, p.admin, despues), { loteId: p.lote.id, clienteId: p.cliente.id })).rejects.toThrow('El lote ya no está disponible.')
  })

  it('no se aparta en un desarrollo inactivo ni para un cliente que no existe', async () => {
    const p = await preparar()
    await expect(apartarLote(contexto(db, p.admin), { loteId: p.lote.id, clienteId: 999_999 })).rejects.toThrow(ErrorDeNegocio)
    await editarDesarrollo(contexto(db, p.admin), { ...DESARROLLO, id: p.desarrollo.id, estado: 'inactivo' })
    await expect(apartada(p)).rejects.toThrow('El desarrollo no está activo.')
  })

  it('concurrencia (C-06, A-08): 10 apartados simultáneos del mismo lote dejan UNA venta', async () => {
    const p = await preparar()
    const otros = await Promise.all(Array.from({ length: 10 }, (_, i) => crearCliente(contexto(db, p.admin), { nombre: `Cliente ${i}`, apellidoPaterno: 'Simultáneo' })))
    const resultados = await Promise.allSettled(otros.map((c) => apartarLote(contexto(db, p.admin), { loteId: p.lote.id, clienteId: c.id })))
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    for (const r of resultados) if (r.status === 'rejected') expect(r.reason.message).toBe('El lote ya no está disponible.')
    expect(await db.select().from(ventas)).toHaveLength(1)
    expect(await db.select().from(cuotas)).toHaveLength(1)
  })

  it('la base impide dos ventas vigentes del mismo lote aunque el código falle', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const copia = { loteId: venta.loteId, clienteId: venta.clienteId, origen: 'staff' as const, precioListaCentavos: 1, precioCentavos: 1, apartadoCentavos: 1, apartadoVenceAt: AHORA }
    await expect(db.insert(ventas).values(copia)).rejects.toThrow()
    await expect(db.delete(ventas).where(eq(ventas.id, venta.id))).rejects.toThrow() // las ventas no se borran
  })

  it('permisos y alcance: el externo solo aparta para sus clientes, y la venta queda a su nombre', async () => {
    const p = await preparar()
    const externo = await crearStaffDePrueba(db, 'vendedor_externo')
    await expect(apartada(p, externo)).rejects.toThrow(ErrorDePermiso) // el cliente es de la casa
    expect(await estadoLote(p.lote.id)).toBe('disponible')

    const suyo = await crearCliente(contexto(db, externo), { nombre: 'Cliente', apellidoPaterno: 'Del Externo' })
    const venta = await apartarLote(contexto(db, externo), { loteId: p.lote.id, clienteId: suyo.id })
    expect(venta).toMatchObject({ origen: 'vendedor_externo', vendedorUsuarioId: externo.usuarioId })

    for (const rol of ROLES_STAFF.filter((r) => alcanceDeRol(r, 'apartar_lote') === 'ninguno')) {
      const otroLote = await crearLoteDePrueba(db, p.admin, p.desarrollo.id, { numero: `x-${rol}` })
      await expect(apartarLote(contexto(db, await crearStaffDePrueba(db, rol)), { loteId: otroLote.id, clienteId: p.cliente.id })).rejects.toThrow(ErrorDePermiso)
    }
  })
})

describe('formalizarVenta', () => {
  it('caso dorado: $300,000, enganche $15,000, 36 meses desde el 31 de enero', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const r = await formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS })

    expect(r.venta).toMatchObject({
      estado: 'apartada', // el estado lo mueven los pagos, no la formalización
      engancheCentavos: 1_500_000,
      engancheVenceFecha: '2026-11-26', // hoy (11 nov en México) + 15 días
      plazoMeses: 36,
      fechaPrimeraCuota: '2027-01-31',
      tasaInteres: '0.0000',
      diasTolerancia: 0,
      recargoTarifaCentavos: 15_000,
      recargoPeriodoDias: 7,
      fechaContrato: '2026-11-11',
      formalizadaAt: AHORA,
      formalizadaPor: p.admin.usuarioId,
      descuentoCentavos: 0,
    })
    const plan = await cuotasDe(venta.id)
    expect(plan).toHaveLength(38) // apartado + enganche + 36
    expect(plan[1]).toMatchObject({ tipo: 'enganche', numero: 1, fechaVencimiento: '2026-11-26', montoCentavos: 1_300_000 })
    const mensualidades = plan.filter((c) => c.tipo === 'mensualidad')
    expect(mensualidades.slice(0, 4).map((c) => c.fechaVencimiento)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
    expect(mensualidades[0]?.montoCentavos).toBe(791_667)
    expect(mensualidades[35]).toMatchObject({ numero: 36, montoCentavos: 791_655, fechaVencimiento: '2029-12-31' })
    // Todo lo que se debe suma exactamente el precio.
    expect(plan.reduce((s, c) => s + c.montoCentavos, 0)).toBe(30_000_000)
    expect(await estadoLote(p.lote.id)).toBe('vendido')
  })

  it('los términos son copias: cambiar después el desarrollo o el lote no altera la venta', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    await formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS })
    await editarDesarrollo(contexto(db, p.admin), { ...DESARROLLO, id: p.desarrollo.id, recargoTarifa: '500', recargoPeriodoDias: '30', diasToleranciaDefault: '10' })
    await editarLote(contexto(db, p.admin), { ...LOTE, id: p.lote.id, precioM2: '9999' })
    const { venta: despues } = await obtenerVenta(contexto(db, p.admin), venta.id)
    expect(despues).toMatchObject({ precioCentavos: 30_000_000, recargoTarifaCentavos: 15_000, recargoPeriodoDias: 7, diasTolerancia: 0 })
  })

  it('vista previa: devuelve el plan y no escribe nada', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const r = await formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS, soloVistaPrevia: true })
    expect(r.venta).toBeNull()
    expect(r.plan).toMatchObject({ precio: 30_000_000, engancheRestante: 1_300_000, saldoFinanciado: 28_500_000 })
    expect(await cuotasDe(venta.id)).toHaveLength(1)
    expect(await estadoLote(p.lote.id)).toBe('apartado')
  })

  it('descuento: solo quien puede autorizarlo, con motivo, y queda registrado quién fue', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const conDescuento = { ventaId: venta.id, ...TERMINOS, descuento: '10,000', descuentoMotivo: 'Pago de contado del enganche' }

    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    await expect(formalizarVenta(contexto(db, vendedor), conDescuento)).rejects.toThrow(ErrorDePermiso)
    await expect(formalizarVenta(contexto(db, p.admin), { ...conDescuento, descuentoMotivo: '' })).rejects.toThrow('Un descuento necesita un motivo.')

    const r = await formalizarVenta(contexto(db, p.admin), conDescuento)
    expect(r.venta).toMatchObject({ precioListaCentavos: 30_000_000, descuentoCentavos: 1_000_000, precioCentavos: 29_000_000, descuentoAutorizadoPor: p.admin.usuarioId, descuentoMotivo: 'Pago de contado del enganche' })
    expect((await cuotasDe(venta.id)).reduce((s, c) => s + c.montoCentavos, 0)).toBe(29_000_000)
    // El precio de lista del lote no cambió.
    expect((await db.select().from(lotes).where(eq(lotes.id, p.lote.id)))[0]?.precioCentavos).toBe(30_000_000)
  })

  it('rechaza términos inválidos y no deja nada a medias', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const ctx = contexto(db, p.admin)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS, enganche: '14,999.99' })).rejects.toThrow(/mínimo del desarrollo/)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS, enganche: '300000' })).rejects.toThrow(/menor que el precio/)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS, fechaPrimeraCuota: '2026-11-10' })).rejects.toThrow(/anterior a hoy/)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS, fechaPrimeraCuota: '2027-02-30' })).rejects.toThrow(ZodError)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS, plazoMeses: '0' })).rejects.toThrow(ZodError)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS, tasaInteres: '12' })).rejects.toThrow(ZodError)
    expect(await cuotasDe(venta.id)).toHaveLength(1)
    expect((await db.select().from(ventas))[0]?.formalizadaAt).toBeNull()
    // Y la base tampoco acepta interés ni términos a medias.
    await expect(db.update(ventas).set({ tasaInteres: '5' })).rejects.toThrow()
    await expect(db.update(ventas).set({ plazoMeses: 12 })).rejects.toThrow()
  })

  it('una venta se formaliza una sola vez, aun con 6 intentos simultáneos', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const resultados = await Promise.allSettled(Array.from({ length: 6 }, () => formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS })))
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await cuotasDe(venta.id)).toHaveLength(38)
    await expect(formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS })).rejects.toThrow('Esta venta ya está formalizada.')
  })

  it.each(ROLES_STAFF.filter((r) => alcanceDeRol(r, 'formalizar_venta') !== 'todos'))('%s no formaliza (ni en vista previa)', async (rol) => {
    const p = await preparar()
    const venta = await apartada(p)
    const actor = await crearStaffDePrueba(db, rol)
    await expect(formalizarVenta(contexto(db, actor), { ventaId: venta.id, ...TERMINOS })).rejects.toThrow(ErrorDePermiso)
    await expect(formalizarVenta(contexto(db, actor), { ventaId: venta.id, ...TERMINOS, soloVistaPrevia: true })).rejects.toThrow(ErrorDePermiso)
  })
})

describe('cancelarVenta', () => {
  it('no se borra: queda con motivo y responsable, las cuotas se cancelan y el lote se libera', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    await formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS })
    const cancelada = await cancelarVenta(contexto(db, p.admin), { ventaId: venta.id, motivo: 'El cliente desistió' })
    expect(cancelada).toMatchObject({ estado: 'cancelada', canceladaAt: AHORA, canceladaPor: p.admin.usuarioId, motivoCancelacion: 'El cliente desistió' })
    const plan = await cuotasDe(venta.id)
    expect(plan).toHaveLength(38)
    expect(plan.every((c) => c.estado === 'cancelada')).toBe(true)
    expect(await estadoLote(p.lote.id)).toBe('disponible')
    // El lote se puede volver a vender; la venta cancelada queda en el historial.
    await expect(apartada(p)).resolves.toMatchObject({ estado: 'apartada' })
    expect(await db.select().from(ventas)).toHaveLength(2)
  })

  it('una venta cancelada no revive (C-06): ni se cancela dos veces ni se formaliza', async () => {
    const p = await preparar()
    const venta = await apartada(p)
    const ctx = contexto(db, p.admin)
    await cancelarVenta(ctx, { ventaId: venta.id, motivo: 'Se arrepintió' })
    await expect(cancelarVenta(ctx, { ventaId: venta.id, motivo: 'Otra vez' })).rejects.toThrow(ErrorDeNegocio)
    await expect(formalizarVenta(ctx, { ventaId: venta.id, ...TERMINOS })).rejects.toThrow(/cancelada no se puede formalizar/)
    await expect(db.update(ventas).set({ estado: 'activa' }).where(eq(ventas.id, venta.id))).rejects.toThrow() // la base exige coherencia con cancelada_at
  })

  it('permisos: un apartado lo cancela quien tiene cancelar_apartado; una venta formalizada, cancelar_venta', async () => {
    const p = await preparar()
    const desarrolloRi = await crearStaffDePrueba(db, 'desarrollo_ri') // cancela apartados, no ventas
    const venta = await apartada(p)
    await formalizarVenta(contexto(db, p.admin), { ventaId: venta.id, ...TERMINOS })
    await expect(cancelarVenta(contexto(db, desarrolloRi), { ventaId: venta.id, motivo: 'No debería poder' })).rejects.toThrow(ErrorDePermiso)

    const otroLote = await crearLoteDePrueba(db, p.admin, p.desarrollo.id, { numero: '2' })
    const soloApartado = await apartarLote(contexto(db, p.admin), { loteId: otroLote.id, clienteId: p.cliente.id })
    await expect(cancelarVenta(contexto(db, desarrolloRi), { ventaId: soloApartado.id, motivo: 'Apartado duplicado' })).resolves.toMatchObject({ estado: 'cancelada' })

    for (const rol of ['vendedor', 'vendedor_externo', 'contratos', 'cobranza_caja'] as const) {
      await expect(cancelarVenta(contexto(db, await crearStaffDePrueba(db, rol)), { ventaId: venta.id, motivo: 'No debería poder' })).rejects.toThrow(ErrorDePermiso)
    }
    await expect(cancelarVenta(contexto(db, p.admin), { ventaId: venta.id, motivo: 'no' })).rejects.toThrow(ZodError) // motivo demasiado corto
  })
})

describe('vencerApartados (tarea programada)', () => {
  const cron = { tipo: 'sistema', proceso: 'cron' } as const

  it('solo alerta los apartados vencidos sin cancelar ventas ni liberar lotes (política manual)', async () => {
    const p = await preparar()
    const vencida = await apartada(p)
    const lote2 = await crearLoteDePrueba(db, p.admin, p.desarrollo.id, { numero: '2' })
    const formalizada = await apartarLote(contexto(db, p.admin), { loteId: lote2.id, clienteId: p.cliente.id })
    await formalizarVenta(contexto(db, p.admin), { ventaId: formalizada.id, ...TERMINOS })

    const antes = new Date('2026-11-13T05:29:59Z')
    expect(await vencerApartados(contexto(db, cron, antes))).toEqual({ vencidos: 0, alertados: 0, ventasPendientesIds: [] })

    const despues = new Date('2026-11-13T05:30:00Z')
    expect(await ejecutarJob(contexto(db, cron, despues), 'vencer_apartados', () => vencerApartados(contexto(db, cron, despues)))).toEqual({
      vencidos: 0,
      alertados: 1,
      ventasPendientesIds: [vencida.id],
    })

    const [v] = await db.select().from(ventas).where(eq(ventas.id, vencida.id))
    expect(v?.estado).toBe('apartada')
    expect(await estadoLote(p.lote.id)).toBe('apartado')
    // La formalizada tampoco se toca.
    expect((await db.select().from(ventas).where(eq(ventas.id, formalizada.id)))[0]?.estado).toBe('apartada')
    expect(await estadoLote(lote2.id)).toBe('vendido')

    const [corrida] = await db.select().from(esquema.jobRuns)
    expect(corrida).toMatchObject({ job: 'vencer_apartados', estado: 'ok', resumen: { vencidos: 0, alertados: 1, ventasPendientesIds: [vencida.id] } })
  })

  it('solo la ejecuta el proceso de cron', async () => {
    const p = await preparar()
    await expect(vencerApartados(contexto(db, p.admin))).rejects.toThrow(ErrorDePermiso)
    await expect(vencerApartados(contexto(db, { tipo: 'sistema', proceso: 'webhook' }))).rejects.toThrow(ErrorDePermiso)
  })

  it('un job que falla queda registrado como error, sin tragarse la excepción', async () => {
    const ctx = contexto(db, cron)
    await expect(ejecutarJob(ctx, 'job_de_prueba', async () => Promise.reject(new Error('falló a propósito')))).rejects.toThrow('falló a propósito')
    expect(await db.select().from(esquema.jobRuns)).toMatchObject([{ job: 'job_de_prueba', estado: 'error', error: 'Error: falló a propósito' }])
  })
})

describe('ver ventas: alcance por vendedor', () => {
  it('el externo ve solo las ventas que él trajo; con el id de una ajena no obtiene nada', async () => {
    const p = await preparar()
    const deLaCasa = await apartada(p)
    const externo = await crearStaffDePrueba(db, 'vendedor_externo')
    const suCliente = await crearCliente(contexto(db, externo), { nombre: 'Cliente', apellidoPaterno: 'Del Externo' })
    const lote2 = await crearLoteDePrueba(db, p.admin, p.desarrollo.id, { numero: '2' })
    const suya = await apartarLote(contexto(db, externo), { loteId: lote2.id, clienteId: suCliente.id })

    expect((await listarVentas(contexto(db, externo))).map((v) => v.id)).toEqual([suya.id])
    expect(await listarVentas(contexto(db, externo), { clienteId: p.cliente.id })).toEqual([])
    await expect(obtenerVenta(contexto(db, externo), suya.id)).resolves.toMatchObject({ cliente: 'Cliente Del Externo', lote: { clave: '1-2' } })
    await expect(obtenerVenta(contexto(db, externo), deLaCasa.id)).rejects.toThrow(ErrorDePermiso)
    await expect(obtenerVenta(contexto(db, externo), 999_999)).rejects.toThrow(ErrorDePermiso)

    expect((await listarVentas(contexto(db, p.admin))).map((v) => v.id)).toEqual([suya.id, deLaCasa.id])
    expect(await listarVentas(contexto(db, p.admin), { estado: 'cancelada' })).toEqual([])
    await expect(listarVentas(contexto(db, await crearStaffDePrueba(db, 'desarrollo_ri')))).rejects.toThrow(ErrorDePermiso)
  })
})
