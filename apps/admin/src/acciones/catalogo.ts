'use server'

/**
 * @module admin/acciones/catalogo
 * Server Actions de administración para CRUD de desarrollos, lotes, mapas SVG,
 * bloqueos de inventario e importación masiva vía CSV.
 */

import {
  LIMITE_BYTES_CSV,
  LIMITE_BYTES_FONDO_PLANO,
  LIMITE_BYTES_SVG,
  type Lote,
  type ReporteActualizacionCsv,
  type ReporteImportacion,
  type ResultadoAjustePreciosMasivo,
  type ResultadoAutoVincularMapa,
  actualizarLotesCsv,
  ajustarPreciosLotesMasivo,
  autoVincularFigurasMapa,
  bloquearLote,
  cambiarEstadoDesarrollo,
  clonarDesarrollo,
  crearDesarrollo,
  crearLote,
  crearLotesEnBloquePlano,
  decodificarCsv,
  desbloquearLote,
  editarDesarrollo,
  editarEditorialDesarrollo,
  editarLote,
  editarLoteDesdePlano,
  editarPoliticaDesarrollo,
  editarSimuladorDesarrollo,
  extenderVigenciaBloqueo,
  guardarFondoPlanoDesarrollo,
  guardarMapaDesarrollo,
  guardarMapaEditableDesarrollo,
  importarLotes,
  infra,
  vincularFiguraLote,
} from '@ruiz/operaciones'
import type { MapaParaDibujar } from '@ruiz/ui'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

/** Campos del formulario como texto. Los archivos se leen aparte; aquí se descartan. */
function campos(form: FormData): Record<string, string> {
  return Object.fromEntries([...form].filter((par): par is [string, string] => typeof par[1] === 'string'))
}

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

export async function crearDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const raw = campos(form)
  const r = await ejecutar(() => crearDesarrollo(c, { ...raw, destacado: form.get('destacado') === 'si' }))
  if (!r.ok) return r
  redirect(`/desarrollos/${r.datos.id}`)
}

export async function editarDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const raw = campos(form)
  const r = await ejecutar(() => editarDesarrollo(c, { ...raw, destacado: form.get('destacado') === 'si' }))
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return { ok: true, mensaje: 'Desarrollo actualizado.' }
}

export async function clonarDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    clonarDesarrollo(c, {
      desarrolloOrigenId: form.get('desarrolloOrigenId'),
      clave: String(form.get('clave') ?? ''),
      nombre: String(form.get('nombre') ?? ''),
      copiarEditorial: form.get('copiarEditorial') !== 'no',
      copiarSimulador: form.get('copiarSimulador') !== 'no',
      copiarPlantillasContrato: form.get('copiarPlantillasContrato') !== 'no',
    }),
  )
  if (!r.ok) return r
  redirect(`/desarrollos/${r.datos.desarrollo.id}`)
}

export async function cambiarEstadoDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    cambiarEstadoDesarrollo(c, {
      desarrolloId: form.get('desarrolloId'),
      estado: String(form.get('estado') ?? ''),
      motivo: String(form.get('motivo') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return { ok: true, mensaje: `Estado actualizado a "${r.datos.estado}".` }
}

function lineasNoVacias(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export async function editarEditorialDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const pilares = lineasNoVacias(form.get('pilares'))
    .map((l) => {
      const i = l.indexOf('|')
      return i > 0 ? { titulo: l.slice(0, i).trim(), detalle: l.slice(i + 1).trim() } : null
    })
    .filter((v): v is { titulo: string; detalle: string } => Boolean(v && v.titulo && v.detalle))
  const amenidades = lineasNoVacias(form.get('amenidades'))
    .map((l) => {
      const partes = l.split('|').map((s) => s.trim())
      if (!partes[0] || !partes[1]) return null
      return { titulo: partes[0], detalle: partes[1], ...(partes[2] ? { imagen: partes[2] } : {}) }
    })
    .filter((v): v is { titulo: string; detalle: string; imagen?: string } => v !== null)

  const ordenRaw = String(form.get('ordenCatalogo') ?? '').trim()
  const r = await ejecutar(() =>
    editarEditorialDesarrollo(c, {
      desarrolloId: form.get('desarrolloId'),
      ...(ordenRaw ? { ordenCatalogo: ordenRaw } : {}),
      destacado: form.get('destacado') === 'si',
      editorial: {
        zona: String(form.get('zona') ?? '').trim() || null,
        etiqueta: String(form.get('etiqueta') ?? '').trim() || null,
        eslogan: String(form.get('eslogan') ?? '').trim() || null,
        resumen: String(form.get('resumen') ?? '').trim() || null,
        resumenCierre: String(form.get('resumenCierre') ?? '').trim() || null,
        rangoSuperficie: String(form.get('rangoSuperficie') ?? '').trim() || null,
        precioDesdeTexto: String(form.get('precioDesdeTexto') ?? '').trim() || null,
        horarioVisitas: String(form.get('horarioVisitas') ?? '').trim() || null,
        whatsapp: String(form.get('whatsapp') ?? '').trim() || null,
        imagenHeroFallback: String(form.get('imagenHeroFallback') ?? '').trim() || null,
        destacados: lineasNoVacias(form.get('destacados')),
        pilares,
        amenidades,
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return { ok: true, mensaje: 'Contenido editorial del desarrollo guardado.' }
}

export async function editarSimuladorDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const limpiar = form.get('usarDefaultGlobal') === 'si'
  const plazos = String(form.get('plazosMeses') ?? '')
    .split(/[\s,;]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
  const descRaw = String(form.get('descuentoContadoPct') ?? '').trim()
  const r = await ejecutar(() =>
    editarSimuladorDesarrollo(c, {
      desarrolloId: form.get('desarrolloId'),
      simuladorConfig: limpiar
        ? null
        : {
            engancheMinimoPct: form.get('engancheMinimoPct'),
            engancheDefaultPct: form.get('engancheDefaultPct'),
            plazosMeses: plazos,
            plazoDefaultMeses: form.get('plazoDefaultMeses'),
            ...(descRaw ? { descuentoContadoPct: descRaw } : {}),
            nota: String(form.get('nota') ?? '').trim() || null,
          },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return { ok: true, mensaje: limpiar ? 'Simulador restablecido a parámetros generales.' : 'Configuración del simulador guardada.' }
}

export async function editarPoliticaDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const heredarGlobal = form.get('heredarGlobal') === 'si'
  const numOpt = (k: string) => {
    const v = String(form.get(k) ?? '').trim()
    return v ? Number(v) : undefined
  }
  const baseRaw = String(form.get('devolucionBase') ?? '').trim()
  const r = await ejecutar(() =>
    editarPoliticaDesarrollo(c, {
      desarrolloId: form.get('desarrolloId'),
      motivo: String(form.get('motivo') ?? ''),
      politicaOverride: heredarGlobal
        ? null
        : {
            ...(numOpt('diasPorVencer') !== undefined ? { diasPorVencer: numOpt('diasPorVencer') } : {}),
            ...(numOpt('devolucionUmbralPctSobrePrecio') !== undefined
              ? { devolucionUmbralPctSobrePrecio: numOpt('devolucionUmbralPctSobrePrecio') }
              : {}),
            ...(numOpt('devolucionPorcentajeSobrePrecio') !== undefined
              ? { devolucionPorcentajeSobrePrecio: numOpt('devolucionPorcentajeSobrePrecio') }
              : {}),
            ...(baseRaw === 'precio' || baseRaw === 'pagado' ? { devolucionBase: baseRaw } : {}),
            ...(numOpt('maxConveniosEnVentana') !== undefined ? { maxConveniosEnVentana: numOpt('maxConveniosEnVentana') } : {}),
            ...(numOpt('ventanaMesesMoviles') !== undefined ? { ventanaMesesMoviles: numOpt('ventanaMesesMoviles') } : {}),
          },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return {
    ok: true,
    mensaje: heredarGlobal
      ? 'El desarrollo ahora hereda la política financiera global para nuevas ventas.'
      : 'Política comercial del desarrollo guardada (solo aplica a nuevas formalizaciones).',
  }
}

async function leerArchivo(form: FormData, limite: number, descripcion: string): Promise<{ bytes: Uint8Array } | { mensaje: string }> {
  const archivo = form.get('archivo')
  if (!(archivo instanceof File) || archivo.size === 0) return { mensaje: `Elige ${descripcion}.` }
  if (archivo.size > limite) return { mensaje: `El archivo pesa más de ${Math.round(limite / 1024 / 1024)} MB.` }
  return { bytes: new Uint8Array(await archivo.arrayBuffer()) }
}

export async function subirMapaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const archivo = await leerArchivo(form, LIMITE_BYTES_SVG, 'el archivo SVG del mapa')
  if ('mensaje' in archivo) return archivo
  const r = await ejecutar(() => guardarMapaDesarrollo(c, { desarrolloId: form.get('desarrolloId'), svg: new TextDecoder().decode(archivo.bytes) }))
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  const aviso = r.datos.lotesSinFigura.length ? ` Atención: ${r.datos.lotesSinFigura.length} lote(s) quedaron ligados a figuras que ya no existen: ${r.datos.lotesSinFigura.slice(0, 10).join(', ')}.` : ''
  return { ok: true, mensaje: `Mapa guardado: ${r.datos.figuras} figuras y ${r.datos.textos} textos.${aviso}` }
}

const PUNTOS = ['norte', 'sur', 'oriente', 'poniente'] as const

/** `lindero_norte_metros`, `lindero_norte_colinda`… → `{ linderos: { norte: { metros, colinda } } }`. */
function entradaDeLote(form: FormData): Record<string, unknown> {
  const { ...c } = campos(form)
  const linderos: Record<string, { metros: string; colinda: string }> = {}
  for (const p of PUNTOS) {
    linderos[p] = { metros: c[`lindero_${p}_metros`] ?? '', colinda: c[`lindero_${p}_colinda`] ?? '' }
    delete c[`lindero_${p}_metros`]
    delete c[`lindero_${p}_colinda`]
  }
  return { ...c, linderos }
}

export async function crearLoteAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => crearLote(c, entradaDeLote(form)))
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return { ok: true, mensaje: `Lote ${r.datos.clave} creado.` }
}

export async function editarLoteAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => editarLote(c, entradaDeLote(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Lote actualizado.' }
}

export async function bloquearLoteAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => bloquearLote(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Lote bloqueado.' }
}

export async function desbloquearLoteAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => desbloquearLote(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Lote desbloqueado por administración.' }
}

export async function extenderVigenciaBloqueoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => extenderVigenciaBloqueo(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/', 'layout')
  return { ok: true, mensaje: 'Vigencia del bloqueo aprobada y actualizada.' }
}

export interface EstadoImportacion extends EstadoForm {
  reporte?: ReporteImportacion
}

export async function importarLotesAccion(form: FormData): Promise<EstadoImportacion> {
  const c = await ctx()
  const archivo = await leerArchivo(form, LIMITE_BYTES_CSV, 'el archivo CSV')
  if ('mensaje' in archivo) return archivo
  const aplicar = form.get('aplicar') === 'si'
  const r = await ejecutar(() => importarLotes(c, { csv: decodificarCsv(archivo.bytes), aplicar }))
  if (!r.ok) return r
  const reporte = r.datos
  if (reporte.aplicada) {
    revalidatePath('/desarrollos', 'layout')
    return { ok: true, mensaje: `Se importaron ${reporte.filas} lotes.`, reporte }
  }
  if (reporte.errores.length > 0) {
    return { ok: false, mensaje: `No se importó nada: ${reporte.errores.length} de ${reporte.filas} filas tienen errores. Corrige el archivo y vuelve a subirlo.`, reporte }
  }
  return { ok: true, mensaje: `El archivo es válido: ${reporte.filas} lotes listos para importar. Revisa el resumen y marca "Importar" para aplicarlo.`, reporte }
}

export interface EstadoActualizacionCsv extends EstadoForm {
  reporte?: ReporteActualizacionCsv
}

export async function actualizarLotesCsvAccion(form: FormData): Promise<EstadoActualizacionCsv> {
  const c = await ctx()
  const archivo = await leerArchivo(form, LIMITE_BYTES_CSV, 'el archivo CSV')
  if ('mensaje' in archivo) return archivo
  const aplicar = form.get('aplicar') === 'si'
  const motivo = String(form.get('motivo') ?? '').trim() || null
  const r = await ejecutar(() => actualizarLotesCsv(c, { csv: decodificarCsv(archivo.bytes), aplicar, motivo }))
  if (!r.ok) return r
  const reporte = r.datos
  if (reporte.aplicada) {
    revalidatePath('/desarrollos', 'layout')
    revalidatePath('/lotes')
    return { ok: true, mensaje: `Se actualizaron ${reporte.cambios.length} lote(s) disponible(s).`, reporte }
  }
  if (reporte.errores.length > 0) {
    return {
      ok: false,
      mensaje: `No se aplicó ningún cambio: ${reporte.errores.length} fila(s) tienen errores o lotes protegidos.`,
      reporte,
    }
  }
  return {
    ok: true,
    mensaje: `Vista previa lista: ${reporte.cambios.length} lote(s) con cambios y ${reporte.sinCambios} sin cambios.`,
    reporte,
  }
}

export interface EstadoAjustePrecios extends EstadoForm {
  resultado?: ResultadoAjustePreciosMasivo
}

export async function ajustarPreciosMasivoAccion(form: FormData): Promise<EstadoAjustePrecios> {
  const c = await ctx()
  const soloVistaPrevia = form.get('aplicar') !== 'si'
  const r = await ejecutar(() =>
    ajustarPreciosLotesMasivo(c, {
      desarrolloId: form.get('desarrolloId'),
      manzana: String(form.get('manzana') ?? '').trim() || null,
      tipo: String(form.get('tipo') ?? '').trim() || null,
      modo: String(form.get('modo') ?? 'porcentaje'),
      valor: String(form.get('valor') ?? ''),
      motivo: String(form.get('motivo') ?? '').trim() || null,
      soloVistaPrevia,
    }),
  )
  if (!r.ok) return r
  if (r.datos.aplicada) {
    revalidatePath('/desarrollos', 'layout')
    revalidatePath('/lotes')
    return {
      ok: true,
      mensaje: `Se ajustó el precio de ${r.datos.lotesAfectados.length} lote(s) disponible(s). ${r.datos.omitidosPorEstado} lote(s) en venta/bloqueados se mantuvieron protegidos.`,
      resultado: r.datos,
    }
  }
  return {
    ok: true,
    mensaje: `Vista previa: ${r.datos.lotesAfectados.length} lote(s) disponible(s) se actualizarían (${r.datos.omitidosPorEstado} protegidos omitidos).`,
    resultado: r.datos,
  }
}

export interface EstadoAutoVincular extends EstadoForm {
  resultado?: ResultadoAutoVincularMapa
}

export async function autoVincularMapaAccion(form: FormData): Promise<EstadoAutoVincular> {
  const c = await ctx()
  const soloVistaPrevia = form.get('aplicar') !== 'si'
  const r = await ejecutar(() =>
    autoVincularFigurasMapa(c, {
      desarrolloId: form.get('desarrolloId'),
      soloVistaPrevia,
    }),
  )
  if (!r.ok) return r
  if (r.datos.aplicada) {
    revalidatePath('/desarrollos', 'layout')
    return {
      ok: true,
      mensaje: `Se vincularon automáticamente ${r.datos.emparejamientos.length} figura(s) del plano con sus lotes.`,
      resultado: r.datos,
    }
  }
  return {
    ok: true,
    mensaje:
      r.datos.emparejamientos.length > 0
        ? `Se encontraron ${r.datos.emparejamientos.length} coincidencia(s) inequívoca(s). Marca "Aplicar vinculación" para guardar.`
        : 'No se encontraron coincidencias inequívocas entre lotes libres y figuras libres.',
    resultado: r.datos,
  }
}

export interface EstadoFondoPlano extends EstadoForm {
  mapa?: MapaParaDibujar
}

/** Sube imagen base (JPG/PNG/WEBP o PDF convertido a imagen en navegador) para editar el plano en RuizOS. */
export async function subirFondoPlanoAccion(form: FormData): Promise<EstadoFondoPlano> {
  const c = await ctx()
  const archivoRaw = form.get('archivo')
  const archivo = await leerArchivo(form, LIMITE_BYTES_FONDO_PLANO, 'una imagen de plano (JPG, PNG o WEBP)')
  if ('mensaje' in archivo) return archivo
  const nombreOriginal = archivoRaw instanceof File && archivoRaw.name ? archivoRaw.name : 'plano.webp'
  const r = await ejecutar(() =>
    guardarFondoPlanoDesarrollo(
      c,
      infra().almacenamiento,
      {
        desarrolloId: form.get('desarrolloId'),
        ancho: form.get('ancho'),
        alto: form.get('alto'),
        nombreOriginal,
        conservarFiguras: form.get('conservarFiguras') === 'si',
      },
      archivo.bytes,
    ),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return {
    ok: true,
    mensaje: `Plano base cargado (${r.datos.ancho}×${r.datos.alto} px). Ya puedes trazar lotes encima.`,
    mapa: r.datos.mapa,
  }
}

/** Guarda la geometría editada en el editor visual de planos (polígonos, cuadrículas, textos y fondo). */
export async function guardarMapaEditableAccion(entrada: {
  desarrolloId: number
  mapa: MapaParaDibujar
  desvincularLotesSinFigura?: boolean
}): Promise<EstadoForm & { figuras?: number; textos?: number; lotesSinFigura?: string[] }> {
  const c = await ctx()
  const r = await ejecutar(() =>
    guardarMapaEditableDesarrollo(c, {
      desarrolloId: entrada.desarrolloId,
      viewBox: entrada.mapa.viewBox,
      figuras: entrada.mapa.figuras,
      textos: entrada.mapa.textos,
      ...(entrada.mapa.fondo ? { fondo: entrada.mapa.fondo } : {}),
      ...(entrada.desvincularLotesSinFigura ? { desvincularLotesSinFigura: true } : {}),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  const aviso = r.datos.lotesSinFigura.length
    ? ` Atención: ${r.datos.lotesSinFigura.length} lote(s) quedaron sin figura asignada (${r.datos.lotesSinFigura.slice(0, 8).join(', ')}).`
    : ''
  return {
    ok: true,
    mensaje: `Plano guardado: ${r.datos.figuras} figura(s) y ${r.datos.textos} etiqueta(s).${aviso}`,
    figuras: r.datos.figuras,
    textos: r.datos.textos,
    lotesSinFigura: r.datos.lotesSinFigura,
  }
}

/** Vincula o desvincula una figura del plano con un lote ya existente del desarrollo. */
export async function vincularFiguraLoteAccion(entrada: {
  loteId: number
  mapaPathId: string | null
}): Promise<EstadoForm & { lote?: Lote }> {
  const c = await ctx()
  const r = await ejecutar(() =>
    vincularFiguraLote(c, {
      loteId: entrada.loteId,
      mapaPathId: entrada.mapaPathId ?? '',
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return {
    ok: true,
    mensaje: entrada.mapaPathId ? `Lote ${r.datos.clave} ligado a la figura ${entrada.mapaPathId}.` : `Figura desvinculada del lote ${r.datos.clave}.`,
    lote: r.datos,
  }
}

type LinderosPlanoEntrada = Partial<Record<'norte' | 'sur' | 'oriente' | 'poniente', { metros?: string; colinda?: string }>>

function normalizarLinderosPlano(l?: LinderosPlanoEntrada): Record<string, { metros: string; colinda: string }> | undefined {
  if (!l) return undefined
  const salida: Record<string, { metros: string; colinda: string }> = {}
  let hay = false
  for (const p of PUNTOS) {
    const m = (l[p]?.metros ?? '').trim()
    const col = (l[p]?.colinda ?? '').trim()
    if (m || col) {
      salida[p] = { metros: m, colinda: col }
      hay = true
    }
  }
  return hay ? salida : {}
}

/** Crea un lote individual ligado directamente a una figura dibujada en el editor de planos. */
export async function crearLoteDesdePlanoAccion(entrada: {
  desarrolloId: number
  coto?: string
  manzana: string
  numero: string
  clave?: string
  tipo?: string
  superficie: string
  precioM2: string
  linderos?: LinderosPlanoEntrada
  mapaPathId: string
}): Promise<EstadoForm & { lote?: Lote }> {
  const c = await ctx()
  const linderosLimpios = normalizarLinderosPlano(entrada.linderos)
  const r = await ejecutar(() =>
    crearLote(c, {
      desarrolloId: entrada.desarrolloId,
      coto: entrada.coto ?? '',
      manzana: entrada.manzana,
      numero: entrada.numero,
      clave: entrada.clave ?? '',
      tipo: entrada.tipo || 'Habitacional',
      superficie: entrada.superficie,
      precioM2: entrada.precioM2,
      ...(linderosLimpios ? { linderos: linderosLimpios } : {}),
      mapaPathId: entrada.mapaPathId,
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return {
    ok: true,
    mensaje: `Lote ${r.datos.clave} creado y ligado al plano.`,
    lote: r.datos,
  }
}

/** Actualiza nombre/clave, tipo, medidas (linderos), superficie y precio de un lote directamente desde el editor visual. */
export async function actualizarLoteDesdePlanoAccion(entrada: {
  id: number
  manzana: string
  numero: string
  clave?: string
  tipo?: string
  superficie: string
  precioM2: string
  linderos?: LinderosPlanoEntrada
}): Promise<EstadoForm & { lote?: Lote }> {
  const c = await ctx()
  const linderosLimpios = normalizarLinderosPlano(entrada.linderos)
  const r = await ejecutar(() =>
    editarLoteDesdePlano(c, {
      id: entrada.id,
      manzana: entrada.manzana,
      numero: entrada.numero,
      clave: entrada.clave ?? '',
      tipo: entrada.tipo || 'Habitacional',
      superficie: entrada.superficie,
      precioM2: entrada.precioM2,
      ...(linderosLimpios !== undefined ? { linderos: linderosLimpios } : {}),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  revalidatePath('/lotes', 'layout')
  return {
    ok: true,
    mensaje: `Lote ${r.datos.clave} actualizado (medidas y precio guardados).`,
    lote: r.datos,
  }
}

/** Crea en una sola transacción todos los lotes trazados en bloque (ej. cuadrícula de manzana). */
export async function crearLotesBloquePlanoAccion(entrada: {
  desarrolloId: number
  lotes: {
    coto?: string
    manzana: string
    numero: string
    clave?: string
    tipo?: string
    superficie: string
    precioM2: string
    linderos?: LinderosPlanoEntrada
    mapaPathId: string
  }[]
}): Promise<EstadoForm & { creados?: Lote[] }> {
  const c = await ctx()
  const r = await ejecutar(() =>
    crearLotesEnBloquePlano(c, {
      desarrolloId: entrada.desarrolloId,
      lotes: entrada.lotes.map((item) => {
        const lind = normalizarLinderosPlano(item.linderos)
        return {
          coto: item.coto ?? '',
          manzana: item.manzana,
          numero: item.numero,
          clave: item.clave ?? '',
          tipo: item.tipo || 'Habitacional',
          superficie: item.superficie,
          precioM2: item.precioM2,
          ...(lind ? { linderos: lind } : {}),
          mapaPathId: item.mapaPathId,
        }
      }),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return {
    ok: true,
    mensaje: `Se crearon ${r.datos.creados.length} lote(s) ligados al plano.`,
    creados: r.datos.creados,
  }
}
