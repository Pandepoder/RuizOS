import { ErrorDePermiso, ROLES_STAFF } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { desc, eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { asignarRolStaff, desactivarStaff } from '../src'
import { AHORA, contexto, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { auditLog, perfilesStaff, sesiones } = esquema
const { db } = usarBase()

const perfilDe = async (usuarioId: string) => (await db.select().from(perfilesStaff).where(eq(perfilesStaff.usuarioId, usuarioId)))[0]

describe('esquema', () => {
  it('el enum rol_staff de la base coincide con ROLES_STAFF del código', async () => {
    const filas = await db.execute<{ rol: string }>(sql`SELECT unnest(enum_range(NULL::rol_staff))::text AS rol`)
    expect(filas.map((f) => f.rol)).toEqual([...ROLES_STAFF])
  })

  it('la bitácora es de solo inserción', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    await asignarRolStaff(contexto(db, admin), { usuarioId: await crearUsuarioDePrueba(db), rol: 'finanzas' })
    await expect(db.update(auditLog).set({ accion: 'alterada' })).rejects.toThrow()
    await expect(db.delete(auditLog)).rejects.toThrow()
    await expect(db.execute(sql`TRUNCATE audit_log`)).rejects.toThrow()
  })
})

describe('asignarRolStaff', () => {
  it('un admin da de alta y queda en la bitácora con su autor, IP y valores', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const nuevo = await crearUsuarioDePrueba(db)

    const perfil = await asignarRolStaff(contexto(db, admin), { usuarioId: nuevo, rol: 'cobranza_caja' })

    expect(perfil).toMatchObject({ usuarioId: nuevo, rol: 'cobranza_caja', activo: true, createdBy: admin.usuarioId })
    expect(perfil.createdAt).toEqual(AHORA)
    const [bitacora] = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(1)
    expect(bitacora).toMatchObject({
      usuarioId: admin.usuarioId,
      tipoActor: 'staff',
      accion: 'insert',
      tabla: 'perfiles_staff',
      registroId: String(perfil.id),
      antes: null,
      ip: '203.0.113.7',
    })
    expect(bitacora?.despues).toMatchObject({ rol: 'cobranza_caja', usuario_id: nuevo })
  })

  it.each(ROLES_STAFF.filter((r) => r !== 'admin'))('el rol %s no puede administrar usuarios', async (rol) => {
    const actor = await crearStaffDePrueba(db, rol)
    const nuevo = await crearUsuarioDePrueba(db)
    await expect(asignarRolStaff(contexto(db, actor), { usuarioId: nuevo, rol: 'admin' })).rejects.toThrow(ErrorDePermiso)
    await expect(desactivarStaff(contexto(db, actor), { usuarioId: nuevo })).rejects.toThrow(ErrorDePermiso)
    expect(await perfilDe(nuevo)).toBeUndefined()
  })

  it('nadie se da permisos a sí mismo: clientes y procesos del sistema tampoco pasan', async () => {
    const usuarioId = await crearUsuarioDePrueba(db)
    await expect(asignarRolStaff(contexto(db, { tipo: 'cliente', usuarioId, clienteId: 1 }), { usuarioId, rol: 'admin' })).rejects.toThrow(ErrorDePermiso)
    await expect(asignarRolStaff(contexto(db, { tipo: 'sistema', proceso: 'webhook' }), { usuarioId, rol: 'admin' })).rejects.toThrow(ErrorDePermiso)
  })

  it('valida la entrada: rol inventado o usuario inexistente', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    await expect(asignarRolStaff(contexto(db, admin), { usuarioId: 'x', rol: 'superadmin' })).rejects.toThrow(ZodError)
    await expect(asignarRolStaff(contexto(db, admin), { usuarioId: 'no-existe', rol: 'finanzas' })).rejects.toThrow(ErrorDeNegocio)
  })

  it('cambiar el rol revoca las sesiones del usuario y guarda antes y después', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    await db.insert(sesiones).values({ id: 's1', userId: vendedor.usuarioId, token: 't1', expiresAt: new Date('2027-01-01T00:00:00Z') })

    await asignarRolStaff(contexto(db, admin), { usuarioId: vendedor.usuarioId, rol: 'contratos' })

    expect(await db.select().from(sesiones).where(eq(sesiones.userId, vendedor.usuarioId))).toEqual([])
    const [bitacora] = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(1)
    expect(bitacora).toMatchObject({ accion: 'update', antes: { rol: 'vendedor' }, despues: { rol: 'contratos' } })
  })
})

describe('desactivarStaff', () => {
  it('desactiva sin borrar y revoca sesiones', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const caja = await crearStaffDePrueba(db, 'cobranza_caja')
    await db.insert(sesiones).values({ id: 's2', userId: caja.usuarioId, token: 't2', expiresAt: new Date('2027-01-01T00:00:00Z') })

    await desactivarStaff(contexto(db, admin), { usuarioId: caja.usuarioId })

    expect(await perfilDe(caja.usuarioId)).toMatchObject({ activo: false, desactivadoPor: admin.usuarioId, desactivadoAt: AHORA })
    expect(await db.select().from(sesiones)).toEqual([])
  })

  it('el último admin no se puede desactivar ni degradar', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    await expect(desactivarStaff(contexto(db, admin), { usuarioId: admin.usuarioId })).rejects.toThrow(/último administrador/)
    await expect(asignarRolStaff(contexto(db, admin), { usuarioId: admin.usuarioId, rol: 'finanzas' })).rejects.toThrow(/último administrador/)
    expect(await perfilDe(admin.usuarioId)).toMatchObject({ rol: 'admin', activo: true })
  })

  it('concurrencia: dos admins que se dan de baja mutuamente al mismo tiempo dejan exactamente uno', async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      const a = await crearStaffDePrueba(db, 'admin')
      const b = await crearStaffDePrueba(db, 'admin')
      const resultados = await Promise.allSettled([
        desactivarStaff(contexto(db, a), { usuarioId: b.usuarioId }),
        desactivarStaff(contexto(db, b), { usuarioId: a.usuarioId }),
      ])
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const activos = await db.select().from(perfilesStaff).where(sql`rol = 'admin' AND activo`)
      expect(activos).toHaveLength(1)
      await db.execute(sql`TRUNCATE perfiles_staff, usuarios RESTART IDENTITY CASCADE`)
    }
  })
})
