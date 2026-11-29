import { ErrorDePermiso, ROLES_STAFF, type RolStaff, alcanceDeRol } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { desc, eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { bloquearLote, crearDesarrollo, crearLote, desbloquearLote, editarDesarrollo, editarLote, guardarMapaDesarrollo, listarDesarrollos, listarLotes, obtenerLote } from '../src'
import { AHORA, DESARROLLO, LOTE, SVG_DE_PRUEBA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { auditLog, lotes } = esquema
const { db } = usarBase()

const rolesCon = (cap: Parameters<typeof alcanceDeRol>[1]) => ROLES_STAFF.filter((r) => alcanceDeRol(r, cap) === 'todos')
const rolesSin = (cap: Parameters<typeof alcanceDeRol>[1]) => ROLES_STAFF.filter((r) => alcanceDeRol(r, cap) === 'ninguno')

describe('desarrollos', () => {
  it('crea en centavos, normaliza la clave y deja bitácora', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrollo(contexto(db, admin), { ...DESARROLLO, clave: ' pru ', mapsUrl: 'https://maps.example/x' })
    expect(d).toMatchObject({ clave: 'PRU', montoApartadoCentavos: 200_000, engancheMinimoCentavos: 1_500_000, estado: 'activo', createdBy: admin.usuarioId })
    const [b] = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(1)
    expect(b).toMatchObject({ tabla: 'desarrollos', accion: 'insert', usuarioId: admin.usuarioId })
  })

  it.each(rolesSin('editar_desarrollos'))('%s no puede crear ni editar desarrollos', async (rol) => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    const actor = await crearStaffDePrueba(db, rol)
    await expect(crearDesarrollo(contexto(db, actor), { ...DESARROLLO, clave: 'OTRO' })).rejects.toThrow(ErrorDePermiso)
    await expect(editarDesarrollo(contexto(db, actor), { ...DESARROLLO, id: d.id, nombre: 'Hackeado' })).rejects.toThrow(ErrorDePermiso)
    await expect(guardarMapaDesarrollo(contexto(db, actor), { desarrolloId: d.id, svg: SVG_DE_PRUEBA })).rejects.toThrow(ErrorDePermiso)
  })

  it('rechaza claves repetidas, montos inválidos, campos desconocidos y HTML en el nombre', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    await crearDesarrollo(ctx, DESARROLLO)
    await expect(crearDesarrollo(ctx, { ...DESARROLLO, clave: 'pru' })).rejects.toThrow(ErrorDeNegocio)
    await expect(crearDesarrollo(ctx, { ...DESARROLLO, clave: 'A', montoApartado: '0' })).rejects.toThrow(ZodError)
    await expect(crearDesarrollo(ctx, { ...DESARROLLO, clave: 'B', montoApartado: '12.345' })).rejects.toThrow(ZodError)
    await expect(crearDesarrollo(ctx, { ...DESARROLLO, clave: 'C', createdBy: 'otro' })).rejects.toThrow(ZodError)
    await expect(crearDesarrollo(ctx, { ...DESARROLLO, clave: 'D', nombre: '<img src=x onerror=alert(1)>' })).rejects.toThrow(ZodError)
    await expect(crearDesarrollo(ctx, { ...DESARROLLO, clave: 'E', mapsUrl: 'javascript:alert(1)' })).rejects.toThrow(ZodError)
  })

  it('el mapa se guarda saneado, no entra a la bitácora y se reportan los lotes que quedaron sin figura', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId: d.id, svg: SVG_DE_PRUEBA })
    await crearLoteDePrueba(db, admin, d.id, { mapaPathId: 'f2' })

    const r = await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId: d.id, svg: SVG_DE_PRUEBA.replace('id="f2"', 'id="otra"') })
    expect(r).toEqual({ figuras: 3, textos: 0, lotesSinFigura: ['1-1'] })

    const recientes = await db.select().from(auditLog).where(eq(auditLog.tabla, 'desarrollos')).orderBy(desc(auditLog.id)).limit(2)
    const bUpdate = recientes.find((x) => x.accion === 'update')
    const bResumen = recientes.find((x) => x.accion === 'mapa_desarrollo_actualizado')
    expect(bUpdate?.accion).toBe('update')
    expect(JSON.stringify(recientes)).not.toContain('M0 0h10')
    expect(bUpdate?.despues).toMatchObject({ _columnas_excluidas_cambiaron: ['mapa'] })
    expect(bResumen?.despues).toMatchObject({ figurasAntes: 3, figurasDespues: 3, lotesSinFigura: ['1-1'] })

    const [resumen] = await listarDesarrollos(contexto(db, admin))
    expect(resumen).toMatchObject({ tieneMapa: true, totalLotes: 1, lotesDisponibles: 1 })
    expect(resumen).not.toHaveProperty('mapa')
  })
})

describe('lotes', () => {
  it('el precio se calcula con la fórmula única y la clave se arma sola', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLote(contexto(db, admin), { desarrolloId: d.id, coto: 'A', manzana: '3', numero: '14', superficie: '120.50', precioM2: '1,999.99', propietario: 'Dueño Ficticio' })
    expect(lote).toMatchObject({ clave: 'A-3-14', superficieM2: '120.50', precioM2Centavos: 199_999, precioCentavos: 24_099_880, estado: 'disponible', tipo: 'Habitacional' })
    // El mismo propietario, escrito distinto, no se duplica.
    const otro = await crearLoteDePrueba(db, admin, d.id, { numero: '15', propietario: 'DUEÑO FICTICIO' })
    expect(otro.propietarioId).toBe(lote.propietarioId)
  })

  it('nadie fija el precio, el estado ni el bloqueo desde la entrada', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    const ctx = contexto(db, admin)
    for (const extra of [{ precioCentavos: 1 }, { estado: 'vendido' }, { bloqueadoPor: admin.usuarioId }, { precio: '1' }]) {
      await expect(crearLote(ctx, { ...LOTE, desarrolloId: d.id, ...extra })).rejects.toThrow(ZodError)
    }
    const lote = await crearLoteDePrueba(db, admin, d.id)
    await expect(editarLote(ctx, { ...LOTE, id: lote.id, disponibilidad: 'vendido' })).rejects.toThrow(ZodError)
    await expect(editarLote(ctx, { ...LOTE, id: lote.id, disponibilidad: 'apartado' })).rejects.toThrow(ZodError)
  })

  it('restricciones: clave y figura únicas por desarrollo; la figura debe existir en el mapa', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId: d.id, svg: SVG_DE_PRUEBA })
    await crearLoteDePrueba(db, admin, d.id, { mapaPathId: 'f1' })
    await expect(crearLoteDePrueba(db, admin, d.id)).rejects.toThrow(/Ya existe un lote/)
    await expect(crearLoteDePrueba(db, admin, d.id, { numero: '2', mapaPathId: 'f1' })).rejects.toThrow(/ya está ligada/)
    await expect(crearLoteDePrueba(db, admin, d.id, { numero: '3', mapaPathId: 'no-existe' })).rejects.toThrow(/no tiene una figura/)
    // La misma clave sí cabe en otro desarrollo.
    const otro = await crearDesarrolloDePrueba(db, admin, { clave: 'OTRO' })
    await expect(crearLoteDePrueba(db, admin, otro.id)).resolves.toMatchObject({ clave: '1-1' })
  })

  it('la base rechaza un bloqueo sin responsable aunque el código falle', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, d.id)
    await expect(db.update(lotes).set({ estado: 'bloqueado' }).where(eq(lotes.id, lote.id))).rejects.toThrow()
    await expect(db.update(lotes).set({ precioCentavos: 0 }).where(eq(lotes.id, lote.id))).rejects.toThrow()
  })

  it.each(rolesSin('editar_lotes'))('%s no puede crear ni editar lotes', async (rol) => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, d.id)
    const actor = await crearStaffDePrueba(db, rol)
    await expect(crearLote(contexto(db, actor), { ...LOTE, desarrolloId: d.id, numero: '9' })).rejects.toThrow(ErrorDePermiso)
    await expect(editarLote(contexto(db, actor), { ...LOTE, id: lote.id, precioM2: '1' })).rejects.toThrow(ErrorDePermiso)
  })

  it('editar recalcula el precio y solo alterna disponible ↔ no disponible', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, d.id)
    const ctx = contexto(db, admin)
    expect(await editarLote(ctx, { ...LOTE, id: lote.id, precioM2: '3000', disponibilidad: 'no_disponible' })).toMatchObject({ precioCentavos: 36_000_000, estado: 'no_disponible' })
    expect(await editarLote(ctx, { ...LOTE, id: lote.id, disponibilidad: 'disponible' })).toMatchObject({ estado: 'disponible' })
    await bloquearLote(ctx, { loteId: lote.id, motivo: 'Revisión de linderos' })
    await expect(editarLote(ctx, { ...LOTE, id: lote.id, disponibilidad: 'no_disponible' })).rejects.toThrow(ErrorDeNegocio)
  })
})

describe('bloqueo de lotes (C-09)', () => {
  async function preparar() {
    const admin = await crearStaffDePrueba(db, 'admin')
    const d = await crearDesarrolloDePrueba(db, admin)
    return { admin, d, lote: await crearLoteDePrueba(db, admin, d.id, { propietario: 'Dueño Ficticio', comentariosInternos: 'Nota interna' }) }
  }

  it('solo admin fija vigencia o desbloquea; al vencer sigue bloqueado hasta que admin lo libere o extienda', async () => {
    const { admin, d, lote } = await preparar()
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    // Vendedor no puede fijar vigencia (`aprobar_extension_vigencia`), solo admin.
    await expect(bloquearLote(contexto(db, vendedor), { loteId: lote.id, motivo: 'Cliente interesado', dias: 2 })).rejects.toThrow(ErrorDePermiso)
    const bloqueado = await bloquearLote(contexto(db, admin), { loteId: lote.id, motivo: 'Cliente interesado', dias: 2 })
    expect(bloqueado).toMatchObject({ estado: 'bloqueado', bloqueadoPor: admin.usuarioId, motivoBloqueo: 'Cliente interesado', bloqueadoHasta: new Date('2026-11-14T05:30:00Z') })

    const vista = (ahora: Date) => listarLotes(contexto(db, admin, ahora), { desarrolloId: d.id }).then((l) => l[0])
    expect(await vista(AHORA)).toMatchObject({ estado: 'bloqueado', bloqueoVencido: false, motivoBloqueo: 'Cliente interesado', bloqueadoPorNombre: 'Staff admin' })
    // Al vencer la vigencia NO se libera automáticamente: marca bloqueoVencido=true.
    expect(await vista(new Date('2026-11-14T05:30:00Z'))).toMatchObject({ estado: 'bloqueado', bloqueoVencido: true, motivoBloqueo: 'Cliente interesado' })

    // Tampoco puede sobreescribirse sin que admin lo desbloquee primero.
    await expect(bloquearLote(contexto(db, admin, new Date('2026-11-15T00:00:00Z')), { loteId: lote.id, motivo: 'Otro motivo' })).rejects.toThrow(ErrorDeNegocio)
    await desbloquearLote(contexto(db, admin, new Date('2026-11-15T00:00:00Z')), { loteId: lote.id })
    expect(await vista(new Date('2026-11-15T00:00:00Z'))).toMatchObject({ estado: 'disponible', bloqueoVencido: false, motivoBloqueo: null })
  })

  it('permisos: cada rol bloquea y desbloquea según la matriz', async () => {
    const { admin, lote } = await preparar()
    for (const rol of ROLES_STAFF.filter((r) => r !== 'admin')) {
      const actor = await crearStaffDePrueba(db, rol as RolStaff)
      const intento = bloquearLote(contexto(db, actor), { loteId: lote.id, motivo: 'Motivo de prueba' })
      if (rolesCon('bloquear_lote').includes(rol)) await expect(intento).resolves.toMatchObject({ estado: 'bloqueado' })
      else {
        await expect(intento).rejects.toThrow(ErrorDePermiso)
        await bloquearLote(contexto(db, admin), { loteId: lote.id, motivo: 'Motivo de prueba' })
      }
      const desbloqueo = desbloquearLote(contexto(db, actor), { loteId: lote.id })
      if (rolesCon('desbloquear_lote').includes(rol)) await expect(desbloqueo).resolves.toMatchObject({ estado: 'disponible', bloqueadoPor: null })
      else {
        await expect(desbloqueo).rejects.toThrow(ErrorDePermiso)
        await desbloquearLote(contexto(db, admin), { loteId: lote.id })
      }
    }
  })

  it('concurrencia: de 8 bloqueos simultáneos del mismo lote, exactamente uno gana', async () => {
    const { lote } = await preparar()
    const actores = await Promise.all(Array.from({ length: 8 }, () => crearStaffDePrueba(db, 'vendedor')))
    const resultados = await Promise.allSettled(actores.map((a) => bloquearLote(contexto(db, a), { loteId: lote.id, motivo: `Bloqueo de ${a.usuarioId}` })))
    const ganadores = resultados.filter((r) => r.status === 'fulfilled')
    expect(ganadores).toHaveLength(1)
    const [final] = await db.select().from(lotes).where(eq(lotes.id, lote.id))
    expect(final?.bloqueadoPor).toBe((ganadores[0] as PromiseFulfilledResult<{ bloqueadoPor: string }>).value.bloqueadoPor)
    const [cambios] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM audit_log WHERE tabla = 'lotes' AND accion = 'update' AND registro_id = ${String(lote.id)} AND despues ->> 'estado' = 'bloqueado' AND ocurrido_at > now() - interval '1 minute' AND antes ->> 'estado' = 'disponible' AND despues ->> 'motivo_bloqueo' LIKE 'Bloqueo de %'`)
    expect(cambios?.n).toBe(1)
  })

  it('el vendedor externo recibe los lotes sin propietario, comentarios ni datos del bloqueo (A-07)', async () => {
    const { admin, d, lote } = await preparar()
    await bloquearLote(contexto(db, admin), { loteId: lote.id, motivo: 'Motivo confidencial', dias: 5 })
    const externo = await crearStaffDePrueba(db, 'vendedor_externo')

    const [visto] = await listarLotes(contexto(db, externo), { desarrolloId: d.id })
    expect(visto).toMatchObject({ clave: '1-1', precioCentavos: 30_000_000, estado: 'bloqueado', propietario: null, comentariosInternos: null, motivoBloqueo: null, bloqueadoPorNombre: null, bloqueadoHasta: null })
    expect(JSON.stringify(await obtenerLote(contexto(db, externo), lote.id))).not.toMatch(/Dueño Ficticio|Nota interna|confidencial/)

    const [interno] = await listarLotes(contexto(db, admin), { desarrolloId: d.id })
    expect(interno).toMatchObject({ propietario: 'Dueño Ficticio', comentariosInternos: 'Nota interna', motivoBloqueo: 'Motivo confidencial' })
  })
})
