'use server'

/**
 * @module admin/acciones/contratos
 * Server Actions para creación de plantillas versionadas de contratos y activación/desactivación.
 */

import { alternarPlantillaContrato, clonarPlantillaContrato, crearPlantillaContrato } from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

function lineas(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export async function crearPlantillaContratoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const dev = String(form.get('desarrolloId') ?? '').trim()
  const entrada = {
    nombre: String(form.get('nombre') ?? ''),
    desarrolloId: dev || null,
    tipo: String(form.get('tipo') ?? 'venta'),
    version: String(form.get('version') ?? '1'),
    titulo: String(form.get('titulo') ?? ''),
    vendedorRepresentante: String(form.get('vendedorRepresentante') ?? ''),
    vendedorDomicilio: String(form.get('vendedorDomicilio') ?? ''),
    vendedorEmail: String(form.get('vendedorEmail') ?? ''),
    vendedorTelefono: String(form.get('vendedorTelefono') ?? ''),
    antecedentesPropiedad: lineas(form.get('antecedentesPropiedad')),
    clausulasAdicionales: lineas(form.get('clausulasAdicionales')),
  }
  const r = await ejecutar(() => crearPlantillaContrato(c, entrada))
  if (!r.ok) return r
  revalidatePath('/contratos')
  return { ok: true, mensaje: `Plantilla "${r.datos.nombre}" v${r.datos.version} creada correctamente.` }
}

export async function alternarPlantillaContratoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    alternarPlantillaContrato(c, {
      plantillaId: form.get('plantillaId'),
      activa: form.get('activa') === 'si',
    }),
  )
  if (!r.ok) return r
  revalidatePath('/contratos')
  return { ok: true, mensaje: r.datos.activa ? 'Plantilla activada.' : 'Plantilla desactivada.' }
}

export async function clonarPlantillaContratoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const nombreRaw = String(form.get('nombre') ?? '').trim()
  const devRaw = String(form.get('desarrolloId') ?? '').trim()
  const r = await ejecutar(() =>
    clonarPlantillaContrato(c, {
      plantillaOrigenId: form.get('plantillaOrigenId'),
      nombre: nombreRaw || null,
      ...(devRaw === '__mantener__' ? {} : { desarrolloId: devRaw || null }),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/contratos')
  return { ok: true, mensaje: `Plantilla clonada como "${r.datos.nombre}" v${r.datos.version}.` }
}
