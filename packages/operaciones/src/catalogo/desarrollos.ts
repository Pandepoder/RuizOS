/**
 * @module @ruiz/operaciones/catalogo/desarrollos
 * Casos de uso 360° para desarrollos y etapas inmobiliarias: creación, clonación rápida,
 * edición comercial/editorial/simulador/política, checklist de publicación, planos SVG
 * saneados y control de estado con motivo auditado.
 */

import { createHash, randomUUID } from 'node:crypto'
import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, asc, count, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { type Contexto, idDelActor } from '../contexto'
import { type ServicioAlmacenamiento, validarArchivoSubido } from '../infra/almacenamiento'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { clave, id, opcional, pesos, rutaImagenSegura, texto, textoLargo } from './esquemas'
import { LIMITE_BYTES_SVG, mapaDesdeSvg, validarMapaEditable } from './mapa-svg'
import { MIMES_MEDIO_PUBLICO, limpiarMetadatosImagen, urlMedioPublico } from './medios'

const { cuentasBancarias, desarrollos, lotes, mediosPublicos, plantillasContrato } = esquema

export type Desarrollo = typeof desarrollos.$inferSelect

const Campos = z.strictObject({
  clave,
  nombre: texto(120).min(2),
  descripcion: opcional(textoLargo(2000)),
  tipo: opcional(texto(60)),
  estado: z.enum(esquema.estadoDesarrollo.enumValues).default('activo'),
  ordenCatalogo: z.coerce.number().int().min(0).max(9999).default(100),
  destacado: z.boolean().default(false),
  montoApartado: pesos.refine((c) => c > 0, 'El monto del apartado debe ser mayor que cero.'),
  engancheMinimo: pesos,
  diasToleranciaDefault: z.coerce.number().int().min(0).max(60).default(0),
  recargoTarifa: pesos.default(15_000),
  recargoPeriodoDias: z.coerce.number().int().min(1).max(60).default(7),
  horasApartado: z.coerce.number().int().min(1).max(720).default(24),
  diasEnganche: z.coerce.number().int().min(1).max(180).default(15),
  ubicacion: opcional(texto(200)),
  mapsUrl: opcional(z.url({ protocol: /^https$/ }).max(500)),
})

const valores = (d: z.infer<typeof Campos>) => ({
  clave: d.clave,
  nombre: d.nombre,
  descripcion: d.descripcion,
  tipo: d.tipo,
  estado: d.estado,
  ordenCatalogo: d.ordenCatalogo,
  destacado: d.destacado,
  montoApartadoCentavos: d.montoApartado,
  engancheMinimoCentavos: d.engancheMinimo,
  diasToleranciaDefault: d.diasToleranciaDefault,
  recargoTarifaCentavos: d.recargoTarifa,
  recargoPeriodoDias: d.recargoPeriodoDias,
  horasApartado: d.horasApartado,
  diasEnganche: d.diasEnganche,
  ubicacion: d.ubicacion,
  mapsUrl: d.mapsUrl,
})

async function exigirClaveLibre(ctx: Contexto, claveNueva: string, exceptoId?: number): Promise<void> {
  const [otro] = await ctx.db.select({ id: desarrollos.id }).from(desarrollos).where(eq(desarrollos.clave, claveNueva))
  if (otro && otro.id !== exceptoId) throw new ErrorDeNegocio('clave_en_uso', `Ya existe un desarrollo con la clave ${claveNueva}.`)
}

/** Registra un nuevo desarrollo inmobiliario verificando clave única y permiso `editar_desarrollos`. */
export async function crearDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = Campos.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  await exigirClaveLibre(ctx, datos.clave)
  return enTransaccion(ctx, async (tx) => {
    const [creado] = await tx
      .insert(desarrollos)
      .values({ ...valores(datos), createdBy: idDelActor(ctx.actor), createdAt: ctx.ahora, updatedAt: ctx.ahora })
      .returning()
    return creado!
  })
}

/** Actualiza configuración comercial/operativa de un desarrollo existente bajo permiso `editar_desarrollos`. */
export async function editarDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = Campos.extend({ id }).parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  await exigirClaveLibre(ctx, datos.clave, datos.id)
  return enTransaccion(ctx, async (tx) => {
    const [actualizado] = await tx
      .update(desarrollos)
      .set({ ...valores(datos), updatedAt: ctx.ahora })
      .where(eq(desarrollos.id, datos.id))
      .returning()
    if (!actualizado) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    return actualizado
  })
}

const EsquemaPilarEditorial = z.strictObject({
  titulo: texto(90).min(2),
  detalle: textoLargo(320).min(4),
})

const EsquemaAmenidadEditorial = z.strictObject({
  titulo: texto(90).min(2),
  detalle: textoLargo(320).min(4),
  imagen: opcional(rutaImagenSegura).optional(),
  medioId: opcional(id).optional(),
})

const EntradaEditorialDesarrollo = z.strictObject({
  desarrolloId: id,
  ordenCatalogo: z.coerce.number().int().min(0).max(9999).optional(),
  destacado: z.boolean().optional(),
  editorial: z.strictObject({
    zona: opcional(texto(120)).optional(),
    etiqueta: opcional(texto(80)).optional(),
    eslogan: opcional(texto(200)).optional(),
    resumen: opcional(textoLargo(1500)).optional(),
    resumenCierre: opcional(textoLargo(800)).optional(),
    rangoSuperficie: opcional(texto(80)).optional(),
    precioDesdeTexto: opcional(texto(80)).optional(),
    horarioVisitas: opcional(texto(120)).optional(),
    whatsapp: opcional(texto(40)).optional(),
    imagenHeroFallback: opcional(rutaImagenSegura).optional(),
    destacados: z.array(texto(180).min(2)).max(10).optional(),
    pilares: z.array(EsquemaPilarEditorial).max(6).optional(),
    amenidades: z.array(EsquemaAmenidadEditorial).max(12).optional(),
  }),
})

/** Actualiza el contenido editorial público y el orden/destacado de un desarrollo. */
export async function editarEditorialDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = EntradaEditorialDesarrollo.parse(entrada)
  autorizar(ctx.actor, 'gestionar_contenido_portal')
  return enTransaccion(ctx, async (tx) => {
    const patch: Partial<typeof desarrollos.$inferInsert> = {
      editorial: datos.editorial,
      updatedAt: ctx.ahora,
    }
    if (datos.ordenCatalogo !== undefined) patch.ordenCatalogo = datos.ordenCatalogo
    if (datos.destacado !== undefined) patch.destacado = datos.destacado
    const [actualizado] = await tx
      .update(desarrollos)
      .set(patch)
      .where(eq(desarrollos.id, datos.desarrolloId))
      .returning()
    if (!actualizado) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    return actualizado
  })
}

const EntradaSimuladorDesarrollo = z.strictObject({
  desarrolloId: id,
  simuladorConfig: z
    .strictObject({
      engancheMinimoPct: z.coerce.number().int().min(0).max(90),
      engancheDefaultPct: z.coerce.number().int().min(0).max(90),
      plazosMeses: z.array(z.coerce.number().int().min(1).max(360)).min(1).max(10),
      plazoDefaultMeses: z.coerce.number().int().min(1).max(360),
      descuentoContadoPct: z.coerce.number().int().min(0).max(50).optional(),
      nota: opcional(textoLargo(300)).optional(),
    })
    .refine((s) => s.engancheDefaultPct >= s.engancheMinimoPct, 'El enganche sugerido no puede ser menor al enganche mínimo.')
    .refine((s) => s.plazosMeses.includes(s.plazoDefaultMeses), 'El plazo sugerido debe existir dentro de la lista de plazos permitidos.')
    .nullable(),
})

/** Configura los parámetros del simulador público de financiamiento para un desarrollo. */
export async function editarSimuladorDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = EntradaSimuladorDesarrollo.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  const limpio = datos.simuladorConfig
    ? {
        ...datos.simuladorConfig,
        plazosMeses: [...new Set(datos.simuladorConfig.plazosMeses)].sort((a, b) => a - b),
      }
    : null
  return enTransaccion(ctx, async (tx) => {
    const [actualizado] = await tx
      .update(desarrollos)
      .set({ simuladorConfig: limpio, updatedAt: ctx.ahora })
      .where(eq(desarrollos.id, datos.desarrolloId))
      .returning()
    if (!actualizado) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    return actualizado
  })
}

const EntradaPoliticaDesarrollo = z.strictObject({
  desarrolloId: id,
  motivo: texto(240).min(5, 'Describe el motivo del cambio de política.'),
  politicaOverride: z
    .strictObject({
      diasPorVencer: z.coerce.number().int().min(1).max(60).optional(),
      devolucionUmbralPctSobrePrecio: z.coerce.number().int().min(1).max(99).optional(),
      devolucionPorcentajeSobrePrecio: z.coerce.number().int().min(0).max(100).optional(),
      devolucionBase: z.enum(['precio', 'pagado']).optional(),
      maxConveniosEnVentana: z.coerce.number().int().min(0).max(24).optional(),
      ventanaMesesMoviles: z.coerce.number().int().min(1).max(60).optional(),
    })
    .nullable(),
})

/**
 * Define o limpia una política financiera específica para un desarrollo (solo `admin`).
 * Únicamente aplica a ventas formalizadas a partir de este momento; las ventas previas
 * conservan su `politicaSnapshot` congelado.
 */
export async function editarPoliticaDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = EntradaPoliticaDesarrollo.parse(entrada)
  autorizar(ctx.actor, 'gestionar_configuracion_sistema')
  return enTransaccion(ctx, async (tx) => {
    const [antes] = await tx
      .select({ id: desarrollos.id, politicaOverride: desarrollos.politicaOverride })
      .from(desarrollos)
      .where(eq(desarrollos.id, datos.desarrolloId))
    if (!antes) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    const [actualizado] = await tx
      .update(desarrollos)
      .set({ politicaOverride: datos.politicaOverride, updatedAt: ctx.ahora })
      .where(eq(desarrollos.id, datos.desarrolloId))
      .returning()
    await registrarBitacora(tx, ctx, {
      accion: 'politica_desarrollo_actualizada',
      tabla: 'desarrollos',
      registroId: String(datos.desarrolloId),
      detalle: { motivo: datos.motivo, antes: antes.politicaOverride, despues: datos.politicaOverride },
    })
    return actualizado!
  })
}

const EntradaCambiarEstado = z.strictObject({
  desarrolloId: id,
  estado: z.enum(esquema.estadoDesarrollo.enumValues),
  motivo: texto(240).min(5, 'Indica el motivo del cambio de estado.'),
})

/** Cambia el estado de publicación de un desarrollo (`borrador`, `activo`, `vendido`, `inactivo`) con motivo auditado. */
export async function cambiarEstadoDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const datos = EntradaCambiarEstado.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  return enTransaccion(ctx, async (tx) => {
    const [previo] = await tx.select({ id: desarrollos.id, estado: desarrollos.estado }).from(desarrollos).where(eq(desarrollos.id, datos.desarrolloId))
    if (!previo) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    const [actualizado] = await tx
      .update(desarrollos)
      .set({ estado: datos.estado, updatedAt: ctx.ahora })
      .where(eq(desarrollos.id, datos.desarrolloId))
      .returning()
    await registrarBitacora(tx, ctx, {
      accion: 'estado_desarrollo_cambiado',
      tabla: 'desarrollos',
      registroId: String(datos.desarrolloId),
      detalle: { estadoAntes: previo.estado, estadoDespues: datos.estado, motivo: datos.motivo },
    })
    return actualizado!
  })
}

const EntradaClonarDesarrollo = z.strictObject({
  desarrolloOrigenId: id,
  clave,
  nombre: texto(120).min(2),
  copiarEditorial: z.boolean().default(true),
  copiarSimulador: z.boolean().default(true),
  copiarPlantillasContrato: z.boolean().default(true),
})

/**
 * Clona un desarrollo existente en estado `borrador` copiando reglas financieras, editorial,
 * simulador y opcionalmente plantillas de contrato activas (sin copiar lotes ni ventas).
 */
export async function clonarDesarrollo(ctx: Contexto, entrada: unknown): Promise<{ desarrollo: Desarrollo; plantillasClonadas: number }> {
  const datos = EntradaClonarDesarrollo.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  await exigirClaveLibre(ctx, datos.clave)

  return enTransaccion(ctx, async (tx) => {
    const [origen] = await tx.select().from(desarrollos).where(eq(desarrollos.id, datos.desarrolloOrigenId))
    if (!origen) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo origen no existe.')

    const [nuevo] = await tx
      .insert(desarrollos)
      .values({
        clave: datos.clave,
        nombre: datos.nombre,
        descripcion: origen.descripcion,
        tipo: origen.tipo,
        estado: 'borrador',
        ordenCatalogo: origen.ordenCatalogo + 10,
        destacado: false,
        montoApartadoCentavos: origen.montoApartadoCentavos,
        engancheMinimoCentavos: origen.engancheMinimoCentavos,
        diasToleranciaDefault: origen.diasToleranciaDefault,
        recargoTarifaCentavos: origen.recargoTarifaCentavos,
        recargoPeriodoDias: origen.recargoPeriodoDias,
        horasApartado: origen.horasApartado,
        diasEnganche: origen.diasEnganche,
        ubicacion: origen.ubicacion,
        mapsUrl: origen.mapsUrl,
        editorial: datos.copiarEditorial ? origen.editorial : null,
        simuladorConfig: datos.copiarSimulador ? origen.simuladorConfig : null,
        politicaOverride: origen.politicaOverride,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
      .returning()

    let plantillasClonadas = 0
    if (datos.copiarPlantillasContrato) {
      const plantillasOrigen = await tx
        .select()
        .from(plantillasContrato)
        .where(and(eq(plantillasContrato.desarrolloId, origen.id), eq(plantillasContrato.activa, true)))
      for (const p of plantillasOrigen) {
        const nombreClon = `${p.nombre} (${datos.clave})`.slice(0, 140)
        await tx.insert(plantillasContrato).values({
          nombre: nombreClon,
          desarrolloId: nuevo!.id,
          tipo: p.tipo,
          version: 1,
          componente: p.componente,
          textos: p.textos,
          activa: true,
          createdBy: idDelActor(ctx.actor),
          createdAt: ctx.ahora,
        })
        plantillasClonadas++
      }
    }

    await registrarBitacora(tx, ctx, {
      accion: 'desarrollo_clonado',
      tabla: 'desarrollos',
      registroId: String(nuevo!.id),
      detalle: {
        desarrolloOrigenId: origen.id,
        desarrolloOrigenClave: origen.clave,
        claveNueva: datos.clave,
        plantillasClonadas,
      },
    })

    return { desarrollo: nuevo!, plantillasClonadas }
  })
}

export interface ChecklistPublicacionDesarrollo {
  desarrolloId: number
  estado: Desarrollo['estado']
  tieneMapa: boolean
  figurasMapa: number
  totalLotes: number
  lotesDisponibles: number
  lotesConFigura: number
  mediosActivos: number
  tieneHeroOMedios: boolean
  tieneEditorialCompleta: boolean
  cuentasBancariasActivas: number
  plantillasContratoActivas: number
  listoParaPublicar: boolean
  pendientes: string[]
}

/** Evalúa qué requisitos operativos y comerciales cumple un desarrollo antes de activarse en el portal. */
export async function obtenerChecklistPublicacionDesarrollo(
  ctx: Contexto,
  entradaId: unknown,
): Promise<ChecklistPublicacionDesarrollo> {
  const desarrolloId = id.parse(entradaId)
  autorizar(ctx.actor, 'ver_desarrollos')

  const [d] = await ctx.db.select().from(desarrollos).where(eq(desarrollos.id, desarrolloId))
  if (!d) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')

  const [resumenLotes] = await ctx.db
    .select({
      total: count(lotes.id),
      disponibles: sql<number>`count(*) FILTER (WHERE ${lotes.estado} = 'disponible')::int`,
      conFigura: sql<number>`count(*) FILTER (WHERE ${lotes.mapaPathId} IS NOT NULL)::int`,
    })
    .from(lotes)
    .where(eq(lotes.desarrolloId, desarrolloId))

  const [resumenMedios] = await ctx.db
    .select({ total: count(mediosPublicos.id) })
    .from(mediosPublicos)
    .where(and(eq(mediosPublicos.entidad, 'desarrollo'), eq(mediosPublicos.entidadId, desarrolloId), eq(mediosPublicos.estado, 'activo')))

  const [resumenCuentas] = await ctx.db
    .select({ total: count(cuentasBancarias.id) })
    .from(cuentasBancarias)
    .where(and(eq(cuentasBancarias.activa, true), or(eq(cuentasBancarias.desarrolloId, desarrolloId), isNull(cuentasBancarias.desarrolloId))))

  const [resumenPlantillas] = await ctx.db
    .select({ total: count(plantillasContrato.id) })
    .from(plantillasContrato)
    .where(
      and(
        eq(plantillasContrato.activa, true),
        eq(plantillasContrato.tipo, 'venta'),
        or(eq(plantillasContrato.desarrolloId, desarrolloId), isNull(plantillasContrato.desarrolloId)),
      ),
    )

  const figurasMapa = d.mapa?.figuras.length ?? 0
  const tieneMapa = figurasMapa > 0
  const totalLotes = resumenLotes?.total ?? 0
  const lotesDisponibles = resumenLotes?.disponibles ?? 0
  const lotesConFigura = resumenLotes?.conFigura ?? 0
  const mediosActivos = resumenMedios?.total ?? 0
  const tieneHeroOMedios = mediosActivos > 0 || Boolean(d.editorial?.imagenHeroFallback)
  const tieneEditorialCompleta = Boolean((d.ubicacion ?? d.editorial?.zona) && (d.descripcion ?? d.editorial?.resumen))
  const cuentasBancariasActivas = resumenCuentas?.total ?? 0
  const plantillasContratoActivas = resumenPlantillas?.total ?? 0

  const pendientes: string[] = []
  if (!tieneMapa) {
    pendientes.push(
      d.mapa?.fondo
        ? 'Trazar al menos un lote sobre el plano en el editor visual'
        : 'Subir plano (imagen, PDF o SVG) del desarrollo',
    )
  }
  if (totalLotes === 0) pendientes.push('Cargar inventario de lotes (CSV o alta manual)')
  else if (lotesDisponibles === 0) pendientes.push('Activar al menos un lote disponible')
  if (tieneMapa && totalLotes > 0 && lotesConFigura === 0) pendientes.push('Vincular figuras del plano SVG con lotes')
  if (!tieneHeroOMedios) pendientes.push('Subir fotografía principal o asignar imagen de portada')
  if (!tieneEditorialCompleta) pendientes.push('Completar ubicación y descripción editorial')
  if (cuentasBancariasActivas === 0) pendientes.push('Configurar al menos una cuenta bancaria activa')
  if (plantillasContratoActivas === 0) pendientes.push('Activar una plantilla de contrato de venta')

  return {
    desarrolloId: d.id,
    estado: d.estado,
    tieneMapa,
    figurasMapa,
    totalLotes,
    lotesDisponibles,
    lotesConFigura,
    mediosActivos,
    tieneHeroOMedios,
    tieneEditorialCompleta,
    cuentasBancariasActivas,
    plantillasContratoActivas,
    listoParaPublicar: tieneMapa && lotesDisponibles > 0 && cuentasBancariasActivas > 0 && plantillasContratoActivas > 0,
    pendientes,
  }
}

/** Columnas del desarrollo sin el mapa (pesa decenas de KB y casi nunca se necesita). */
const COLUMNAS_SIN_MAPA = {
  id: desarrollos.id,
  clave: desarrollos.clave,
  nombre: desarrollos.nombre,
  descripcion: desarrollos.descripcion,
  tipo: desarrollos.tipo,
  estado: desarrollos.estado,
  ordenCatalogo: desarrollos.ordenCatalogo,
  destacado: desarrollos.destacado,
  montoApartadoCentavos: desarrollos.montoApartadoCentavos,
  engancheMinimoCentavos: desarrollos.engancheMinimoCentavos,
  diasToleranciaDefault: desarrollos.diasToleranciaDefault,
  recargoTarifaCentavos: desarrollos.recargoTarifaCentavos,
  recargoPeriodoDias: desarrollos.recargoPeriodoDias,
  horasApartado: desarrollos.horasApartado,
  diasEnganche: desarrollos.diasEnganche,
  ubicacion: desarrollos.ubicacion,
  mapsUrl: desarrollos.mapsUrl,
  editorial: desarrollos.editorial,
  simuladorConfig: desarrollos.simuladorConfig,
  politicaOverride: desarrollos.politicaOverride,
  createdAt: desarrollos.createdAt,
  createdBy: desarrollos.createdBy,
  updatedAt: desarrollos.updatedAt,
}

export interface ResumenDesarrollo extends Omit<Desarrollo, 'mapa'> {
  tieneMapa: boolean
  totalLotes: number
  lotesDisponibles: number
}

/** Lista todos los desarrollos con conteo total y lotes efectivamente disponibles al instante `ctx.ahora`. */
export async function listarDesarrollos(ctx: Contexto): Promise<ResumenDesarrollo[]> {
  autorizar(ctx.actor, 'ver_desarrollos')
  const filas = await ctx.db
    .select({
      desarrollo: COLUMNAS_SIN_MAPA,
      tieneMapa: sql<boolean>`${desarrollos.mapa} IS NOT NULL`,
      totalLotes: count(lotes.id),
      lotesDisponibles: sql<number>`count(*) FILTER (WHERE ${lotes.estado} = 'disponible')::int`,
    })
    .from(desarrollos)
    .leftJoin(lotes, eq(lotes.desarrolloId, desarrollos.id))
    .groupBy(desarrollos.id)
    .orderBy(asc(desarrollos.ordenCatalogo), asc(desarrollos.nombre))
  return filas.map((f) => ({ ...f.desarrollo, tieneMapa: f.tieneMapa, totalLotes: f.totalLotes, lotesDisponibles: f.lotesDisponibles }))
}

export async function obtenerDesarrollo(ctx: Contexto, entrada: unknown): Promise<Desarrollo> {
  const desarrolloId = id.parse(entrada)
  autorizar(ctx.actor, 'ver_desarrollos')
  const [d] = await ctx.db.select().from(desarrollos).where(eq(desarrollos.id, desarrolloId))
  if (!d) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
  return d
}

const EntradaMapa = z.strictObject({ desarrolloId: id, svg: z.string().min(1).max(LIMITE_BYTES_SVG) })

/**
 * Guarda el mapa de un desarrollo a partir de un SVG. Se guarda la geometría saneada,
 * no el archivo. Los lotes ligados a figuras que ya no existen en el mapa nuevo se reportan
 * y queda un resumen legible en `audit_log` con huella SHA-256.
 */
export async function guardarMapaDesarrollo(ctx: Contexto, entrada: unknown): Promise<{ figuras: number; textos: number; lotesSinFigura: string[] }> {
  const datos = EntradaMapa.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')
  const mapa = mapaDesdeSvg(datos.svg)
  const sha256Mapa = createHash('sha256').update(JSON.stringify(mapa)).digest('hex')

  return enTransaccion(ctx, async (tx) => {
    const [previo] = await tx.select({ id: desarrollos.id, mapa: desarrollos.mapa }).from(desarrollos).where(eq(desarrollos.id, datos.desarrolloId))
    if (!previo) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')
    const figurasAntes = previo.mapa?.figuras.length ?? 0

    await tx.update(desarrollos).set({ mapa, updatedAt: ctx.ahora }).where(eq(desarrollos.id, datos.desarrolloId))

    const ids = new Set(mapa.figuras.map((f) => f.id))
    const ligados = await tx.select({ clave: lotes.clave, figura: lotes.mapaPathId }).from(lotes).where(eq(lotes.desarrolloId, datos.desarrolloId))
    const lotesSinFigura = ligados.filter((l) => l.figura !== null && !ids.has(l.figura)).map((l) => l.clave)

    await registrarBitacora(tx, ctx, {
      accion: 'mapa_desarrollo_actualizado',
      tabla: 'desarrollos',
      registroId: String(datos.desarrolloId),
      detalle: {
        figurasAntes,
        figurasDespues: mapa.figuras.length,
        textosDespues: mapa.textos.length,
        sha256Mapa,
        lotesSinFigura,
      },
    })

    return { figuras: mapa.figuras.length, textos: mapa.textos.length, lotesSinFigura }
  })
}

export const LIMITE_BYTES_FONDO_PLANO = 8 * 1024 * 1024 // 8 MB para planos arquitectónicos nítidos

const EntradaFondoPlano = z.strictObject({
  desarrolloId: id,
  ancho: z.coerce.number().int().min(100).max(20_000),
  alto: z.coerce.number().int().min(100).max(20_000),
  nombreOriginal: texto(180).min(1),
  conservarFiguras: z.boolean().default(false),
})

/**
 * Sube una imagen base de plano maestro (JPG/PNG/WEBP o PDF rasterizado en navegador),
 * limpia metadatos EXIF/XMP, la almacena como medio público (`entidad = 'etapa'`) y deja
 * listo el lienzo editable del desarrollo para trazar lotes encima.
 */
export async function guardarFondoPlanoDesarrollo(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
  bytes: Uint8Array,
): Promise<{ medioId: number; url: string; ancho: number; alto: number; mapa: esquema.MapaDesarrollo }> {
  const datos = EntradaFondoPlano.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')

  const [des] = await ctx.db
    .select({ id: desarrollos.id, nombre: desarrollos.nombre, mapa: desarrollos.mapa })
    .from(desarrollos)
    .where(eq(desarrollos.id, datos.desarrolloId))
  if (!des) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')

  const archivo = validarArchivoSubido({
    bytes,
    nombreOriginal: datos.nombreOriginal,
    mimesPermitidos: MIMES_MEDIO_PUBLICO,
    maxBytes: LIMITE_BYTES_FONDO_PLANO,
  })
  const mimePublico = archivo.mime as (typeof MIMES_MEDIO_PUBLICO)[number]
  const bytesLimpios = limpiarMetadatosImagen(bytes, mimePublico)
  if (bytesLimpios.byteLength === 0) {
    throw new ErrorDeNegocio('archivo_corrupto', 'La imagen del plano quedó vacía tras limpiar metadatos.')
  }
  const sha256Limpio = createHash('sha256').update(bytesLimpios).digest('hex')
  const storageKey = `publico/etapa/${randomUUID()}.${archivo.extension}`

  await almacenamiento.guardar({ clave: storageKey, bytes: bytesLimpios, mime: mimePublico })

  try {
    return await enTransaccion(ctx, async (tx) => {
      const [medio] = await tx
        .insert(mediosPublicos)
        .values({
          entidad: 'etapa',
          entidadId: datos.desarrolloId,
          rol: 'portada',
          orden: 0,
          titulo: `Plano maestro · ${des.nombre}`.slice(0, 140),
          subtitulo: `${datos.ancho}×${datos.alto} px`,
          altText: `Plano maestro de ${des.nombre}`.slice(0, 200),
          storageKey,
          nombreOriginal: archivo.nombreSeguro,
          mime: mimePublico,
          tamanoBytes: bytesLimpios.byteLength,
          sha256: sha256Limpio,
          estado: 'activo',
          subidoPor: idDelActor(ctx.actor),
          createdAt: ctx.ahora,
        })
        .returning()

      // Archivar fondos de plano anteriores del desarrollo para evitar medios huérfanos activos (H-07).
      await tx
        .update(mediosPublicos)
        .set({ estado: 'archivado' })
        .where(
          and(
            eq(mediosPublicos.entidad, 'etapa'),
            eq(mediosPublicos.entidadId, datos.desarrolloId),
            eq(mediosPublicos.estado, 'activo'),
            ne(mediosPublicos.id, medio!.id),
          ),
        )

      const conservar = datos.conservarFiguras && Boolean(des.mapa && des.mapa.figuras.length > 0)
      const figurasPrevias = conservar && des.mapa ? des.mapa.figuras : []
      const textosPrevios = conservar && des.mapa ? des.mapa.textos : []
      const viewBoxObjetivo: [number, number, number, number] =
        conservar && des.mapa ? des.mapa.viewBox : [0, 0, datos.ancho, datos.alto]
      const fondoAncho = conservar
        ? Math.max(50, Math.min(20_000, Math.round(viewBoxObjetivo[2])))
        : datos.ancho
      const fondoAlto = conservar
        ? Math.max(50, Math.min(20_000, Math.round(viewBoxObjetivo[3])))
        : datos.alto

      const mapa: esquema.MapaDesarrollo = validarMapaEditable({
        viewBox: viewBoxObjetivo,
        figuras: figurasPrevias,
        textos: textosPrevios,
        fondo: {
          medioId: medio!.id,
          ancho: fondoAncho,
          alto: fondoAlto,
          opacidad: conservar ? (des.mapa?.fondo?.opacidad ?? 1) : 1,
        },
      })

      await tx.update(desarrollos).set({ mapa, updatedAt: ctx.ahora }).where(eq(desarrollos.id, datos.desarrolloId))

      await registrarBitacora(tx, ctx, {
        accion: 'plano_fondo_actualizado',
        tabla: 'desarrollos',
        registroId: String(datos.desarrolloId),
        detalle: {
          medioId: medio!.id,
          ancho: datos.ancho,
          alto: datos.alto,
          tamanoBytes: bytesLimpios.byteLength,
          sha256: sha256Limpio,
          conservarFiguras: datos.conservarFiguras,
        },
      })

      return {
        medioId: medio!.id,
        url: urlMedioPublico(medio!.id),
        ancho: datos.ancho,
        alto: datos.alto,
        mapa,
      }
    })
  } catch (e) {
    await almacenamiento.eliminar(storageKey).catch(() => {})
    throw e
  }
}

const EntradaMapaEditableSchema = z.strictObject({
  desarrolloId: id,
  viewBox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  figuras: z.array(
    z.strictObject({
      id: z.string().min(1).max(64),
      d: z.string().min(1).max(20_000),
      transform: z.string().max(300).optional(),
    }),
  ),
  textos: z.array(
    z.strictObject({
      x: z.number(),
      y: z.number(),
      texto: z.string().max(80),
      tamano: z.number(),
      transform: z.string().max(300).optional(),
    }),
  ),
  fondo: z
    .strictObject({
      medioId: id,
      ancho: z.number(),
      alto: z.number(),
      opacidad: z.number().optional(),
    })
    .nullable()
    .optional(),
  desvincularLotesSinFigura: z.boolean().default(false),
})

/**
 * Guarda cambios realizados desde el editor visual de planos (polígonos, cuadrículas de manzanas,
 * etiquetas y opacidad del plano base) pasando por la misma lista blanca anti-XSS que `mapaDesdeSvg`.
 */
export async function guardarMapaEditableDesarrollo(
  ctx: Contexto,
  entrada: unknown,
): Promise<{ figuras: number; textos: number; lotesSinFigura: string[]; tieneFondo: boolean }> {
  const datos = EntradaMapaEditableSchema.parse(entrada)
  autorizar(ctx.actor, 'editar_desarrollos')

  const mapa = validarMapaEditable({
    viewBox: datos.viewBox,
    figuras: datos.figuras,
    textos: datos.textos,
    ...(datos.fondo ? { fondo: datos.fondo } : {}),
  })
  const sha256Mapa = createHash('sha256').update(JSON.stringify(mapa)).digest('hex')

  return enTransaccion(ctx, async (tx) => {
    const [previo] = await tx
      .select({ id: desarrollos.id, mapa: desarrollos.mapa })
      .from(desarrollos)
      .where(eq(desarrollos.id, datos.desarrolloId))
    if (!previo) throw new ErrorDeNegocio('desarrollo_no_encontrado', 'El desarrollo no existe.')

    if (mapa.fondo) {
      const [medio] = await tx
        .select({ id: mediosPublicos.id })
        .from(mediosPublicos)
        .where(
          and(
            eq(mediosPublicos.id, mapa.fondo.medioId),
            eq(mediosPublicos.entidad, 'etapa'),
            eq(mediosPublicos.entidadId, datos.desarrolloId),
            eq(mediosPublicos.estado, 'activo'),
          ),
        )
      if (!medio) {
        throw new ErrorDeNegocio('medio_no_valido', 'La imagen base seleccionada no pertenece a este desarrollo.')
      }
    }

    const figurasAntes = previo.mapa?.figuras.length ?? 0
    await tx.update(desarrollos).set({ mapa, updatedAt: ctx.ahora }).where(eq(desarrollos.id, datos.desarrolloId))

    const ids = new Set(mapa.figuras.map((f) => f.id))
    const ligados = await tx
      .select({ id: lotes.id, clave: lotes.clave, figura: lotes.mapaPathId })
      .from(lotes)
      .where(eq(lotes.desarrolloId, datos.desarrolloId))
    const huerfanos = ligados.filter((l) => l.figura !== null && !ids.has(l.figura))
    let lotesSinFigura = huerfanos.map((l) => l.clave)
    let lotesDesvinculados: string[] = []

    if (datos.desvincularLotesSinFigura && huerfanos.length > 0) {
      await tx
        .update(lotes)
        .set({ mapaPathId: null, updatedAt: ctx.ahora })
        .where(inArray(lotes.id, huerfanos.map((l) => l.id)))
      lotesDesvinculados = lotesSinFigura
      lotesSinFigura = []
    }

    await registrarBitacora(tx, ctx, {
      accion: 'mapa_desarrollo_editado',
      tabla: 'desarrollos',
      registroId: String(datos.desarrolloId),
      detalle: {
        figurasAntes,
        figurasDespues: mapa.figuras.length,
        textosDespues: mapa.textos.length,
        tieneFondo: Boolean(mapa.fondo),
        medioFondoId: mapa.fondo?.medioId ?? null,
        sha256Mapa,
        lotesSinFigura,
        ...(lotesDesvinculados.length > 0 ? { lotesDesvinculados } : {}),
      },
    })

    return {
      figuras: mapa.figuras.length,
      textos: mapa.textos.length,
      lotesSinFigura,
      tieneFondo: Boolean(mapa.fondo),
    }
  })
}
