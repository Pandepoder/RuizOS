import type { Metadata } from 'next'
import { infra, listarDesarrollosPublicos } from '@ruiz/operaciones'

export const metadata: Metadata = {
  title: 'Desarrollos residenciales',
  description: 'Catálogo completo de fraccionamientos y terrenos disponibles con planimetría interactiva y precios por metro cuadrado.',
}
import { IconoFlecha, IconoUbicacion } from '@ruiz/ui'
import Link from 'next/link'
import { CatalogoPaginaDesarrollos } from '@/componentes/catalogo-pagina-desarrollos'
import { ETAPAS_CONSOLIDADAS } from '@/lib/editorial-desarrollos'

export default async function PaginaCatalogoDesarrollos() {
  const desarrollos = await listarDesarrollosPublicos(infra().db, new Date())
  const totalDisponibles = desarrollos.reduce((acc, d) => acc + d.lotesDisponibles, 0)

  return (
    <main>
      {/* Hero catálogo */}
      <section className="relative overflow-hidden border-b border-oscuro-suave bg-oscuro pt-28 pb-14 text-sobre-marca">
        <img
          src="/imagenes/banner-inversion-patrimonio.jpg"
          alt="Desarrollos residenciales de Ruiz Inmobiliaria"
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-48"
        />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-oscuro/92 via-oscuro/72 to-oscuro/45" />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-xs font-bold tracking-[0.22em] text-acento uppercase">Portafolio activo en Jalisco</p>
          <h1 className="sombra-texto-hero mt-2 text-3xl font-bold tracking-tight uppercase sm:text-5xl">
            Catálogo de desarrollos
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-sobre-marca/85 sm:text-base">
            Filtra por ubicación y tipología, revisa galerías arquitectónicas y accede al Master Plan interactivo con precios por metro cuadrado actualizados en vivo.
          </p>
          <div className="mt-6 flex flex-wrap gap-6 border-t border-sobre-marca/15 pt-5 text-xs tracking-wider uppercase">
            <div>
              <span className="text-sobre-marca/70">Desarrollos activos: </span>
              <strong className="cifra text-acento">{desarrollos.length}</strong>
            </div>
            <div>
              <span className="text-sobre-marca/70">Lotes disponibles: </span>
              <strong className="cifra text-acento">{totalDisponibles}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* Fichas detalladas sobre fondo blanco estilo tya.com.mx/web/public/desarrollos */}
      <section className="bg-fondo py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <CatalogoPaginaDesarrollos desarrollos={desarrollos} />
        </div>
      </section>

      {/* Banda #EEEEEE: Etapas y proyectos consolidados (equivalente a Proyectos 100% Vendidos) */}
      <section className="border-t border-borde bg-superficie-tenue py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-widest text-botanico uppercase">Trayectoria y urbanización</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-texto uppercase sm:text-3xl">
                Proyectos y etapas consolidadas
              </h2>
            </div>
            <Link href="/soporte" className="btn-tya px-6 py-2.5 text-xs tracking-wider uppercase">
              <span>Solicitar asesoría</span>
              <IconoFlecha className="size-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ETAPAS_CONSOLIDADAS.map((etapa) => (
              <article key={etapa.id} className="overflow-hidden border border-borde bg-superficie">
                <div className="relative aspect-[16/10] bg-oscuro">
                  <img src={etapa.imagen} alt={etapa.nombre} className="size-full object-cover" />
                  <span className="absolute top-3 left-3 bg-oscuro px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-acento uppercase">
                    {etapa.estatus}
                  </span>
                </div>
                <div className="space-y-1.5 p-4">
                  <h3 className="text-sm font-bold text-texto uppercase">{etapa.nombre}</h3>
                  <p className="flex items-center gap-1 text-xs font-light text-tenue">
                    <IconoUbicacion className="size-3.5 text-botanico" />
                    <span>{etapa.ubicacion}</span>
                  </p>
                  <p className="text-xs font-semibold text-botanico">{etapa.tipo}</p>
                  <p className="text-xs text-tenue">{etapa.unidades}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
