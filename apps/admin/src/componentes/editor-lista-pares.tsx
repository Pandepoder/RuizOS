'use client'

/**
 * @module admin/componentes/editor-lista-pares
 * Editor visual de filas con campos separados (2 o 3 columnas) para reemplazar textareas
 * con separadores `|` que resultan confusos para personal no técnico.
 * Serializa automáticamente al formato esperado por las Server Actions en un `<input type="hidden">`.
 */

import { Boton, Entrada } from '@ruiz/ui'
import { useState } from 'react'

export interface FilaPar {
  a: string
  b: string
  c?: string
}

export function EditorListaPares({
  name,
  titulo,
  ayuda,
  etiquetaA,
  placeholderA,
  etiquetaB,
  placeholderB,
  etiquetaC,
  placeholderC,
  inicial,
  textoAgregar = '+ Agregar elemento',
  maxFilas = 12,
}: {
  name: string
  titulo: string
  ayuda?: string
  etiquetaA: string
  placeholderA: string
  etiquetaB: string
  placeholderB: string
  etiquetaC?: string
  placeholderC?: string
  inicial: FilaPar[]
  textoAgregar?: string
  maxFilas?: number
}) {
  const [filas, setFilas] = useState<FilaPar[]>(inicial.length > 0 ? inicial : [{ a: '', b: '', ...(etiquetaC ? { c: '' } : {}) }])

  const serializado = filas
    .map((f) => {
      const a = f.a.replace(/\|/g, ' ').trim()
      const b = f.b.replace(/\|/g, ' ').trim()
      const c = (f.c ?? '').replace(/\|/g, ' ').trim()
      if (!a || !b) return ''
      return etiquetaC && c ? `${a} | ${b} | ${c}` : `${a} | ${b}`
    })
    .filter(Boolean)
    .join('\n')

  function actualizar(idx: number, campo: 'a' | 'b' | 'c', valor: string) {
    setFilas((prev) => prev.map((f, i) => (i === idx ? { ...f, [campo]: valor } : f)))
  }

  function agregar() {
    if (filas.length >= maxFilas) return
    setFilas((prev) => [...prev, { a: '', b: '', ...(etiquetaC ? { c: '' } : {}) }])
  }

  function quitar(idx: number) {
    setFilas((prev) => {
      const siguiente = prev.filter((_, i) => i !== idx)
      return siguiente.length > 0 ? siguiente : [{ a: '', b: '', ...(etiquetaC ? { c: '' } : {}) }]
    })
  }

  return (
    <div className="grid gap-3 rounded-control border border-borde bg-fondo/50 p-3.5">
      <input type="hidden" name={name} value={serializado} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-texto">{titulo}</p>
          {ayuda ? <p className="text-xs text-tenue">{ayuda}</p> : null}
        </div>
        <Boton type="button" tamano="chico" variante="secundario" disabled={filas.length >= maxFilas} onClick={agregar}>
          {textoAgregar}
        </Boton>
      </div>

      <div className="grid gap-2.5">
        {filas.map((fila, idx) => (
          <div
            key={idx}
            className={`grid items-end gap-2 rounded-control border border-borde bg-superficie p-3 ${
              etiquetaC ? 'sm:grid-cols-[1fr_1.4fr_1fr_auto]' : 'sm:grid-cols-[1fr_1.6fr_auto]'
            }`}
          >
            <label className="grid gap-1 text-xs font-medium text-tenue">
              <span>{etiquetaA}</span>
              <Entrada
                value={fila.a}
                placeholder={placeholderA}
                onChange={(e) => actualizar(idx, 'a', e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium text-tenue">
              <span>{etiquetaB}</span>
              <Entrada
                value={fila.b}
                placeholder={placeholderB}
                onChange={(e) => actualizar(idx, 'b', e.target.value)}
              />
            </label>
            {etiquetaC ? (
              <label className="grid gap-1 text-xs font-medium text-tenue">
                <span>{etiquetaC}</span>
                <Entrada
                  value={fila.c ?? ''}
                  placeholder={placeholderC ?? ''}
                  onChange={(e) => actualizar(idx, 'c', e.target.value)}
                />
              </label>
            ) : null}
            <button
              type="button"
              onClick={() => quitar(idx)}
              aria-label={`Quitar fila ${idx + 1} de ${titulo}`}
              className="h-10 cursor-pointer rounded-control border border-borde bg-fondo px-3 text-xs font-medium text-peligro hover:border-peligro hover:bg-peligro-fondo"
            >
              Quitar
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
