'use client'

import { Entrada, Insignia, Tarjeta, cn } from '@ruiz/ui'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { DiagramaAnimadoGuia } from '@/componentes/diagramas-animados'
import { GUIAS_ADMIN, type GuiaProceso } from '@/lib/guias-admin'

const CATEGORIAS: ('Todas' | GuiaProceso['categoria'])[] = [
  'Todas',
  'Desarrollos y planos',
  'Ventas y clientes',
  'Caja y cobranza',
  'Portal y marca',
  'Equipo y seguridad',
]

function TarjetaGuiaAnimada({ guia }: { guia: GuiaProceso }) {
  const [pasoActivo, setPasoActivo] = useState(0)

  return (
    <Tarjeta className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borde pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Insignia tono="marca">{guia.categoria}</Insignia>
            <span className="text-xs text-tenue">
              {guia.pasos.length} pasos · {guia.duracion}
            </span>
          </div>
          <h2 className="text-lg font-semibold text-texto">{guia.titulo}</h2>
          <p className="text-sm text-tenue">{guia.resumen}</p>
        </div>
        <Link
          href={guia.rutaDestino}
          className="inline-flex shrink-0 items-center rounded-control bg-oscuro px-4 py-2 text-xs font-semibold text-sobre-marca transition-colors hover:bg-marca"
        >
          {guia.etiquetaRuta} →
        </Link>
      </div>

      <div className="grid items-center gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <DiagramaAnimadoGuia guiaId={guia.id} pasoActivo={pasoActivo} onCambiarPaso={setPasoActivo} />
        <ol className="grid gap-3 sm:grid-cols-2">
          {guia.pasos.map((paso, idx) => {
            const activo = idx === pasoActivo
            return (
              <li key={paso.titulo}>
                <button
                  type="button"
                  onClick={() => setPasoActivo(idx)}
                  aria-pressed={activo}
                  className={cn(
                    'tarjeta-viva grid h-full w-full cursor-pointer content-start gap-1.5 rounded-xl border p-3.5 text-left transition-all',
                    activo
                      ? 'border-acento bg-marca/10 shadow-sm ring-1 ring-acento/40'
                      : 'border-borde bg-fondo/60 hover:border-oscuro/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                          activo ? 'bg-acento text-oscuro' : 'bg-oscuro text-acento',
                        )}
                      >
                        {idx + 1}
                      </span>
                      <h3 className="text-sm font-semibold text-texto">{paso.titulo}</h3>
                    </div>
                    {activo ? <span className="text-[10px] font-bold text-marca-fuerte">En pantalla</span> : null}
                  </div>
                  <p className="text-xs leading-relaxed text-tenue">{paso.descripcion}</p>
                  {paso.consejo ? (
                    <p className="rounded-xs border border-acento/35 bg-superficie px-2.5 py-1 text-[11px] text-marca-fuerte">
                      <strong>Tip:</strong> {paso.consejo}
                    </p>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      {guia.atajos && guia.atajos.length > 0 ? (
        <div className="rounded-control border border-borde bg-fondo/40 px-3.5 py-2.5 text-xs text-tenue">
          <strong className="text-texto">Atajos de productividad:</strong> {guia.atajos.join(' · ')}
        </div>
      ) : null}
    </Tarjeta>
  )
}

export function CentroGuiasInteractivo() {
  const [categoria, setCategoria] = useState<'Todas' | GuiaProceso['categoria']>('Todas')
  const [busqueda, setBusqueda] = useState('')

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return GUIAS_ADMIN.filter((g) => {
      if (categoria !== 'Todas' && g.categoria !== categoria) return false
      if (!q) return true
      const texto = `${g.titulo} ${g.resumen} ${g.categoria} ${g.pasos.map((p) => `${p.titulo} ${p.descripcion}`).join(' ')}`.toLowerCase()
      return texto.includes(q)
    })
  }, [categoria, busqueda])

  return (
    <div className="grid gap-6">
      {/* Filtros y buscador */}
      <Tarjeta className="grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar tutoriales por proceso">
            {CATEGORIAS.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={categoria === cat}
                onClick={() => setCategoria(cat)}
                className={cn(
                  'cursor-pointer rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors',
                  categoria === cat
                    ? 'border-oscuro bg-oscuro text-sobre-marca'
                    : 'border-borde bg-fondo text-texto hover:border-oscuro',
                )}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="w-full sm:w-72">
            <Entrada
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar proceso (ej. plano, PDF, pago…)"
              aria-label="Buscar tutorial por palabra clave"
            />
          </div>
        </div>
      </Tarjeta>

      {filtradas.length === 0 ? (
        <Tarjeta className="py-10 text-center text-sm text-tenue">
          No se encontraron tutoriales para «{busqueda}». Prueba con otra palabra clave como <strong>plano</strong>, <strong>lote</strong>,{' '}
          <strong>venta</strong> o <strong>pago</strong>.
        </Tarjeta>
      ) : (
        <div className="grid gap-5">
          {filtradas.map((guia) => (
            <TarjetaGuiaAnimada key={guia.id} guia={guia} />
          ))}
        </div>
      )}
    </div>
  )
}
