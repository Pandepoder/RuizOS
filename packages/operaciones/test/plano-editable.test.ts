import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import {
  crearAlmacenamientoLocal,
  crearLotesEnBloquePlano,
  editarLoteDesdePlano,
  guardarFondoPlanoDesarrollo,
  guardarMapaEditableDesarrollo,
  listarLotes,
  obtenerCatalogoPublico,
  obtenerDesarrollo,
  validarMapaEditable,
  vincularFiguraLote,
} from '../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const dirTemp = mkdtempSync(path.join(os.tmpdir(), 'ruiz-plano-test-'))
const almacenamiento = crearAlmacenamientoLocal(dirTemp, 'secreto-firma-prueba-plano-editable-12345')

afterAll(() => {
  rmSync(dirTemp, { recursive: true, force: true })
})

/** PNG mínimo válido de 1×1 píxel (firma + IHDR + IDAT + IEND). */
const PNG_MINIMO = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02,
  0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x03, 0x01, 0x01,
  0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
])

describe('editor visual de planos (imagen base + polígonos editables + alta en bloque)', () => {
  it('validarMapaEditable aplica las mismas listas blancas anti-XSS que mapaDesdeSvg', () => {
    const valido = validarMapaEditable({
      viewBox: [0, 0, 1200, 800],
      figuras: [{ id: 'A-1', d: 'M 10,10 L 110,10 L 110,90 L 10,90 Z' }],
      textos: [
        { x: 40, y: 40, texto: 'Av. Principal', tamano: 16 },
        { x: 50, y: 50, texto: '<script>alert(1)</script>', tamano: 14 },
      ],
      fondo: { medioId: 7, ancho: 1200, alto: 800, opacidad: 0.85 },
    })
    expect(valido.figuras).toHaveLength(1)
    expect(valido.textos).toEqual([{ x: 40, y: 40, texto: 'Av. Principal', tamano: 16 }])
    expect(valido.fondo).toEqual({ medioId: 7, ancho: 1200, alto: 800, opacidad: 0.85 })

    expect(() =>
      validarMapaEditable({
        viewBox: [0, 0, 1200, 800],
        figuras: [{ id: 'A-1" onclick="alert(1)', d: 'M 0,0 L 10,10 Z' }],
        textos: [],
      }),
    ).toThrow(/caracteres no permitidos/)

    expect(() =>
      validarMapaEditable({
        viewBox: [0, 0, 1200, 800],
        figuras: [{ id: 'A-1', d: 'M 0,0; javascript:alert(1)' }],
        textos: [],
      }),
    ).toThrow(/geometría/)

    expect(() =>
      validarMapaEditable({
        viewBox: [0, 0, 1200, 800],
        figuras: [],
        textos: [],
      }),
    ).toThrow(/al menos una figura o una imagen base/)
  })

  it('sube plano base, edita polígonos, crea lotes en bloque y los publica con fondo en el portal', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctx = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'VDF', nombre: 'Valle de Flores' })
    const otroDev = await crearDesarrolloDePrueba(db, admin, { clave: 'OTR', nombre: 'Otro Fraccionamiento' })

    // 1. Subir plano base PNG (se guarda como entidad='etapa', sin contaminar la galería 'desarrollo')
    const fondo = await guardarFondoPlanoDesarrollo(
      ctx,
      almacenamiento,
      {
        desarrolloId: dev.id,
        ancho: 1600,
        alto: 1000,
        nombreOriginal: 'plano-maestro.png',
      },
      PNG_MINIMO,
    )
    expect(fondo.medioId).toBeGreaterThan(0)
    expect(fondo.mapa.fondo).toEqual({ medioId: fondo.medioId, ancho: 1600, alto: 1000, opacidad: 1 })
    expect(fondo.mapa.figuras).toEqual([])

    // 2. Evitar IDOR: otro desarrollo NO puede referenciar el medioId del plano de VDF
    await expect(
      guardarMapaEditableDesarrollo(ctx, {
        desarrolloId: otroDev.id,
        viewBox: [0, 0, 1600, 1000],
        figuras: [{ id: 'X-1', d: 'M 10,10 L 80,10 L 80,80 L 10,80 Z' }],
        textos: [],
        fondo: { medioId: fondo.medioId, ancho: 1600, alto: 1000, opacidad: 1 },
      }),
    ).rejects.toThrow(/no pertenece a este desarrollo/)

    // 3. Trazar 3 polígonos + etiqueta sobre el plano de VDF y guardar
    const guardado = await guardarMapaEditableDesarrollo(ctx, {
      desarrolloId: dev.id,
      viewBox: [0, 0, 1600, 1000],
      figuras: [
        { id: 'A-1', d: 'M 100,100 L 250,100 L 250,240 L 100,240 Z' },
        { id: 'A-2', d: 'M 260,100 L 410,100 L 410,240 L 260,240 Z' },
        { id: 'A-3', d: 'M 420,100 L 570,100 L 570,240 L 420,240 Z' },
      ],
      textos: [{ x: 300, y: 70, texto: 'Av. Las Flores', tamano: 20 }],
      fondo: { medioId: fondo.medioId, ancho: 1600, alto: 1000, opacidad: 0.7 },
    })
    expect(guardado).toEqual({ figuras: 3, textos: 1, lotesSinFigura: [], tieneFondo: true })

    // 4. Crear 2 lotes en bloque ligados a A-1 y A-2
    const bloque = await crearLotesEnBloquePlano(ctx, {
      desarrolloId: dev.id,
      lotes: [
        { manzana: 'A', numero: '1', clave: 'A-1', tipo: 'Habitacional', superficie: '160', precioM2: '2500', mapaPathId: 'A-1' },
        { manzana: 'A', numero: '2', clave: 'A-2', tipo: 'Habitacional', superficie: '180', precioM2: '2600', mapaPathId: 'A-2' },
      ],
    })
    expect(bloque.creados).toHaveLength(2)
    expect(bloque.creados[0]!.precioCentavos).toBe(40_000_000)
    expect(bloque.creados[1]!.precioCentavos).toBe(46_800_000)

    // 5. Vincular un lote existente sin figura a A-3 y luego desvincularlo
    const suelto = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'A', numero: '3', superficie: '150', precioM2: '2400' })
    const ligado = await vincularFiguraLote(ctx, { loteId: suelto.id, mapaPathId: 'A-3' })
    expect(ligado.mapaPathId).toBe('A-3')

    // 6. Verificar proyección pública en Portal
    const publico = await obtenerCatalogoPublico(db, dev.id, AHORA)
    expect(publico).not.toBeNull()
    expect(publico!.desarrollo.medios).toEqual([]) // El fondo del plano no contamina las fotos editoriales
    expect(publico!.mapa?.fondo).toEqual({ medioId: fondo.medioId, ancho: 1600, alto: 1000, opacidad: 0.7 })
    expect(publico!.lotes.map((l) => l.mapaPathId)).toEqual(['A-1', 'A-2', 'A-3'])

    const interno = await obtenerDesarrollo(ctx, dev.id)
    expect(interno.mapa?.figuras).toHaveLength(3)

    // 7. Editar nombre, medidas (linderos), superficie y precio directo desde el plano preservando propietario y comentarios internos
    const editado = await editarLoteDesdePlano(ctx, {
      id: suelto.id,
      manzana: 'A',
      numero: '3E',
      clave: 'ESQ-A3',
      tipo: 'Esquina',
      superficie: '185.50',
      precioM2: '2800.00',
      linderos: {
        norte: { metros: '10.00', colinda: 'Av. Las Flores' },
        sur: { metros: '10.00', colinda: 'Lote A-4' },
        oriente: { metros: '18.55', colinda: 'Parque Central' },
        poniente: { metros: '18.55', colinda: 'Lote A-2' },
      },
    })
    expect(editado.clave).toBe('ESQ-A3')
    expect(editado.tipo).toBe('Esquina')
    expect(editado.superficieM2).toBe('185.50')
    expect(editado.precioCentavos).toBe(51_940_000)
    expect(editado.linderos?.norte?.metros).toBe('10.00')
    expect(editado.mapaPathId).toBe('A-3')

    const todosLotes = await listarLotes(ctx, { desarrolloId: dev.id })
    const verificado = todosLotes.find((l) => l.clave === 'ESQ-A3')
    expect(verificado?.linderos?.oriente?.colinda).toBe('Parque Central')

    // 8. (H-07) Reemplazar imagen base con conservarFiguras=true y distinta resolución: archiva fondo previo y conserva viewBox
    const fondo2 = await guardarFondoPlanoDesarrollo(
      ctx,
      almacenamiento,
      {
        desarrolloId: dev.id,
        ancho: 2400,
        alto: 1500,
        nombreOriginal: 'plano-actualizado.png',
        conservarFiguras: true,
      },
      PNG_MINIMO,
    )
    expect(fondo2.medioId).not.toBe(fondo.medioId)
    expect(fondo2.mapa.viewBox).toEqual([0, 0, 1600, 1000])
    expect(fondo2.mapa.figuras).toHaveLength(3)
    expect(fondo2.mapa.fondo).toEqual({ medioId: fondo2.medioId, ancho: 1600, alto: 1000, opacidad: 0.7 })

    const [medioPrevio] = await db.select({ estado: esquema.mediosPublicos.estado }).from(esquema.mediosPublicos).where(eq(esquema.mediosPublicos.id, fondo.medioId))
    expect(medioPrevio?.estado).toBe('archivado')

    // 9. (H-07) Al eliminar A-3 con desvincularLotesSinFigura=true se limpia mapaPathId del lote ESQ-A3
    const sinA3 = await guardarMapaEditableDesarrollo(ctx, {
      desarrolloId: dev.id,
      viewBox: [0, 0, 1600, 1000],
      figuras: [
        { id: 'A-1', d: 'M 100,100 L 250,100 L 250,240 L 100,240 Z' },
        { id: 'A-2', d: 'M 260,100 L 410,100 L 410,240 L 260,240 Z' },
      ],
      textos: [],
      fondo: { medioId: fondo2.medioId, ancho: 1600, alto: 1000, opacidad: 0.7 },
      desvincularLotesSinFigura: true,
    })
    expect(sinA3.lotesSinFigura).toEqual([])
    const lotesFinal = await listarLotes(ctx, { desarrolloId: dev.id })
    expect(lotesFinal.find((l) => l.clave === 'ESQ-A3')?.mapaPathId).toBeNull()
  })
})
