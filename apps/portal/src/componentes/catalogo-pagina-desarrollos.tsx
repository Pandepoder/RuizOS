'use client'
import type { DesarrolloPublico } from '@ruiz/operaciones'
import { GaleriaInmueble, IconoFlecha, IconoUbicacion, InsigniaLogoDesarrollo, cn, logoDeDesarrollo } from '@ruiz/ui'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { editorialDeDesarrollo } from '@/lib/editorial-desarrollos'

type Orden = 'recomendado' | 'disponibles' | 'precio' | 'apartado'

function formatoMxn(centavos: number): string {
  return (centavos / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function CatalogoPaginaDesarrollos({ desarrollos }: { desarrollos: DesarrolloPublico[] }) {
  const ubicaciones = useMemo(
    () => [...new Set(desarrollos.map((d) => d.ubicacion).filter((u): u is string => Boolean(u)))],
    [desarrollos],
  )
  const tipos = useMemo(
    () => [...new Set(desarrollos.map((d) => d.tipo ?? 'Desarrollo residencial'))],
    [desarrollos],
  )

  const [ubicacion, setUbicacion] = useState('')
  const [tipo, setTipo] = useState('')
  const [soloDisponibles, setSoloDisponibles] = useState(false)
  const [orden, setOrden] = useState<Orden>('recomendado')

  const filtrados = useMemo(() => {
    const uq = normalizar(ubicacion)
    const tq = normalizar(tipo)

    const lista = desarrollos.filter((d) => {
      if (soloDisponibles && d.lotesDisponibles <= 0) return false
      if (uq && !normalizar(d.ubicacion ?? '').includes(uq)) return false
      if (tq && !normalizar(d.tipo ?? 'Desarrollo residencial').includes(tq)) return false
      return true
    })

    if (orden === 'disponibles') {
      lista.sort((a, b) => b.lotesDisponibles - a.lotesDisponibles)
    } else if (orden === 'apartado') {
      lista.sort((a, b) => a.montoApartadoCentavos - b.montoApartadoCentavos)
    } else if (orden === 'precio') {
      lista.sort((a, b) => (a.precioDesdeCentavos ?? Number.MAX_SAFE_INTEGER) - (b.precioDesdeCentavos ?? Number.MAX_SAFE_INTEGER))
    }

    return lista
  }, [desarrollos, ubicacion, tipo, soloDisponibles, orden])

  const hayFiltros = ubicacion !== '' || tipo !== '' || soloDisponibles || orden !== 'recomendado'

  return (
    <div className="grid gap-10">
      {/* Barra de filtros armonizada al sistema visual webRi */}
      <div className="rounded-2xl border border-borde bg-superficie p-5 sombra-tarjeta">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end">
          <div className="grid gap-1.5">
            <label htmlFor="cat_ubicacion" className="text-xs font-bold tracking-wider text-tenue uppercase">
              ¿Dónde quieres invertir?
            </label>
            <select
              id="cat_ubicacion"
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              className="h-11 rounded-xl border border-borde-control bg-superficie px-3 text-sm font-medium text-texto focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
            >
              <option value="">Todas las ubicaciones</option>
              {ubicaciones.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="cat_tipo" className="text-xs font-bold tracking-wider text-tenue uppercase">
              Tipo de propiedad
            </label>
            <select
              id="cat_tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              className="h-11 rounded-xl border border-borde-control bg-superficie px-3 text-sm font-medium text-texto focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
            >
              <option value="">Todos los tipos</option>
              {tipos.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="cat_orden" className="text-xs font-bold tracking-wider text-tenue uppercase">
              Ordenar por
            </label>
            <select
              id="cat_orden"
              value={orden}
              onChange={(e) => setOrden(e.target.value as Orden)}
              className="h-11 rounded-xl border border-borde-control bg-superficie px-3 text-sm font-medium text-texto focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
            >
              <option value="recomendado">Orden recomendado</option>
              <option value="disponibles">Mayor disponibilidad</option>
              <option value="precio">Menor precio desde</option>
              <option value="apartado">Menor apartado</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setSoloDisponibles((v) => !v)}
              aria-pressed={soloDisponibles}
              className={cn(
                'boton-animado h-11 cursor-pointer rounded-xl border px-4 text-xs font-semibold tracking-wider uppercase',
                soloDisponibles
                  ? 'border-oscuro bg-oscuro text-acento'
                  : 'border-borde-control bg-superficie text-texto hover:border-oscuro',
              )}
            >
              {soloDisponibles ? '✓ Solo disponibles' : 'Solo disponibles'}
            </button>
            {hayFiltros ? (
              <button
                type="button"
                onClick={() => {
                  setUbicacion('')
                  setTipo('')
                  setSoloDisponibles(false)
                  setOrden('recomendado')
                }}
                className="btn-ri-dorado h-11 cursor-pointer px-5 text-xs tracking-wider uppercase"
              >
                Ver todos
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Fichas horizontales detalladas */}
      {filtrados.length === 0 ? (
        <div className="rounded-2xl border border-borde bg-superficie p-12 text-center text-sm text-tenue">
          Ningún desarrollo coincide con los filtros actuales.
        </div>
      ) : (
        <div className="grid gap-8">
          {filtrados.map((d, idx) => {
            const ed = editorialDeDesarrollo(d)
            const logoDesarrollo = logoDeDesarrollo(d)
            return (
              <article
                key={d.id}
                className="tarjeta-interactiva grid overflow-hidden rounded-2xl border border-borde bg-superficie sombra-tarjeta lg:grid-cols-[1.05fr_0.95fr]"
              >
                <div className="border-b border-borde bg-oscuro lg:border-r lg:border-b-0">
                  <GaleriaInmueble
                    imagenes={ed.galeria}
                    animacion="crossfade"
                    aspecto="aspect-[16/10] h-full rounded-none border-0"
                    autoPlayMs={5200 + (idx % 3) * 600}
                    desfaseMs={idx * 900}
                  />
                </div>

                <div className="flex flex-col justify-between gap-5 p-6 sm:p-8">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-oscuro px-3 py-1 text-xs font-bold tracking-wider text-acento uppercase">
                        {d.lotesDisponibles > 0 ? 'Disponible' : 'Agotado'}
                      </span>
                      <span className="text-[11px] font-semibold tracking-widest text-tenue uppercase">
                        {ed.eyebrow}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-2xl font-bold tracking-tight text-texto uppercase">
                          <Link href={`/desarrollos/${d.id}`} className="transition-colors hover:text-marca-fuerte">
                            {d.nombre}
                          </Link>
                        </h2>
                        {d.ubicacion ? (
                          <p className="mt-1 flex items-center gap-1.5 text-sm font-light text-tenue">
                            <IconoUbicacion className="size-4 text-botanico" />
                            <span>{d.ubicacion}</span>
                          </p>
                        ) : null}
                      </div>
                      {logoDesarrollo ? (
                        <InsigniaLogoDesarrollo logo={logoDesarrollo} tamano="sm" className="shrink-0" />
                      ) : null}
                    </div>

                    <p className="text-xs font-bold tracking-wider text-botanico uppercase">
                      {d.tipo ?? 'Desarrollo residencial'}
                    </p>

                    {d.descripcion ? <p className="text-sm leading-relaxed text-texto/85">{d.descripcion}</p> : null}
                  </div>

                  <div className="space-y-4">
                    <dl className="grid grid-cols-3 gap-3 border-y border-borde py-4 text-sm">
                      <div>
                        <dt className="text-[11px] font-medium text-tenue uppercase">Disponibles</dt>
                        <dd className="cifra mt-0.5 text-lg font-bold text-texto">{d.lotesDisponibles}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-tenue uppercase">Desde</dt>
                        <dd className="cifra mt-0.5 text-lg font-bold text-texto">
                          {d.precioDesdeCentavos === null ? '—' : formatoMxn(d.precioDesdeCentavos)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium text-tenue uppercase">Apartas con</dt>
                        <dd className="cifra mt-0.5 text-lg font-bold text-botanico">{formatoMxn(d.montoApartadoCentavos)}</dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Link href={`/desarrollos/${d.id}`} className="btn-ri-dorado px-6 py-2.5 text-xs tracking-wider uppercase">
                        <span>Ver mapa y lotes</span>
                        <IconoFlecha className="size-3.5" />
                      </Link>
                      <div className="flex items-center gap-4 text-xs">
                        {d.mapsUrl ? (
                          <a
                            href={d.mapsUrl}
                            rel="noopener noreferrer"
                            target="_blank"
                            className="font-medium text-tenue transition-colors hover:text-marca-fuerte"
                          >
                            Cómo llegar ↗
                          </a>
                        ) : null}
                        <Link
                          href={`/desarrollos/${d.id}#ficha`}
                          className="font-bold text-[#5c5c5c] underline underline-offset-4 transition-colors hover:text-marca-fuerte"
                        >
                          Ver más
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
