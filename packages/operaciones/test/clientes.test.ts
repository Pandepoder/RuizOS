import { ErrorDePermiso, ROLES_STAFF, alcanceDeRol } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { desc, eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { crearCifrador, crearCliente, editarCliente, guardarBeneficiarios, listarClientes, obtenerCliente, verDatosSensibles } from '../src'
import { LLAVE_PRUEBA_HMAC, LLAVE_PRUEBA_V1, cifrado, contexto, crearStaffDePrueba, usarBase } from './apoyo'

const { auditLog, clientes } = esquema
const { db } = usarBase()

// Datos FICTICIOS con formato válido.
const CURP = 'FIPA900101MJCCRN08'
const RFC = 'FIPA900101AB1'
const ELECTOR = 'FCPRAN90010114M900'
const ANA = { nombre: 'Ana', apellidoPaterno: 'Ficticia', email: 'Ana@Prueba.invalid', telefono: '33 5550 0101', curp: CURP.toLowerCase(), rfc: RFC, claveElector: ELECTOR }

describe('cifrado de datos restringidos', () => {
  it('ida y vuelta; cada cifrado es distinto; el índice es estable', () => {
    const a = cifrado.cifrar(CURP)
    const b = cifrado.cifrar(CURP)
    expect(a).not.toBe(b)
    expect(a).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/)
    expect(a).not.toContain(CURP)
    expect(cifrado.descifrar(a)).toBe(CURP)
    expect(cifrado.indice(CURP)).toBe(cifrado.indice(CURP))
    expect(cifrado.indice(CURP)).not.toBe(cifrado.indice(RFC))
  })

  it('un valor alterado, o reetiquetado a otra versión de llave, no descifra', () => {
    const [v, iv, etiqueta, cuerpo] = cifrado.cifrar(CURP).split('.')
    const alterado = cuerpo!.slice(0, -1) + (cuerpo!.endsWith('A') ? 'B' : 'A')
    expect(() => cifrado.descifrar([v, iv, etiqueta, alterado].join('.'))).toThrow()
    expect(() => cifrado.descifrar(['v2', iv, etiqueta, cuerpo].join('.'))).toThrow()
    expect(() => cifrado.descifrar('texto en claro')).toThrow()
  })

  it('rotación: la llave nueva cifra, la vieja sigue descifrando, y se sabe qué falta recifrar', () => {
    const viejo = cifrado.cifrar(CURP)
    const rotado = crearCifrador({ llaves: [['v1', LLAVE_PRUEBA_V1], ['v2', Buffer.alloc(32, 2).toString('base64')]], llaveHmac: LLAVE_PRUEBA_HMAC })
    expect(rotado.descifrar(viejo)).toBe(CURP)
    expect(rotado.estaDesactualizado(viejo)).toBe(true)
    const nuevo = rotado.cifrar(CURP)
    expect(nuevo.startsWith('v2.')).toBe(true)
    expect(rotado.estaDesactualizado(nuevo)).toBe(false)
    expect(() => cifrado.descifrar(nuevo)).toThrow() // quien solo tiene v1 no abre v2
  })

  it('rechaza llaves mal formadas o reutilizadas', () => {
    expect(() => crearCifrador({ llaves: [['v1', 'corta']], llaveHmac: LLAVE_PRUEBA_HMAC })).toThrow()
    expect(() => crearCifrador({ llaves: [['v1', LLAVE_PRUEBA_V1]], llaveHmac: LLAVE_PRUEBA_V1 })).toThrow()
    expect(() => crearCifrador({ llaves: [], llaveHmac: LLAVE_PRUEBA_HMAC })).toThrow()
  })
})

describe('expediente del cliente', () => {
  it('guarda CURP, RFC y clave de elector cifrados: ni la base ni la bitácora los tienen en claro', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cliente = await crearCliente(contexto(db, admin), ANA)

    expect(cliente).toMatchObject({ nombre: 'Ana', email: 'ana@prueba.invalid', tieneCurp: true, tieneRfc: true, tieneClaveElector: true, vendedorUsuarioId: null })
    expect(JSON.stringify(cliente)).not.toMatch(/FIPA900101|FCPRAN|cifrad|indice/i)

    const [volcado] = await db.execute<{ todo: string }>(sql`SELECT (SELECT string_agg(c::text, ' ') FROM clientes c) || ' ' || (SELECT string_agg(a::text, ' ') FROM audit_log a WHERE a.tabla = 'clientes') AS todo`)
    for (const secreto of [CURP, RFC, ELECTOR, CURP.toLowerCase()]) expect(volcado!.todo).not.toContain(secreto)

    const [fila] = await db.select().from(clientes).where(eq(clientes.id, cliente.id))
    expect(cifrado.descifrar(fila!.curpCifrado!)).toBe(CURP)
    expect(fila!.curpIndice).toBe(cifrado.indice(CURP))
  })

  it('la base rechaza un dato restringido en claro aunque el código falle', async () => {
    await expect(db.insert(clientes).values({ nombre: 'X', apellidoPaterno: 'Y', curpCifrado: CURP, curpIndice: 'i' })).rejects.toThrow()
    await expect(db.insert(clientes).values({ nombre: 'X', apellidoPaterno: 'Y', curpCifrado: cifrado.cifrar(CURP) })).rejects.toThrow() // sin índice
  })

  it('leer los datos restringidos exige la capacidad y deja rastro de quién, cuándo y de quién', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cliente = await crearCliente(contexto(db, admin), ANA)

    expect(await verDatosSensibles(contexto(db, admin), { clienteId: cliente.id })).toEqual({ curp: CURP, rfc: RFC, claveElector: ELECTOR })
    const [b] = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(1)
    expect(b).toMatchObject({ accion: 'lectura_sensible', tabla: 'clientes', registroId: String(cliente.id), usuarioId: admin.usuarioId, ip: '203.0.113.7' })
    expect(JSON.stringify(b)).not.toContain(CURP)

    for (const rol of ROLES_STAFF.filter((r) => alcanceDeRol(r, 'ver_datos_sensibles') === 'ninguno')) {
      const actor = await crearStaffDePrueba(db, rol)
      await expect(verDatosSensibles(contexto(db, actor), { clienteId: cliente.id })).rejects.toThrow(ErrorDePermiso)
    }
    const [lecturas] = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM audit_log WHERE accion = 'lectura_sensible' AND registro_id = ${String(cliente.id)} AND id > ${b!.id}`,
    )
    expect(lecturas?.n).toBe(0)
  })

  it('editar: lo restringido que llega vacío se conserva; lo que llega se reemplaza', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    const cliente = await crearCliente(ctx, ANA)
    const editado = await editarCliente(ctx, { id: cliente.id, nombre: 'Ana María', apellidoPaterno: 'Ficticia', curp: '', rfc: 'FIPA900101XY2', domicilio: { calle: 'Calle Inventada', codigoPostal: '44100' } })
    expect(editado).toMatchObject({ nombre: 'Ana María', email: null, tieneCurp: true, domicilio: { calle: 'Calle Inventada', codigoPostal: '44100' } })
    expect(await verDatosSensibles(ctx, { clienteId: cliente.id })).toEqual({ curp: CURP, rfc: 'FIPA900101XY2', claveElector: ELECTOR })
  })

  it('valida: formato de CURP, correo, teléfono, código postal, HTML en el nombre y campos que nadie debe mandar', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    for (const malo of [
      { curp: 'NO-ES-CURP' },
      { email: 'no-es-correo' },
      { telefono: 'llámame' },
      { domicilio: { codigoPostal: '123' } },
      { nombre: '<script>alert(1)</script>' },
      { vendedorUsuarioId: 'otro' },
      { estado: 'anonimizado' },
      { usuarioId: admin.usuarioId },
      { curpCifrado: 'v1.a.b.c' },
    ]) {
      await expect(crearCliente(ctx, { ...ANA, ...malo })).rejects.toThrow(ZodError)
    }
  })

  it('no se duplican la CURP ni el correo (aunque cambien mayúsculas); el mensaje no revela de quién son', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    await crearCliente(ctx, ANA)
    await expect(crearCliente(ctx, { ...ANA, email: 'otra@prueba.invalid' })).rejects.toThrow('Ya existe un cliente con esa CURP.')
    await expect(crearCliente(ctx, { nombre: 'Otra', apellidoPaterno: 'Persona', email: 'ANA@prueba.invalid' })).rejects.toThrow('Ya existe un cliente activo con ese correo.')
  })

  it('beneficiarios: se reemplaza la lista completa y no pueden sumar más de 100 %', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    const cliente = await crearCliente(ctx, ANA)
    await guardarBeneficiarios(ctx, { clienteId: cliente.id, beneficiarios: [{ nombre: 'Hijo Ficticio', parentesco: 'Hijo', porcentaje: '60' }, { nombre: 'Hija Ficticia', porcentaje: '40' }] })
    expect((await obtenerCliente(ctx, cliente.id)).beneficiarios).toEqual([
      { nombre: 'Hijo Ficticio', parentesco: 'Hijo', porcentaje: '60.00' },
      { nombre: 'Hija Ficticia', parentesco: null, porcentaje: '40.00' },
    ])
    await expect(guardarBeneficiarios(ctx, { clienteId: cliente.id, beneficiarios: [{ nombre: 'A', porcentaje: '60' }, { nombre: 'B', porcentaje: '40.01' }] })).rejects.toThrow(ErrorDeNegocio)
    await expect(guardarBeneficiarios(ctx, { clienteId: cliente.id, beneficiarios: [{ nombre: 'A', porcentaje: '0' }] })).rejects.toThrow(ZodError)
    await guardarBeneficiarios(ctx, { clienteId: cliente.id, beneficiarios: [] })
    expect((await obtenerCliente(ctx, cliente.id)).beneficiarios).toEqual([])
  })
})

describe('alcance: el vendedor externo solo ve y toca a sus propios clientes (C-05)', () => {
  async function preparar() {
    const admin = await crearStaffDePrueba(db, 'admin')
    const externoA = await crearStaffDePrueba(db, 'vendedor_externo')
    const externoB = await crearStaffDePrueba(db, 'vendedor_externo')
    const deA = await crearCliente(contexto(db, externoA), { ...ANA, nombre: 'Cliente', apellidoPaterno: 'De A' })
    const deB = await crearCliente(contexto(db, externoB), { nombre: 'Cliente', apellidoPaterno: 'De B', curp: 'GODE561231HDFXXX09' })
    const deLaCasa = await crearCliente(contexto(db, admin), { nombre: 'Cliente', apellidoPaterno: 'De La Casa' })
    return { admin, externoA, externoB, deA, deB, deLaCasa }
  }

  it('el listado sale filtrado desde la consulta', async () => {
    const { admin, externoA, deA } = await preparar()
    expect(deA.vendedorUsuarioId).toBe(externoA.usuarioId)
    expect((await listarClientes(contexto(db, externoA))).map((c) => c.nombreCompleto)).toEqual(['Cliente De A'])
    expect(await listarClientes(contexto(db, externoA), { busqueda: 'De B' })).toEqual([])
    expect(await listarClientes(contexto(db, admin))).toHaveLength(3)
    expect((await listarClientes(contexto(db, admin), { busqueda: 'la casa' })).map((c) => c.nombreCompleto)).toEqual(['Cliente De La Casa'])
    // Los comodines de la búsqueda son texto, no patrones.
    expect(await listarClientes(contexto(db, admin), { busqueda: '%' })).toEqual([])
  })

  it('con el id de un cliente ajeno no puede ver, editar, leer datos restringidos ni tocar beneficiarios', async () => {
    const { externoA, deB, deLaCasa } = await preparar()
    const ctx = contexto(db, externoA)
    for (const ajeno of [deB.id, deLaCasa.id, 999_999]) {
      await expect(obtenerCliente(ctx, ajeno)).rejects.toThrow(ErrorDePermiso)
      await expect(editarCliente(ctx, { id: ajeno, nombre: 'Robado', apellidoPaterno: 'X' })).rejects.toThrow(ErrorDePermiso)
      await expect(verDatosSensibles(ctx, { clienteId: ajeno })).rejects.toThrow(ErrorDePermiso)
      await expect(guardarBeneficiarios(ctx, { clienteId: ajeno, beneficiarios: [] })).rejects.toThrow(ErrorDePermiso)
    }
    const [intacto] = await db.select().from(clientes).where(eq(clientes.id, deB.id))
    expect(intacto?.nombre).toBe('Cliente')
    const [lecturas] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM audit_log WHERE accion = 'lectura_sensible' AND usuario_id = ${externoA.usuarioId}`)
    expect(lecturas?.n).toBe(0)
  })

  it('sobre los suyos sí puede, incluidos los datos restringidos', async () => {
    const { externoA, deA } = await preparar()
    const ctx = contexto(db, externoA)
    await expect(obtenerCliente(ctx, deA.id)).resolves.toMatchObject({ apellidoPaterno: 'De A' })
    await expect(verDatosSensibles(ctx, { clienteId: deA.id })).resolves.toMatchObject({ curp: CURP })
    await expect(editarCliente(ctx, { id: deA.id, nombre: 'Cliente', apellidoPaterno: 'De A', telefono: '3355500199' })).resolves.toMatchObject({ telefono: '3355500199' })
  })

  it.each(ROLES_STAFF.filter((r) => alcanceDeRol(r, 'ver_clientes') === 'ninguno'))('%s no ve clientes', async (rol) => {
    const { deLaCasa } = await preparar()
    const actor = await crearStaffDePrueba(db, rol)
    await expect(listarClientes(contexto(db, actor))).rejects.toThrow(ErrorDePermiso)
    await expect(obtenerCliente(contexto(db, actor), deLaCasa.id)).rejects.toThrow(ErrorDePermiso)
  })

  it.each(ROLES_STAFF.filter((r) => alcanceDeRol(r, 'editar_clientes') === 'ninguno'))('%s no crea ni edita clientes', async (rol) => {
    const { deLaCasa } = await preparar()
    const actor = await crearStaffDePrueba(db, rol)
    await expect(crearCliente(contexto(db, actor), { nombre: 'N', apellidoPaterno: 'P' })).rejects.toThrow(ErrorDePermiso)
    await expect(editarCliente(contexto(db, actor), { id: deLaCasa.id, nombre: 'N', apellidoPaterno: 'P' })).rejects.toThrow(ErrorDePermiso)
  })
})
