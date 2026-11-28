import type { Actor, RolStaff } from '@ruiz/auth'
import { type Db, crearDb, esquema } from '@ruiz/db'
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, inject } from 'vitest'
import { type Contexto, type Desarrollo, type Lote, crearCifrador, crearDesarrollo, crearLote } from '../src'

export const AHORA = new Date('2026-11-12T05:30:00Z') // 23:30 del 11 de noviembre en CDMX

/** Conexión a la base de pruebas; limpia los datos antes de cada prueba (la bitácora es de solo inserción y se queda). */
export function usarBase(): { db: Db } {
  const url = inject('urlBase')
  if (!url) {
    beforeEach((ctx) => {
      ctx.skip()
    })
    return { db: null as unknown as Db }
  }
  const { db, cerrar } = crearDb(url, { max: 10 })
  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE migracion_incidencias, migracion_ids, cotizaciones, prospectos, mensajes_soporte, tickets_soporte, solicitudes_arco, consentimientos, invitaciones_portal, contratos, plantillas_contrato, documentos, traspasos, devolucion_parcialidades, devoluciones, ajustes, aplicaciones_pago, pagos, eventos_pasarela, cobros, cargos_extra, cuentas_bancarias, convenios, cuotas, ventas, beneficiarios, clientes, lotes, propietarios, desarrollos, perfiles_staff, sesiones, cuentas, verificaciones, dos_factores, usuarios, job_runs, limites_peticiones RESTART IDENTITY CASCADE`,
    )
  })
  afterAll(cerrar)
  return { db }
}

let consecutivo = 0

export async function crearUsuarioDePrueba(db: Db, nombre = 'Persona Ficticia'): Promise<string> {
  const id = `u${++consecutivo}`
  await db.insert(esquema.usuarios).values({ id, name: nombre, email: `${id}@prueba.invalid`, emailVerified: true })
  return id
}

export type ActorStaff = Extract<Actor, { tipo: 'staff' }>

/** Crea un usuario con perfil de staff directo en la base (sin pasar por la operación). */
export async function crearStaffDePrueba(db: Db, rol: RolStaff): Promise<ActorStaff> {
  const usuarioId = await crearUsuarioDePrueba(db, `Staff ${rol}`)
  await db.insert(esquema.perfilesStaff).values({ usuarioId, rol })
  return { tipo: 'staff', usuarioId, rol, activo: true }
}

/** Llaves SOLO de prueba (bytes repetidos): no protegen nada real. */
export const LLAVE_PRUEBA_V1 = Buffer.alloc(32, 1).toString('base64')
export const LLAVE_PRUEBA_HMAC = Buffer.alloc(32, 9).toString('base64')
export const cifrado = crearCifrador({ llaves: [['v1', LLAVE_PRUEBA_V1]], llaveHmac: LLAVE_PRUEBA_HMAC })

export function contexto(db: Db, actor: Actor, ahora = AHORA): Contexto {
  return { db, actor, ahora, cifrado, ip: '203.0.113.7' }
}

export const DESARROLLO = { clave: 'PRU', nombre: 'Desarrollo de Prueba', montoApartado: '2,000.00', engancheMinimo: '15000' }
export const LOTE = { manzana: '1', numero: '1', superficie: '120.00', precioM2: '2,500.00' }

export async function crearDesarrolloDePrueba(db: Db, admin: ActorStaff, cambios: Record<string, unknown> = {}): Promise<Desarrollo> {
  return crearDesarrollo(contexto(db, admin), { ...DESARROLLO, ...cambios })
}

export async function crearLoteDePrueba(db: Db, admin: ActorStaff, desarrolloId: number, cambios: Record<string, unknown> = {}): Promise<Lote> {
  return crearLote(contexto(db, admin), { ...LOTE, desarrolloId, ...cambios })
}

export const SVG_DE_PRUEBA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path id="f1" d="M0 0h10v10h-10z"/><path id="f2" d="M20 0h10v10h-10z"/><path id="calle" d="M0 20h100"/></svg>`
