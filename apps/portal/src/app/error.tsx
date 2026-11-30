'use client'

import Link from 'next/link'

/** Abre Soporte con el folio ya escrito en el ticket (el folio no es un dato personal). */
function rutaReporte(folio: string): string {
  const parametros = new URLSearchParams({
    asunto: `Error en el portal (folio ${folio})`,
    plan: `Folio del error: ${folio}\n\nQué estaba haciendo cuando ocurrió: `,
  })
  return `/soporte?${parametros.toString()}`
}

export default function ErrorPortal({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-xl place-items-center px-4 py-12">
      <div className="w-full border border-borde bg-superficie p-8 text-center shadow-sm">
        <p className="text-xs font-bold tracking-widest text-peligro uppercase">Incidencia temporal</p>
        <h1 className="mt-2 font-serif text-2xl font-semibold text-texto">Ocurrió un problema al cargar esta página</h1>
        <p className="mt-2 text-sm text-tenue">
          Tu información está segura. Intenta recargar la vista o regresa al inicio del portal.
        </p>
        {error.digest ? (
          <p className="mt-3 font-mono text-xs text-tenue">
            Folio del error: <span className="font-semibold text-texto">{error.digest}</span>
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3 text-xs font-semibold uppercase">
          <button type="button" onClick={() => reset()} className="btn-tya px-5 py-2.5">
            Reintentar
          </button>
          <Link href="/" className="btn-tya-outline px-5 py-2.5">
            Ir al inicio
          </Link>
          {error.digest ? (
            <Link href={rutaReporte(error.digest)} className="btn-tya-outline px-5 py-2.5">
              Reportar este error
            </Link>
          ) : null}
        </div>
      </div>
    </main>
  )
}
