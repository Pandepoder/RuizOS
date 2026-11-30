'use client'

import './globals.css'

export default function GlobalErrorAdmin({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="es-MX">
      <body className="flex min-h-dvh items-center justify-center bg-fondo p-6 text-texto antialiased">
        <main className="max-w-md rounded-tarjeta border border-borde bg-superficie p-8 text-center">
          <h1 className="text-xl font-bold uppercase">Error en panel administrativo</h1>
          <p className="mt-2 text-sm text-tenue">Ocurrió un error inesperado al cargar el sistema.</p>
          {error.digest ? <p className="mt-3 font-mono text-xs text-tenue">Folio del error: {error.digest}</p> : null}
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 inline-flex cursor-pointer rounded-control bg-oscuro px-5 py-2.5 text-xs font-semibold text-sobre-marca uppercase"
          >
            Recargar panel
          </button>
        </main>
      </body>
    </html>
  )
}
