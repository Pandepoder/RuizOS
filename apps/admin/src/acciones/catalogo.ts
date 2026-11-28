'use server'

/**
 * @module admin/acciones/catalogo
 * Server Actions de administración para CRUD de desarrollos, lotes, mapas SVG,
 * bloqueos de inventario e importación masiva vía CSV.
 */

import {
  LIMITE_BYTES_CSV,
  LIMITE_BYTES_SVG,
  type ReporteImportacion,
  bloquearLote,
  crearDesarrollo,
  crearLote,
  decodificarCsv,
  desbloquearLote,
  editarDesarrollo,
  editarLote,
  extenderVigenciaBloqueo,
  guardarMapaDesarrollo,
  importarLotes,
} from '@ruiz/operaciones'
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
  const r = await ejecutar(() => crearDesarrollo(c, campos(form)))
  if (!r.ok) return r
  redirect(`/desarrollos/${r.datos.id}`)
}

export async function editarDesarrolloAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() => editarDesarrollo(c, campos(form)))
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  return { ok: true, mensaje: 'Desarrollo actualizado.' }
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
