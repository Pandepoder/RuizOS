import type { Metadata } from 'next'
import { infra, listarBloquesPublicos, obtenerConfiguracionPublica } from '@ruiz/operaciones'
import { RevelarScroll } from '@ruiz/ui'
import Link from 'next/link'
import { ICONOS_CAPITULO_CONOCE, resolverImagenesSitio } from '@/lib/imagenes-webri'

export const metadata: Metadata = {
  title: 'Conoce RI · Sobre Nosotros',
  description:
    'Historia familiar de Ruiz Inmobiliaria (OTRU ASOCIADOS S.A. DE C.V.), misión, visión, valores, equipo directivo y homenaje a nuestro socio fundador.',
}

const EQUIPO_DIRECTIVO = [
  { puesto: 'Dirección General:', nombre: 'Jhonathan Ruiz' },
  { puesto: 'Encargada de Procesos:', nombre: 'Gema Esmeralda' },
  { puesto: 'Cobranza:', nombre: 'Áxel Díaz' },
] as const

const BLOQUES_CRECIMIENTO = [
  {
    titulo: 'Visión y origen de Ruiz Inmobiliaria',
    texto:
      'Al hacer frente a las oportunidades crecientes, Jhonathan Ruiz tuvo una visión: generar un espacio, un equipo y un método de trabajo. Ante él había un reto: en la región existía un historial de muchas empresas que habían sido manejadas, en el mejor de los casos, con poco profesionalismo y, en el peor, de forma ilegal y con alevosía.',
  },
  {
    titulo: 'Formación del equipo fundador',
    texto:
      'Para materializar esta visión y la misión de la naciente Ruiz Inmobiliaria (RI), Jhonathan reunió un equipo íntimo, caracterizado por su dinamismo y creatividad.',
  },
  {
    titulo: 'Crecimiento y enfoque en la calidad',
    texto:
      'Desde su inicio, RI ha experimentado un crecimiento anual superior al 100 %. Sin embargo, Jhonathan planteó una cuestión fundamental: ¿es significativo el crecimiento cuantitativo sin un aumento paralelo en la calidad?',
  },
  {
    titulo: 'Desarrollo integral',
    texto:
      'En consecuencia, RI ha enfocado sus esfuerzos no solo en la expansión de su personal, sino también en la obtención de certificaciones, reconocimientos y la formación continua de su equipo. Este compromiso con la integridad ha llevado a la empresa a ser reconocida por la Contraloría del Estado con la certificación PRO INTEGRIDAD.',
  },
  {
    titulo: 'Filosofía empresarial',
    texto: 'La máxima que guía a Ruiz Inmobiliaria es la mejora continua: cada día, mejores.',
  },
] as const

function BannerCapitulo({
  imagenSrc,
  iconoSrc,
  children,
}: {
  imagenSrc: string
  iconoSrc: string
  children: React.ReactNode
}) {
  return (
    <header className="relative flex min-h-[210px] w-full items-center justify-center overflow-hidden bg-oscuro px-5 py-12 sm:min-h-[270px]">
      <img
        src={imagenSrc}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="absolute inset-0 size-full object-cover"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/50" />
      <RevelarScroll direccion="arriba" className="relative z-10 flex flex-col items-center justify-center gap-4 text-center">
        <img
          src={iconoSrc}
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="h-14 w-20 object-contain sm:h-[93px] sm:w-[134px]"
        />
        <h2 className="flex flex-wrap items-center justify-center gap-x-[0.28em] text-3xl leading-tight tracking-tight text-sobre-marca sm:text-4xl md:text-5xl lg:text-6xl">
          {children}
        </h2>
      </RevelarScroll>
    </header>
  )
}

export default async function PaginaNosotros() {
  const { db } = infra()
  const [cfg, bloquesImagenes] = await Promise.all([
    obtenerConfiguracionPublica(db),
    listarBloquesPublicos(db, 'hero_slide'),
  ])
  const imgs = resolverImagenesSitio(bloquesImagenes)

  return (
    <main className="w-full bg-fondo">
      {/* 1. Hero "CONOCE RI / SOBRE NOSOTROS" */}
      <section className="relative h-[82vh] min-h-[620px] max-h-[820px] w-full overflow-hidden bg-oscuro">
        <img
          src={imgs['hero-inicio'].src}
          alt=""
          aria-hidden="true"
          className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="ri-hero-tint-dorado pointer-events-none absolute inset-0" />
        <div aria-hidden="true" className="ri-hero-velo-oscuro pointer-events-none absolute inset-0" />

        {/* Flechas laterales */}
        <div className="animar-hero-fade-ri ri-delay-600 pointer-events-none absolute inset-0 z-20 mx-auto hidden max-w-[1440px] items-center justify-between px-12 md:flex lg:px-20">
          <Link
            href="/alianzas"
            aria-label="Página anterior: Alianzas"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:-translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M20 4L4 24l16 20" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <Link
            href="/cert-ri"
            aria-label="Página siguiente: Cert RI"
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
              CONOCE RI
            </span>
            <span className="mt-2 block text-2xl leading-tight text-sobre-marca sm:text-3xl md:text-5xl lg:text-6xl">
              SOBRE NOSOTROS
            </span>
          </h1>
        </div>
      </section>

      {/* 2. Capítulo 1: DE TIERRA SOMOS */}
      <article className="flex w-full flex-col items-center">
        <BannerCapitulo imagenSrc={imgs['capitulo-tierra'].src} iconoSrc={ICONOS_CAPITULO_CONOCE[0]}>
          <span className="font-medium">DE</span>
          <strong className="font-bold">TIERRA</strong>
          <span className="font-medium">SOMOS</span>
        </BannerCapitulo>

        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-10 px-6 py-16 md:px-12 md:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:px-20">
          <RevelarScroll direccion="arriba" className="space-y-4 text-base leading-relaxed text-oscuro sm:text-lg lg:text-xl lg:leading-relaxed">
            <p>
              La historia de Ruiz Inmobiliaria se remonta a hace 50 años, cuando Juan Ruiz y sus hijos recorrían los
              pueblos de <strong className="font-semibold">Jalisco</strong> vendiendo frutas y verduras en las frescas
              mañanas. Su constancia y arduo trabajo permitieron la expansión de su negocio, haciéndolos conocidos en más
              lugares.
            </p>
            <p>
              Con el tiempo, algunos de los hijos de don Juan decidieron emprender en otros rubros,{' '}
              <strong className="font-semibold">incursionando con éxito</strong> en la comercialización de automóviles y
              posteriormente en el sector inmobiliario.
            </p>
            <p>
              A pesar de la diferencia entre la venta de productos agrícolas y bienes raíces, las lecciones aprendidas y
              la dedicación para brindar un buen servicio se transfirieron de manera exitosa a un ámbito donde la{' '}
              <strong className="font-semibold">confianza es primordial</strong>. La familia Ruiz se distinguió por su
              palabra, manteniendo siempre la honestidad y un trato cordial en sus negocios.
            </p>
            <p>
              Sin embargo, el crecimiento de la demanda hizo que esta forma tradicional de hacer negocios ya no fuera
              suficiente. No era lo mismo vender unas cuantas casas al año que atender a cientos de clientes en un
              proyecto inmobiliario. Fue entonces cuando <strong className="font-semibold">nació Ruiz Inmobiliaria</strong>,
              con la visión de profesionalizar y dar continuidad a los valores familiares.
            </p>
          </RevelarScroll>

          <RevelarScroll direccion="arriba" retardo={100} className="flex flex-col items-center gap-5">
            <img
              src={imgs['conoce-bascula'].src}
              alt={imgs['conoce-bascula'].alt}
              loading="lazy"
              className="max-h-[480px] w-full rounded-2xl object-cover shadow-md"
            />
            <blockquote className="px-4 text-center text-oscuro">
              <p className="text-xl leading-snug font-normal sm:text-2xl lg:text-3xl">
                “Pa’ que no olviden de dónde vienen”
              </p>
              <footer className="mt-2 text-lg font-semibold sm:text-xl">— Ana María Castro</footer>
            </blockquote>
          </RevelarScroll>
        </div>
      </article>

      {/* 3. Capítulo 2: EN CRECIMIENTO CONSTANTE */}
      <article className="flex w-full flex-col items-center">
        <BannerCapitulo imagenSrc={imgs['capitulo-crecimiento'].src} iconoSrc={ICONOS_CAPITULO_CONOCE[1]}>
          <span className="font-medium">EN</span>
          <strong className="font-bold">CRECIMIENTO</strong>
          <span className="font-medium">CONSTANTE</span>
        </BannerCapitulo>

        <div className="mx-auto w-full max-w-[1060px] space-y-10 px-6 py-16 md:px-12 md:py-20">
          {BLOQUES_CRECIMIENTO.map((bloque) => (
            <RevelarScroll key={bloque.titulo} direccion="arriba" className="space-y-3">
              <h3 className="ri-h3">{bloque.titulo}</h3>
              <p className="text-base leading-relaxed text-oscuro sm:text-xl lg:text-2xl lg:leading-relaxed">
                {bloque.texto}
              </p>
            </RevelarScroll>
          ))}
        </div>
      </article>

      {/* 4. Capítulo 3: CONCRETAMENTE FUERTES (Misión, Visión y Valores desde CMS) */}
      <article className="flex w-full flex-col items-center">
        <BannerCapitulo imagenSrc={imgs['capitulo-concretamente'].src} iconoSrc={ICONOS_CAPITULO_CONOCE[2]}>
          <strong className="font-bold">CONCRETAMENTE</strong>
          <span className="font-medium">FUERTES</span>
        </BannerCapitulo>

        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-12 px-6 py-16 md:px-12 md:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16 lg:px-20">
          <RevelarScroll direccion="arriba" className="space-y-6 text-oscuro">
            <p className="ri-body">
              Con el tiempo, RI ha evolucionado desde la comercialización de terrenos hasta ofrecer una amplia gama de
              servicios. Creemos que el <strong className="font-semibold">sueño vital</strong>, ese anhelo profundo y
              necesario de cada persona, a menudo se relaciona con poseer un espacio propio. Por ello, aspiramos a ser el
              mejor aliado para concretar este maravilloso sueño.
            </p>

            <div className="space-y-2 rounded-2xl border border-borde bg-papel/80 p-6">
              <h3 className="text-lg font-bold text-marca-fuerte uppercase">Misión</h3>
              <p className="ri-body">{cfg.nosotros.mision}</p>
            </div>

            <div className="space-y-2 rounded-2xl border border-borde bg-papel/80 p-6">
              <h3 className="text-lg font-bold text-marca-fuerte uppercase">Visión</h3>
              <p className="ri-body">{cfg.nosotros.vision}</p>
            </div>

            <div className="space-y-3">
              <p className="ri-body">
                Nos guiamos por <strong className="font-semibold">valores esenciales</strong> que rigen nuestro actuar
                diario:
              </p>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {cfg.nosotros.valores.map((valor) => (
                  <li
                    key={valor}
                    className="flex items-center gap-2.5 rounded-xl border border-borde bg-superficie px-4 py-2.5 text-base font-medium text-oscuro"
                  >
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-acento" />
                    <span>{valor}</span>
                  </li>
                ))}
              </ul>
              <p className="ri-body pt-2">
                Con la mirada puesta en el futuro, buscamos un crecimiento continuo enfocado en la calidad.
              </p>
            </div>
          </RevelarScroll>

          <RevelarScroll direccion="arriba" retardo={100} className="flex justify-center">
            <img
              src={imgs['conoce-edificio'].src}
              alt={imgs['conoce-edificio'].alt}
              loading="lazy"
              className="aspect-square w-full max-w-[540px] rounded-2xl object-cover shadow-md"
            />
          </RevelarScroll>
        </div>
      </article>

      {/* 5. Capítulo 4: SÓLIDO COMO EL HIERRO (Equipo directivo) */}
      <article className="flex w-full flex-col items-center">
        <BannerCapitulo imagenSrc={imgs['capitulo-hierro'].src} iconoSrc={ICONOS_CAPITULO_CONOCE[3]}>
          <strong className="font-bold">SÓLIDO</strong>
          <span className="font-medium">COMO EL HIERRO</span>
        </BannerCapitulo>

        <div className="mx-auto w-full max-w-[1440px] space-y-10 px-6 py-16 md:px-12 md:py-20 lg:px-20">
          <div className="grid items-center gap-8 md:grid-cols-2 lg:gap-12">
            <RevelarScroll direccion="arriba" className="space-y-3 text-lg text-oscuro sm:text-xl lg:text-2xl">
              {EQUIPO_DIRECTIVO.map((miembro) => (
                <p key={miembro.nombre}>
                  <strong className="font-bold">{miembro.puesto}</strong>{' '}
                  <span className="font-normal">{miembro.nombre}</span>
                </p>
              ))}
            </RevelarScroll>

            <RevelarScroll direccion="arriba" retardo={100} className="flex justify-center">
              <img
                src={imgs['equipo-directivo'].src}
                alt={imgs['equipo-directivo'].alt}
                width={804}
                height={378}
                loading="lazy"
                className="h-auto max-h-[230px] w-full object-contain"
              />
            </RevelarScroll>
          </div>

          <RevelarScroll direccion="arriba">
            <p className="max-w-[960px] text-base leading-relaxed text-oscuro sm:text-lg lg:text-2xl lg:leading-relaxed">
              Estamos orgullosos de nuestro equipo, dando todos los días el empuje hacia un mejor mañana. Contamos con
              diversas áreas que dan servicio a nuestros clientes y a la misión y visión de RI. Nuestro equipo directivo
              nos enorgullece. Contamos con diversidad de experiencias y perfiles que han ayudado a convertir a RI en lo
              que es hoy. Dirigen <strong className="font-semibold">equipos dinámicos</strong> que logran el éxito día a
              día. Es un gusto poder presentarlos.
            </p>
          </RevelarScroll>
        </div>
      </article>

      {/* 6. Homenaje a Don Javier Ruiz Coronado */}
      <section className="w-full border-t border-borde bg-papel">
        <div className="mx-auto grid w-full max-w-[1440px] items-center gap-10 px-6 py-16 md:px-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:px-20 lg:py-20">
          <RevelarScroll direccion="arriba" className="flex justify-center">
            <img
              src={imgs['don-javier-ruiz'].src}
              alt={imgs['don-javier-ruiz'].alt}
              loading="lazy"
              className="max-h-[580px] w-full max-w-[500px] rounded-2xl object-cover shadow-lg"
            />
          </RevelarScroll>

          <RevelarScroll direccion="arriba" retardo={100} className="space-y-4 text-oscuro">
            <div>
              <h2 className="ri-h3-strong">Javier Ruiz Coronado</h2>
              <p className="mt-1 text-xl font-medium text-marca-fuerte sm:text-2xl lg:text-3xl">Socio fundador</p>
            </div>
            <div className="space-y-4 pt-2 text-base leading-relaxed sm:text-lg lg:text-xl lg:leading-relaxed">
              <p>Sin duda, RI no existiría sin nuestro querido socio fundador, don Javier Ruiz.</p>
              <p>
                Don Javier fue siempre un hombre que inspiraba confianza con su palabra. Un hombre honesto, que nos
                marcó con su sencillez, calidez y generosidad; cualidades que hoy buscamos honrar y llevar con nosotros
                cada día.
              </p>
              <p>
                Lo extrañamos profundamente y, con orgullo, llevamos el nombre Ruiz en honor a él y a todos aquellos que
                se nos han adelantado.
              </p>
              <p className="font-semibold text-oscuro">Gracias, don Javier. Descanse en paz.</p>
            </div>
          </RevelarScroll>
        </div>
      </section>
    </main>
  )
}
