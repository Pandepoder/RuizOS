'use client'
import { cn } from '@ruiz/ui'
import { useState } from 'react'
import type { TipologiaTya } from '@/lib/editorial-desarrollos'

function TarjetaTipologia({ tipologia }: { tipologia: TipologiaTya }) {
  const [indice, setIndice] = useState(0)
  const total = tipologia.imagenes.length
  const actual = total > 0 ? indice % total : 0

  return (
    <article className="group flex flex-col border border-borde bg-superficie transition-colors duration-200 hover:border-oscuro/40">
      <div className="relative aspect-[16/10] overflow-hidden bg-oscuro">
        {tipologia.imagenes.map((img, i) => (
          <div
            key={img.src + String(i)}
            aria-hidden={i !== actual}
            className={cn(
              'absolute inset-0 transition-opacity duration-500 ease-in-out',
              i === actual ? 'z-10 opacity-100' : 'pointer-events-none z-0 opacity-0',
            )}
          >
            <img
              src={img.src}
              alt={img.alt}
              className="size-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
          </div>
        ))}

        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={() => setIndice((v) => (v - 1 + total) % total)}
              aria-label={`Vista anterior de ${tipologia.titulo}`}
              className="boton-animado absolute top-1/2 left-2 z-20 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center border border-sobre-marca/25 bg-oscuro/75 text-sm font-medium text-sobre-marca hover:border-acento hover:bg-acento hover:text-oscuro"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => setIndice((v) => (v + 1) % total)}
              aria-label={`Siguiente vista de ${tipologia.titulo}`}
              className="boton-animado absolute top-1/2 right-2 z-20 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center border border-sobre-marca/25 bg-oscuro/75 text-sm font-medium text-sobre-marca hover:border-acento hover:bg-acento hover:text-oscuro"
            >
              ›
            </button>

            <div className="absolute inset-x-0 bottom-2 z-20 flex justify-center gap-1.5">
              {tipologia.imagenes.map((img, i) => (
                <button
                  key={img.src + String(i)}
                  type="button"
                  aria-label={`Ver vista ${i + 1} de ${tipologia.titulo}`}
                  onClick={() => setIndice(i)}
                  className={cn(
                    'h-1.5 cursor-pointer rounded-full transition-all',
                    i === actual ? 'w-5 bg-acento' : 'w-1.5 bg-sobre-marca/60 hover:bg-acento/80',
                  )}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>

      <div className="grid gap-1 p-4">
        <h3 className="text-xs font-bold tracking-wider text-texto uppercase">{tipologia.titulo}</h3>
        <p className="text-xs leading-relaxed text-tenue">{tipologia.subtitulo}</p>
      </div>
    </article>
  )
}

export function CarruselTipologiasTya({ tipologias }: { tipologias: TipologiaTya[] }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {tipologias.map((t) => (
        <TarjetaTipologia key={t.id} tipologia={t} />
      ))}
    </div>
  )
}
