'use client'
import { cn } from '@ruiz/ui'
import { useState } from 'react'
import type { CategoriaNoticia, NoticiaRuiz } from '@/lib/editorial-desarrollos'

const CATEGORIAS: readonly ('Todas' | CategoriaNoticia)[] = [
  'Todas',
  'Avance de obra',
  'Urbanismo',
  'Certeza jurídica',
  'Plusvalía',
]

export function TableroNoticias({ noticias }: { noticias: NoticiaRuiz[] }) {
  const [categoria, setCategoria] = useState<'Todas' | CategoriaNoticia>('Todas')
  const [abiertaId, setAbiertaId] = useState<string>(noticias[0]?.id ?? '')

  const filtradas = categoria === 'Todas' ? noticias : noticias.filter((n) => n.categoria === categoria)
  const destacada = filtradas.find((n) => n.id === abiertaId) ?? filtradas[0]
  const resto = filtradas.filter((n) => n.id !== destacada?.id)

  return (
    <div className="grid gap-10">
      {/* Pestañas de categoría subrayadas estilo TyA */}
      <div className="flex flex-wrap items-center gap-6 border-b border-borde" role="group" aria-label="Filtrar noticias por tema">
        {CATEGORIAS.map((cat) => {
          const activa = categoria === cat
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={activa}
              onClick={() => setCategoria(cat)}
              className={cn(
                'cursor-pointer border-b-2 pb-3 text-sm font-bold tracking-wide transition-colors',
                activa ? 'border-acento text-texto' : 'border-transparent text-tenue hover:text-texto',
              )}
            >
              {cat}
            </button>
          )
        })}
      </div>

      {/* Nota destacada / lectura completa */}
      {destacada ? (
        <article className="grid overflow-hidden border border-borde bg-superficie sombra-tarjeta lg:grid-cols-[1.05fr_0.95fr]">
          <div className="aspect-[16/10] bg-oscuro lg:aspect-auto">
            <img src={destacada.imagen} alt={destacada.titulo} className="size-full object-cover" />
          </div>
          <div className="grid gap-4 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-widest text-tenue uppercase">
                {destacada.medio} · {destacada.fecha}
              </span>
              <span className="bg-oscuro px-2.5 py-0.5 text-[11px] font-bold text-acento uppercase">
                {destacada.categoria}
              </span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-texto uppercase">{destacada.titulo}</h2>
            <p className="text-sm font-medium leading-relaxed text-texto/90">{destacada.resumen}</p>
            <div className="grid gap-3 border-t border-borde pt-4 text-sm leading-relaxed text-tenue">
              {destacada.contenido.map((parrafo) => (
                <p key={parrafo}>{parrafo}</p>
              ))}
            </div>
          </div>
        </article>
      ) : null}

      {/* Resto de artículos */}
      {resto.length > 0 ? (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {resto.map((n) => (
            <article key={n.id} className="flex flex-col overflow-hidden border border-borde bg-superficie transition-colors hover:border-oscuro/40">
              <div className="aspect-[16/10] overflow-hidden bg-oscuro">
                <img src={n.imagen} alt={n.titulo} className="size-full object-cover transition-transform duration-500 hover:scale-105" />
              </div>
              <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                <div className="space-y-2">
                  <p className="text-[11px] font-bold tracking-wider text-tenue uppercase">
                    {n.medio} · {n.fecha}
                  </p>
                  <h3 className="text-base font-bold leading-snug text-texto uppercase">{n.titulo}</h3>
                  <p className="text-sm leading-relaxed text-tenue">{n.resumen}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAbiertaId(n.id)}
                  className="cursor-pointer self-start text-xs font-bold text-editorial underline underline-offset-4 transition-colors hover:text-marca-fuerte"
                >
                  Leer artículo completo →
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  )
}
