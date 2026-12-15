'use client'

/**
 * @module admin/componentes/gestor-imagenes-sitio
 * Gestor visual en 1 clic de las 31 fotografías de la página pública:
 * - Filtros por página (Inicio, Proyectos, Alianzas, Conoce RI, Cert RI, Contacto).
 * - Subir y aplicar una foto desde la computadora en 1 solo paso.
 * - Opción secundaria para reutilizar una foto ya subida y botón "Restaurar foto original".
 */

import { Alerta, Boton, Campo, Entrada, Insignia, Seleccion, cn } from '@ruiz/ui'
import { useRouter } from 'next/navigation'
import { type ChangeEvent, useMemo, useState } from 'react'
import {
  alternarBloquePortalAccion,
  guardarBloquePortalAccion,
  subirYAsignarFotoSitioAccion,
} from '@/acciones/configuracion'
import { FormularioAccion } from '@/componentes/formulario-accion'
import type { SlotImagenAdmin } from '@/lib/slots-sitio'

export interface BloqueFotoAdmin {
  id: number
  clave: string
  activo: boolean
  medioId: number | null
  tituloDatos: string | null
}

export interface MedioFotoAdmin {
  id: number
  titulo: string | null
  nombreOriginal: string
  entidad: string
  altText: string
  url: string
}

export function GestorImagenesSitio({
  slots,
  bloques,
  medios,
}: {
  slots: readonly SlotImagenAdmin[]
  bloques: BloqueFotoAdmin[]
  medios: MedioFotoAdmin[]
}) {
  const router = useRouter()
  const paginas = useMemo(() => ['Todas', ...Array.from(new Set(slots.map((s) => s.pagina)))], [slots])
  const [paginaActiva, setPaginaActiva] = useState('Todas')
  const [busqueda, setBusqueda] = useState('')
  const [subiendoClave, setSubiendoClave] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return slots
      .map((slot, idx) => ({ slot, idx }))
      .filter(({ slot }) => {
        if (paginaActiva !== 'Todas' && slot.pagina !== paginaActiva) return false
        if (!q) return true
        return `${slot.pagina} ${slot.titulo} ${slot.altDefault}`.toLowerCase().includes(q)
      })
  }, [slots, paginaActiva, busqueda])

  async function subirDirecto(slot: SlotImagenAdmin, idx: number, existenteId: number | undefined, e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    setAviso(null)
    setSubiendoClave(slot.clave)
    try {
      const fd = new FormData()
      fd.set('archivo', archivo)
      fd.set('clave', slot.clave)
      fd.set('pagina', slot.pagina)
      fd.set('tituloSlot', slot.titulo)
      fd.set('altText', slot.altDefault)
      fd.set('orden', String(idx))
      if (existenteId) fd.set('bloqueId', String(existenteId))

      const res = await subirYAsignarFotoSitioAccion(fd)
      if (!res.ok) {
        setAviso({ tipo: 'error', texto: res.mensaje ?? 'No se pudo subir la foto.' })
        return
      }
      setAviso({ tipo: 'ok', texto: res.mensaje ?? `Foto actualizada en "${slot.titulo}".` })
      router.refresh()
    } finally {
      setSubiendoClave(null)
    }
  }

  return (
    <div className="grid gap-5">
      {aviso ? <Alerta tono={aviso.tipo === 'ok' ? 'exito' : 'error'}>{aviso.texto}</Alerta> : null}

      {/* Filtros por página + buscador */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-tarjeta border border-borde bg-superficie p-3.5">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar fotografías por página del sitio">
          {paginas.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={paginaActiva === p}
              onClick={() => setPaginaActiva(p)}
              className={cn(
                'cursor-pointer rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors',
                paginaActiva === p
                  ? 'border-oscuro bg-oscuro text-sobre-marca'
                  : 'border-borde bg-fondo text-texto hover:border-oscuro',
              )}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="w-full sm:w-64">
          <Entrada
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar foto (ej. portada, galería…)"
            aria-label="Buscar espacio fotográfico"
          />
        </div>
      </div>

      {/* Cuadrícula de espacios fotográficos */}
      <div className="grid gap-4 md:grid-cols-2">
        {visibles.map(({ slot, idx }) => {
          const existente = bloques.find((b) => b.clave === slot.clave)
          const personalizada = Boolean(existente && existente.activo && existente.medioId)
          const medioActivo = personalizada ? medios.find((m) => m.id === existente?.medioId) : null
          const cargando = subiendoClave === slot.clave
          const inputId = `foto_directa_${slot.clave}`

          return (
            <div key={slot.clave} className="grid gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Insignia tono="marca">{slot.pagina}</Insignia>
                    <Insignia tono={personalizada ? 'exito' : 'neutro'}>
                      {personalizada ? 'Foto personalizada' : 'Foto original del diseño'}
                    </Insignia>
                  </div>
                  <h3 className="text-sm font-semibold text-texto">{slot.titulo}</h3>
                  <p className="text-xs text-tenue">{slot.altDefault}</p>
                </div>
                {medioActivo ? (
                  <img
                    src={medioActivo.url}
                    alt={medioActivo.altText}
                    className="h-16 w-24 shrink-0 rounded-control border border-borde object-cover"
                  />
                ) : null}
              </div>

              {/* Acción principal en 1 clic: subir directo desde computadora */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  id={inputId}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void subirDirecto(slot, idx, existente?.id, e)}
                  className="sr-only"
                  aria-label={`Subir foto nueva para ${slot.titulo}`}
                />
                <label
                  htmlFor={inputId}
                  className={cn(
                    'inline-flex cursor-pointer items-center justify-center rounded-control bg-oscuro px-3.5 py-2 text-xs font-semibold text-sobre-marca transition-colors hover:bg-marca',
                    cargando ? 'pointer-events-none opacity-60' : '',
                  )}
                >
                  {cargando ? 'Subiendo y aplicando…' : 'Cambiar foto desde mi computadora'}
                </label>

                {personalizada && existente ? (
                  <FormularioAccion accion={alternarBloquePortalAccion} textoBoton="Restaurar original" variante="secundario">
                    <input type="hidden" name="id" value={existente.id} />
                    <input type="hidden" name="activo" value="no" />
                  </FormularioAccion>
                ) : null}
              </div>

              {/* Opción secundaria: elegir una foto ya subida antes o ajustar descripción */}
              <details className="rounded-control border border-borde bg-fondo/50 px-3 py-2 text-xs">
                <summary className="cursor-pointer font-medium text-tenue hover:text-texto">
                  Elegir una foto ya subida o editar descripción
                </summary>
                <div className="mt-3">
                  <FormularioAccion accion={guardarBloquePortalAccion} textoBoton="Guardar selección" className="grid gap-2.5">
                    {existente ? <input type="hidden" name="id" value={existente.id} /> : null}
                    <input type="hidden" name="tipo" value="hero_slide" />
                    <input type="hidden" name="clave" value={slot.clave} />
                    <input type="hidden" name="orden" value={idx} />
                    <input type="hidden" name="activo" value="si" />
                    <input type="hidden" name="subtitulo" value={`Foto de ${slot.pagina} · ${slot.titulo}`} />

                    <Campo etiqueta="Foto ya subida anteriormente" htmlFor={`slot_med_${slot.clave}`}>
                      <Seleccion
                        id={`slot_med_${slot.clave}`}
                        name="medioId"
                        required
                        defaultValue={existente?.medioId ? String(existente.medioId) : ''}
                      >
                        <option value="">Selecciona una imagen guardada…</option>
                        {medios.map((m) => (
                          <option key={m.id} value={String(m.id)}>
                            {m.titulo ?? m.nombreOriginal} (#{m.id})
                          </option>
                        ))}
                      </Seleccion>
                    </Campo>

                    <Campo etiqueta="Descripción breve de la foto (accesibilidad)" htmlFor={`slot_alt_${slot.clave}`}>
                      <Entrada
                        id={`slot_alt_${slot.clave}`}
                        name="titulo"
                        required
                        minLength={3}
                        maxLength={180}
                        defaultValue={existente?.tituloDatos?.trim() ? existente.tituloDatos : slot.altDefault}
                      />
                    </Campo>
                  </FormularioAccion>
                </div>
              </details>
            </div>
          )
        })}
      </div>

      {visibles.length === 0 ? (
        <div className="rounded-tarjeta border border-borde bg-superficie p-8 text-center text-sm text-tenue">
          No hay fotos que coincidan con «{busqueda}».{' '}
          <Boton type="button" tamano="chico" variante="secundario" onClick={() => { setBusqueda(''); setPaginaActiva('Todas') }}>
            Ver todas
          </Boton>
        </div>
      ) : null}
    </div>
  )
}
