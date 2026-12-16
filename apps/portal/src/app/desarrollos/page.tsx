import type { Metadata } from 'next'
import {
  infra,
  listarBloquesPublicos,
  listarDesarrollosPublicos,
  obtenerConfiguracionPublica,
} from '@ruiz/operaciones'
import { IconoFlecha, InsigniaLogoDesarrollo, LOGOS_DESARROLLOS, RevelarScroll } from '@ruiz/ui'
import Link from 'next/link'
import { CatalogoPaginaDesarrollos } from '@/componentes/catalogo-pagina-desarrollos'
import { GaleriaProyectosRi } from '@/componentes/galeria-proyectos-ri'
import { CLAVES_GALERIA_PROYECTOS, resolverImagenesSitio } from '@/lib/imagenes-webri'

export const metadata: Metadata = {
  title: 'Nuestros Proyectos',
  description:
    'Conoce los proyectos residenciales y terrenos de Ruiz Inmobiliaria en Jalisco, galería de obra, planes accesibles y planos interactivos por lote.',
}

const TEXTO_INTRO =
  'En Ruiz Inmobiliaria impulsamos proyectos diseñados para crear patrimonio de una manera real y accesible. Cada desarrollo nace bajo una visión clara: ofrecer espacios con potencial de crecimiento, buena ubicación y planes de pago flexibles que permitan a más familias dar el paso hacia su propio legado.'

const BENEFICIOS_PRECIO = [
  {
    titulo: 'ENGANCHE',
    subtitulo: 'DESDE',
    precio: '$15,000',
    moneda: 'MXN',
    adicional: '',
  },
  {
    titulo: 'PLANES',
    subtitulo: 'DESDE',
    precio: '$2,800',
    moneda: 'MXN',
    adicional: 'MENSUALES',
  },
] as const

function urlWhatsappAsesor(whatsapp?: string): string {
  const limpio = (whatsapp ?? '').trim()
  if (/^https:\/\//i.test(limpio)) return limpio
  const digitos = limpio.replace(/\D/g, '')
  if (digitos.length === 10) return `https://api.whatsapp.com/send?phone=521${digitos}`
  if (digitos.length >= 11) return `https://api.whatsapp.com/send?phone=${digitos}`
  return 'https://api.whatsapp.com/send?phone=5213329543360'
}

export default async function PaginaCatalogoDesarrollos() {
  const { db } = infra()
  const [desarrollos, cfg, bloquesImagenes] = await Promise.all([
    listarDesarrollosPublicos(db, new Date()),
    obtenerConfiguracionPublica(db),
    listarBloquesPublicos(db, 'hero_slide'),
  ])

  const imgs = resolverImagenesSitio(bloquesImagenes)
  const totalDisponibles = desarrollos.reduce((acc, d) => acc + d.lotesDisponibles, 0)
  const galeriaImagenes = CLAVES_GALERIA_PROYECTOS.map((clave) => imgs[clave])

  return (
    <main className="w-full bg-fondo">
      {/* 1. Hero "NUESTROS PROYECTOS" exacto de webRi */}
      <section className="relative h-[82vh] min-h-[620px] max-h-[820px] w-full overflow-hidden bg-oscuro">
        <img
          src={imgs['hero-proyectos'].src}
          alt=""
          aria-hidden="true"
          className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-black/40 to-black/65" />

        {/* Flechas laterales de navegación entre páginas */}
        <div className="animar-hero-fade-ri ri-delay-600 pointer-events-none absolute inset-0 z-20 mx-auto hidden max-w-[1440px] items-center justify-between px-12 md:flex lg:px-20">
          <Link
            href="/"
            aria-label="Página anterior: Inicio"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:-translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M20 4L4 24l16 20" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <Link
            href="/alianzas"
            aria-label="Página siguiente: Alianzas"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M4 4l16 20L4 44" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>

        <div className="relative z-10 mx-auto flex size-full max-w-[1440px] flex-col items-center justify-center gap-7 px-5 pt-16 text-center md:gap-10">
          <h1 className="animar-hero-ri font-normal">
            <span className="block text-2xl leading-tight text-sobre-marca sm:text-3xl md:text-5xl lg:text-6xl">
              NUESTROS
            </span>
            <span className="block text-5xl leading-none font-bold text-acento sm:text-6xl md:text-8xl lg:text-[116px]">
              PROYECTOS
            </span>
          </h1>

          <div className="animar-hero-ri ri-delay-250 flex flex-wrap items-center justify-center gap-4">
            <a
              href={urlWhatsappAsesor(cfg.contacto.whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ri-dorado px-7 py-3.5 text-base sm:text-lg md:px-9 md:py-4 md:text-xl"
            >
              <span>Contacta a un asesor</span>
              <span className="sr-only"> (WhatsApp, se abre en una pestaña nueva)</span>
            </a>

            <a
              href="#catalogo-vivo"
              className="inline-flex items-center gap-2 rounded-2xl border-2 border-sobre-marca/65 bg-oscuro/45 px-6 py-3.5 text-sm font-semibold text-sobre-marca backdrop-blur-xs transition-colors hover:border-acento hover:bg-oscuro/75 hover:text-acento md:text-base"
            >
              <span>Ver planos y lotes ({totalDisponibles})</span>
            </a>
          </div>
        </div>
      </section>

      {/* 2. Catálogo interactivo en vivo (conectado a PostgreSQL y planos interactivos) */}
      <section id="catalogo-vivo" className="w-full border-b border-borde bg-papel py-14 md:py-18">
        <div className="mx-auto max-w-[1440px] px-5 md:px-12 lg:px-20">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">
                Portafolio en vivo · {desarrollos.length} desarrollos activos · {totalDisponibles} lotes disponibles
              </p>
              <h2 className="ri-h3-strong">
                Catálogo y planos <span className="text-marca-fuerte">interactivos</span>
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-tenue sm:text-base">
                Filtra por ubicación o disponibilidad y entra al plano interactivo para ver medidas exactas y precios por metro cuadrado actualizados en vivo.
              </p>
            </div>
            <Link href="/soporte" className="btn-ri-oscuro px-6 py-3 text-sm">
              <span>Solicitar asesoría</span>
              <IconoFlecha className="size-4" />
            </Link>
          </div>

          <CatalogoPaginaDesarrollos desarrollos={desarrollos} />

          {/* Emblemas oficiales de los 6 desarrollos Ruiz Inmobiliaria */}
          <RevelarScroll direccion="arriba" className="mt-14 border-t border-borde pt-12">
            <div className="mb-7 text-center">
              <p className="text-xs font-bold tracking-[0.22em] text-marca-fuerte uppercase">
                Portafolio de comunidades
              </p>
              <h3 className="mt-1.5 text-xl font-bold text-oscuro sm:text-2xl">
                Desarrollos con sello Ruiz Inmobiliaria
              </h3>
            </div>
            <ul
              aria-label="Logotipos oficiales de desarrollos"
              className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6"
            >
              {LOGOS_DESARROLLOS.map((logo) => (
                <li key={logo.id} className="flex">
                  <InsigniaLogoDesarrollo
                    logo={logo}
                    tamano="md"
                    mostrarNombre
                    className="tarjeta-viva w-full"
                  />
                </li>
              ))}
            </ul>
          </RevelarScroll>
        </div>
      </section>

      {/* 3. Intro editorial + Galería curvilínea con Lightbox + Planes */}
      <section className="flex w-full flex-col items-center gap-16 py-16 md:gap-20 md:py-20">
        <RevelarScroll direccion="arriba" className="mx-auto max-w-[1200px] px-5 md:px-16">
          <p className="ri-body text-center">{TEXTO_INTRO}</p>
        </RevelarScroll>

        <GaleriaProyectosRi imagenes={galeriaImagenes} />

        {/* Separador dorado con emblema RI */}
        <RevelarScroll
          direccion="arriba"
          className="flex h-[120px] w-full max-w-[1440px] items-center justify-center gap-4 px-5 sm:gap-6 md:gap-16 md:px-20"
        >
          <div aria-hidden="true" className="h-[3px] flex-1 max-w-[360px] bg-acento" />
          <img
            src={imgs['emblema-separador'].src}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="size-20 shrink-0 object-contain sm:size-26 md:size-28"
          />
          <div aria-hidden="true" className="h-[3px] flex-1 max-w-[360px] bg-acento" />
        </RevelarScroll>

        {/* Bloque Firma de contrato + Enganche / Planes desde */}
        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-10 px-5 md:px-12 lg:grid-cols-2 lg:gap-16 lg:px-20">
          <RevelarScroll direccion="arriba" className="overflow-hidden rounded-2xl shadow-md">
            <img
              src={imgs['proyectos-firma'].src}
              alt={imgs['proyectos-firma'].alt}
              loading="lazy"
              className="h-[340px] w-full object-cover md:h-[430px]"
            />
          </RevelarScroll>

          <RevelarScroll direccion="arriba" retardo={100} className="flex flex-col items-center gap-8 text-center">
            <p className="ri-body-lg max-w-[36ch]">
              Enganches accesibles y planes flexibles. Haz crecer tu patrimonio sin complicaciones.
            </p>

            <div className="grid w-full grid-cols-1 gap-8 sm:grid-cols-2">
              {BENEFICIOS_PRECIO.map((item) => (
                <div
                  key={item.titulo}
                  className="group flex flex-col items-center justify-center rounded-2xl border border-borde bg-papel/60 p-6 transition-shadow duration-300 hover:shadow-md"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.8"
                    aria-hidden="true"
                    className="mb-2 size-18 text-acento transition-transform duration-300 group-hover:-translate-y-1"
                  >
                    <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <p className="text-xl font-bold text-oscuro sm:text-2xl">{item.titulo}</p>
                  <p className="text-lg font-bold text-marca-fuerte sm:text-xl">{item.subtitulo}</p>
                  <p className="cifra mt-1 text-4xl font-bold text-marca-fuerte sm:text-5xl">{item.precio}</p>
                  <p className="text-xl font-bold text-marca-fuerte">{item.moneda}</p>
                  {item.adicional ? (
                    <p className="mt-1 text-sm font-semibold tracking-widest text-oscuro uppercase">{item.adicional}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </RevelarScroll>
        </div>
      </section>
    </main>
  )
}
