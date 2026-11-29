/**
 * @module @ruiz/operaciones/catalogo/importar-lotes
 * Importación masiva atómica (todo o nada) de inventario de lotes vía CSV UTF-8,
 * con previsualización de validaciones por fila, tope de 5,000 filas / 1 MB y alta transaccional.
 */

import { autorizar } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, calcularPrecioLote, centesimasASuperficie } from '@ruiz/dominio'
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion, registrarBitacora } from '../transaccion'
import { BOM, celdaCsv, leerCsv } from './csv'
import { clave, figuraMapa, opcional, pesos, superficie, texto, textoLargo } from './esquemas'
import { claveDeLote, propietarioPorNombre } from './lotes'

const { desarrollos, lotes, ventas } = esquema

export const LIMITE_BYTES_CSV = 1024 * 1024
export const MAX_FILAS_IMPORTACION = 5_000

/** Columnas de la plantilla. Se conservan los nombres de la plantilla del sistema anterior. */
export const COLUMNAS_IMPORTACION = [
  { nombre: 'clavedesarrollo', requerida: true, descripcion: 'Clave del desarrollo' },
  { nombre: 'manzana', requerida: true, descripcion: 'Manzana' },
  { nombre: 'nolote', requerida: true, descripcion: 'Número de lote' },
  { nombre: 'superficie', requerida: true, descripcion: 'Metros cuadrados (hasta 2 decimales)' },
  { nombre: 'preciopormt2', requerida: true, descripcion: 'Precio por m²; el precio total se calcula' },
  { nombre: 'coto', requerida: false, descripcion: 'Coto' },
  { nombre: 'clavelote', requerida: false, descripcion: 'Clave del lote; si falta se arma con coto-manzana-lote' },
  { nombre: 'tipolote', requerida: false, descripcion: 'Habitacional, Comercial…' },
  { nombre: 'estatus', requerida: false, descripcion: 'D = disponible (por defecto), N = no disponible' },
  { nombre: 'duenio', requerida: false, descripcion: 'Nombre del propietario' },
  { nombre: 'linderonte', requerida: false, descripcion: 'Lindero norte (metros)' },
  { nombre: 'colindanciante', requerida: false, descripcion: 'Colindancia norte' },
  { nombre: 'linderosur', requerida: false, descripcion: 'Lindero sur (metros)' },
  { nombre: 'colindanciasur', requerida: false, descripcion: 'Colindancia sur' },
  { nombre: 'linderoote', requerida: false, descripcion: 'Lindero oriente (metros)' },
  { nombre: 'colindanciaote', requerida: false, descripcion: 'Colindancia oriente' },
  { nombre: 'linderopte', requerida: false, descripcion: 'Lindero poniente (metros)' },
  { nombre: 'colindanciapte', requerida: false, descripcion: 'Colindancia poniente' },
  { nombre: 'comentarios', requerida: false, descripcion: 'Notas internas' },
  { nombre: 'figuramapa', requerida: false, descripcion: 'Id de la figura del mapa' },
] as const

type Columna = (typeof COLUMNAS_IMPORTACION)[number]['nombre']

const ALIAS: Record<string, Columna> = {
  desarrollo: 'clavedesarrollo',
  lote: 'nolote',
  'precio/m2': 'preciopormt2',
  preciom2: 'preciopormt2',
  dueño: 'duenio',
  propietario: 'duenio',
  tipo: 'tipolote',
  estado: 'estatus',
  linderoeste: 'linderoote',
  colindanciaeste: 'colindanciaote',
  linderooeste: 'linderopte',
  colindanciaoeste: 'colindanciapte',
  mapa_path_id: 'figuramapa',
}

export function plantillaCsvLotes(): string {
  const ejemplo: Partial<Record<Columna, string>> = { clavedesarrollo: 'PRU', manzana: '1', nolote: '1', superficie: '120.00', preciopormt2: '2500.00', tipolote: 'Habitacional', estatus: 'D' }
  return `${BOM}${COLUMNAS_IMPORTACION.map((c) => c.nombre).join(',')}\r\n${COLUMNAS_IMPORTACION.map((c) => celdaCsv(ejemplo[c.nombre] ?? '')).join(',')}\r\n`
}

const ESTATUS: Record<string, 'disponible' | 'no_disponible'> = { '': 'disponible', d: 'disponible', disponible: 'disponible', n: 'no_disponible', 'no disponible': 'no_disponible', no_disponible: 'no_disponible' }

/** Una fila del archivo. Zod valida CADA fila; los campos desconocidos no existen aquí. */
const Fila = z.strictObject({
  clavedesarrollo: clave,
  manzana: texto(30).min(1, 'Falta la manzana.'),
  nolote: texto(30).min(1, 'Falta el número de lote.'),
  superficie,
  preciopormt2: pesos,
  coto: opcional(texto(30)),
  clavelote: opcional(texto(60)),
  tipolote: opcional(texto(60)),
  estatus: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v in ESTATUS, 'Estatus no permitido: usa D (disponible) o N (no disponible). Apartados, ventas y bloqueos no se importan.')
    .transform((v) => ESTATUS[v]!),
  duenio: opcional(texto(120)),
  linderonte: opcional(texto(20)),
  colindanciante: opcional(texto(160)),
  linderosur: opcional(texto(20)),
  colindanciasur: opcional(texto(160)),
  linderoote: opcional(texto(20)),
  colindanciaote: opcional(texto(160)),
  linderopte: opcional(texto(20)),
  colindanciapte: opcional(texto(160)),
  comentarios: opcional(textoLargo(2000)),
  figuramapa: opcional(figuraMapa),
})

type FilaValida = z.infer<typeof Fila>

export interface ReporteImportacion {
  filas: number
  errores: { fila: number; mensajes: string[] }[]
  /** Solo cuando no hay errores. */
  resumen: { desarrollo: string; lotes: number; superficieM2: string; valorCentavos: number }[]
  aplicada: boolean
}

const EntradaImportar = z.strictObject({ csv: z.string().min(1).max(LIMITE_BYTES_CSV), aplicar: z.boolean() })

const NOMBRE_COLUMNA: Record<string, string> = { clavedesarrollo: 'Desarrollo', nolote: 'Lote', preciopormt2: 'Precio por m²', superficie: 'Superficie', manzana: 'Manzana' }

/**
 * Carga masiva de lotes desde CSV. Todo o nada: valida TODAS las filas y, si hay un solo
 * error, no escribe ninguna. Con `aplicar: false` solo devuelve el reporte (vista previa).
 * Solo crea lotes nuevos: nunca modifica ni reemplaza los existentes.
 */
export async function importarLotes(ctx: Contexto, entrada: unknown): Promise<ReporteImportacion> {
  const datos = EntradaImportar.parse(entrada)
  autorizar(ctx.actor, 'importar_lotes')

  const tabla = leerCsv(datos.csv, { maxFilas: MAX_FILAS_IMPORTACION, maxColumnas: 40 })
  const [encabezado, ...cuerpo] = tabla
  if (!encabezado || cuerpo.length === 0) throw new ErrorDeNegocio('csv_vacio', 'El archivo no tiene filas de datos.')

  const columnas = encabezado.map((h) => {
    const n = h.trim().toLowerCase()
    return (ALIAS[n] ?? n) as Columna
  })
  const conocidas = new Set<string>(COLUMNAS_IMPORTACION.map((c) => c.nombre))
  const faltantes = COLUMNAS_IMPORTACION.filter((c) => c.requerida && !columnas.includes(c.nombre)).map((c) => c.nombre)
  if (faltantes.length > 0) throw new ErrorDeNegocio('csv_columnas', `Faltan columnas obligatorias: ${faltantes.join(', ')}. Descarga la plantilla.`)
  const repetidas = columnas.filter((c, i) => conocidas.has(c) && columnas.indexOf(c) !== i)
  if (repetidas.length > 0) throw new ErrorDeNegocio('csv_columnas', `Hay columnas repetidas: ${[...new Set(repetidas)].join(', ')}.`)

  const errores = new Map<number, string[]>()
  const anotar = (fila: number, mensaje: string) => errores.set(fila, [...(errores.get(fila) ?? []), mensaje])

  // 1) Cada fila contra su esquema.
  const validas: { fila: number; datos: FilaValida; clave: string }[] = []
  cuerpo.forEach((celdas, i) => {
    const numeroFila = i + 2 // la 1 es el encabezado, como en Excel
    const crudo: Record<string, string> = { estatus: '' }
    columnas.forEach((col, j) => {
      if (conocidas.has(col)) crudo[col] = celdas[j] ?? ''
    })
    const r = Fila.safeParse(crudo)
    if (!r.success) {
      for (const p of r.error.issues) anotar(numeroFila, `${NOMBRE_COLUMNA[String(p.path[0])] ?? String(p.path[0])}: ${p.message}`)
      return
    }
    validas.push({ fila: numeroFila, datos: r.data, clave: r.data.clavelote ?? claveDeLote({ coto: r.data.coto, manzana: r.data.manzana, numero: r.data.nolote }) })
  })

  // 2) Contra la base y contra el propio archivo.
  const claves = [...new Set(validas.map((v) => v.datos.clavedesarrollo))]
  const encontrados = claves.length ? await ctx.db.select({ id: desarrollos.id, clave: desarrollos.clave, nombre: desarrollos.nombre, mapa: desarrollos.mapa }).from(desarrollos).where(inArray(desarrollos.clave, claves)) : []
  const porClave = new Map(encontrados.map((d) => [d.clave, d]))
  const existentes = encontrados.length
    ? await ctx.db.select({ desarrolloId: lotes.desarrolloId, clave: lotes.clave, figura: lotes.mapaPathId }).from(lotes).where(inArray(lotes.desarrolloId, encontrados.map((d) => d.id)))
    : []
  const clavesTomadas = new Map<string, number | 'base'>(existentes.map((l) => [`${l.desarrolloId}|${l.clave.toLowerCase()}`, 'base']))
  const figurasTomadas = new Map<string, number | 'base'>(existentes.filter((l) => l.figura).map((l) => [`${l.desarrolloId}|${l.figura}`, 'base']))

  for (const v of validas) {
    const d = porClave.get(v.datos.clavedesarrollo)
    if (!d) {
      anotar(v.fila, `Desarrollo: no existe la clave "${v.datos.clavedesarrollo}".`)
      continue
    }
    const llave = `${d.id}|${v.clave.toLowerCase()}`
    const previa = clavesTomadas.get(llave)
    if (previa === 'base') anotar(v.fila, `El lote "${v.clave}" ya existe en ${d.nombre}.`)
    else if (previa !== undefined) anotar(v.fila, `El lote "${v.clave}" está repetido en el archivo (fila ${previa}).`)
    else clavesTomadas.set(llave, v.fila)

    if (v.datos.figuramapa) {
      const llaveFigura = `${d.id}|${v.datos.figuramapa}`
      if (d.mapa && !d.mapa.figuras.some((f) => f.id === v.datos.figuramapa)) anotar(v.fila, `El mapa de ${d.nombre} no tiene una figura "${v.datos.figuramapa}".`)
      else if (figurasTomadas.has(llaveFigura)) anotar(v.fila, `La figura "${v.datos.figuramapa}" ya está ligada a otro lote.`)
      else figurasTomadas.set(llaveFigura, v.fila)
    }
  }

  const reporte: ReporteImportacion = {
    filas: cuerpo.length,
    errores: [...errores.entries()].sort(([a], [b]) => a - b).map(([fila, mensajes]) => ({ fila, mensajes })),
    resumen: [],
    aplicada: false,
  }
  if (reporte.errores.length > 0) return reporte

  const filasPorDesarrollo = new Map<string, typeof validas>()
  for (const v of validas) filasPorDesarrollo.set(v.datos.clavedesarrollo, [...(filasPorDesarrollo.get(v.datos.clavedesarrollo) ?? []), v])
  reporte.resumen = [...filasPorDesarrollo.entries()].map(([c, filas]) => ({
    desarrollo: porClave.get(c)!.nombre,
    lotes: filas.length,
    superficieM2: centesimasASuperficie(filas.reduce((s, f) => s + f.datos.superficie, 0)),
    valorCentavos: filas.reduce((s, f) => s + calcularPrecioLote(f.datos.superficie, f.datos.preciopormt2), 0),
  }))
  if (!datos.aplicar) return reporte

  // 3) Una sola transacción. Si otra importación metió las mismas claves entre la validación
  //    y este punto, la restricción única hace fallar todo y no queda nada a medias.
  await enTransaccion(ctx, async (tx) => {
    const propietarioDe = new Map<string, number | null>()
    const nuevos: (typeof lotes.$inferInsert)[] = []
    for (const v of validas) {
      const f = v.datos
      const llaveDuenio = f.duenio?.toLowerCase() ?? ''
      if (!propietarioDe.has(llaveDuenio)) propietarioDe.set(llaveDuenio, await propietarioPorNombre(tx, f.duenio))
      const lindero = (metros: string | null, colinda: string | null) => (metros || colinda ? { metros: metros ?? undefined, colinda: colinda ?? undefined } : undefined)
      nuevos.push({
        desarrolloId: porClave.get(f.clavedesarrollo)!.id,
        propietarioId: propietarioDe.get(llaveDuenio)!,
        coto: f.coto,
        manzana: f.manzana,
        numero: f.nolote,
        clave: v.clave,
        tipo: f.tipolote ?? 'Habitacional',
        superficieM2: centesimasASuperficie(f.superficie),
        precioM2Centavos: f.preciopormt2,
        precioCentavos: calcularPrecioLote(f.superficie, f.preciopormt2),
        estado: f.estatus,
        linderos: {
          norte: lindero(f.linderonte, f.colindanciante),
          sur: lindero(f.linderosur, f.colindanciasur),
          oriente: lindero(f.linderoote, f.colindanciaote),
          poniente: lindero(f.linderopte, f.colindanciapte),
        },
        comentariosInternos: f.comentarios,
        mapaPathId: f.figuramapa,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
    }
    for (let i = 0; i < nuevos.length; i += 500) await tx.insert(lotes).values(nuevos.slice(i, i + 500))
  })
  return { ...reporte, aplicada: true }
}

export interface CambioLoteCsv {
  loteId: number
  desarrollo: string
  clave: string
  campos: { campo: string; antes: string | number | null; despues: string | number | null }[]
}

export interface ReporteActualizacionCsv {
  filas: number
  errores: { fila: number; mensajes: string[] }[]
  cambios: CambioLoteCsv[]
  sinCambios: number
  aplicada: boolean
}

const EntradaActualizarCsv = z.strictObject({
  csv: z.string().min(1).max(LIMITE_BYTES_CSV),
  aplicar: z.boolean(),
  motivo: opcional(texto(240)),
})

/**
 * Actualización masiva controlada de lotes EXISTENTES vía CSV (todo o nada).
 * Solo modifica lotes en estado `disponible` o `no_disponible` sin venta vigente/liquidada;
 * rechaza cualquier fila cuyo lote esté `apartado`, `vendido` o `bloqueado`.
 */
export async function actualizarLotesCsv(ctx: Contexto, entrada: unknown): Promise<ReporteActualizacionCsv> {
  const datos = EntradaActualizarCsv.parse(entrada)
  autorizar(ctx.actor, 'importar_lotes')
  autorizar(ctx.actor, 'editar_lotes')
  if (datos.aplicar && (!datos.motivo || datos.motivo.length < 5)) {
    throw new ErrorDeNegocio('motivo_requerido', 'Captura un motivo de al menos 5 caracteres para aplicar cambios masivos.')
  }

  const tabla = leerCsv(datos.csv, { maxFilas: MAX_FILAS_IMPORTACION, maxColumnas: 40 })
  const [encabezado, ...cuerpo] = tabla
  if (!encabezado || cuerpo.length === 0) throw new ErrorDeNegocio('csv_vacio', 'El archivo no tiene filas de datos.')

  const columnas = encabezado.map((h) => {
    const n = h.trim().toLowerCase()
    return (ALIAS[n] ?? n) as Columna
  })
  const conocidas = new Set<string>(COLUMNAS_IMPORTACION.map((c) => c.nombre))
  const faltantes = COLUMNAS_IMPORTACION.filter((c) => c.requerida && !columnas.includes(c.nombre)).map((c) => c.nombre)
  if (faltantes.length > 0) throw new ErrorDeNegocio('csv_columnas', `Faltan columnas obligatorias: ${faltantes.join(', ')}.`)
  const repetidas = columnas.filter((c, i) => conocidas.has(c) && columnas.indexOf(c) !== i)
  if (repetidas.length > 0) throw new ErrorDeNegocio('csv_columnas', `Hay columnas repetidas: ${[...new Set(repetidas)].join(', ')}.`)

  const errores = new Map<number, string[]>()
  const anotar = (fila: number, mensaje: string) => errores.set(fila, [...(errores.get(fila) ?? []), mensaje])

  const validas: { fila: number; datos: FilaValida; clave: string }[] = []
  cuerpo.forEach((celdas, i) => {
    const numeroFila = i + 2
    const crudo: Record<string, string> = { estatus: '' }
    columnas.forEach((col, j) => {
      if (conocidas.has(col)) crudo[col] = celdas[j] ?? ''
    })
    const r = Fila.safeParse(crudo)
    if (!r.success) {
      for (const p of r.error.issues) anotar(numeroFila, `${NOMBRE_COLUMNA[String(p.path[0])] ?? String(p.path[0])}: ${p.message}`)
      return
    }
    validas.push({ fila: numeroFila, datos: r.data, clave: r.data.clavelote ?? claveDeLote({ coto: r.data.coto, manzana: r.data.manzana, numero: r.data.nolote }) })
  })

  const clavesDes = [...new Set(validas.map((v) => v.datos.clavedesarrollo))]
  const encontrados = clavesDes.length
    ? await ctx.db.select({ id: desarrollos.id, clave: desarrollos.clave, nombre: desarrollos.nombre, mapa: desarrollos.mapa }).from(desarrollos).where(inArray(desarrollos.clave, clavesDes))
    : []
  const porClaveDes = new Map(encontrados.map((d) => [d.clave, d]))

  const existentes = encontrados.length
    ? await ctx.db.select().from(lotes).where(inArray(lotes.desarrolloId, encontrados.map((d) => d.id)))
    : []
  const lotePorLlave = new Map(existentes.map((l) => [`${l.desarrolloId}|${l.clave.toLowerCase()}`, l]))
  const ventasActivas = existentes.length
    ? await ctx.db
        .select({ loteId: ventas.loteId })
        .from(ventas)
        .where(and(inArray(ventas.loteId, existentes.map((l) => l.id)), inArray(ventas.estado, ['apartada', 'en_enganche', 'activa', 'liquidada'])))
    : []
  const lotesConVenta = new Set(ventasActivas.map((v) => v.loteId))

  const figurasAsignadas = new Map<string, number>()
  for (const l of existentes) {
    if (l.mapaPathId) figurasAsignadas.set(`${l.desarrolloId}|${l.mapaPathId}`, l.id)
  }

  const filasVistas = new Map<string, number>()
  const actualizaciones: {
    actual: typeof lotes.$inferSelect
    desarrolloNombre: string
    fila: FilaValida
    precioNuevoCentavos: number
    superficieNueva: string
    camposDiff: CambioLoteCsv['campos']
  }[] = []

  const tieneCol = (c: Columna) => columnas.includes(c)

  for (const v of validas) {
    const d = porClaveDes.get(v.datos.clavedesarrollo)
    if (!d) {
      anotar(v.fila, `Desarrollo: no existe la clave "${v.datos.clavedesarrollo}".`)
      continue
    }
    const llave = `${d.id}|${v.clave.toLowerCase()}`
    const previa = filasVistas.get(llave)
    if (previa !== undefined) {
      anotar(v.fila, `El lote "${v.clave}" está repetido en el archivo (fila ${previa}).`)
      continue
    }
    filasVistas.set(llave, v.fila)

    const actual = lotePorLlave.get(llave)
    if (!actual) {
      anotar(v.fila, `El lote "${v.clave}" no existe en ${d.nombre} (usa "Crear lotes nuevos" para darlo de alta).`)
      continue
    }
    if (actual.estado !== 'disponible' && actual.estado !== 'no_disponible') {
      anotar(v.fila, `El lote "${v.clave}" está en estado "${actual.estado}" y no puede modificarse masivamente.`)
      continue
    }
    if (lotesConVenta.has(actual.id)) {
      anotar(v.fila, `El lote "${v.clave}" tiene una venta vigente o liquidada y está protegido.`)
      continue
    }

    if (tieneCol('figuramapa') && v.datos.figuramapa) {
      if (d.mapa && !d.mapa.figuras.some((fig) => fig.id === v.datos.figuramapa)) {
        anotar(v.fila, `El mapa de ${d.nombre} no tiene una figura "${v.datos.figuramapa}".`)
        continue
      }
      const duenoFig = figurasAsignadas.get(`${d.id}|${v.datos.figuramapa}`)
      if (duenoFig !== undefined && duenoFig !== actual.id) {
        anotar(v.fila, `La figura "${v.datos.figuramapa}" ya está ligada a otro lote.`)
        continue
      }
      figurasAsignadas.set(`${d.id}|${v.datos.figuramapa}`, actual.id)
    }

    const superficieNueva = centesimasASuperficie(v.datos.superficie)
    const precioNuevoCentavos = calcularPrecioLote(v.datos.superficie, v.datos.preciopormt2)
    const camposDiff: CambioLoteCsv['campos'] = []
    if (actual.superficieM2 !== superficieNueva) camposDiff.push({ campo: 'superficieM2', antes: actual.superficieM2, despues: superficieNueva })
    if (actual.precioM2Centavos !== v.datos.preciopormt2) camposDiff.push({ campo: 'precioM2Centavos', antes: actual.precioM2Centavos, despues: v.datos.preciopormt2 })
    if (actual.precioCentavos !== precioNuevoCentavos) camposDiff.push({ campo: 'precioCentavos', antes: actual.precioCentavos, despues: precioNuevoCentavos })
    if (tieneCol('estatus') && actual.estado !== v.datos.estatus) camposDiff.push({ campo: 'estado', antes: actual.estado, despues: v.datos.estatus })
    if (tieneCol('tipolote') && v.datos.tipolote && actual.tipo !== v.datos.tipolote) camposDiff.push({ campo: 'tipo', antes: actual.tipo, despues: v.datos.tipolote })
    if (tieneCol('figuramapa') && actual.mapaPathId !== v.datos.figuramapa) camposDiff.push({ campo: 'mapaPathId', antes: actual.mapaPathId, despues: v.datos.figuramapa })
    if (tieneCol('comentarios') && actual.comentariosInternos !== v.datos.comentarios) camposDiff.push({ campo: 'comentariosInternos', antes: actual.comentariosInternos, despues: v.datos.comentarios })

    actualizaciones.push({
      actual,
      desarrolloNombre: d.nombre,
      fila: v.datos,
      precioNuevoCentavos,
      superficieNueva,
      camposDiff,
    })
  }

  const conCambio = actualizaciones.filter((a) => a.camposDiff.length > 0)
  const reporte: ReporteActualizacionCsv = {
    filas: cuerpo.length,
    errores: [...errores.entries()].sort(([a], [b]) => a - b).map(([fila, mensajes]) => ({ fila, mensajes })),
    cambios: conCambio.map((a) => ({
      loteId: a.actual.id,
      desarrollo: a.desarrolloNombre,
      clave: a.actual.clave,
      campos: a.camposDiff,
    })),
    sinCambios: actualizaciones.length - conCambio.length,
    aplicada: false,
  }
  if (reporte.errores.length > 0 || !datos.aplicar || conCambio.length === 0) return reporte

  await enTransaccion(ctx, async (tx) => {
    const propietarioDe = new Map<string, number | null>()
    for (const item of conCambio) {
      const [bloqueado] = await tx.select().from(lotes).where(eq(lotes.id, item.actual.id)).for('update')
      if (!bloqueado || (bloqueado.estado !== 'disponible' && bloqueado.estado !== 'no_disponible')) {
        throw new ErrorDeNegocio('lote_cambio_estado', `El lote "${item.actual.clave}" cambió de estado durante la actualización.`)
      }
      const f = item.fila
      const patch: Partial<typeof lotes.$inferInsert> = {
        superficieM2: item.superficieNueva,
        precioM2Centavos: f.preciopormt2,
        precioCentavos: item.precioNuevoCentavos,
        updatedAt: ctx.ahora,
      }
      if (tieneCol('estatus')) patch.estado = f.estatus
      if (tieneCol('tipolote') && f.tipolote) patch.tipo = f.tipolote
      if (tieneCol('figuramapa')) patch.mapaPathId = f.figuramapa
      if (tieneCol('comentarios')) patch.comentariosInternos = f.comentarios
      if (tieneCol('duenio')) {
        const llaveDuenio = f.duenio?.toLowerCase() ?? ''
        if (!propietarioDe.has(llaveDuenio)) propietarioDe.set(llaveDuenio, await propietarioPorNombre(tx, f.duenio))
        patch.propietarioId = propietarioDe.get(llaveDuenio)!
      }
      await tx.update(lotes).set(patch).where(eq(lotes.id, item.actual.id))
    }

    await registrarBitacora(tx, ctx, {
      accion: 'lotes_actualizados_csv',
      tabla: 'lotes',
      detalle: {
        motivo: datos.motivo,
        actualizados: conCambio.length,
        sinCambios: reporte.sinCambios,
      },
    })
  })

  return { ...reporte, aplicada: true }
}
