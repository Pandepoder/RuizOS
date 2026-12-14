import type { Metadata } from 'next'
import {
  infra,
  listarBloquesPublicos,
  listarDesarrollosPublicos,
  obtenerConfiguracionPublica,
} from '@ruiz/operaciones'
import { IconoFlecha, RevelarScroll } from '@ruiz/ui'
import Link from 'next/link'
import { SimuladorFinanciamiento } from '@/componentes/simulador-financiamiento'
import { resolverImagenesSitio } from '@/lib/imagenes-webri'

export const metadata: Metadata = {
  title: 'Financiamiento directo',
  description:
    'Simula enganche y mensualidades fijas sin intereses para tu terreno patrimonial en Ruiz Inmobiliaria.',
}

const MODALIDADES = [
  {
    codigo: 'CONTADO',
    titulo: 'Pago de contado patrimonial',
    enganche: 'Liquidación directa',
    tasa: '0 % interés',
    descripcion:
      'Escrituración prioritaria, cálculo exacto por metro cuadrado y condiciones preferenciales documentadas en contrato.',
  },
  {
    codigo: 'DIRECTO 0 %',
    titulo: 'Plan directo sin intereses',
    enganche: 'Desde 10 % – 30 % enganche',
    tasa: '12 a 36 meses · 0 % interés',
    descripcion:
      'Amortización congelada al centavo en mensualidades fijas sin costos financieros ocultos ni avales bancarios.',
  },
  {
    codigo: 'AMPLIADO',
    titulo: 'Esquema a mediano plazo',
    enganche: 'Enganche flexible por desarrollo',
    tasa: '48 a 72 meses',
    descripcion:
      'Cuotas mensuales adaptables para proyectar la construcción de tu vivienda mientras el fraccionamiento consolida plusvalía.',
  },
] as const

export default async function PaginaFinanciamiento() {
  const { db } = infra()
  const [desarrollos, cfg, bloquesImagenes] = await Promise.all([
    listarDesarrollosPublicos(db, new Date()),
    obtenerConfiguracionPublica(db),
    listarBloquesPublicos(db, 'hero_slide'),
  ])
  const imgs = resolverImagenesSitio(bloquesImagenes)

  return (
    <main className="w-full bg-fondo">
      {/* 1. Hero editorial armonizado con webRi */}
      <section className="relative h-[66vh] min-h-[480px] max-h-[640px] w-full overflow-hidden bg-oscuro">
        <img
          src={imgs['inicio-planes'].src}
          alt=""
          aria-hidden="true"
          className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
        />
        <div aria-hidden="true" className="ri-hero-tint-dorado pointer-events-none absolute inset-0" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-black/50 to-black/75" />

        <div className="relative z-10 mx-auto flex size-full max-w-[1320px] flex-col items-center justify-center gap-4 px-5 pt-16 text-center">
          <p className="text-xs font-bold tracking-[0.22em] text-acento uppercase">
            Transparencia financiera al centavo
          </p>
          <h1 className="animar-hero-ri text-4xl leading-tight font-bold text-sobre-marca sm:text-5xl md:text-6xl lg:text-7xl">
            {cfg.financiamiento.titulo}
          </h1>
          <p className="animar-hero-ri ri-delay-250 max-w-2xl text-sm leading-relaxed text-sobre-marca/90 sm:text-base md:text-lg">
            {cfg.financiamiento.subtitulo}
          </p>
        </div>
      </section>

      {/* 2. Simulador interactivo conectado a desarrollos reales */}
      <section className="bg-fondo py-14 md:py-18">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <SimuladorFinanciamiento desarrollos={desarrollos} />
        </div>
      </section>

      {/* 3. Modalidades de inversión */}
      <section className="border-y border-borde bg-papel py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <p className="text-xs font-bold tracking-[0.2em] text-marca-fuerte uppercase">Opciones claras</p>
          <h2 className="ri-h3-strong mt-1">
            Modalidades comerciales de <span className="text-marca-fuerte">inversión</span>
          </h2>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {MODALIDADES.map((m) => (
              <RevelarScroll key={m.codigo} direccion="arriba">
                <article className="flex h-full flex-col justify-between rounded-2xl border border-borde bg-superficie p-7 sombra-tarjeta transition-shadow duration-300 hover:shadow-lg">
                  <div className="space-y-3">
                    <span className="inline-block rounded-full bg-oscuro px-3 py-1 text-xs font-bold tracking-wider text-acento uppercase">
                      {m.codigo}
                    </span>
                    <h3 className="text-lg font-bold text-oscuro">{m.titulo}</h3>
                    <p className="text-xs font-bold tracking-wide text-marca-fuerte uppercase">
                      {m.enganche} · {m.tasa}
                    </p>
                    <p className="text-sm leading-relaxed text-tenue">{m.descripcion}</p>
                  </div>
                  <div className="mt-6 border-t border-borde pt-4">
                    <Link
                      href="/desarrollos"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-oscuro transition-colors hover:text-marca-fuerte"
                    >
                      <span>Ver lotes disponibles</span>
                      <IconoFlecha className="size-3.5" />
                    </Link>
                  </div>
                </article>
              </RevelarScroll>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Pasos desde CMS + CTA a Contacto */}
      <section className="bg-fondo py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <h2 className="ri-h3-strong">Proceso de formalización</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {cfg.financiamiento.pasos.map((p, idx) => (
              <div key={p.titulo} className="rounded-2xl border border-borde bg-papel/75 p-6">
                <span className="cifra inline-flex size-9 items-center justify-center rounded-xl bg-acento text-sm font-bold text-texto">
                  0{idx + 1}
                </span>
                <h3 className="mt-4 text-base font-bold text-oscuro">{p.titulo}</h3>
                <p className="mt-2 text-sm leading-relaxed text-tenue">{p.detalle}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-borde bg-papel p-7">
            <div className="space-y-1">
              <p className="text-base font-bold text-oscuro">¿Necesitas una cotización personalizada por lote?</p>
              <p className="text-sm text-tenue">
                Escríbenos con el desarrollo de tu interés para preparar una corrida exacta.
              </p>
            </div>
            <Link href="/soporte" className="btn-ri-dorado px-7 py-3 text-sm">
              <span>Solicitar cotización</span>
              <IconoFlecha className="size-4" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
