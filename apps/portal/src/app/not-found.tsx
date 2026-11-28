import Link from 'next/link'

export default function NoEncontradoPortal() {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-xl place-items-center px-4 py-12">
      <div className="w-full border border-borde bg-superficie p-8 text-center shadow-sm">
        <p className="text-xs font-bold tracking-widest text-botanico uppercase">Error 404</p>
        <h1 className="mt-2 font-serif text-3xl font-semibold text-texto">Página no encontrada</h1>
        <p className="mt-2 text-sm text-tenue">
          El recurso que buscas no existe o fue movido. Puedes explorar nuestros desarrollos disponibles o volver al inicio.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3 text-xs font-semibold uppercase">
          <Link href="/" className="btn-tya px-5 py-2.5">
            Volver al inicio
          </Link>
          <Link href="/desarrollos" className="btn-tya-outline px-5 py-2.5">
            Ver desarrollos
          </Link>
        </div>
      </div>
    </main>
  )
}
