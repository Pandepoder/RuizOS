import { infra, listarNoticiasPublicas, obtenerConfiguracionPublica } from '@ruiz/operaciones'
import { IconoFlecha } from '@ruiz/ui'
import type { Metadata } from 'next'
import Link from 'next/link'
import { TableroNoticias } from '@/componentes/tablero-noticias'
import { type CategoriaNoticia, NOTICIAS_RUIZ, type NoticiaRuiz } from '@/lib/editorial-desarrollos'

export const metadata: Metadata = {
  title: 'Noticias y avances',
  description: 'Comunicados de urbanización, avances técnicos de obra y análisis patrimonial.',
}

const CATEGORIAS_VALIDAS = new Set<CategoriaNoticia>(['Avance de obra', 'Urbanismo', 'Certeza jurídica', 'Plusvalía'])

function normalizarCategoria(c: string): CategoriaNoticia {
  return CATEGORIAS_VALIDAS.has(c as CategoriaNoticia) ? (c as CategoriaNoticia) : 'Urbanismo'
}

export default async function PaginaNoticias() {
  const { db } = infra()
  const [noticiasDb, cfg] = await Promise.all([listarNoticiasPublicas(db), obtenerConfiguracionPublica(db)])
  const noticias: NoticiaRuiz[] =
    noticiasDb.length > 0
      ? noticiasDb.map((n) => ({
          id: n.slug,
          categoria: normalizarCategoria(n.categoria),
          medio: n.medio,
          fecha: n.fechaPublicacion,
          titulo: n.titulo,
          resumen: n.resumen,
          contenido: n.contenido,
          imagen: n.imagenUrl ?? '/imagenes/noticia-urbanismo-jalisco.jpg',
        }))
      : NOTICIAS_RUIZ

  return (
    <main>
      <section className="relative overflow-hidden border-b border-oscuro-suave bg-oscuro pt-28 pb-14 text-sobre-marca">
        <img
          src="/imagenes/noticia-urbanismo-jalisco.jpg"
          alt="Urbanismo contemporáneo en desarrollos de Jalisco"
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-48"
        />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-oscuro/92 via-oscuro/72 to-oscuro/45" />

        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-xs font-bold tracking-[0.22em] text-acento uppercase">Sala editorial {cfg.identidad.nombreComercial}</p>
          <h1 className="sombra-texto-hero mt-2 text-3xl font-bold tracking-tight uppercase sm:text-5xl">Noticias y avances</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-sobre-marca/85 sm:text-base">
            Comunicados de urbanización, avances técnicos de obra, certeza jurídica y análisis patrimonial.
          </p>
        </div>
      </section>

      <section className="bg-fondo py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <TableroNoticias noticias={noticias} />
        </div>
      </section>

      <section className="border-t border-borde bg-superficie-tenue py-12">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <div className="space-y-1">
            <p className="text-xs font-bold tracking-widest text-botanico uppercase">¿Quieres conocer más de algún desarrollo?</p>
            <p className="text-lg font-bold text-texto uppercase">Agenda un recorrido presencial con nuestro equipo</p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs tracking-wider uppercase">
            <Link href="/desarrollos" className="btn-tya-outline px-6 py-3">
              Ver desarrollos
            </Link>
            <Link href="/soporte" className="btn-tya px-6 py-3">
              <span>Contactar asesor</span>
              <IconoFlecha className="size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
