import type { Metadata } from 'next'
import { infra, listarDesarrollosPublicos, obtenerConfiguracionPublica } from '@ruiz/operaciones'

export const metadata: Metadata = {
  title: 'Financiamiento directo',
  description: 'Simula enganche y mensualidades fijas sin intereses para tu terreno patrimonial en Ruiz Inmobiliaria.',
}
import { IconoFlecha } from '@ruiz/ui'
import Link from 'next/link'
import { SimuladorFinanciamiento } from '@/componentes/simulador-financiamiento'

const MODALIDADES = [
  {
    codigo: 'CONTADO',
    titulo: 'Pago de contado patrimonial',
    enganche: 'Liquidación directa',
    tasa: '0% interés',
    descripcion: 'Escrituración prioritaria, cálculo exacto por metro cuadrado y condiciones preferenciales documentadas en contrato.',
  },
  {
    codigo: 'DIRECTO 0%',
    titulo: 'Plan directo sin intereses',
    enganche: 'Desde 10% – 30% enganche',
    tasa: '12 a 36 meses · 0% interés',
    descripcion: 'Amortización congelada al centavo en mensualidades fijas sin costos financieros ocultos ni avales bancarios.',
  },
  {
    codigo: 'AMPLIADO',
    titulo: 'Esquema a mediano plazo',
    enganche: 'Enganche flexible por desarrollo',
    tasa: '48 a 72 meses',
    descripcion: 'Cuotas mensuales adaptables para proyectar la construcción de tu vivienda mientras el fraccionamiento consolida plusvalía.',
  },
] as const

const PASOS_COMPRA = [
  { num: '01', titulo: 'Cotiza y elige lote', detalle: 'Explora disponibilidad real y calcula tu plan en el simulador.' },
  { num: '02', titulo: 'Apartado en línea', detalle: 'Bloquea tu terreno mediante cobro cifrado con Quentli.' },
  { num: '03', titulo: 'Contrato auditable', detalle: 'Revisa el contrato PDF con condiciones congeladas al centavo.' },
  { num: '04', titulo: 'Seguimiento 24/7', detalle: 'Consulta tus cuotas y descarga recibos PDF desde tu Portal.' },
] as const

export default async function PaginaFinanciamiento() {
  const { db } = infra()
  const [desarrollos, cfg] = await Promise.all([listarDesarrollosPublicos(db, new Date()), obtenerConfiguracionPublica(db)])

  return (
    <main>
      <section className="relative overflow-hidden border-b border-oscuro-suave bg-oscuro pt-28 pb-14 text-sobre-marca">
        <img
          src="/imagenes/arquitectura-fintech.jpg"
          alt={`Simulación financiera patrimonial en ${cfg.identidad.nombreComercial}`}
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-48"
        />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-oscuro/92 via-oscuro/72 to-oscuro/45" />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-xs font-bold tracking-[0.22em] text-acento uppercase">Transparencia financiera al centavo</p>
          <h1 className="sombra-texto-hero mt-2 text-3xl font-bold tracking-tight uppercase sm:text-5xl">
            {cfg.financiamiento.titulo}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-sobre-marca/85 sm:text-base">
            {cfg.financiamiento.subtitulo}
          </p>
        </div>
      </section>

      <section className="bg-fondo py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SimuladorFinanciamiento desarrollos={desarrollos} />
        </div>
      </section>

      <section className="border-y border-borde bg-superficie-tenue py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-xs font-bold tracking-widest text-botanico uppercase">Opciones claras</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-texto uppercase sm:text-3xl">
            Modalidades comerciales de inversión
          </h2>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {MODALIDADES.map((m) => (
              <article key={m.codigo} className="flex flex-col justify-between border-t-2 border-oscuro border-r border-b border-l border-borde bg-superficie p-6 sombra-tarjeta">
                <div className="space-y-3">
                  <span className="inline-block bg-oscuro px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-acento uppercase">
                    {m.codigo}
                  </span>
                  <h3 className="text-lg font-bold text-texto uppercase">{m.titulo}</h3>
                  <p className="text-xs font-bold text-botanico uppercase">{m.enganche} · {m.tasa}</p>
                  <p className="text-sm leading-relaxed text-tenue">{m.descripcion}</p>
                </div>
                <div className="mt-6 border-t border-borde pt-4">
                  <Link href="/desarrollos" className="text-xs font-bold text-editorial underline underline-offset-4 hover:text-marca-fuerte">
                    Ver lotes disponibles →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-fondo py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight text-texto uppercase sm:text-3xl">Proceso de formalización</h2>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PASOS_COMPRA.map((p) => (
              <div key={p.num} className="border-t-2 border-botanico bg-superficie-tenue p-5">
                <span className="cifra text-xl font-bold text-botanico">{p.num}</span>
                <h3 className="mt-3 text-sm font-bold text-texto uppercase">{p.titulo}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-tenue">{p.detalle}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border border-borde bg-superficie-tenue p-6">
            <div>
              <p className="text-sm font-bold text-texto uppercase">¿Necesitas una cotización personalizada por lote?</p>
              <p className="text-xs text-tenue">Escríbenos con el desarrollo de tu interés para preparar una corrida exacta.</p>
            </div>
            <Link href="/soporte" className="btn-tya px-6 py-3 text-xs tracking-wider uppercase">
              <span>Solicitar cotización</span>
              <IconoFlecha className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
