import { describe, expect, it } from 'vitest'
import { bloquearLote, desbloquearLote, editarDesarrollo, guardarMapaDesarrollo, listarDesarrollosPublicos, obtenerCatalogoPublico } from '../src'
import { AHORA, DESARROLLO, SVG_DE_PRUEBA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()

/**
 * Regresión A-07: "un anónimo ve columnas internas del lote".
 * Estas listas son el contrato de lo que se publica. Si alguien agrega un campo a las
 * consultas públicas, esta prueba falla hasta que se decida aquí que sí es público.
 */
const CAMPOS_DESARROLLO = [
  'descripcion',
  'destacado',
  'editorial',
  'id',
  'mapsUrl',
  'medios',
  'montoApartadoCentavos',
  'nombre',
  'ordenCatalogo',
  'simuladorConfig',
  'tipo',
  'ubicacion',
]
const CAMPOS_LOTE = ['clave', 'estado', 'id', 'manzana', 'mapaPathId', 'numero', 'precioCentavos', 'precioM2Centavos', 'superficieM2', 'tipo']

async function preparar() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const d = await crearDesarrolloDePrueba(db, admin, { descripcion: 'Lotes campestres' })
  await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId: d.id, svg: SVG_DE_PRUEBA })
  const disponible = await crearLoteDePrueba(db, admin, d.id, { mapaPathId: 'f1', propietario: 'Dueño Secreto', comentariosInternos: 'Comentario secreto' })
  const bloqueado = await crearLoteDePrueba(db, admin, d.id, { numero: '2', precioM2: '1000', mapaPathId: 'f2' })
  await bloquearLote(contexto(db, admin), { loteId: bloqueado.id, motivo: 'Motivo secreto', dias: 3 })
  await crearLoteDePrueba(db, admin, d.id, { numero: '3', precioM2: '5000' })
  return { admin, d, disponible, bloqueado }
}

describe('catálogo público (A-07)', () => {
  it('publica exactamente los campos acordados y nada interno', async () => {
    const { d } = await preparar()
    const catalogo = (await obtenerCatalogoPublico(db, d.id, AHORA))!

    expect(Object.keys(catalogo.desarrollo).sort()).toEqual(CAMPOS_DESARROLLO)
    for (const lote of catalogo.lotes) expect(Object.keys(lote).sort()).toEqual(CAMPOS_LOTE)
    expect(Object.keys(catalogo.mapa!).sort()).toEqual(['figuras', 'textos', 'viewBox'])

    const todo = JSON.stringify([catalogo, await listarDesarrollosPublicos(db, AHORA)])
    for (const secreto of ['Secreto', 'secreto', 'propietario', 'comentarios', 'bloqueado', 'motivo', 'createdBy', 'engancheMinimo', 'clave":"PRU']) {
      expect(todo).not.toContain(secreto)
    }
  })

  it('un bloqueo interno se ve como "no disponible" y solo se libera cuando admin desbloquea', async () => {
    const { admin, d, bloqueado } = await preparar()
    const catalogo = (await obtenerCatalogoPublico(db, d.id, AHORA))!
    expect(catalogo.lotes.map((l) => [l.numero, l.estado])).toEqual([['1', 'disponible'], ['2', 'no_disponible'], ['3', 'disponible']])

    const [resumen] = await listarDesarrollosPublicos(db, AHORA)
    expect(resumen).toMatchObject({ nombre: 'Desarrollo de Prueba', lotesDisponibles: 2, precioDesdeCentavos: 30_000_000, montoApartadoCentavos: 200_000 })

    // Al vencer la vigencia del bloqueo (3 días) NO se libera automáticamente.
    const despues = new Date(AHORA.getTime() + 3 * 86_400_000)
    expect((await obtenerCatalogoPublico(db, d.id, despues))!.lotes.find((l) => l.id === bloqueado.id)?.estado).toBe('no_disponible')
    expect((await listarDesarrollosPublicos(db, despues))[0]).toMatchObject({ lotesDisponibles: 2, precioDesdeCentavos: 30_000_000 })

    // Únicamente tras desbloqueo explícito del admin vuelve a estar disponible.
    await desbloquearLote(contexto(db, admin, despues), { loteId: bloqueado.id })
    expect((await obtenerCatalogoPublico(db, d.id, despues))!.lotes.find((l) => l.id === bloqueado.id)?.estado).toBe('disponible')
    expect((await listarDesarrollosPublicos(db, despues))[0]).toMatchObject({ lotesDisponibles: 3, precioDesdeCentavos: 12_000_000 })
  })

  it('un desarrollo en borrador, inactivo o inexistente no se publica, ni por id directo', async () => {
    const { admin, d } = await preparar()
    await editarDesarrollo(contexto(db, admin), { ...DESARROLLO, id: d.id, estado: 'borrador' })
    expect(await listarDesarrollosPublicos(db, AHORA)).toEqual([])
    expect(await obtenerCatalogoPublico(db, d.id, AHORA)).toBeNull()
    await editarDesarrollo(contexto(db, admin), { ...DESARROLLO, id: d.id, estado: 'inactivo' })
    expect(await listarDesarrollosPublicos(db, AHORA)).toEqual([])
    expect(await obtenerCatalogoPublico(db, d.id, AHORA)).toBeNull()
    for (const raro of [999_999, 'abc', '1 OR 1=1', -1, null, '']) expect(await obtenerCatalogoPublico(db, raro, AHORA)).toBeNull()
  })

  it('un desarrollo sin lotes se lista con cero disponibles y sin precio', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    await crearDesarrolloDePrueba(db, admin)
    expect(await listarDesarrollosPublicos(db, AHORA)).toMatchObject([{ lotesDisponibles: 0, precioDesdeCentavos: null }])
  })
})
