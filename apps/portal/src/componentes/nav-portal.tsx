'use client'

import { IconoCerrar, IconoMenu, ProgresoScroll, cn } from '@ruiz/ui'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'

export interface EnlaceNavPortal {
  href: string
  etiqueta: string
}

const DESCRIPCION_PORTAL: Record<string, string> = {
  '/': 'Inicio institucional Ruiz Inmobiliaria',
  '/desarrollos': 'Nuestros proyectos, galería y planos interactivos de lotes',
  '/alianzas': 'Alianzas estratégicas para desarrollar tu terreno',
  '/nosotros': 'Historia familiar, misión, visión y equipo directivo',
  '/cert-ri': 'Certificaciones y respaldo institucional',
  '/financiamiento': 'Simulador mensual y planes directos sin banco',
  '/noticias': 'Novedades de obra, infraestructura y lanzamientos',
  '/home': 'Resumen ejecutivo de saldos, cuotas y avance patrimonial',
  '/mis-lotes': 'Contratos digitales PDF, estatus y detalle de escrituración',
  '/mis-pagos': 'Calendario exigible, pago en línea y recibos PDF',
  '/privacidad': 'Resguardo LFPDPPP, derechos ARCO y aviso vigente',
  '/soporte': 'Atención a clientes, citas y seguimiento de tickets',
  '/mi-perfil': 'Datos personales, beneficiarios y contraseña',
}

const RUTAS_HERO_TRANSPARENTE = new Set([
  '/',
  '/desarrollos',
  '/proyectos',
  '/alianzas',
  '/nosotros',
  '/conoce-ri',
  '/cert-ri',
  '/financiamiento',
  '/noticias',
  '/soporte',
  '/contacto',
])

export function CabeceraPortalCliente({
  children,
  autenticado = false,
}: {
  children: ReactNode
  autenticado?: boolean
}) {
  const ruta = usePathname()
  const esVistaHero =
    !autenticado && (RUTAS_HERO_TRANSPARENTE.has(ruta) || ruta.startsWith('/desarrollos/'))
  const [scrollAlto, setScrollAlto] = useState(false)

  useEffect(() => {
    const actualizar = () => setScrollAlto(window.scrollY >= 40)
    actualizar()
    window.addEventListener('scroll', actualizar, { passive: true })
    return () => window.removeEventListener('scroll', actualizar)
  }, [])

  return (
    <header
      className={cn(
        'z-40 w-full text-sobre-marca transition-all duration-300 ease-out',
        esVistaHero
          ? scrollAlto
            ? 'fixed inset-x-0 top-0 border-b border-sobre-marca/10 bg-oscuro/95 shadow-md backdrop-blur-md'
            : 'cabecera-hero-tya fixed inset-x-0 top-0'
          : 'sticky top-0 border-b border-sobre-marca/10 bg-oscuro shadow-sm',
      )}
    >
      {children}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5">
        <ProgresoScroll />
      </div>
    </header>
  )
}

export function NavPortal({
  enlaces,
  enlacesMovil,
  autenticado = false,
}: {
  enlaces: EnlaceNavPortal[]
  enlacesMovil?: EnlaceNavPortal[]
  autenticado?: boolean
}) {
  const ruta = usePathname()
  const [abierto, setAbierto] = useState(false)
  const refBoton = useRef<HTMLButtonElement>(null)
  const itemsMovil = enlacesMovil ?? enlaces

  useEffect(() => {
    if (!abierto) return
    document.documentElement.classList.add('ri-scroll-lock')
    const alTecla = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setAbierto(false)
        if (typeof window !== 'undefined') {
          window.requestAnimationFrame(() => refBoton.current?.focus())
        }
      }
    }
    window.addEventListener('keydown', alTecla)
    return () => {
      document.documentElement.classList.remove('ri-scroll-lock')
      window.removeEventListener('keydown', alTecla)
    }
  }, [abierto])

  const esActivo = (href: string) => (href === '/' ? ruta === '/' : ruta === href || ruta.startsWith(`${href}/`))

  return (
    <>
      <nav aria-label="Navegación principal" className="hidden items-center gap-5 lg:flex xl:gap-7">
        {enlaces.map((e) => {
          const activo = esActivo(e.href)
          return (
            <Link
              key={e.href}
              href={e.href}
              aria-current={activo ? 'page' : undefined}
              title={DESCRIPCION_PORTAL[e.href]}
              className={cn(
                'ri-nav-link py-1.5 text-sm whitespace-nowrap transition-opacity duration-200 hover:opacity-90',
                activo ? 'font-semibold text-acento' : 'font-normal text-sobre-marca hover:text-acento',
              )}
            >
              {e.etiqueta}
            </Link>
          )
        })}
      </nav>

      <button
        ref={refBoton}
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-controls="menu-movil-portal"
        aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'}
        className="boton-animado inline-flex size-10 cursor-pointer items-center justify-center rounded-xl border border-sobre-marca/30 bg-oscuro/70 text-sobre-marca hover:border-acento hover:text-acento lg:hidden"
      >
        {abierto ? <IconoCerrar className="size-5" /> : <IconoMenu className="size-5" />}
      </button>

      {abierto ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setAbierto(false)}
            className="animar-backdrop-ri fixed inset-0 top-18 z-30 bg-black/60 backdrop-blur-xs sm:top-20 lg:hidden"
          />
          <div
            id="menu-movil-portal"
            role="dialog"
            aria-modal="true"
            aria-label="Menú de navegación"
            className="animar-entrada fixed inset-x-0 top-18 z-40 border-b border-sobre-marca/15 bg-oscuro/98 px-6 py-6 shadow-2xl backdrop-blur-md sm:top-20 lg:hidden"
          >
            <nav aria-label="Navegación móvil" className="flex flex-col items-end gap-2">
              {itemsMovil.map((e) => {
                const activo = esActivo(e.href)
                const descripcion = DESCRIPCION_PORTAL[e.href]
                return (
                  <Link
                    key={e.href}
                    href={e.href}
                    onClick={() => setAbierto(false)}
                    aria-current={activo ? 'page' : undefined}
                    className={cn(
                      'w-full rounded-xl px-4 py-2.5 text-right transition-colors',
                      activo
                        ? 'bg-oscuro-suave font-semibold text-acento'
                        : 'text-sobre-marca hover:bg-oscuro-suave/60 hover:text-acento',
                    )}
                  >
                    <span className={cn('block', autenticado ? 'text-base' : 'text-xl font-medium')}>
                      {e.etiqueta}
                    </span>
                    {descripcion ? (
                      <span className="mt-0.5 block text-xs font-normal text-sobre-marca/65">{descripcion}</span>
                    ) : null}
                  </Link>
                )
              })}
            </nav>
            <p className="mt-4 border-t border-sobre-marca/15 pt-3 text-right text-xs text-sobre-marca/70">
              Ruiz Inmobiliaria · Patrimonio con certeza jurídica
            </p>
          </div>
        </>
      ) : null}
    </>
  )
}

/** Enlace de perfil en cabecera con estado activo reactivo en cliente cuando la ruta es `/mi-perfil`. */
export function EnlacePerfilPortal({ nombre, iniciales }: { nombre: string; iniciales: string }) {
  const ruta = usePathname()
  const activo = ruta === '/mi-perfil' || ruta.startsWith('/mi-perfil/')
  return (
    <Link
      href="/mi-perfil"
      aria-current={activo ? 'page' : undefined}
      title="Mi perfil, beneficiarios y documentos"
      className={cn(
        'hidden items-center gap-2 rounded-xl border py-1 pr-3 pl-1 transition-colors hover:border-acento sm:inline-flex',
        activo ? 'border-acento bg-oscuro-suave text-acento' : 'border-sobre-marca/25 bg-oscuro-suave/80',
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-6 items-center justify-center rounded-lg bg-acento text-xs font-semibold text-oscuro"
      >
        {iniciales}
      </span>
      <span className="max-w-24 truncate text-xs font-medium text-sobre-marca xl:max-w-36">{nombre}</span>
    </Link>
  )
}
