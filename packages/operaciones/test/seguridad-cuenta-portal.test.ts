/**
 * F-10 (docs/hallazgos-revision-independiente-2026-11.md): cambiar el correo de un cliente desde el
 * admin NO debe cambiar el correo de acceso de su cuenta del portal. Si lo hiciera, quien tiene
 * `editar_clientes` (incluido el vendedor externo sobre sus clientes) podría pedir "recuperar
 * contraseña" al correo nuevo y quedarse con la cuenta.
 */
import { esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { crearCliente, crearCorreoEnMemoria, crearInvitacionPortal, editarCliente } from '../src'
import { AHORA, contexto, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { clientes, invitacionesPortal, sesiones, usuarios } = esquema
const { db } = usarBase()

async function clienteConCuentaPortal(emailAcceso: string) {
  const admin = await crearStaffDePrueba(db, 'admin')
  const externo = await crearStaffDePrueba(db, 'vendedor_externo')
  const cli = await crearCliente(contexto(db, externo), { nombre: 'Lucía', apellidoPaterno: 'Portal', email: emailAcceso })
  const usuarioId = await crearUsuarioDePrueba(db, 'Lucía Portal')
  await db.update(usuarios).set({ email: emailAcceso }).where(eq(usuarios.id, usuarioId))
  await db.update(clientes).set({ usuarioId }).where(eq(clientes.id, cli.id))
  await db.insert(sesiones).values({ id: `ses_${usuarioId}`, userId: usuarioId, token: `tok_${usuarioId}`, expiresAt: new Date(AHORA.getTime() + 86_400_000) })
  return { admin, externo, cli, usuarioId }
}

describe('F-10: el cambio de correo hecho por el personal no toma la cuenta del portal', () => {
  it('un vendedor externo cambia el correo de su cliente: la cuenta no pasa al correo nuevo, se suspende y se desliga', async () => {
    const { externo, cli, usuarioId } = await clienteConCuentaPortal('lucia.real@ruiz.test')

    const editado = await editarCliente(contexto(db, externo), { id: cli.id, nombre: 'Lucía', apellidoPaterno: 'Portal', email: 'atacante@ruiz.test' })

    // El dato de contacto sí cambia.
    expect(editado.email).toBe('atacante@ruiz.test')
    // Ninguna cuenta de acceso queda con el correo nuevo: "recuperar contraseña" no llega a nadie.
    expect(await db.select().from(usuarios).where(eq(usuarios.email, 'atacante@ruiz.test'))).toHaveLength(0)
    // La cuenta anterior queda suspendida con un correo inválido y sin sesiones.
    const [cuenta] = await db.select().from(usuarios).where(eq(usuarios.id, usuarioId))
    expect(cuenta?.email).toMatch(/@suspendido\.invalid$/)
    expect(await db.select().from(sesiones).where(eq(sesiones.userId, usuarioId))).toHaveLength(0)
    // Y se desliga del expediente: el acceso se recupera solo con una invitación nueva.
    const [despues] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
    expect(despues?.usuarioId).toBeNull()
  })

  it('el camino legítimo sigue funcionando: después del cambio, quien puede invitar manda la invitación al correo nuevo', async () => {
    const { admin, cli } = await clienteConCuentaPortal('lucia.vieja@ruiz.test')
    await editarCliente(contexto(db, admin), { id: cli.id, nombre: 'Lucía', apellidoPaterno: 'Portal', email: 'lucia.nueva@ruiz.test' })

    const correo = crearCorreoEnMemoria()
    const inv = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cli.id })
    const [fila] = await db.select().from(invitacionesPortal).where(eq(invitacionesPortal.id, inv.invitacionId))
    expect(fila?.email).toBe('lucia.nueva@ruiz.test')
    expect(fila?.revocadaAt).toBeNull()
    expect(correo.enviados.at(-1)?.para).toBe('lucia.nueva@ruiz.test')
  })

  it('dos desvinculaciones seguidas del mismo cliente no chocan por el correo de suspensión (único)', async () => {
    const { admin, cli } = await clienteConCuentaPortal('lucia.uno@ruiz.test')
    await editarCliente(contexto(db, admin), { id: cli.id, nombre: 'Lucía', apellidoPaterno: 'Portal', email: 'lucia.dos@ruiz.test' })
    // Se vuelve a ligar una cuenta nueva (como si hubiera aceptado otra invitación) y se cambia otra vez.
    const segunda = await crearUsuarioDePrueba(db, 'Lucía Portal 2')
    await db.update(usuarios).set({ email: 'lucia.dos@ruiz.test' }).where(eq(usuarios.id, segunda))
    await db.update(clientes).set({ usuarioId: segunda }).where(eq(clientes.id, cli.id))
    await expect(
      editarCliente(contexto(db, admin), { id: cli.id, nombre: 'Lucía', apellidoPaterno: 'Portal', email: 'lucia.tres@ruiz.test' }),
    ).resolves.toMatchObject({ email: 'lucia.tres@ruiz.test' })
  })

  it('sin cambio de correo, la cuenta del portal no se toca', async () => {
    const { externo, cli, usuarioId } = await clienteConCuentaPortal('lucia.fija@ruiz.test')
    await editarCliente(contexto(db, externo), { id: cli.id, nombre: 'Lucía', apellidoPaterno: 'Portal', email: 'lucia.fija@ruiz.test', telefono: '3312345678' })
    const [cuenta] = await db.select().from(usuarios).where(eq(usuarios.id, usuarioId))
    expect(cuenta?.email).toBe('lucia.fija@ruiz.test')
    const [despues] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
    expect(despues?.usuarioId).toBe(usuarioId)
    expect(await db.select().from(sesiones).where(eq(sesiones.userId, usuarioId))).toHaveLength(1)
  })
})
