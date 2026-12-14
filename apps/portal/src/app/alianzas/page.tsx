import type { Metadata } from 'next'
import { infra, listarBloquesPublicos } from '@ruiz/operaciones'
import { IconoFlecha, RevelarScroll } from '@ruiz/ui'
import Link from 'next/link'
import { resolverImagenesSitio } from '@/lib/imagenes-webri'

export const metadata: Metadata = {
  title: 'Alianzas que construyen legado',
  description:
    'Alianzas RI: aporta tu terreno y nosotros aportamos el desarrollo, la estructura legal, el branding y la comercialización en Jalisco.',
}

const PASOS_ALIANZA = [
  {
    titulo: 'Evaluación',
    subtitulo: 'del terreno',
    descripcion: 'Revisamos ubicación, acceso, factibilidad y potencial de desarrollo.',
    icono: 'M21 21l-4.35-4.35M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm-3-8 2 2 4-4',
  },
  {
    titulo: 'Plan',
    subtitulo: 'maestro del proyecto',
    descripcion: 'Diseñamos un esquema de lotificación que cumple la normativa y maximiza el valor del terreno.',
    icono: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2Z',
  },
  {
    titulo: 'Estructura',
    subtitulo: 'legal del desarrollo',
    descripcion: 'Alineamos documentos, permisos y condiciones para dar certeza jurídica.',
    icono: 'M12 3v18M5 8h14M7 8l-3 7h6l-3-7Zm10 0-3 7h6l-3-7ZM8 21h8',
  },
  {
    titulo: 'Branding',
    subtitulo: 'y estrategia comercial',
    descripcion: 'Creamos la identidad y la campaña exclusiva del desarrollo.',
    icono: 'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5Zm4 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm12 6-5-5-9 9',
  },
  {
    titulo: 'Ventas',
    subtitulo: 'y administración',
    descripcion: 'Ejecutamos el proceso completo de promoción, negociación y seguimiento.',
    icono: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 5v10m3-8.5c0-1.1-1.34-2-3-2s-3 .9-3 2 1.34 2 3 2 3 .9 3 2-1.34 2-3 2-3-.9-3-2',
  },
  {
    titulo: 'Distribución de beneficios',
    subtitulo: '',
    descripcion: 'Generamos un acuerdo transparente que beneficia a ambas partes.',
    icono: 'M11 17a1 1 0 0 0 2 0M7 11l3-3a3 3 0 0 1 4.24 0L17 11m-10 0-3 3 4 4 3-3m6-4 3 3-4 4-3-3m-4 0 2 2 4-4',
  },
] as const

export default async function PaginaAlianzas() {
  const bloquesImagenes = await listarBloquesPublicos(infra().db, 'hero_slide')
  const imgs = resolverImagenesSitio(bloquesImagenes)

  return (
    <main className="w-full bg-fondo">
      {/* 1. Hero Full-Bleed "ALIANZAS QUE CONSTRUYEN LEGADO" */}
      <section className="relative h-[82vh] min-h-[620px] max-h-[820px] w-full overflow-hidden bg-oscuro">
        <img
          src={imgs['hero-alianzas'].src}
          alt=""
          aria-hidden="true"
          className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-black/40 to-black/65" />

        {/* Flechas laterales */}
        <div className="animar-hero-fade-ri ri-delay-600 pointer-events-none absolute inset-0 z-20 mx-auto hidden max-w-[1440px] items-center justify-between px-12 md:flex lg:px-20">
          <Link
            href="/desarrollos"
            aria-label="Página anterior: Proyectos"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:-translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M20 4L4 24l16 20" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <Link
            href="/nosotros"
            aria-label="Página siguiente: Conoce RI"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M4 4l16 20L4 44" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>

        <div className="relative z-10 mx-auto flex size-full max-w-[1440px] flex-col items-center justify-center px-5 pt-16 text-center">
          <h1 className="animar-hero-ri font-normal">
            <span className="block text-5xl leading-none font-bold text-acento sm:text-6xl md:text-8xl lg:text-[116px]">
              ALIANZAS
            </span>
            <span className="mt-2 block text-2xl leading-tight text-sobre-marca sm:text-3xl md:text-5xl lg:text-6xl">
              QUE CONSTRUYEN <strong className="font-semibold">LEGADO</strong>
            </span>
          </h1>
        </div>
      </section>

      {/* 2. Intro editorial */}
      <section className="mx-auto max-w-[1200px] px-5 py-16 md:px-16 md:py-20">
        <RevelarScroll direccion="arriba">
          <p className="ri-body text-center">
            En Ruiz Inmobiliaria creemos que el mayor valor nace cuando las visiones se unen. Nuestra área de Alianzas
            ayuda a propietarios a transformar su terreno en un desarrollo lotificado con estructura legal y estrategia
            comercial.
          </p>
        </RevelarScroll>
      </section>

      {/* 3. Split "Construimos contigo. Juntos crecemos." */}
      <section className="mx-auto grid w-full max-w-[1600px] items-center gap-0 md:grid-cols-2">
        <RevelarScroll direccion="arriba" className="h-full">
          <img
            src={imgs['alianzas-reunion'].src}
            alt={imgs['alianzas-reunion'].alt}
            loading="lazy"
            className="h-[320px] w-full object-cover md:h-[460px] lg:h-[540px]"
          />
        </RevelarScroll>

        <RevelarScroll direccion="arriba" retardo={100} className="flex flex-col gap-6 px-6 py-10 md:px-12 lg:px-20">
          <h2 className="text-3xl leading-tight font-medium text-oscuro md:text-5xl lg:text-[54px] lg:leading-[1.12]">
            Construimos contigo. <span className="font-bold text-marca-fuerte">Juntos crecemos.</span>
          </h2>

          <div className="ri-body-lg space-y-5">
            <p>
              Una Alianza RI es un modelo de <strong className="font-semibold">colaboración</strong> donde tú aportas tu
              terreno y nosotros <strong className="font-semibold">aportamos</strong> el desarrollo, la estructura, la
              comercialización y el proceso legal. El <strong className="font-semibold">resultado</strong> es un proyecto
              de alto <strong className="font-semibold">valor</strong> que se transforma en{' '}
              <strong className="font-semibold">beneficios</strong> para ambas partes.
            </p>
            <p>
              Este modelo nace para personas que desean transformar un terreno improductivo en un activo{' '}
              <strong className="font-semibold">rentable</strong>, sin necesidad de hacerlo solos.
            </p>
          </div>
        </RevelarScroll>
      </section>

      {/* 4. Banda dorada completa */}
      <section className="mt-12 w-full bg-acento px-5 py-10 md:mt-20 md:px-12 md:py-16">
        <RevelarScroll direccion="arriba" className="mx-auto max-w-[1320px]">
          <p className="text-center text-2xl leading-snug font-semibold text-texto sm:text-4xl lg:text-5xl lg:leading-tight">
            ¿Cómo funciona nuestra alianza? Unimos terreno, visión y experiencia.
          </p>
        </RevelarScroll>
      </section>

      {/* 5. Separador con emblema + 6 pasos */}
      <section className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-14 px-5 py-16 md:px-12 md:py-20 lg:px-20">
        <RevelarScroll direccion="arriba" className="flex w-full items-center justify-center gap-4 sm:gap-8 md:gap-16">
          <div aria-hidden="true" className="h-[2px] flex-1 max-w-[360px] bg-borde-fuerte/70" />
          <img
            src={imgs['emblema-separador'].src}
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="size-18 shrink-0 object-contain sm:size-24 md:size-28"
          />
          <div aria-hidden="true" className="h-[2px] flex-1 max-w-[360px] bg-borde-fuerte/70" />
        </RevelarScroll>

        <div className="grid w-full grid-cols-1 gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3 lg:gap-x-16 lg:gap-y-14">
          {PASOS_ALIANZA.map((paso) => (
            <RevelarScroll
              key={paso.titulo}
              direccion="arriba"
              className="group flex flex-col items-center gap-4 rounded-2xl p-4 text-center transition-colors duration-300 hover:bg-papel/80"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
                className="size-18 text-oscuro transition-all duration-300 group-hover:-translate-y-1 group-hover:text-marca-fuerte md:size-20"
              >
                <path d={paso.icono} strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <h3 className="text-xl leading-snug text-oscuro md:text-2xl">
                <strong className="font-bold">{paso.titulo}</strong>
                {paso.subtitulo ? <span className="font-semibold"> {paso.subtitulo}</span> : null}
              </h3>
              <p className="max-w-[30ch] text-base leading-relaxed text-tenue md:text-lg">{paso.descripcion}</p>
            </RevelarScroll>
          ))}
        </div>
      </section>

      {/* 6. ¿Para quién es este modelo? + CTA conectado a CRM */}
      <section className="w-full border-t border-borde bg-papel">
        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-0 md:grid-cols-2">
          <RevelarScroll direccion="arriba" className="flex flex-col items-start gap-6 px-6 py-12 md:px-12 lg:px-20">
            <h2 className="text-3xl leading-tight font-medium text-oscuro md:text-5xl lg:text-[54px] lg:leading-[1.12]">
              <span className="font-bold text-marca-fuerte">¿Para quién </span>
              <span>es este modelo?</span>
            </h2>
            <p className="text-lg leading-relaxed font-medium text-oscuro sm:text-xl lg:text-2xl">
              Para propietarios que buscan convertir su terreno en ingresos reales, desarrollar sin endeudarse,
              aprovechar su propiedad sin venderla y construir patrimonio familiar a largo plazo con apoyo profesional.
            </p>
            <Link
              href="/soporte?asunto=Alianza+RI+para+desarrollo+de+terreno"
              className="btn-ri-dorado mt-2 px-7 py-3.5 text-sm sm:text-base"
            >
              <span>Platicar sobre mi terreno</span>
              <IconoFlecha className="size-4" />
            </Link>
          </RevelarScroll>

          <RevelarScroll direccion="arriba" retardo={100} className="h-full">
            <img
              src={imgs['alianzas-ciudad'].src}
              alt={imgs['alianzas-ciudad'].alt}
              loading="lazy"
              className="h-[320px] w-full object-cover md:h-[460px] lg:h-[540px]"
            />
          </RevelarScroll>
        </div>
      </section>
    </main>
  )
}
