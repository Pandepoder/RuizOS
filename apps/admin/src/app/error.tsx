'use client'

import Link from 'next/link'

export default function ErrorAdmin({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-xl place-items-center px-4 py-12">
      <div className="w-full rounded-tarjeta border border-borde bg-superficie p-8 text-center shadow-sm">
        <p className="text-xs font-bold tracking-widest text-peligro uppercase">Error operativo</p>
        <h1 className="mt-2 text-2xl font-bold text-texto">No se pudo completar la carga de esta vista</h1>
        <p className="mt-2 text-sm text-tenue">
          La operación se detuvo de forma segura. Puedes reintentar o volver al tablero principal.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-xs text-tenue">
            Folio del error: <span className="font-semibold text-texto">{error.digest}</span>
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3 text-xs font-semibold uppercase">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex cursor-pointer rounded-control bg-marca px-5 py-2.5 text-sobre-marca hover:bg-marca-fuerte"
          >
            Reintentar
          </button>
          <Link
            href="/"
            className="inline-flex rounded-control border border-borde bg-superficie px-5 py-2.5 text-texto hover:bg-superficie-tenue"
          >
            Ir al tablero
          </Link>
        </div>
      </div>
    </main>
  )
}
