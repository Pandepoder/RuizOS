import { ErrorDePermiso, ROLES_STAFF, alcanceDeRol } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { decodificarCsv, guardarMapaDesarrollo, importarLotes, plantillaCsvLotes } from '../src'
import { leerCsv } from '../src/catalogo/csv'
import { type ActorStaff, SVG_DE_PRUEBA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()

const ENCABEZADO = 'clavedesarrollo,manzana,nolote,superficie,preciopormt2'
const csv = (...filas: string[]) => [ENCABEZADO, ...filas].join('\r\n')
const cuantosLotes = async () => (await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM lotes`))[0]!.n

async function preparar(): Promise<{ admin: ActorStaff; desarrolloId: number }> {
  const admin = await crearStaffDePrueba(db, 'admin')
  const d = await crearDesarrolloDePrueba(db, admin)
  return { admin, desarrolloId: d.id }
}

describe('lector de CSV', () => {
  const limites = { maxFilas: 10, maxColumnas: 5 }
  it('comillas, comas y saltos de línea dentro de un campo; filas vacías fuera', () => {
    expect(leerCsv('a,b\r\n"x, con coma","dice ""hola""\nsegunda línea"\r\n,\r\n\r\n1,2', limites)).toEqual([
      ['a', 'b'],
      ['x, con coma', 'dice "hola"\nsegunda línea'],
      ['1', '2'],
    ])
  })
  it('detecta punto y coma (Excel en español) y decodifica Windows-1252', () => {
    expect(leerCsv('a;b\n1,5;2', limites)).toEqual([['a', 'b'], ['1,5', '2']])
    expect(decodificarCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x64, 0x75, 0x65, 0xc3, 0xb1, 0x6f]))).toBe('dueño') // UTF-8 con BOM
    expect(decodificarCsv(new Uint8Array([0x64, 0x75, 0x65, 0xf1, 0x6f]))).toBe('dueño') // Windows-1252
  })
  it('límites y comillas sin cerrar', () => {
    expect(() => leerCsv(`a\n${'1\n'.repeat(11)}`, limites)).toThrow(/más de 10 filas/)
    expect(() => leerCsv('a,b,c,d,e,f', limites)).toThrow(/columnas/)
    expect(() => leerCsv('a\n"sin cerrar', limites)).toThrow(/comillas/)
  })
})

describe('importarLotes', () => {
  it('la plantilla que se descarga se puede importar tal cual', async () => {
    const { admin } = await preparar()
    const r = await importarLotes(contexto(db, admin), { csv: decodificarCsv(new TextEncoder().encode(plantillaCsvLotes())), aplicar: true })
    expect(r).toMatchObject({ filas: 1, errores: [], aplicada: true })
  })

  it('vista previa no escribe; aplicar crea todo con precios calculados, propietarios y linderos', async () => {
    const { admin, desarrolloId } = await preparar()
    await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId, svg: SVG_DE_PRUEBA })
    const archivo = [
      'Desarrollo;Manzana;Lote;Superficie;preciopormt2;Dueño;coto;estatus;linderonte;colindanciante;figuramapa;columna_desconocida',
      'pru;1;1;120;2,500.00;Dueño Uno;A;D;8.00;Lote 2;f1;x',
      'PRU;1;2;120.50;1999.99;dueño uno;;N;;;;x',
      'PRU;2;1;"1,200.00";100;;;;;;f2;x',
    ].join('\n')

    const previa = await importarLotes(contexto(db, admin), { csv: archivo, aplicar: false })
    expect(previa).toMatchObject({ filas: 3, errores: [], aplicada: false, resumen: [{ desarrollo: 'Desarrollo de Prueba', lotes: 3, superficieM2: '1440.50', valorCentavos: 30_000_000 + 24_099_880 + 12_000_000 }] })
    expect(await cuantosLotes()).toBe(0)

    expect(await importarLotes(contexto(db, admin), { csv: archivo, aplicar: true })).toMatchObject({ aplicada: true })
    const filas = await db.select().from(esquema.lotes).orderBy(esquema.lotes.id)
    expect(filas.map((l) => [l.clave, l.estado, l.precioCentavos, l.mapaPathId])).toEqual([
      ['A-1-1', 'disponible', 30_000_000, 'f1'],
      ['1-2', 'no_disponible', 24_099_880, null],
      ['2-1', 'disponible', 12_000_000, 'f2'],
    ])
    expect(filas[0]).toMatchObject({ linderos: { norte: { metros: '8.00', colinda: 'Lote 2' } }, createdBy: admin.usuarioId })
    expect(filas[0]?.propietarioId).toBe(filas[1]?.propietarioId)
    expect(await db.select().from(esquema.propietarios)).toHaveLength(1)
  })

  it('todo o nada: una sola fila mala y no se escribe ninguna; el reporte dice fila y motivo', async () => {
    const { admin, desarrolloId } = await preparar()
    await crearLoteDePrueba(db, admin, desarrolloId, { manzana: '9', numero: '9' })
    const archivo = csv(
      'PRU,1,1,120,2500', // 2: buena
      'PRU,1,2,ciento veinte,2500', // 3
      'NOEXISTE,1,3,120,2500', // 4
      'PRU,1,1,100,2000', // 5: repetida en el archivo
      'PRU,9,9,100,2000', // 6: ya existe en la base
      'PRU,,7,100,0', // 7: sin manzana
      'PRU,1,8,100,2500.999', // 8
      'PRU,<b>1</b>,9,100,2500', // 9
    )
    const r = await importarLotes(contexto(db, admin), { csv: archivo, aplicar: true })
    expect(r.aplicada).toBe(false)
    expect(r.resumen).toEqual([])
    expect(r.errores.map((e) => e.fila)).toEqual([3, 4, 5, 6, 7, 8, 9])
    const de = (fila: number) => r.errores.find((e) => e.fila === fila)!.mensajes.join(' | ')
    expect(de(3)).toMatch(/Superficie/)
    expect(de(4)).toMatch(/no existe la clave "NOEXISTE"/)
    expect(de(5)).toMatch(/repetido en el archivo \(fila 2\)/)
    expect(de(6)).toMatch(/ya existe/)
    expect(de(7)).toMatch(/Manzana/)
    expect(de(8)).toMatch(/Precio por m²/)
    expect(de(9)).toMatch(/< >/)
    expect(await cuantosLotes()).toBe(1)
  })

  it('no se importan apartados, ventas ni bloqueos: esos estados tienen sus operaciones', async () => {
    const { admin } = await preparar()
    for (const estatus of ['A', 'V', 'B', 'vendido']) {
      const r = await importarLotes(contexto(db, admin), { csv: `${ENCABEZADO},estatus\nPRU,1,1,120,2500,${estatus}`, aplicar: true })
      expect(r.errores[0]?.mensajes[0]).toMatch(/Estatus no permitido/)
    }
    expect(await cuantosLotes()).toBe(0)
  })

  it('archivo sin columnas obligatorias, vacío o demasiado grande', async () => {
    const { admin } = await preparar()
    const ctx = contexto(db, admin)
    await expect(importarLotes(ctx, { csv: 'manzana,nolote\n1,1', aplicar: false })).rejects.toThrow(/Faltan columnas obligatorias: clavedesarrollo, superficie, preciopormt2/)
    await expect(importarLotes(ctx, { csv: ENCABEZADO, aplicar: false })).rejects.toThrow(/no tiene filas/)
    await expect(importarLotes(ctx, { csv: `${ENCABEZADO},manzana\nPRU,1,1,1,1,1`, aplicar: false })).rejects.toThrow(/repetidas/)
    await expect(importarLotes(ctx, { csv: csv(...Array.from({ length: 5001 }, (_, i) => `PRU,1,${i},100,100`)), aplicar: false })).rejects.toThrow(ErrorDeNegocio)
    await expect(importarLotes(ctx, { csv: 'x'.repeat(1024 * 1024 + 1), aplicar: false })).rejects.toThrow()
  })

  it.each(ROLES_STAFF.filter((r) => alcanceDeRol(r, 'importar_lotes') === 'ninguno'))('%s no puede importar (ni siquiera la vista previa)', async (rol) => {
    await preparar()
    const actor = await crearStaffDePrueba(db, rol)
    await expect(importarLotes(contexto(db, actor), { csv: csv('PRU,1,1,120,2500'), aplicar: false })).rejects.toThrow(ErrorDePermiso)
    await expect(importarLotes(contexto(db, actor), { csv: csv('PRU,1,1,120,2500'), aplicar: true })).rejects.toThrow(ErrorDePermiso)
    expect(await cuantosLotes()).toBe(0)
  })

  it('concurrencia: el mismo archivo enviado 5 veces a la vez se aplica una sola vez, completo', async () => {
    const { admin } = await preparar()
    const archivo = csv(...Array.from({ length: 40 }, (_, i) => `PRU,1,${i + 1},100,1000`))
    const resultados = await Promise.allSettled(Array.from({ length: 5 }, () => importarLotes(contexto(db, admin), { csv: archivo, aplicar: true })))
    const aplicadas = resultados.filter((r) => r.status === 'fulfilled' && r.value.aplicada)
    expect(aplicadas).toHaveLength(1)
    expect(await cuantosLotes()).toBe(40)
  })
})
