/**
 * F-16 (docs/hallazgos-revision-independiente-2026-11.md): tres crons tomaban siempre los mismos 200
 * registros más antiguos (`.limit(200)` sin cursor). Los demás nunca recibían el recargo del día, el
 * sondeo de pago (la red de seguridad si se pierde el webhook) ni la evaluación del convenio.
 *
 * M-35: en `sincronizarConvenios`, un convenio que lanzaba un error detenía a todos los que seguían.
 *
 * F-26 (parte de `job_runs`): una corrida con errores o con registros pendientes se marcaba `ok`.
 */
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { esquema } from '@ruiz/db'
import { crearClienteQuentli, type ClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  actualizarCobrosVencidos,
  apartarLote,
  continuarDesdeId,
  crearCliente,
  crearConvenio,
  ejecutarJob,
  formalizarVenta,
  prepararCobrosProximos,
  registrarPagoCaja,
  sincronizarConvenios,
} from '../src'
import { contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const { cobros, convenios, cuotas, jobRuns } = esquema
const actorCron = { tipo: 'sistema', proceso: 'cron' } as const
const NOV_26 = new Date('2026-11-26T18:00:00Z')
const ENE_20 = new Date('2027-01-20T18:00:00Z')
const FEB_20 = new Date('2027-02-20T18:00:00Z')
const NOMBRES = ['Ana', 'Beto', 'Carla', 'Dario']

let mock: ServidorMockQuentli
let quentli: ClienteQuentli

beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
  quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-test-key' })
})
afterAll(async () => {
  await mock.cerrar()
})

/** Ventas activas con enganche pagado y la primera mensualidad el 1 de diciembre de 2026. */
async function ventasActivas(cuantas: number) {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lista: { ventaId: number; clienteId: number }[] = []
  for (let i = 0; i < cuantas; i++) {
    const lote = await crearLoteDePrueba(db, admin, des.id, { numero: String(i + 1) })
    const nombre = NOMBRES[i]!
    const cli = await crearCliente(contexto(db, admin), { nombre, apellidoPaterno: 'Paginado', email: `${nombre.toLowerCase()}.paginado@ruiz.test` })
    const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), { ventaId: ap.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: ap.id, monto: '62,000.00', formaPago: 'efectivo' })
    lista.push({ ventaId: ap.id, clienteId: cli.id })
  }
  return { admin, ventas: lista }
}

/** `n` cobros pendientes cuya factura ya fue cancelada en Quentli: el cron debe pasarlos a `cancelado`. */
async function cobrosConFacturaCancelada(venta: { ventaId: number; clienteId: number }, prefijo: string, n: number) {
  const [cuota] = await db
    .select({ id: cuotas.id })
    .from(cuotas)
    .where(and(eq(cuotas.ventaId, venta.ventaId), eq(cuotas.tipo, 'mensualidad')))
    .orderBy(asc(cuotas.numero))
    .limit(1)
  const filas = []
  for (let i = 1; i <= n; i++) {
    const objetoId = `inv_${prefijo}_${i}`
    mock.facturas.set(objetoId, {
      id: objetoId,
      customerId: 'cus_f16',
      isPaid: false,
      amountPaid: 0,
      totalAmount: 10_000,
      paymentType: 'CARD',
      metadata: [],
      canceledAt: '2026-11-20T00:00:00.000Z',
    })
    filas.push({
      ventaId: venta.ventaId,
      clienteId: venta.clienteId,
      tipo: 'cuota' as const,
      cuotaId: cuota!.id,
      montoCentavos: 10_000,
      desglose: { capital: 10_000, recargo: 0, cargosExtra: 0, cargosDetalle: [] },
      pasarelaObjetoId: objetoId,
    })
  }
  await db.insert(cobros).values(filas)
}

async function cobrosPendientes(ventaId: number) {
  return db
    .select({ id: cobros.id, cuotaId: cobros.cuotaId })
    .from(cobros)
    .where(and(eq(cobros.ventaId, ventaId), eq(cobros.estado, 'pendiente')))
}

async function ultimaCorrida(job: string) {
  const [fila] = await db.select().from(jobRuns).where(eq(jobRuns.job, job)).orderBy(desc(jobRuns.id)).limit(1)
  return fila
}

describe('F-16: actualizarCobrosVencidos llega a todos los cobros pendientes', () => {
  it('con 250 cobros pendientes, una sola corrida revisa los 250 (antes se quedaba en los 200 más antiguos)', async () => {
    const { ventas } = await ventasActivas(1)
    await cobrosConFacturaCancelada(ventas[0]!, 'f16a', 250)

    const r = await actualizarCobrosVencidos(contexto(db, actorCron), quentli)

    expect(r).toMatchObject({ actualizados: 250, errores: 0, pendientesRestantes: 0, continuarDesdeId: null })
    expect(await cobrosPendientes(ventas[0]!.ventaId)).toHaveLength(0)
  }, 60_000)

  it('con tope por corrida, la siguiente continúa donde se quedó: entre dos corridas llegan a todos y la primera queda "parcial"', async () => {
    const { ventas } = await ventasActivas(1)
    await cobrosConFacturaCancelada(ventas[0]!, 'f16b', 250)
    const ctx = contexto(db, actorCron)
    const corrida = (maxPorCorrida: number) =>
      ejecutarJob(ctx, 'actualizar_cobros_vencidos', (anterior) =>
        actualizarCobrosVencidos(ctx, quentli, undefined, { desdeId: continuarDesdeId(anterior), maxPorCorrida }),
      )

    const r1 = await corrida(100)
    expect(r1).toMatchObject({ actualizados: 100, pendientesRestantes: 150 })
    expect(r1.continuarDesdeId).toEqual(expect.any(Number))
    expect((await ultimaCorrida('actualizar_cobros_vencidos'))?.estado).toBe('parcial')

    const r2 = await corrida(200)
    expect(r2).toMatchObject({ actualizados: 150, pendientesRestantes: 0, continuarDesdeId: null })
    expect((await ultimaCorrida('actualizar_cobros_vencidos'))?.estado).toBe('ok')
    expect(await cobrosPendientes(ventas[0]!.ventaId)).toHaveLength(0)
  }, 60_000)
})

describe('F-16: prepararCobrosProximos', () => {
  it('descarta en la consulta las cuotas que ya tienen cobro y continúa donde se quedó la corrida anterior', async () => {
    const { ventas } = await ventasActivas(3)
    const [v1, v2, v3] = ventas as [(typeof ventas)[0], (typeof ventas)[0], (typeof ventas)[0]]
    // v1 ya tiene un cobro pendiente de varias cuotas (sesión sin cuota): no necesita otro.
    await db.insert(cobros).values({
      ventaId: v1.ventaId,
      clienteId: v1.clienteId,
      tipo: 'cuota',
      cuotaId: null,
      montoCentavos: 10_000,
      desglose: { capital: 10_000, recargo: 0, cargosExtra: 0 },
      pasarelaObjetoId: 'ps_f16_varias_cuotas',
    })
    const ctx = contexto(db, actorCron, NOV_26)

    // Con tope de 1, la primera cuota de v1 (la de id más bajo) ya no ocupa el lugar: va la de v2.
    const r1 = await prepararCobrosProximos(ctx, quentli, { maxPorCorrida: 1 })
    expect(r1).toMatchObject({ creados: 1, errores: 0, pendientesRestantes: 1 })
    expect(await cobrosPendientes(v2.ventaId)).toHaveLength(1)

    const r2 = await prepararCobrosProximos(ctx, quentli, { desdeId: r1.continuarDesdeId ?? 0, maxPorCorrida: 1 })
    expect(r2).toMatchObject({ creados: 1, errores: 0, pendientesRestantes: 0, continuarDesdeId: null })
    expect(await cobrosPendientes(v3.ventaId)).toHaveLength(1)
    expect(await cobrosPendientes(v1.ventaId)).toEqual([expect.objectContaining({ cuotaId: null })])
  }, 60_000)

  it('recorre por páginas hasta el final', async () => {
    const { ventas } = await ventasActivas(3)
    const r = await prepararCobrosProximos(contexto(db, actorCron, NOV_26), quentli, { tamPagina: 1 })
    expect(r).toMatchObject({ creados: 3, errores: 0, pendientesRestantes: 0, continuarDesdeId: null })
    for (const v of ventas) expect(await cobrosPendientes(v.ventaId)).toHaveLength(1)
  }, 60_000)
})

describe('F-16 y M-35: sincronizarConvenios', () => {
  async function dosConvenios() {
    const { admin, ventas } = await ventasActivas(2)
    const ids: number[] = []
    for (const v of ventas) {
      const c = await crearConvenio(contexto(db, admin, ENE_20), {
        ventaId: v.ventaId,
        fechaInicio: '2027-02-01',
        meses: 1,
        recargoAcordado: '0',
        motivo: 'Convenio que vencerá sin pago',
      })
      ids.push(c.convenio!.id)
    }
    return ids as [number, number]
  }

  async function estadoConvenio(id: number) {
    const [c] = await db.select({ estado: convenios.estado }).from(convenios).where(eq(convenios.id, id))
    return c?.estado
  }

  it('M-35: un convenio que falla no detiene a los demás; se cuenta como error', async () => {
    const [c1, c2] = await dosConvenios()
    await db.execute(
      sql.raw(`CREATE OR REPLACE FUNCTION f16_falla_simulada() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Falla simulada (prueba M-35)'; END $$`),
    )
    await db.execute(
      sql.raw(`CREATE TRIGGER f16_falla_convenio BEFORE UPDATE ON convenios FOR EACH ROW WHEN (OLD.id = ${c1}) EXECUTE FUNCTION f16_falla_simulada()`),
    )
    try {
      const r = await sincronizarConvenios(contexto(db, actorCron, FEB_20))
      expect(r).toMatchObject({ incumplidos: 1, errores: 1 })
    } finally {
      await db.execute(sql.raw('DROP TRIGGER IF EXISTS f16_falla_convenio ON convenios'))
      await db.execute(sql.raw('DROP FUNCTION IF EXISTS f16_falla_simulada()'))
    }
    expect(await estadoConvenio(c1)).toBe('vigente')
    expect(await estadoConvenio(c2)).toBe('incumplido')
  }, 60_000)

  it('con tope por corrida, la siguiente sigue con los convenios que faltaron', async () => {
    const [c1, c2] = await dosConvenios()
    const ctx = contexto(db, actorCron, FEB_20)

    const r1 = await sincronizarConvenios(ctx, null, { maxPorCorrida: 1 })
    expect(r1).toMatchObject({ incumplidos: 1, errores: 0, pendientesRestantes: 1, continuarDesdeId: c1 })
    expect(await estadoConvenio(c2)).toBe('vigente')

    const r2 = await sincronizarConvenios(ctx, null, { desdeId: r1.continuarDesdeId ?? 0, maxPorCorrida: 1 })
    expect(r2).toMatchObject({ incumplidos: 1, errores: 0, pendientesRestantes: 0, continuarDesdeId: null })
    expect(await estadoConvenio(c2)).toBe('incumplido')
  }, 60_000)
})

describe('F-26: estado "parcial" y continuidad entre corridas en job_runs', () => {
  it('una corrida con errores o con registros pendientes queda "parcial"; sin ellos, "ok"', async () => {
    const ctx = contexto(db, actorCron)
    await ejecutarJob(ctx, 'prueba-errores', async () => ({ procesados: 3, errores: 1 }))
    await ejecutarJob(ctx, 'prueba-pendientes', async () => ({ errores: 0, pendientesRestantes: 5 }))
    await ejecutarJob(ctx, 'prueba-limpia', async () => ({ errores: 0, pendientesRestantes: 0 }))
    expect((await ultimaCorrida('prueba-errores'))?.estado).toBe('parcial')
    expect((await ultimaCorrida('prueba-pendientes'))?.estado).toBe('parcial')
    expect((await ultimaCorrida('prueba-limpia'))?.estado).toBe('ok')
  })

  it('cada corrida recibe el resumen de la anterior del mismo job para continuar donde se quedó', async () => {
    const ctx = contexto(db, actorCron)
    const vistos: number[] = []
    await ejecutarJob(ctx, 'prueba-cursor', async (anterior) => {
      vistos.push(continuarDesdeId(anterior))
      return { pendientesRestantes: 3, continuarDesdeId: 42 }
    })
    await ejecutarJob(ctx, 'otro-job', async () => ({ continuarDesdeId: 7 }))
    await ejecutarJob(ctx, 'prueba-cursor', async (anterior) => {
      vistos.push(continuarDesdeId(anterior))
      return { pendientesRestantes: 0, continuarDesdeId: null }
    })
    await ejecutarJob(ctx, 'prueba-cursor', async (anterior) => {
      vistos.push(continuarDesdeId(anterior))
      return {}
    })
    expect(vistos).toEqual([0, 42, 0])
  })
})

describe('P5: el planificador da por iniciada una tarea que pasa de su tiempo de espera', () => {
  it('distingue el tiempo agotado (la tarea sigue en el servidor) de un fallo de conexión', async () => {
    const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
    const runner = (await import(pathToFileURL(path.join(raiz, 'deploy/cron-runner.mjs')).href)) as { esTiempoAgotado?: (e: unknown) => boolean }
    expect(typeof runner.esTiempoAgotado).toBe('function')

    // Un servidor que recibe la petición y nunca contesta, como una tarea larga.
    const lento = createServer(() => {})
    await new Promise<void>((r) => lento.listen(0, '127.0.0.1', r))
    try {
      const { port } = lento.address() as AddressInfo
      const agotado = await fetch(`http://127.0.0.1:${port}/api/cron/prueba`, { signal: AbortSignal.timeout(100) }).catch((e: unknown) => e)
      expect(runner.esTiempoAgotado!(agotado)).toBe(true)
    } finally {
      lento.closeAllConnections()
      await new Promise((r) => lento.close(r))
    }
    expect(runner.esTiempoAgotado!(new TypeError('fetch failed'))).toBe(false)
    expect(runner.esTiempoAgotado!(null)).toBe(false)
  })
})
