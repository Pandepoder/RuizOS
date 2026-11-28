import Link from 'next/link'

export default function NoEncontradoAdmin() {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-xl place-items-center px-4 py-12">
      <div className="w-full rounded-tarjeta border border-borde bg-superficie p-8 text-center shadow-sm">
        <p className="text-xs font-bold tracking-widest text-tenue uppercase">Error 404</p>
        <h1 className="mt-2 text-2xl font-bold text-texto">Módulo o registro no encontrado</h1>
        <p className="mt-2 text-sm text-tenue">
          Verifica la URL o si cuentas con permisos vigentes para acceder a esta sección.
        </p>
        <div className="mt-6 flex justify-center text-xs font-semibold uppercase">
          <Link
            href="/"
            className="inline-flex rounded-control bg-oscuro px-5 py-2.5 text-sobre-marca hover:bg-oscuro-suave"
          >
            Volver al tablero
          </Link>
        </div>
      </div>
    </main>
  )
}
