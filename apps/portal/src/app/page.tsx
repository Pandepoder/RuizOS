import type { Metadata } from 'next'
import {
  infra,
  listarBloquesPublicos,
  listarDesarrollosPublicos,
  listarNoticiasPublicas,
  obtenerConfiguracionPublica,
} from '@ruiz/operaciones'
import {
  ContadorAnimado,
  IconoFlecha,
  IconoUbicacion,
  InsigniaLogoDesarrollo,
  MARCA,
  RevelarScroll,
  logoDeDesarrollo,
} from '@ruiz/ui'
import Link from 'next/link'
import { editorialDeDesarrollo } from '@/lib/editorial-desarrollos'
import { resolverImagenesSitio } from '@/lib/imagenes-webri'

export const metadata: Metadata = {
  title: 'Ruiz Inmobiliaria · Terrenos y desarrollos patrimoniales en Jalisco',
  description:
    'Inversión inmobiliaria en Jalisco: proyectos residenciales, alianzas estratégicas, planes accesibles sin complicaciones y portal de clientes.',
}

function formatoMxn(centavos: number): string {
  return (centavos / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

function extraerNumeroPositivo(valor: string | undefined, respaldo: number): number {
  const digitos = (valor ?? '').replace(/\D/g, '')
  const parsed = Number.parseInt(digitos, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : respaldo
}

export default async function Inicio() {
  const { db } = infra()
  const [desarrollos, cfg, noticiasDb, bloquesImagenes, bloquesFaqs] = await Promise.all([
    listarDesarrollosPublicos(db, new Date()),
    obtenerConfiguracionPublica(db),
    listarNoticiasPublicas(db),
    listarBloquesPublicos(db, 'hero_slide'),
    listarBloquesPublicos(db, 'faq'),
  ])

  const imgs = resolverImagenesSitio(bloquesImagenes)
  const clientesAtendidos = extraerNumeroPositivo(cfg.nosotros.estadisticas[0]?.valor, 2500)
  const proyectosActivos = extraerNumeroPositivo(cfg.nosotros.estadisticas[1]?.valor, Math.max(10, desarrollos.length))
  const totalDisponibles = desarrollos.reduce((acc, d) => acc + d.lotesDisponibles, 0)
  const noticiasDestacadas = cfg.portada.mostrarNoticias ? noticiasDb.slice(0, 3) : []

  return (
    <main id="inicio" className="w-full bg-fondo">
      {/* 1. Hero Full-Bleed de webRi con corona dorada animada y titular editable desde CMS */}
      <section className="relative h-[88vh] min-h-[640px] max-h-[860px] w-full overflow-hidden bg-oscuro">
        <img
          src={imgs['hero-inicio'].src}
          alt=""
          aria-hidden="true"
          className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="ri-hero-tint-dorado pointer-events-none absolute inset-0" />
        <div aria-hidden="true" className="ri-hero-velo-oscuro pointer-events-none absolute inset-0" />

        {/* Flecha lateral hacia Proyectos (como en webRi) */}
        <div className="animar-hero-fade-ri ri-delay-900 pointer-events-none absolute inset-0 z-20 mx-auto hidden max-w-[1440px] items-center justify-end px-12 md:flex lg:px-20">
          <Link
            href="/desarrollos"
            aria-label="Ir a Nuestros Proyectos"
            className="pointer-events-auto inline-flex items-center justify-center rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:translate-x-1 hover:text-acento"
          >
            <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
              <path d="M4 4l16 20L4 44" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>

        {/* Corona dorada oficial centrada con entrada suave + titular editable desde /configuracion */}
        <div className="relative z-10 flex size-full flex-col items-center justify-center gap-6 px-6 pt-20 pb-16 text-center">
          <img
            src={MARCA.corona}
            alt="Corona de Ruiz Inmobiliaria"
            width={561}
            height={378}
            className="animar-corona-ri h-auto max-h-[34vh] w-[175px] object-contain drop-shadow-[0_14px_34px_rgba(0,0,0,0.55)] sm:w-[225px] md:w-[265px]"
          />
          <h1 className="animar-hero-ri ri-delay-250 sombra-texto-hero max-w-3xl text-lg font-medium tracking-[0.12em] text-sobre-marca uppercase sm:text-xl md:text-2xl">
            {cfg.portada.tituloHero}
          </h1>
        </div>

        <div className="animar-hero-fade-ri ri-delay-900 absolute inset-x-0 bottom-7 z-20 flex justify-center">
          <a
            href="#oportunidad"
            className="inline-flex items-center gap-2 rounded-full border border-sobre-marca/30 bg-oscuro/45 px-5 py-2 text-xs font-medium tracking-[0.18em] text-sobre-marca uppercase backdrop-blur-xs transition-colors hover:border-acento hover:text-acento"
          >
            <span>Explorar</span>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="size-3.5">
              <path d="M5 7.5l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
      </section>

      {/* 2. Sección GrowthOpportunity exacta de webRi (3 columnas editoriales) */}
      <section
        id="oportunidad"
        className="mx-auto grid w-full max-w-[1440px] items-center gap-14 px-5 py-16 md:px-12 md:py-24 lg:grid-cols-[1.15fr_0.75fr_1.15fr] lg:gap-12 lg:px-20"
      >
        {/* Columna 1: Construimos contigo / Juntos crecemos */}
        <RevelarScroll direccion="arriba" className="flex flex-col items-center gap-8 text-center lg:gap-12">
          <div>
            <h2 className="ri-h3 px-2">Construimos contigo.</h2>
            <p className="ri-h3-strong px-2 text-acento">Juntos crecemos.</p>
            <p className="ri-body-lg mx-auto mt-6 max-w-[34ch] px-2">
              Aporta tu terreno y nosotros <strong className="font-semibold text-oscuro">aportamos</strong> el
              desarrollo, la estructura, la comercialización y el proceso legal.
            </p>
            <div className="mt-6">
              <Link
                href="/alianzas"
                className="btn-ri-contorno px-5 py-2.5 text-xs tracking-wider uppercase"
              >
                <span>Conoce Alianzas RI</span>
                <IconoFlecha className="size-3.5" />
              </Link>
            </div>
          </div>

          <div className="h-[104px] w-full overflow-hidden rounded-2xl shadow-xs">
            <img
              src={imgs['inicio-construimos'].src}
              alt={imgs['inicio-construimos'].alt}
              loading="lazy"
              className="size-full object-cover"
            />
          </div>
        </RevelarScroll>

        {/* Columna 2: Contadores animados */}
        <RevelarScroll direccion="arriba" retardo={100} className="grid grid-cols-2 gap-8 lg:grid-cols-1 lg:gap-14">
          <div className="flex flex-col items-center justify-center gap-3.5 text-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="size-14 text-oscuro">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="max-w-[205px] text-lg font-medium leading-snug text-oscuro sm:text-2xl">
              Clientes que confían en nosotros
            </p>
            <p className="text-3xl font-semibold text-oscuro sm:text-4xl">
              <ContadorAnimado valor={clientesAtendidos} sufijo="+" />
            </p>
          </div>

          <div className="flex flex-col items-center justify-center gap-3.5 text-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="size-14 text-oscuro">
              <path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M5 21h14" strokeLinecap="round" />
            </svg>
            <p className="max-w-[205px] text-lg font-medium leading-snug text-oscuro sm:text-2xl">
              Proyectos activos
            </p>
            <p className="text-3xl font-semibold text-oscuro sm:text-4xl">
              <ContadorAnimado valor={proyectosActivos} duracionMs={1200} />
            </p>
          </div>
        </RevelarScroll>

        {/* Columna 3: Enganches accesibles y planes flexibles */}
        <RevelarScroll direccion="arriba" retardo={200} className="flex flex-col items-center gap-8 text-center lg:gap-10">
          <div className="h-[104px] w-full overflow-hidden rounded-2xl shadow-xs">
            <img
              src={imgs['inicio-planes'].src}
              alt={imgs['inicio-planes'].alt}
              loading="lazy"
              className="size-full object-cover"
            />
          </div>

          <h3 className="px-2 text-2xl font-medium leading-snug text-oscuro sm:text-3xl lg:text-[34px] lg:leading-tight">
            Enganches <span className="font-semibold text-marca-fuerte">accesibles</span> y planes{' '}
            <span className="font-semibold text-marca-fuerte">flexibles</span>. Haz crecer tu patrimonio sin
            complicaciones.
          </h3>

          <div className="flex flex-col items-center justify-center gap-2">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true" className="size-16 text-acento">
              <path d="M20 6 9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="text-xl font-bold leading-tight text-oscuro sm:text-2xl">
              PLANES <span className="text-marca-fuerte">DESDE</span>
            </p>
            <p className="cifra text-4xl font-bold leading-none text-marca-fuerte sm:text-5xl">$2,800</p>
            <p className="text-xl font-bold text-marca-fuerte sm:text-2xl">MXN</p>
            <p className="text-sm font-semibold tracking-widest text-oscuro uppercase">MENSUALES</p>
            <Link href="/financiamiento" className="btn-ri-dorado mt-3 px-6 py-2.5 text-sm">
              <span>Simular mi plan</span>
              <IconoFlecha className="size-4" />
            </Link>
          </div>
        </RevelarScroll>
      </section>

      {/* 3. Desarrollos activos en vivo (conectados a PostgreSQL y planos SVG) */}
      <section id="desarrollos" className="w-full border-y border-borde bg-papel py-16 md:py-22">
        <div className="mx-auto max-w-[1440px] px-5 md:px-12 lg:px-20">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">
                Disponibilidad en tiempo real · {totalDisponibles} lotes disponibles
              </p>
              <h2 className="ri-h3-strong">
                Explora nuestros <span className="text-marca-fuerte">proyectos activos</span>
              </h2>
            </div>

            <Link href="/desarrollos" className="btn-ri-dorado px-6 py-3 text-sm">
              <span>Ver todos los proyectos</span>
              <IconoFlecha className="size-4" />
            </Link>
          </div>

          {desarrollos.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-borde bg-superficie p-10 text-center text-sm text-tenue">
              Próximamente publicaremos nuevos desarrollos disponibles.
            </div>
          ) : (
            <ul aria-label="Desarrollos activos" className="mt-10 grid gap-7 md:grid-cols-2 lg:grid-cols-3">
              {desarrollos.map((d) => {
                const editorial = editorialDeDesarrollo(d)
                const portada = editorial.galeria[0]
                const logoDesarrollo = logoDeDesarrollo(d)
                return (
                  <li key={d.id} className="flex">
                    <article className="tarjeta-interactiva flex w-full flex-col overflow-hidden rounded-2xl border border-borde bg-superficie sombra-tarjeta">
                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-oscuro">
                        {portada ? (
                          <img
                            src={portada.src}
                            alt={portada.alt}
                            loading="lazy"
                            className="size-full object-cover transition-transform duration-500 hover:scale-105"
                          />
                        ) : null}
                        <span className="absolute top-3.5 left-3.5 rounded-full bg-oscuro/90 px-3 py-1 text-xs font-semibold text-acento backdrop-blur-xs">
                          {d.lotesDisponibles > 0 ? 'Disponible' : 'Lista de espera'}
                        </span>
                        {logoDesarrollo ? (
                          <InsigniaLogoDesarrollo
                            logo={logoDesarrollo}
                            tamano="sm"
                            className="absolute right-3 bottom-3"
                          />
                        ) : null}
                      </div>

                      <div className="flex flex-1 flex-col justify-between gap-5 p-6">
                        <div className="space-y-2">
                          <p className="text-xs font-semibold tracking-wider text-marca-fuerte uppercase">
                            {d.tipo ?? 'Desarrollo residencial'}
                          </p>
                          <h3 className="text-xl font-bold text-oscuro">
                            <Link href={`/desarrollos/${d.id}`} className="transition-colors hover:text-marca-fuerte">
                              {d.nombre}
                            </Link>
                          </h3>
                          {d.ubicacion ? (
                            <p className="flex items-center gap-1.5 text-sm text-tenue">
                              <IconoUbicacion className="size-4 shrink-0 text-marca-fuerte" />
                              <span>{d.ubicacion}</span>
                            </p>
                          ) : null}
                          {d.descripcion ? (
                            <p className="line-clamp-2 text-sm leading-relaxed text-texto/80">{d.descripcion}</p>
                          ) : null}
                        </div>

                        <div className="space-y-4">
                          <dl className="grid grid-cols-3 gap-2 border-t border-borde pt-4 text-sm">
                            <div>
                              <dt className="text-xs text-tenue">Disponibles</dt>
                              <dd className="cifra font-bold text-oscuro">{d.lotesDisponibles}</dd>
                            </div>
                            <div>
                              <dt className="text-xs text-tenue">Desde</dt>
                              <dd className="cifra font-bold text-oscuro">
                                {d.precioDesdeCentavos === null ? 'Consultar' : formatoMxn(d.precioDesdeCentavos)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-tenue">Apartado</dt>
                              <dd className="cifra font-bold text-marca-fuerte">
                                {formatoMxn(d.montoApartadoCentavos)}
                              </dd>
                            </div>
                          </dl>

                          <Link
                            href={`/desarrollos/${d.id}`}
                            className="btn-ri-dorado w-full px-5 py-2.5 text-sm"
                          >
                            <span>Ver plano y lotes</span>
                            <IconoFlecha className="size-4" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* 4. Ecosistema institucional: Alianzas, Conoce RI y Cert RI */}
      <section className="mx-auto w-full max-w-[1440px] px-5 py-16 md:px-12 md:py-22 lg:px-20">
        <div className="grid gap-6 md:grid-cols-3">
          <Link
            href="/alianzas"
            className="tarjeta-funcion group flex flex-col justify-between gap-5 rounded-2xl border border-borde bg-superficie p-7"
          >
            <div className="space-y-2.5">
              <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">Propietarios de terreno</p>
              <h2 className="text-2xl font-bold text-oscuro">Alianzas que construyen legado</h2>
              <p className="text-sm leading-relaxed text-tenue">
                Transforma tu terreno en un desarrollo lotificado con estructura legal, branding y estrategia comercial.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-oscuro group-hover:text-marca-fuerte">
              <span>Conocer el modelo</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-4" />
            </span>
          </Link>

          <Link
            href="/nosotros"
            className="tarjeta-funcion group flex flex-col justify-between gap-5 rounded-2xl border border-borde bg-superficie p-7"
          >
            <div className="space-y-2.5">
              <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">50 años de tradición</p>
              <h2 className="text-2xl font-bold text-oscuro">Conoce RI · Sobre nosotros</h2>
              <p className="text-sm leading-relaxed text-tenue">
                Nuestra historia familiar en Jalisco, nuestros valores, el equipo directivo y el legado de don Javier Ruiz.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-oscuro group-hover:text-marca-fuerte">
              <span>Leer nuestra historia</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-4" />
            </span>
          </Link>

          <Link
            href="/cert-ri"
            className="tarjeta-funcion group flex flex-col justify-between gap-5 rounded-2xl border border-borde bg-superficie p-7"
          >
            <div className="space-y-2.5">
              <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">Respaldo formal</p>
              <h2 className="text-2xl font-bold text-oscuro">Cert RI · Respaldado con resultados</h2>
              <p className="text-sm leading-relaxed text-tenue">
                Pro Integridad Empresas, AMPI, Cámara de Comercio de Guadalajara y Contraloría del Estado de Jalisco.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-oscuro group-hover:text-marca-fuerte">
              <span>Ver certificaciones</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-4" />
            </span>
          </Link>
        </div>

        {/* Noticias CMS opcionales cuando hay publicaciones */}
        {noticiasDestacadas.length > 0 ? (
          <div className="mt-16 border-t border-borde pt-14">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">Actualizaciones</p>
                <h2 className="mt-1 text-2xl font-bold text-oscuro sm:text-3xl">Noticias y avances</h2>
              </div>
              <Link href="/noticias" className="text-sm font-semibold text-marca-fuerte hover:underline">
                Ver todas las noticias →
              </Link>
            </div>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {noticiasDestacadas.map((n) => (
                <article key={n.slug} className="overflow-hidden rounded-2xl border border-borde bg-superficie sombra-tarjeta">
                  <div className="aspect-[16/10] bg-oscuro">
                    <img
                      src={n.imagenUrl ?? imgs['hero-proyectos'].src}
                      alt={n.titulo}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                  <div className="space-y-2 p-5">
                    <p className="text-xs font-semibold text-marca-fuerte uppercase">
                      {n.medio} · {n.fechaPublicacion}
                    </p>
                    <h3 className="text-base font-bold text-oscuro">{n.titulo}</h3>
                    <p className="line-clamp-2 text-sm text-tenue">{n.resumen}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}

        {/* FAQs editables desde CMS si el admin configuró bloques faq */}
        {bloquesFaqs.length > 0 ? (
          <div className="mt-16 border-t border-borde pt-14">
            <h2 className="text-center text-2xl font-bold text-oscuro sm:text-3xl">Preguntas frecuentes</h2>
            <div className="mx-auto mt-8 grid max-w-4xl gap-3">
              {bloquesFaqs.map((b) => (
                <details key={b.clave} className="rounded-2xl border border-borde bg-superficie p-5">
                  <summary className="cursor-pointer font-semibold text-oscuro">
                    {String(b.datos.pregunta ?? '')}
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-tenue">{String(b.datos.respuesta ?? '')}</p>
                </details>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </main>
  )
}
