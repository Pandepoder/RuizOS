import { ErrorDePermiso } from '@ruiz/auth'
import { crearAuth } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { darDeAltaStaff, listarStaff } from '../src'
import { contexto, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const auth = db ? crearAuth({ db, app: 'admin', urlBase: 'http://localhost:3000', secreto: 'secreto-solo-para-pruebas-de-al-menos-32-caracteres' }) : (null as never)

describe('darDeAltaStaff', () => {
  it('crea la cuenta con una contraseña inicial que sirve para entrar y que no queda en la bitácora', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')

    const { perfil, passwordInicial } = await darDeAltaStaff(contexto(db, admin), auth, { nombre: ' Caja Uno ', email: 'Caja.Uno@Prueba.invalid', rol: 'cobranza_caja' })

    expect(perfil).toMatchObject({ rol: 'cobranza_caja', activo: true, createdBy: admin.usuarioId })
    expect(passwordInicial.length).toBeGreaterThanOrEqual(20)
    const sesion = await auth.api.signInEmail({ body: { email: 'caja.uno@prueba.invalid', password: passwordInicial } })
    expect(sesion.user).toMatchObject({ name: 'Caja Uno', email: 'caja.uno@prueba.invalid' })

    const [fuga] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM audit_log WHERE antes::text LIKE ${`%${passwordInicial}%`} OR despues::text LIKE ${`%${passwordInicial}%`}`)
    expect(fuga?.n).toBe(0)
  })

  it('quien no es admin no puede, y no se crea ninguna cuenta', async () => {
    const finanzas = await crearStaffDePrueba(db, 'finanzas')
    await expect(darDeAltaStaff(contexto(db, finanzas), auth, { nombre: 'Intruso', email: 'intruso@prueba.invalid', rol: 'admin' })).rejects.toThrow(ErrorDePermiso)
    expect(await db.select().from(esquema.usuarios).where(sql`email = 'intruso@prueba.invalid'`)).toEqual([])
  })

  it('rechaza correos repetidos y entradas inválidas', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    await darDeAltaStaff(ctx, auth, { nombre: 'Persona Uno', email: 'repetido@prueba.invalid', rol: 'vendedor' })
    await expect(darDeAltaStaff(ctx, auth, { nombre: 'Persona Dos', email: 'REPETIDO@prueba.invalid', rol: 'vendedor' })).rejects.toThrow(ErrorDeNegocio)
    await expect(darDeAltaStaff(ctx, auth, { nombre: 'X', email: 'no-es-correo', rol: 'vendedor' })).rejects.toThrow(ZodError)
  })
})

describe('listarStaff', () => {
  it('solo para admin; no expone hashes ni secretos', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const caja = await crearStaffDePrueba(db, 'cobranza_caja')

    const lista = await listarStaff(contexto(db, admin))

    expect(lista.map((f) => f.usuarioId).sort()).toEqual([admin.usuarioId, caja.usuarioId].sort())
    expect(Object.keys(lista[0]!).sort()).toEqual(['activo', 'dosFactores', 'email', 'nombre', 'rol', 'usuarioId'])
    await expect(listarStaff(contexto(db, caja))).rejects.toThrow(ErrorDePermiso)
  })
})
