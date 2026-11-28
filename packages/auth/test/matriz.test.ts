import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type Actor, type Alcance, CAPACIDADES, type Capacidad, ErrorDePermiso, ROLES_STAFF, type RolStaff, alcanceDe, alcanceDeRol, autorizar, puede } from '../src'

const SIMBOLO: Record<string, Alcance> = { T: 'todos', P: 'propios', '—': 'ninguno' }

/** Lee la tabla de docs/matriz-permisos.md: el documento es el contrato. */
function leerTabla(): { roles: string[]; filas: Map<string, Alcance[]> } {
  const md = readFileSync(new URL('../../../docs/matriz-permisos.md', import.meta.url), 'utf8')
  const lineas = md.split('\n').filter((l) => l.startsWith('|'))
  const celdas = (l: string) => l.split('|').slice(1, -1).map((c) => c.trim())
  const roles = celdas(lineas[0]!).slice(1)
  const filas = new Map<string, Alcance[]>()
  for (const l of lineas.slice(2)) {
    const [cap, ...resto] = celdas(l)
    filas.set(
      cap!.replaceAll('`', ''),
      resto.map((c) => {
        const alcance = SIMBOLO[c.replace('⚠', '').trim()]
        if (!alcance) throw new Error(`Celda desconocida en la matriz: "${c}"`)
        return alcance
      }),
    )
  }
  return { roles, filas }
}

const staff = (rol: RolStaff, usuarioId = 'u1'): Actor => ({ tipo: 'staff', usuarioId, rol, activo: true })

describe('matriz de capacidades', () => {
  const tabla = leerTabla()

  it('el documento y el código tienen los mismos roles y capacidades', () => {
    expect(tabla.roles).toEqual([...ROLES_STAFF])
    expect([...tabla.filas.keys()].sort()).toEqual([...CAPACIDADES].sort())
  })

  it('cada rol × capacidad coincide con el documento', () => {
    const diferencias: string[] = []
    for (const cap of CAPACIDADES) {
      ROLES_STAFF.forEach((rol, i) => {
        const esperado = tabla.filas.get(cap)?.[i]
        const real = alcanceDeRol(rol, cap)
        if (esperado !== real) diferencias.push(`${cap} × ${rol}: documento=${esperado} código=${real}`)
      })
    }
    expect(diferencias).toEqual([])
  })

  it('admin puede todo; los roles externos nunca tienen alcance "todos" sobre personas o dinero', () => {
    for (const cap of CAPACIDADES) expect(alcanceDeRol('admin', cap)).toBe('todos')
    const delicadas: Capacidad[] = ['ver_clientes', 'editar_clientes', 'ver_datos_sensibles', 'apartar_lote', 'ver_pagos', 'registrar_pago']
    for (const cap of delicadas) expect(alcanceDeRol('vendedor_externo', cap)).not.toBe('todos')
  })
})

describe('autorizar', () => {
  it('"todos" pasa sin recurso; "ninguno" siempre falla', () => {
    expect(() => autorizar(staff('finanzas'), 'registrar_pago')).not.toThrow()
    expect(() => autorizar(staff('vendedor'), 'registrar_pago')).toThrow(ErrorDePermiso)
  })

  it('"propios": solo el dueño, y sin recurso se niega', () => {
    const externo = staff('vendedor_externo', 'ext-1')
    expect(() => autorizar(externo, 'ver_clientes', { propietarioUsuarioId: 'ext-1' })).not.toThrow()
    expect(() => autorizar(externo, 'ver_clientes', { propietarioUsuarioId: 'ext-2' })).toThrow(ErrorDePermiso)
    expect(() => autorizar(externo, 'ver_clientes', { propietarioUsuarioId: null })).toThrow(ErrorDePermiso)
    expect(() => autorizar(externo, 'ver_clientes')).toThrow(ErrorDePermiso)
  })

  it('clientes y procesos del sistema no tienen capacidades del staff', () => {
    const cliente: Actor = { tipo: 'cliente', usuarioId: 'c1', clienteId: 7 }
    const cron: Actor = { tipo: 'sistema', proceso: 'cron' }
    for (const cap of CAPACIDADES) {
      expect(puede(cliente, cap)).toBe(false)
      expect(puede(cron, cap)).toBe(false)
    }
  })

  it('falla cerrado con datos corruptos (rol desconocido, staff inactivo)', () => {
    const raro = { tipo: 'staff', usuarioId: 'x', rol: 'superadmin', activo: true } as unknown as Actor
    const inactivo = { tipo: 'staff', usuarioId: 'x', rol: 'admin', activo: false } as unknown as Actor
    expect(alcanceDe(raro, 'ver_lotes')).toBe('ninguno')
    expect(alcanceDe(inactivo, 'ver_lotes')).toBe('ninguno')
  })
})
