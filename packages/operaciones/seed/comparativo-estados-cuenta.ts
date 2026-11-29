/**
 * @module @ruiz/operaciones/comparativo-estados-cuenta
 * Herramienta de SOLO LECTURA para detectar regresiones en saldos (regla R6 del plan
 * `docs/plan-correccion-hallazgos-2026-11.md`, sección 5).
 *
 * 1. Genera una foto del estado de cuenta de todas las ventas con la misma función que usa
 *    el sistema (`cargarEstadoCuentaEnDb`) a una fecha fija.
 * 2. Compara dos fotos y lista cada diferencia por venta y por cuota.
 *
 * No escribe en la base: solo hace SELECT (sin `FOR UPDATE`). Guarda la foto fuera del repositorio.
 *
 * Uso:
 *   pnpm db:comparativo -- --salida <ruta.json> [--fecha AAAA-MM-DD]
 *   pnpm db:comparativo -- --comparar <antes.json> <despues.json>
 *
 * Usa siempre la misma --fecha en el "antes" y el "después": los recargos dependen del día.
 */

import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { leerEnv } from '@ruiz/config/env'
import { crearDb, esquema } from '@ruiz/db'
import { type FechaISO, hoyMx } from '@ruiz/dominio'
import { asc } from 'drizzle-orm'
import { cargarEstadoCuentaEnDb } from '../src'

type Valor = string | number | boolean | null
type Registro = Record<string, Valor>

export interface FotoVenta {
  ventaId: number
  estado: string
  resumen: Registro
  saldos: Registro[]
}

export interface FotoEstadosCuenta {
  generadoAt: string
  fechaCalculo: string
  ventas: FotoVenta[]
  errores: { ventaId: number; error: string }[]
}

export interface Diferencia {
  ventaId: number
  donde: string
  campo: string
  antes: Valor | undefined
  despues: Valor | undefined
}

/** Se queda solo con valores primitivos para que la comparación sea estable. */
function aplanar(obj: object): Registro {
  const salida: Registro = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') salida[k] = v
    else if (typeof v === 'bigint') salida[k] = v.toString()
    else if (v instanceof Date) salida[k] = v.toISOString()
  }
  return salida
}

function compararRegistros(ventaId: number, donde: string, a: Registro | undefined, b: Registro | undefined): Diferencia[] {
  const campos = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])
  const difs: Diferencia[] = []
  for (const campo of [...campos].sort()) {
    const antes = a?.[campo]
    const despues = b?.[campo]
    if (antes !== despues) difs.push({ ventaId, donde, campo, antes, despues })
  }
  return difs
}

/** Compara dos fotos. Una venta o cuota que aparece o desaparece también es una diferencia. */
export function compararFotos(antes: FotoEstadosCuenta, despues: FotoEstadosCuenta): Diferencia[] {
  const porId = (f: FotoEstadosCuenta) => new Map(f.ventas.map((v) => [v.ventaId, v]))
  const a = porId(antes)
  const b = porId(despues)
  const ids = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x - y)
  const difs: Diferencia[] = []
  for (const id of ids) {
    const va = a.get(id)
    const vb = b.get(id)
    if (!va || !vb) {
      difs.push({ ventaId: id, donde: 'venta', campo: 'existe', antes: Boolean(va), despues: Boolean(vb) })
      continue
    }
    if (va.estado !== vb.estado) difs.push({ ventaId: id, donde: 'venta', campo: 'estado', antes: va.estado, despues: vb.estado })
    difs.push(...compararRegistros(id, 'resumen', va.resumen, vb.resumen))
    const cuotas = (v: FotoVenta) => new Map(v.saldos.map((s) => [String(s.cuotaId), s]))
    const ca = cuotas(va)
    const cb = cuotas(vb)
    for (const cuotaId of [...new Set([...ca.keys(), ...cb.keys()])].sort()) {
      difs.push(...compararRegistros(id, `cuota ${cuotaId}`, ca.get(cuotaId), cb.get(cuotaId)))
    }
  }
  return difs
}

/** `pnpm --filter` cambia el cwd al paquete; las rutas relativas se resuelven contra donde se lanzó el comando. */
function resolverRuta(ruta: string): string {
  return path.resolve(process.env.INIT_CWD ?? process.cwd(), ruta)
}

function valorDeArg(argv: readonly string[], nombre: string): string | undefined {
  const i = argv.indexOf(nombre)
  return i >= 0 ? argv[i + 1] : undefined
}

async function generarFoto(salida: string, fechaArg: string | undefined): Promise<void> {
  const env = leerEnv()
  const fecha = fechaArg ?? hoyMx(new Date())
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('--fecha debe tener formato AAAA-MM-DD.')
  // Mediodía en Ciudad de México (UTC−6): el día de calendario es el mismo en ambas zonas.
  const ahora = new Date(`${fecha}T18:00:00.000Z`)
  const { db, cerrar } = crearDb(env.DATABASE_URL, { max: 2, prepare: env.DB_PREPARE !== 'false' })
  try {
    const ventas = await db.select({ id: esquema.ventas.id }).from(esquema.ventas).orderBy(asc(esquema.ventas.id))
    const foto: FotoEstadosCuenta = { generadoAt: new Date().toISOString(), fechaCalculo: fecha, ventas: [], errores: [] }
    for (const { id } of ventas) {
      try {
        const cuenta = await cargarEstadoCuentaEnDb(db, id, ahora, { fechaCalculo: fecha as FechaISO })
        foto.ventas.push({
          ventaId: id,
          estado: cuenta.venta.estado,
          resumen: aplanar(cuenta.resumen),
          saldos: cuenta.saldos.map((s) => aplanar(s)),
        })
      } catch (e) {
        foto.errores.push({ ventaId: id, error: e instanceof Error ? e.message : String(e) })
      }
    }
    writeFileSync(salida, JSON.stringify(foto, null, 2), 'utf8')
    console.info(`Foto guardada en ${salida}: ${foto.ventas.length} ventas, ${foto.errores.length} errores, fecha ${fecha}.`)
  } finally {
    await cerrar()
  }
}

function compararArchivos(rutaA: string, rutaB: string): number {
  const a = JSON.parse(readFileSync(rutaA, 'utf8')) as FotoEstadosCuenta
  const b = JSON.parse(readFileSync(rutaB, 'utf8')) as FotoEstadosCuenta
  if (a.fechaCalculo !== b.fechaCalculo) {
    console.warn(`AVISO: las fotos usan fechas distintas (${a.fechaCalculo} vs ${b.fechaCalculo}); los recargos no son comparables.`)
  }
  const difs = compararFotos(a, b)
  const ventasAfectadas = new Set(difs.map((d) => d.ventaId))
  for (const d of difs) console.info(`venta ${d.ventaId} · ${d.donde} · ${d.campo}: ${String(d.antes)} → ${String(d.despues)}`)
  console.info(`${difs.length} diferencias en ${ventasAfectadas.size} ventas.`)
  return difs.length
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const comparar = argv.indexOf('--comparar')
  if (comparar >= 0) {
    const rutaA = argv[comparar + 1]
    const rutaB = argv[comparar + 2]
    if (!rutaA || !rutaB) throw new Error('Uso: --comparar <antes.json> <despues.json>')
    process.exitCode = compararArchivos(resolverRuta(rutaA), resolverRuta(rutaB)) > 0 ? 1 : 0
    return
  }
  const salida = valorDeArg(argv, '--salida')
  if (!salida) throw new Error('Uso: --salida <ruta.json> [--fecha AAAA-MM-DD]  ó  --comparar <antes.json> <despues.json>')
  await generarFoto(resolverRuta(salida), valorDeArg(argv, '--fecha'))
}

if (Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1]!)).href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 2
  })
}
