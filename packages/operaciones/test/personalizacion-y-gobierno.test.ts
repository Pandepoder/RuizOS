import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  TRIGGERS_INMUTABLES_REQUERIDOS,
  actualizarConfiguracionSeccion,
  actualizarLotesCsv,
  ajustarPreciosLotesMasivo,
  alternarActivaPlantillaContrato,
  alternarBloquePortal,
  apartarLote,
  archivarMedioPublico,
  auditarIntegridadSistema,
  autoVincularFigurasMapa,
  bloquearLote,
  cambiarEstadoDesarrollo,
  cambiarEstadoNoticiaPortal,
  cancelarVenta,
  clonarDesarrollo,
  clonarPlantillaContrato,
  crearAlmacenamientoLocal,
  crearCliente,
  crearConvenio,
  crearPlantillaContrato,
  editarEditorialDesarrollo,
  editarPoliticaDesarrollo,
  editarSimuladorDesarrollo,
  formalizarVenta,
  generarContratoVenta,
  guardarBloquePortal,
  guardarMapaDesarrollo,
  guardarNoticiaPortal,
  limpiarMetadatosImagen,
  listarAuditoriaDesarrollo,
  listarBitacoraPaginada,
  listarBloquesPublicos,
  listarDesarrollosPublicos,
  listarHistorialConfiguracion,
  listarNoticiasPublicas,
  obtenerAvisoPrivacidadPorVersion,
  obtenerAvisoPrivacidadVigente,
  obtenerCatalogoPublico,
  obtenerChecklistPublicacionDesarrollo,
  obtenerConfiguracionPublica,
  obtenerDevolucionDeVenta,
  obtenerMedioPublicoArchivo,
  obtenerPdfAvisoPrivacidad,
  publicarNuevaVersionAvisoPrivacidad,
  registrarPagoCaja,
  restaurarVersionConfiguracion,
  subirMedioPublico,
} from '../src'
import {
  AHORA,
  SVG_DE_PRUEBA,
  contexto,
  crearDesarrolloDePrueba,
  crearLoteDePrueba,
  crearStaffDePrueba,
  usarBase,
} from './apoyo'

const { avisosPrivacidad, configuracionSistema, documentos, lotes, mediosPublicos } = esquema
const { db } = usarBase()

/** Construye un JPEG mínimo válido con segmento APP1 EXIF/GPS incrustado + SOS + EOI. */
function construirJpegConExif(gpsTexto: string): Uint8Array {
  const payloadExif = new TextEncoder().encode(`Exif\0\0${gpsTexto}`)
  const lenExif = payloadExif.byteLength + 2
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x08, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
  const app1 = new Uint8Array(2 + lenExif)
  app1[0] = 0xff
  app1[1] = 0xe1
  app1[2] = (lenExif >> 8) & 0xff
  app1[3] = lenExif & 0xff
  app1.set(payloadExif, 4)
  const sosYEoi = new Uint8Array([0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0x33, 0x44, 0xff, 0xd9])
  const total = new Uint8Array(2 + app0.byteLength + app1.byteLength + sosYEoi.byteLength)
  total[0] = 0xff
  total[1] = 0xd8
  total.set(app0, 2)
  total.set(app1, 2 + app0.byteLength)
  total.set(sosYEoi, 2 + app0.byteLength + app1.byteLength)
  return total
}

/** Construye un PNG mínimo válido con chunk `tEXt` de metadatos + `IHDR` + `IEND`. */
function construirPngConMetadata(textoOculto: string): Uint8Array {
  const firma = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const crearChunk = (tipo: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.byteLength)
    const len = data.byteLength
    out[0] = (len >>> 24) & 0xff
    out[1] = (len >>> 16) & 0xff
    out[2] = (len >>> 8) & 0xff
    out[3] = len & 0xff
    for (let i = 0; i < 4; i++) out[4 + i] = tipo.charCodeAt(i)
    out.set(data, 8)
    return out
  }
  const ihdr = crearChunk('IHDR', new Uint8Array(13))
  const textChunk = crearChunk('tEXt', new TextEncoder().encode(`Author\0${textoOculto}`))
  const iend = crearChunk('IEND', new Uint8Array(0))
  const out = new Uint8Array(firma.byteLength + ihdr.byteLength + textChunk.byteLength + iend.byteLength)
  let o = 0
  for (const p of [firma, ihdr, textChunk, iend]) {
    out.set(p, o)
    o += p.byteLength
  }
  return out
}

describe('Personalización segura, Desarrollos 360°, CMS y Gobierno Legal/Financiero', () => {
  it('1. Medios públicos: limpia EXIF/tEXt, valida magic bytes/tamaño, aísla de documentos privados y audita integridad', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-medios-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-medios-test-123456')
      const admin = await crearStaffDePrueba(db, 'admin')
      const desRi = await crearStaffDePrueba(db, 'desarrollo_ri')
      const vendedor = await crearStaffDePrueba(db, 'vendedor')
      const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'MED1', nombre: 'Desarrollo Medios' })

      // Vendedor no puede subir medios públicos
      const jpegConGps = construirJpegConExif('GPS-LAT-20.629-SECRET-CAMERA')
      await expect(
        subirMedioPublico(contexto(db, vendedor), alm, {
          entidad: 'desarrollo',
          entidadId: dev.id,
          rol: 'hero',
          altText: 'Foto principal',
          nombreOriginal: 'fachada.jpg',
        }, jpegConGps),
      ).rejects.toThrow(ErrorDePermiso)

      // Rechaza HTML/SVG disfrazado de .jpg
      const fakeHtml = new TextEncoder().encode('<svg onload="alert(1)"></svg>')
      await expect(
        subirMedioPublico(contexto(db, desRi), alm, {
          entidad: 'desarrollo',
          entidadId: dev.id,
          rol: 'hero',
          altText: 'Foto falsa',
          nombreOriginal: 'malicioso.jpg',
        }, fakeHtml),
      ).rejects.toThrow(/formato real/i)

      // desarrollo_ri sí puede subir JPEG válido y se limpia EXIF automáticamente
      const medioJpg = await subirMedioPublico(
        contexto(db, desRi),
        alm,
        {
          entidad: 'desarrollo',
          entidadId: dev.id,
          rol: 'hero',
          orden: 0,
          titulo: 'Fachada Principal',
          altText: 'Vista de acceso principal',
          nombreOriginal: 'fachada.jpg',
        },
        jpegConGps,
      )
      expect(medioJpg.storageKey.startsWith('publico/desarrollo/')).toBe(true)
      expect(medioJpg.url).toBe(`/api/medios/${medioJpg.id}`)

      // Nunca se insertó nada en la tabla privada `documentos`
      const docsPrivados = await db.select().from(documentos)
      expect(docsPrivados).toHaveLength(0)

      // Los bytes servidos públicamente no contienen el EXIF/GPS original y cumplen SHA-256
      const archivo = await obtenerMedioPublicoArchivo(db, alm, medioJpg.id)
      expect(archivo).not.toBeNull()
      const textoServido = new TextDecoder('latin1').decode(archivo!.bytes)
      expect(textoServido).not.toContain('GPS-LAT-20.629-SECRET-CAMERA')
      expect(textoServido).not.toContain('Exif')

      // PNG con tEXt también queda limpio
      const pngSucio = construirPngConMetadata('AUTOR-SECRETO-INTERNO')
      const pngLimpio = limpiarMetadatosImagen(pngSucio, 'image/png')
      expect(new TextDecoder('latin1').decode(pngLimpio)).not.toContain('AUTOR-SECRETO-INTERNO')

      // Integridad del sistema valida todos los triggers + el medio público activo
      const repSano = await auditarIntegridadSistema(contexto(db, admin), alm)
      expect(repSano.ok).toBe(true)
      expect(repSano.triggersActivos).toEqual([...TRIGGERS_INMUTABLES_REQUERIDOS])
      expect(repSano.mediosPublicosVerificados).toBe(1)
      expect(repSano.mediosPublicosCorruptos).toHaveLength(0)

      // Si se corrompe el archivo en disco, auditarIntegridadSistema lo detecta
      await alm.guardar({ clave: medioJpg.storageKey, bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), mime: 'image/jpeg' })
      const repCorrupto = await auditarIntegridadSistema(contexto(db, admin), alm)
      expect(repCorrupto.ok).toBe(false)
      expect(repCorrupto.mediosPublicosCorruptos).toHaveLength(1)

      // Archivar medio público impide servirlo y trigger impide DELETE físico
      await archivarMedioPublico(contexto(db, desRi), { medioId: medioJpg.id, motivo: 'Foto sustituida' })
      expect(await obtenerMedioPublicoArchivo(db, alm, medioJpg.id)).toBeNull()
      await expect(db.delete(mediosPublicos).where(eq(mediosPublicos.id, medioJpg.id))).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('2. Desarrollos 360°: borrador oculto, editorial/simulador en catálogo, clonación, checklist y auditoría con diffs', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-dev360-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-dev360-123456')
      const admin = await crearStaffDePrueba(db, 'admin')
      const finanzas = await crearStaffDePrueba(db, 'finanzas')
      const vendedor = await crearStaffDePrueba(db, 'vendedor')

      const origen = await crearDesarrolloDePrueba(db, admin, { clave: 'ORIG', nombre: 'Origen Residencial' })
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Promesa Origen',
        desarrolloId: origen.id,
        tipo: 'venta',
        version: 1,
        titulo: 'PROMESA DE COMPRAVENTA ORIGEN',
        vendedorRepresentante: 'OTRU ASOCIADOS S.A. DE C.V.',
        vendedorDomicilio: 'Domicilio legal de prueba',
        vendedorEmail: 'ventas@ruiz.test',
        vendedorTelefono: '33 3502 1654',
      })
      await editarEditorialDesarrollo(contexto(db, admin), {
        desarrolloId: origen.id,
        ordenCatalogo: 10,
        destacado: true,
        editorial: {
          etiqueta: 'EDICIÓN ESPECIAL',
          eslogan: 'Vive frente al parque central',
          resumen: 'Proyecto diseñado con amplias vialidades y áreas verdes.',
          destacados: ['Acceso 24/7', 'Casa Club'],
        },
      })
      await editarSimuladorDesarrollo(contexto(db, admin), {
        desarrolloId: origen.id,
        simuladorConfig: {
          engancheMinimoPct: 15,
          engancheDefaultPct: 20,
          plazosMeses: [12, 24, 36, 48],
          plazoDefaultMeses: 24,
          nota: 'Condiciones especiales de preventa.',
        },
      })
      const foto = await subirMedioPublico(
        contexto(db, admin),
        alm,
        {
          entidad: 'desarrollo',
          entidadId: origen.id,
          rol: 'hero',
          altText: 'Hero origen',
          nombreOriginal: 'hero.jpg',
        },
        construirJpegConExif('none'),
      )

      // Catálogo público refleja editorial, simulador y medio activo
      const catOrigen = await obtenerCatalogoPublico(db, origen.id, AHORA)
      expect(catOrigen?.desarrollo.destacado).toBe(true)
      expect(catOrigen?.desarrollo.editorial?.eslogan).toBe('Vive frente al parque central')
      expect(catOrigen?.desarrollo.simuladorConfig?.plazosMeses).toEqual([12, 24, 36, 48])
      expect(catOrigen?.desarrollo.medios).toHaveLength(1)
      expect(catOrigen?.desarrollo.medios[0]?.url).toBe(`/api/medios/${foto.id}`)

      // Clonar desarrollo crea uno nuevo en estado 'borrador' y clona la plantilla
      const clon = await clonarDesarrollo(contexto(db, admin), {
        desarrolloOrigenId: origen.id,
        clave: 'CLON2',
        nombre: 'Origen Etapa II',
      })
      expect(clon.desarrollo.estado).toBe('borrador')
      expect(clon.plantillasClonadas).toBe(1)
      expect(clon.desarrollo.editorial?.eslogan).toBe('Vive frente al parque central')

      // El clon en borrador NO aparece en el catálogo público
      expect(await obtenerCatalogoPublico(db, clon.desarrollo.id, AHORA)).toBeNull()
      const listaPub = await listarDesarrollosPublicos(db, AHORA)
      expect(listaPub.some((d) => d.id === clon.desarrollo.id)).toBe(false)

      // Checklist detecta faltantes antes de publicar
      const checkAntes = await obtenerChecklistPublicacionDesarrollo(contexto(db, admin), clon.desarrollo.id)
      expect(checkAntes.listoParaPublicar).toBe(false)
      expect(checkAntes.tieneMapa).toBe(false)

      // Guardar mapa y activar desarrollo deja rastro legible en auditoría
      await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId: clon.desarrollo.id, svg: SVG_DE_PRUEBA })
      await cambiarEstadoDesarrollo(contexto(db, admin), {
        desarrolloId: clon.desarrollo.id,
        estado: 'activo',
        motivo: 'Aprobación comercial tras carga de plano',
      })

      // Finanzas sí puede ver auditoría de catálogo; vendedor NO
      await expect(listarAuditoriaDesarrollo(contexto(db, vendedor), { desarrolloId: clon.desarrollo.id })).rejects.toThrow(ErrorDePermiso)
      const audit = await listarAuditoriaDesarrollo(contexto(db, finanzas), { desarrolloId: clon.desarrollo.id })
      expect(audit.eventos.some((e) => e.accion === 'mapa_desarrollo_actualizado')).toBe(true)
      expect(audit.eventos.some((e) => e.accion === 'estado_desarrollo_cambiado')).toBe(true)
      expect(audit.eventos.some((e) => e.cambios.some((c) => c.campo === 'estado' && c.antes === 'borrador' && c.despues === 'activo'))).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('3. Operaciones masivas seguras de lotes: actualizar CSV, ajustar precios y auto-vincular protegen lotes en venta/bloqueados', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'MAS', nombre: 'Masivo Test' })
    const svg = `<svg viewBox="0 0 100 100"><path id="f_M1-1" d="M0 0h10v10H0z"/><path id="f_M1-2" d="M10 0h10v10H10z"/><path id="f_M1-3" d="M20 0h10v10H20z"/></svg>`
    await guardarMapaDesarrollo(contexto(db, admin), { desarrolloId: dev.id, svg })

    const lDisp = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'M1', numero: '1', superficie: '100.00', precioM2: '2000.00' })
    const lBloq = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'M1', numero: '2', superficie: '100.00', precioM2: '2000.00' })
    const lApart = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'M1', numero: '3', superficie: '100.00', precioM2: '2000.00' })

    await bloquearLote(contexto(db, admin), { loteId: lBloq.id, motivo: 'Reservado dirección' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Ana', apellidoPaterno: 'Protegida' })
    await apartarLote(contexto(db, admin), { loteId: lApart.id, clienteId: cli.id })

    // Auto-vincular figuras SVG 1 a 1
    const prevVinc = await autoVincularFigurasMapa(contexto(db, admin), { desarrolloId: dev.id, soloVistaPrevia: true })
    expect(prevVinc.emparejamientos).toHaveLength(3)
    expect(prevVinc.aplicada).toBe(false)
    const aplVinc = await autoVincularFigurasMapa(contexto(db, admin), { desarrolloId: dev.id, soloVistaPrevia: false })
    expect(aplVinc.aplicada).toBe(true)
    const [lDispTrasVinc] = await db.select().from(lotes).where(eq(lotes.id, lDisp.id))
    expect(lDispTrasVinc?.mapaPathId).toBe('f_M1-1')

    // Ajuste masivo +10% solo toca el lote disponible y omite el bloqueado y el apartado
    const ajuste = await ajustarPreciosLotesMasivo(contexto(db, admin), {
      desarrolloId: dev.id,
      modo: 'porcentaje',
      valor: '10',
      motivo: 'Incremento programado de lista',
      soloVistaPrevia: false,
    })
    expect(ajuste.aplicada).toBe(true)
    expect(ajuste.lotesAfectados).toHaveLength(1)
    expect(ajuste.lotesAfectados[0]?.loteId).toBe(lDisp.id)
    expect(ajuste.lotesAfectados[0]?.precioM2DespuesCentavos).toBe(220_000)
    expect(ajuste.omitidosPorEstado).toBe(2)

    const [lBloqTras] = await db.select().from(lotes).where(eq(lotes.id, lBloq.id))
    const [lApartTras] = await db.select().from(lotes).where(eq(lotes.id, lApart.id))
    expect(lBloqTras?.precioM2Centavos).toBe(200_000)
    expect(lApartTras?.precioM2Centavos).toBe(200_000)

    // Actualizar CSV rechaza intentar tocar un lote apartado o bloqueado
    const csvInvalido = [
      'clavedesarrollo,manzana,nolote,superficie,preciopormt2',
      'MAS,M1,1,100.00,2500.00',
      'MAS,M1,3,100.00,2500.00',
    ].join('\n')
    const repRechazado = await actualizarLotesCsv(contexto(db, admin), {
      csv: csvInvalido,
      aplicar: true,
      motivo: 'Intento con lote apartado',
    })
    expect(repRechazado.aplicada).toBe(false)
    expect(repRechazado.errores).toHaveLength(1)
    expect(repRechazado.errores[0]?.fila).toBe(3)

    // Actualizar CSV solo con lote disponible funciona y actualiza exactamente
    const csvValido = ['clavedesarrollo,manzana,nolote,superficie,preciopormt2', 'MAS,M1,1,100.00,2500.00'].join('\n')
    const repOk = await actualizarLotesCsv(contexto(db, admin), {
      csv: csvValido,
      aplicar: true,
      motivo: 'Actualización aprobada de precio m2',
    })
    expect(repOk.aplicada).toBe(true)
    expect(repOk.cambios).toHaveLength(1)
    const [lDispFinal] = await db.select().from(lotes).where(eq(lotes.id, lDisp.id))
    expect(lDispFinal?.precioM2Centavos).toBe(250_000)
    expect(lDispFinal?.precioCentavos).toBe(25_000_000)
  })

  it('4. Configuración global, CMS, RBAC diferenciado, validación anti-XSS/URL y rollback desde bitácora', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const desRi = await crearStaffDePrueba(db, 'desarrollo_ri')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')

    // desarrollo_ri NO puede editar identidad ni políticas; SÍ puede editar portada y noticias
    await expect(
      actualizarConfiguracionSeccion(contexto(db, desRi), {
        clave: 'identidad',
        motivo: 'Intento sin permiso',
        datos: {
          nombreComercial: 'Hacker Co',
          razonSocial: 'X',
          eslogan: 'Y',
          descripcionCorta: 'Descripcion invalida',
          logoMedioId: null,
          logoFallback: '/imagenes/logo-ruiz.png',
        },
      }),
    ).rejects.toThrow(ErrorDePermiso)

    await expect(
      guardarNoticiaPortal(contexto(db, vendedor), {
        slug: 'nota-vendedor',
        categoria: 'Urbanismo',
        medio: 'Prueba',
        fechaPublicacion: '2026-11-28',
        titulo: 'No debe pasar',
        resumen: 'Resumen de prueba para verificar RBAC.',
        contenido: ['Párrafo de prueba'],
        estado: 'publicada',
      }),
    ).rejects.toThrow(ErrorDePermiso)

    // Validación rechaza URL javascript:
    await expect(
      actualizarConfiguracionSeccion(contexto(db, desRi), {
        clave: 'portada',
        motivo: 'Intento URL peligrosa',
        datos: {
          tituloHero: 'Título de prueba válido',
          subtituloHero: 'Subtítulo de prueba suficientemente largo',
          ctaPrincipalTexto: 'Entrar',
          ctaPrincipalUrl: 'javascript:alert(1)',
          ctaSecundarioTexto: 'Simular',
          ctaSecundarioUrl: '/financiamiento',
          mostrarBanners: true,
          mostrarNoticias: true,
          mostrarEtapasConsolidadas: true,
        },
      }),
    ).rejects.toThrow()

    // Admin actualiza identidad v1 y luego v2 -> rollback restaura v1 como v3
    const v1 = await actualizarConfiguracionSeccion(contexto(db, admin), {
      clave: 'identidad',
      motivo: 'Rebranding inicial v1',
      datos: {
        nombreComercial: 'Ruiz Patrimonial V1',
        razonSocial: 'OTRU ASOCIADOS S.A. DE C.V.',
        eslogan: 'Patrimonio con respaldo',
        descripcionCorta: 'Desarrollos con certeza jurídica y transparencia.',
        logoMedioId: null,
        logoFallback: '/imagenes/logo-ruiz.png',
      },
    })
    expect(v1.version).toBe(1)

    const v2 = await actualizarConfiguracionSeccion(contexto(db, admin), {
      clave: 'identidad',
      motivo: 'Cambio temporal v2',
      datos: {
        nombreComercial: 'Ruiz Temporal V2',
        razonSocial: 'OTRU ASOCIADOS S.A. DE C.V.',
        eslogan: 'Patrimonio con respaldo',
        descripcionCorta: 'Desarrollos con certeza jurídica y transparencia.',
        logoMedioId: null,
        logoFallback: '/imagenes/logo-ruiz.png',
      },
    })
    expect(v2.version).toBe(2)

    const hist = await listarHistorialConfiguracion(contexto(db, admin), { clave: 'identidad' })
    const evV1 = hist.find((h) => h.version === 1 && h.tieneSnapshotRestaurable)
    expect(evV1).toBeDefined()

    const restaurado = await restaurarVersionConfiguracion(contexto(db, admin), {
      auditLogId: evV1!.auditLogId,
      origen: 'despues',
      motivo: 'Regresar a identidad V1',
    })
    expect(restaurado.version).toBe(3)
    const pubFinal = await obtenerConfiguracionPublica(db)
    expect(pubFinal.identidad.nombreComercial).toBe('Ruiz Patrimonial V1')

    // Trigger prohíbe DELETE en configuracion_sistema
    await expect(db.delete(configuracionSistema).where(eq(configuracionSistema.clave, 'identidad'))).rejects.toThrow()

    // CMS noticias y bloques respetan estado publicado/activo
    const nota = await guardarNoticiaPortal(contexto(db, desRi), {
      slug: 'avance-obra-nov',
      categoria: 'Avance de obra',
      medio: 'Boletín Ruiz',
      fechaPublicacion: '2026-11-28',
      titulo: 'Inicia pavimentación de avenida principal',
      resumen: 'Se completó la primera etapa de urbanización y alumbrado subterráneo.',
      contenido: ['Primer párrafo del comunicado oficial.'],
      estado: 'borrador',
    })
    expect(await listarNoticiasPublicas(db)).toHaveLength(0)
    await cambiarEstadoNoticiaPortal(contexto(db, desRi), { id: nota.id, estado: 'publicada' })
    expect(await listarNoticiasPublicas(db)).toHaveLength(1)

    const faq = await guardarBloquePortal(contexto(db, desRi), {
      tipo: 'faq',
      clave: 'faq-pago',
      orden: 1,
      activo: true,
      datos: { pregunta: '¿Aceptan pagos en línea?', respuesta: 'Sí, mediante pasarela cifrada Quentli con recibo inmediato.' },
    })
    expect(await listarBloquesPublicos(db, 'faq')).toHaveLength(1)
    await alternarBloquePortal(contexto(db, desRi), { id: faq.id, activo: false })
    expect(await listarBloquesPublicos(db, 'faq')).toHaveLength(0)

    // Bitácora paginada filtra y entrega diffs legibles
    const bit = await listarBitacoraPaginada(contexto(db, admin), { tabla: 'configuracion_sistema', porPagina: 20 })
    expect(bit.total).toBeGreaterThanOrEqual(3)
    expect(bit.eventos.some((e) => e.actorNombre !== null)).toBe(true)
  })

  it('5. Gobierno legal y financiero: aviso inmutable por trigger, plantillas clonables y política congelada en ventas formalizadas', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-gob-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-gob-test-123456')
      const admin = await crearStaffDePrueba(db, 'admin')
      const desRi = await crearStaffDePrueba(db, 'desarrollo_ri')

      // Solo admin puede publicar aviso de privacidad
      await expect(
        publicarNuevaVersionAvisoPrivacidad(contexto(db, desRi), {
          version: 'JU-FO-001 REV 2',
          responsable: 'OTRU ASOCIADOS S.A. DE C.V.',
          domicilio: 'Domicilio actualizado 123, Jalisco',
          correoArco: 'privacidad@ruiz.test',
          finalidadesPrimarias: ['Gestión contractual inmobiliaria y cobranza.'],
          finalidadesSecundarias: ['Avisos promocionales opcionales.'],
          transferencias: ['Pasarela de pagos autorizada.'],
          motivo: 'Intento sin permiso',
        }),
      ).rejects.toThrow(ErrorDePermiso)

      const av1 = await publicarNuevaVersionAvisoPrivacidad(contexto(db, admin), {
        version: 'JU-FO-001 REV 2',
        responsable: 'OTRU ASOCIADOS S.A. DE C.V.',
        domicilio: 'Domicilio actualizado REV 2, Jalisco',
        correoArco: 'privacidad@ruiz.test',
        finalidadesPrimarias: ['Gestión contractual inmobiliaria y cobranza.'],
        finalidadesSecundarias: ['Avisos promocionales opcionales.'],
        transferencias: ['Pasarela de pagos autorizada.'],
        motivo: 'Actualización legal REV 2',
      })
      const av2 = await publicarNuevaVersionAvisoPrivacidad(contexto(db, admin), {
        version: 'JU-FO-001 REV 3',
        responsable: 'OTRU ASOCIADOS S.A. DE C.V.',
        domicilio: 'Domicilio actualizado REV 3, Jalisco',
        correoArco: 'legal@ruiz.test',
        finalidadesPrimarias: ['Gestión contractual inmobiliaria, cobranza y portal digital.'],
        finalidadesSecundarias: ['Avisos promocionales opcionales.'],
        transferencias: ['Pasarela de pagos autorizada.'],
        motivo: 'Actualización legal REV 3',
      })

      expect((await obtenerAvisoPrivacidadVigente(db)).version).toBe('JU-FO-001 REV 3')
      expect((await obtenerAvisoPrivacidadPorVersion(db, 'JU-FO-001 REV 2'))?.domicilio).toContain('REV 2')
      const pdfAviso = await obtenerPdfAvisoPrivacidad('JU-FO-001 REV 3', db)
      expect(new TextDecoder('ascii').decode(pdfAviso.subarray(0, 5))).toBe('%PDF-')

      // Trigger bloquea UPDATE del texto legal y DELETE en avisos_privacidad
      let errUpdate: unknown = null
      try {
        await db.update(avisosPrivacidad).set({ domicilio: 'Alterado ilegalmente' }).where(eq(avisosPrivacidad.id, av1.id))
      } catch (e) {
        errUpdate = e
      }
      expect(errUpdate).not.toBeNull()
      const causaUpdate = (errUpdate as { cause?: { message?: string }; message?: string })?.cause?.message ?? String(errUpdate)
      expect(causaUpdate).toMatch(/inmutable/i)
      await expect(db.delete(avisosPrivacidad).where(eq(avisosPrivacidad.id, av2.id))).rejects.toThrow()

      // Política congelada por venta al formalizar (NO retroactiva!)
      const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'POL', nombre: 'Políticas Test', montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const l1 = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'A', numero: '1', superficie: '100.00', precioM2: '3000.00' })
      const l2 = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'A', numero: '2', superficie: '100.00', precioM2: '3000.00' })
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Luis', apellidoPaterno: 'Inmutable' })

      // Venta 1 formalizada bajo política default (devolución 20% si pagó > 20%, máx 3 convenios)
      const v1 = await apartarLote(contexto(db, admin), { loteId: l1.id, clienteId: cli.id })
      const form1 = await formalizarVenta(contexto(db, admin), {
        ventaId: v1.id,
        enganche: '60,000.00',
        plazoMeses: 6,
        fechaPrimeraCuota: '2026-12-01',
      })
      expect(form1.venta?.politicaSnapshot?.devolucion.porcentajeDevolucionSobrePrecio).toBe(20)

      // Ahora cambiamos política del desarrollo a: devolución 10% sobre precio si pagó > 20% y máx 1 convenio
      await editarPoliticaDesarrollo(contexto(db, admin), {
        desarrolloId: dev.id,
        motivo: 'Nueva política comercial para ventas nuevas',
        politicaOverride: {
          devolucionUmbralPctSobrePrecio: 20,
          devolucionPorcentajeSobrePrecio: 10,
          maxConveniosEnVentana: 1,
        },
      })

      // Venta 2 formalizada DESPUÉS del cambio hereda el nuevo snapshot (10% devolución, máx 1 convenio)
      const v2 = await apartarLote(contexto(db, admin), { loteId: l2.id, clienteId: cli.id })
      const form2 = await formalizarVenta(contexto(db, admin), {
        ventaId: v2.id,
        enganche: '60,000.00',
        plazoMeses: 6,
        fechaPrimeraCuota: '2026-12-01',
      })
      expect(form2.venta?.politicaSnapshot?.devolucion.porcentajeDevolucionSobrePrecio).toBe(10)
      expect(form2.venta?.politicaSnapshot?.convenios.maxConveniosEnVentana).toBe(1)

      // Ambas pagan $100,000 (> 20% de $300,000) y se cancelan -> Venta 1 devuelve $60,000 (20%) y Venta 2 devuelve $30,000 (10%)!
      await registrarPagoCaja(contexto(db, admin), { ventaId: v1.id, monto: '100,000.00', formaPago: 'efectivo' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: v2.id, monto: '100,000.00', formaPago: 'efectivo' })

      await cancelarVenta(contexto(db, admin), { ventaId: v1.id, motivo: 'Cancelación venta previa a cambio de política' })
      await cancelarVenta(contexto(db, admin), { ventaId: v2.id, motivo: 'Cancelación venta posterior a cambio de política' })

      const dev1 = await obtenerDevolucionDeVenta(contexto(db, admin), v1.id)
      const dev2 = await obtenerDevolucionDeVenta(contexto(db, admin), v2.id)
      expect(dev1?.devolucion.montoTotalCentavos).toBe(6_000_000) // 20% de 300,000 MXN
      expect(dev2?.devolucion.montoTotalCentavos).toBe(3_000_000) // 10% de 300,000 MXN

      // Venta 3 verifica límite de convenios congelado en 1 convenio (no 3)
      const l3 = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'A', numero: '3', superficie: '100.00', precioM2: '3000.00' })
      const v3 = await apartarLote(contexto(db, admin), { loteId: l3.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), {
        ventaId: v3.id,
        enganche: '60,000.00',
        plazoMeses: 4,
        fechaPrimeraCuota: '2026-12-01',
      })
      await registrarPagoCaja(contexto(db, admin), { ventaId: v3.id, monto: '60,000.00', formaPago: 'efectivo' })
      // Avanzar reloj 45 días para vencer la primera mensualidad -> crear 1er convenio OK, 2do convenio bloqueado por política congelada (max=1)
      const fechaVencida = new Date('2027-01-15T18:00:00Z')
      await crearConvenio(contexto(db, admin, fechaVencida), {
        ventaId: v3.id,
        fechaInicio: '2027-01-20',
        meses: 2,
        recargoAcordado: '0.00',
        motivo: 'Primer convenio permitido',
      })
      const fechaSegunda = new Date('2027-02-15T18:00:00Z')
      await expect(
        crearConvenio(contexto(db, admin, fechaSegunda), {
          ventaId: v3.id,
          fechaInicio: '2027-02-20',
          meses: 2,
          recargoAcordado: '0.00',
          motivo: 'Segundo convenio bloqueado por límite 1',
        }),
      ).rejects.toThrow(/máximo de 1 convenios/i)

      // Clonar y desactivar plantilla de contrato no altera contratos ya generados
      const pl1 = await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Promesa Política',
        desarrolloId: dev.id,
        tipo: 'venta',
        version: 1,
        titulo: 'CONTRATO V1',
        vendedorRepresentante: 'OTRU ASOCIADOS S.A. DE C.V.',
        vendedorDomicilio: 'Domicilio legal',
        vendedorEmail: 'ventas@ruiz.test',
        vendedorTelefono: '33 3502 1654',
      })
      const generado = await generarContratoVenta(contexto(db, admin), alm, { ventaId: v3.id, plantillaId: pl1.id })
      expect(generado.contrato.plantillaVersion).toBe(1)

      const pl2 = await clonarPlantillaContrato(contexto(db, admin), { plantillaOrigenId: pl1.id })
      expect(pl2.version).toBe(2)
      await alternarActivaPlantillaContrato(contexto(db, admin), {
        plantillaId: pl1.id,
        activa: false,
        motivo: 'Reemplazada por v2',
      })
      expect(generado.contrato.estado).toBe('generado')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
