import type { Metadata } from 'next'
import { infra, listarBloquesPublicos, obtenerConfiguracionPublica } from '@ruiz/operaciones'
import { IconoFlecha, RevelarScroll } from '@ruiz/ui'
import Link from 'next/link'
import { resolverImagenesSitio } from '@/lib/imagenes-webri'

export const metadata: Metadata = {
  title: 'Cert RI · Respaldado con resultados',
  description:
    'Certificaciones y afiliaciones institucionales de Ruiz Inmobiliaria: Pro Integridad Empresas, AMPI, Cámara de Comercio de Guadalajara y Contraloría del Estado.',
}

interface CertificacionItem {
  logo: string
  logoAlt: string
  titulo: string
  descripcion: string
  destacados: readonly { texto: string; negrita: boolean }[]
}

function extraerNumeroPositivo(valor: string | undefined, respaldo: number): number {
  const digitos = (valor ?? '').replace(/\D/g, '')
  const parsed = Number.parseInt(digitos, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : respaldo
}

export default async function PaginaCertRi() {
  const { db } = infra()
  const [cfg, bloquesImagenes] = await Promise.all([
    obtenerConfiguracionPublica(db),
    listarBloquesPublicos(db, 'hero_slide'),
  ])
  const imgs = resolverImagenesSitio(bloquesImagenes)
  const clientesAtendidos = extraerNumeroPositivo(cfg.nosotros.estadisticas[0]?.valor, 2500)

  const certificaciones: readonly CertificacionItem[] = [
    {
      logo: imgs['cert-pro-integridad'].src,
      logoAlt: 'Pro Integridad Empresas',
      titulo: 'Pro Integridad Empresas',
      descripcion: 'Ser parte del Programa de Integridad Empresarial significa que Ruiz Inmobiliaria adopta',
      destacados: [
        { texto: ' principios', negrita: true },
        { texto: ' de ', negrita: false },
        { texto: 'ética', negrita: true },
        { texto: ' corporativa, ', negrita: false },
        { texto: 'transparencia', negrita: true },
        {
          texto:
            ' y responsabilidad social. Este distintivo respalda que nuestras decisiones, contratos y relaciones comerciales se rigen por valores sólidos y prácticas íntegras.',
          negrita: false,
        },
      ],
    },
    {
      logo: '/marca/afiliaciones/ampi.png',
      logoAlt: 'AMPI',
      titulo: 'AMPI (Asociación Mexicana de Profesionales Inmobiliarios)',
      descripcion:
        'Esta afiliación refleja que operamos bajo estándares profesionales, éticos y legales reconocidos a nivel nacional. AMPI agrupa a los',
      destacados: [
        { texto: ' profesionales', negrita: true },
        { texto: ' inmobiliarios que se comprometen con la ', negrita: false },
        { texto: 'capacitación', negrita: true },
        { texto: ' continua, la transparencia y las mejores ', negrita: false },
        { texto: 'prácticas', negrita: true },
        { texto: ' del sector.', negrita: false },
      ],
    },
    {
      logo: '/marca/afiliaciones/camara-comercio-gdl.png',
      logoAlt: 'Cámara de Comercio de Guadalajara',
      titulo: 'Cámara de Comercio de Guadalajara',
      descripcion: 'Nuestra afiliación a la Cámara de Comercio de Guadalajara nos',
      destacados: [
        { texto: ' integra', negrita: true },
        { texto: ' a una comunidad empresarial ', negrita: false },
        { texto: 'formal', negrita: true },
        { texto: ', ', negrita: false },
        { texto: 'establecida', negrita: true },
        { texto: ' y ', negrita: false },
        { texto: 'reconocida', negrita: true },
        {
          texto: '. Esto nos permite mantenernos actualizados, conectados con el entorno económico y ',
          negrita: false,
        },
        { texto: 'comprometidos', negrita: true },
        { texto: ' con el ', negrita: false },
        { texto: 'desarrollo', negrita: true },
        { texto: ' ordenado del sector inmobiliario.', negrita: false },
      ],
    },
    {
      logo: '/marca/afiliaciones/contraloria-jalisco.png',
      logoAlt: 'Contraloría del Estado de Jalisco',
      titulo: 'Contraloría del Estado',
      descripcion: 'Nuestra relación con la Contraloría del Estado refleja que operamos bajo lineamientos claros de',
      destacados: [
        { texto: ' legalidad', negrita: true },
        { texto: ', ', negrita: false },
        { texto: 'cumplimiento', negrita: true },
        { texto: ' normativo y buenas prácticas administrativas. Esto ', negrita: false },
        { texto: 'garantiza', negrita: true },
        {
          texto:
            ' que nuestros procesos se conduzcan de manera responsable y alineada con las regulaciones estatales vigentes.',
          negrita: false,
        },
      ],
    },
  ]

  return (
    <main className="w-full bg-fondo">
      {/* 1. Hero "CERT RI / RESPALDADO CON RESULTADOS" */}
      <section className="relative h-[82vh] min-h-[620px] max-h-[820px] w-full overflow-hidden bg-oscuro">
        <img
          src={imgs['hero-cert-ri'].src}
          alt=""
          aria-hidden="true"
          className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-black/45 to-black/65" />

        {/* Flechas laterales */}
        <div className="animar-hero-fade-ri ri-delay-600 pointer-events-none absolute inset-0 z-20 mx-auto hidden max-w-[1440px] items-center justify-between px-12 md:flex lg:px-20">
          <Link
            href="/nosotros"
            aria-label="Página anterior: Conoce RI"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:-translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M20 4L4 24l16 20" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <Link
            href="/soporte"
            aria-label="Página siguiente: Contacto"
            className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M4 4l16 20L4 44" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>

        <div className="relative z-10 mx-auto flex size-full max-w-[1440px] flex-col items-center justify-center px-5 pt-16 text-center">
          <h1 className="animar-hero-ri font-normal">
            <span className="block text-5xl leading-none font-bold text-acento sm:text-7xl md:text-8xl lg:text-[116px]">
              CERT RI
            </span>
            <span className="mt-3 block text-lg leading-tight text-sobre-marca sm:text-2xl md:text-4xl lg:text-5xl">
              RESPALDADO CON <strong className="font-semibold">RESULTADOS</strong>
            </span>
          </h1>
        </div>
      </section>

      {/* 2. Intro + Banner institucional */}
      <section className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-12 px-5 py-16 md:px-12 md:py-20 lg:px-20">
        <RevelarScroll direccion="arriba" className="max-w-[1040px]">
          <p className="text-center text-lg leading-relaxed font-medium text-oscuro md:text-2xl">
            El trabajo honrado, duro y constante nos ha dado la dicha de haber estado involucrados de diversas formas en
            más de quince desarrollos.
            <br />
            Hemos brindado atención y servicio a más de{' '}
            <strong className="cifra font-bold text-marca-fuerte">{clientesAtendidos.toLocaleString('es-MX')}</strong>{' '}
            clientes.
          </p>
        </RevelarScroll>

        <RevelarScroll direccion="arriba" retardo={100} className="w-full overflow-hidden rounded-2xl shadow-md">
          <img
            src={imgs['cert-banner'].src}
            alt={imgs['cert-banner'].alt}
            loading="lazy"
            className="h-[240px] w-full object-cover md:h-[390px]"
          />
        </RevelarScroll>
      </section>

      {/* 3. Banda dorada */}
      <section className="w-full bg-acento px-6 py-10 md:px-16 md:py-14">
        <RevelarScroll direccion="arriba" className="mx-auto max-w-[1200px] text-center text-texto">
          <p className="text-xl font-semibold sm:text-3xl">Contamos con</p>
          <p className="mt-1 text-3xl leading-tight font-bold sm:text-5xl lg:text-6xl">certificación y respaldo</p>
          <p className="mt-2 text-base font-medium sm:text-xl lg:text-2xl">
            de diversas instituciones para dar confianza en todos nuestros tratos.
          </p>
        </RevelarScroll>
      </section>

      {/* 4. Tarjetas de las 4 instituciones */}
      <section className="mx-auto flex w-full max-w-[1360px] flex-col gap-8 px-5 py-16 md:gap-10 md:px-12 md:py-20 lg:px-20">
        {certificaciones.map((cert) => (
          <RevelarScroll key={cert.titulo} direccion="arriba">
            <article className="flex flex-col items-center gap-6 rounded-2xl border border-borde bg-superficie p-6 shadow-xs transition-shadow duration-300 hover:shadow-lg md:flex-row md:gap-10 md:p-10">
              <div className="flex h-28 w-[220px] shrink-0 items-center justify-center md:h-32 md:w-[260px]">
                <img
                  src={cert.logo}
                  alt={cert.logoAlt}
                  loading="lazy"
                  className="max-h-full max-w-full object-contain"
                />
              </div>

              <div className="flex-1 text-oscuro">
                <h2 className="text-xl leading-tight font-bold md:text-3xl">{cert.titulo}</h2>
                <p className="mt-3 text-base leading-relaxed md:text-xl">
                  <span className="font-normal">{cert.descripcion}</span>
                  {cert.destacados.map((d, i) => (
                    <span key={i} className={d.negrita ? 'font-semibold text-texto' : 'font-normal'}>
                      {d.texto}
                    </span>
                  ))}
                </p>
              </div>
            </article>
          </RevelarScroll>
        ))}
      </section>

      {/* 5. Cierre de confianza */}
      <section className="w-full border-t border-borde bg-papel px-5 py-16 md:px-12 md:py-22">
        <RevelarScroll direccion="arriba" className="mx-auto max-w-[1060px] space-y-6 text-center text-oscuro">
          <h2 className="text-3xl leading-tight font-bold text-marca-fuerte md:text-5xl">
            ¿Qué significa esto para nuestros clientes?
          </h2>
          <p className="text-base leading-relaxed font-medium md:text-2xl">
            Significa que <strong className="font-semibold">tu inversión</strong> está{' '}
            <strong className="font-semibold">respaldada</strong> por una empresa{' '}
            <strong className="font-semibold">formal</strong>, que opera con responsabilidad, cumple con sus
            obligaciones y se somete a estándares institucionales.
          </p>
          <p className="text-base leading-relaxed font-medium md:text-2xl">
            En Ruiz Inmobiliaria, cada terreno representa más que una propiedad: representa seguridad, claridad y
            tranquilidad para tu patrimonio. Invertir con <strong className="font-semibold">confianza</strong> también es
            parte de tu legado.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
            <Link href="/desarrollos" className="btn-ri-dorado px-7 py-3.5 text-sm sm:text-base">
              <span>Explorar nuestros proyectos</span>
              <IconoFlecha className="size-4" />
            </Link>
            <Link href="/soporte" className="btn-ri-contorno px-7 py-3.5 text-sm sm:text-base">
              <span>Hablar con un asesor</span>
            </Link>
          </div>
        </RevelarScroll>
      </section>
    </main>
  )
}
