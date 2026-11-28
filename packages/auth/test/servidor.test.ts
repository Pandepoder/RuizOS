import { crearDb, esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, inject, it } from 'vitest'
import { crearAuth, crearUsuarioConPassword, resolverActorCliente, resolverActorStaff } from '../src/servidor'

const urlBase = inject('urlBase')
const conn = urlBase ? crearDb(urlBase) : null
const db = (conn?.db ?? null) as unknown as ReturnType<typeof crearDb>['db']
if (conn) afterAll(conn.cerrar)

const SECRETO = 'secreto-solo-para-pruebas-de-al-menos-32-caracteres'
const admin = conn ? crearAuth({ db, app: 'admin', urlBase: 'http://localhost:3000', secreto: SECRETO }) : (null as never)
const portal = conn ? crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: SECRETO }) : (null as never)

const PASSWORD = 'frase-ficticia-de-prueba-1'

/** Inicia sesión y devuelve los encabezados (cookie) de la siguiente petición. */
async function iniciarSesion(email: string, password = PASSWORD): Promise<Headers> {
  const { headers } = await admin.api.signInEmail({ body: { email, password }, returnHeaders: true })
  const cookie = headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
  return new Headers({ cookie })
}

describe.runIf(Boolean(urlBase))('Better Auth sobre nuestro esquema', () => {
  it('el registro público está desactivado (C-04)', async () => {
    await expect(admin.api.signUpEmail({ body: { name: 'Intruso', email: 'intruso@prueba.invalid', password: PASSWORD } })).rejects.toThrow()
    expect(await db.select().from(esquema.usuarios).where(eq(esquema.usuarios.email, 'intruso@prueba.invalid'))).toEqual([])
  })

  it('rechaza contraseñas cortas al crear usuarios', async () => {
    await expect(crearUsuarioConPassword(admin, { nombre: 'X', email: 'corta@prueba.invalid', password: 'corta' })).rejects.toThrow()
  })

  it('contraseña incorrecta y correo inexistente fallan igual', async () => {
    await crearUsuarioConPassword(admin, { nombre: 'Existe', email: 'existe@prueba.invalid', password: PASSWORD })
    const error = async (email: string) => {
      try {
        await admin.api.signInEmail({ body: { email, password: 'otra-frase-equivocada' } })
        return 'sin error'
      } catch (e) {
        return (e as Error).message
      }
    }
    expect(await error('existe@prueba.invalid')).toBe(await error('nadie@prueba.invalid'))
  })

  it('de la cookie al Actor: sin perfil → falta 2FA → ok → desactivado', async () => {
    const usuarioId = await crearUsuarioConPassword(admin, { nombre: 'Caja Ficticia', email: 'caja@prueba.invalid', password: PASSWORD })
    const headers = await iniciarSesion('caja@prueba.invalid')

    expect(await resolverActorStaff(admin, db, new Headers())).toEqual({ estado: 'sin_sesion' })
    // Un usuario autenticado que no es staff (p. ej. un cliente) no entra al admin.
    expect(await resolverActorStaff(admin, db, headers)).toEqual({ estado: 'sin_perfil' })

    await db.insert(esquema.perfilesStaff).values({ usuarioId, rol: 'cobranza_caja' })
    expect(await resolverActorStaff(admin, db, headers)).toEqual({ estado: 'falta_2fa', usuarioId })

    await db.update(esquema.usuarios).set({ twoFactorEnabled: true }).where(eq(esquema.usuarios.id, usuarioId))
    expect(await resolverActorStaff(admin, db, headers)).toEqual({
      estado: 'ok',
      actor: { tipo: 'staff', usuarioId, rol: 'cobranza_caja', activo: true },
      nombre: 'Caja Ficticia',
      email: 'caja@prueba.invalid',
    })

    // El rol se lee en cada petición: un cambio aplica de inmediato, sin esperar a que expire la sesión.
    await db.update(esquema.perfilesStaff).set({ rol: 'finanzas' }).where(eq(esquema.perfilesStaff.usuarioId, usuarioId))
    expect(await resolverActorStaff(admin, db, headers)).toMatchObject({ actor: { rol: 'finanzas' } })

    await db.update(esquema.perfilesStaff).set({ activo: false }).where(eq(esquema.perfilesStaff.usuarioId, usuarioId))
    expect(await resolverActorStaff(admin, db, headers)).toEqual({ estado: 'sin_perfil' })

    // Y sin la fila de sesión (revocada), la cookie ya no vale nada.
    await db.delete(esquema.sesiones).where(eq(esquema.sesiones.userId, usuarioId))
    expect(await resolverActorStaff(admin, db, headers)).toEqual({ estado: 'sin_sesion' })
  })

  it('la cookie del admin no abre sesión en el portal (nombres de cookie distintos)', async () => {
    await crearUsuarioConPassword(admin, { nombre: 'Otra', email: 'otra@prueba.invalid', password: PASSWORD })
    const headers = await iniciarSesion('otra@prueba.invalid')
    expect(headers.get('cookie')).toContain('ruiz-admin')
    expect(await portal.api.getSession({ headers })).toBeNull()
  })

  it('resolverActorCliente exige cliente ligado y consentimiento vigente (N-06, C-04)', async () => {
    const uid = await crearUsuarioConPassword(portal, { nombre: 'Cliente Portal', email: 'cliente-portal@prueba.invalid', password: PASSWORD })
    const { headers } = await portal.api.signInEmail({ body: { email: 'cliente-portal@prueba.invalid', password: PASSWORD }, returnHeaders: true })
    const cookieHeaders = new Headers({ cookie: headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') })

    expect(cookieHeaders.get('cookie')).toContain('ruiz-portal')
    expect(await admin.api.getSession({ headers: cookieHeaders })).toBeNull()

    // Sin expediente ligado -> sin_cliente
    expect(await resolverActorCliente(portal, db, cookieHeaders, 'JU-FO-001 REV 1')).toEqual({ estado: 'sin_cliente' })

    const [cliente] = await db
      .insert(esquema.clientes)
      .values({ nombre: 'Cliente', apellidoPaterno: 'Portal', email: 'cliente-portal@prueba.invalid', usuarioId: uid })
      .returning()

    // Sin consentimiento -> falta_consentimiento
    expect(await resolverActorCliente(portal, db, cookieHeaders, 'JU-FO-001 REV 1')).toEqual({
      estado: 'falta_consentimiento',
      usuarioId: uid,
      clienteId: cliente!.id,
      nombre: 'Cliente Portal',
    })

    // Con consentimiento de la versión vigente -> ok
    await db.insert(esquema.consentimientos).values({
      clienteId: cliente!.id,
      usuarioId: uid,
      avisoVersion: 'JU-FO-001 REV 1',
      aceptaFinalidadesSecundarias: false,
      origen: 'invitacion',
    })
    expect(await resolverActorCliente(portal, db, cookieHeaders, 'JU-FO-001 REV 1')).toEqual({
      estado: 'ok',
      actor: { tipo: 'cliente', usuarioId: uid, clienteId: cliente!.id },
      nombre: 'Cliente Portal',
    })

    // Si se publica una versión nueva del aviso, vuelve a pedir consentimiento
    expect(await resolverActorCliente(portal, db, cookieHeaders, 'JU-FO-001 REV 2')).toMatchObject({
      estado: 'falta_consentimiento',
      clienteId: cliente!.id,
    })
  })
})
