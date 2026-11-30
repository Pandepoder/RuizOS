/**
 * F-15 (docs/hallazgos-revision-independiente-2026-11.md): el planificador corta a los 60 s y vuelve a
 * lanzar el mismo job cada minuto, mientras el servidor sigue con la corrida anterior. No había
 * candado por job, y `prepararCobrosProximos` revisaba si ya existía el cobro ANTES de bloquear la
 * venta: dos corridas encimadas podían crear dos cobros (y dos facturas) para la misma cuota.
 */
import { esquema } from '@ruiz/db'
import { crearClienteQuentli, type ClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { apartarLote, crearCliente, ejecutarJob, formalizarVenta, prepararCobrosProximos, registrarPagoCaja } from '../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const actorCron = { tipo: 'sistema', proceso: 'cron' } as const
let mock: ServidorMockQuentli
let quentli: ClienteQuentli

beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
  quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-test-key' })
})
afterAll(async () => {
  await mock.cerrar()
})

describe('F-15: un job no corre dos veces al mismo tiempo', () => {
  it('mientras una corrida sigue, la segunda del mismo job se rechaza como "en curso"; al terminar, se puede volver a correr', async () => {
    const ctx = contexto(db, actorCron)
    let liberar!: () => void
    const espera = new Promise<void>((r) => {
      liberar = r
    })
    const primera = ejecutarJob(ctx, 'prueba-candado', async () => {
      await espera
      return { corrida: 1 }
    })
    await new Promise((r) => setTimeout(r, 150)) // la primera ya registró su corrida

    await expect(ejecutarJob(ctx, 'prueba-candado', async () => ({ corrida: 2 }))).rejects.toMatchObject({ name: 'ErrorJobEnCurso' })

    liberar()
    await expect(primera).resolves.toEqual({ corrida: 1 })
    await expect(ejecutarJob(ctx, 'prueba-candado', async () => ({ corrida: 3 }))).resolves.toEqual({ corrida: 3 })
  })

  it('jobs distintos sí pueden correr al mismo tiempo', async () => {
    const ctx = contexto(db, actorCron)
    const [a, b] = await Promise.all([
      ejecutarJob(ctx, 'job-a', async () => ({ job: 'a' })),
      ejecutarJob(ctx, 'job-b', async () => ({ job: 'b' })),
    ])
    expect([a, b]).toEqual([{ job: 'a' }, { job: 'b' }])
  })

  it('una corrida abandonada (proceso caído) no bloquea para siempre: pasado el tiempo límite se marca como error y se vuelve a correr', async () => {
    const ctx = contexto(db, actorCron)
    const [abandonada] = await db
      .insert(esquema.jobRuns)
      .values({ job: 'prueba-abandonada', iniciadoAt: new Date(AHORA.getTime() - 2 * 3_600_000) })
      .returning()
    await expect(ejecutarJob(ctx, 'prueba-abandonada', async () => ({ ok: true }))).resolves.toEqual({ ok: true })
    const [vieja] = await db.select().from(esquema.jobRuns).where(eq(esquema.jobRuns.id, abandonada!.id))
    expect(vieja?.estado).toBe('error')
  })
})

describe('F-15: prepararCobrosProximos encimado no duplica cobros', () => {
  it('dos corridas simultáneas crean un solo cobro pendiente por cuota', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
    const lote = await crearLoteDePrueba(db, admin, des.id)
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Celia', apellidoPaterno: 'Cron', email: 'celia.cron@ruiz.test' })
    const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), { ventaId: ap.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: ap.id, monto: '62,000.00', formaPago: 'efectivo' })

    const nov26 = new Date('2026-11-26T18:00:00Z')
    await Promise.allSettled([
      prepararCobrosProximos(contexto(db, actorCron, nov26), quentli),
      prepararCobrosProximos(contexto(db, actorCron, nov26), quentli),
    ])

    const pendientes = await db
      .select()
      .from(esquema.cobros)
      .where(and(eq(esquema.cobros.ventaId, ap.id), eq(esquema.cobros.estado, 'pendiente')))
    expect(pendientes).toHaveLength(1)
  })
})
