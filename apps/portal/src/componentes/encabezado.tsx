import { IconoFlecha, IsotipoRuiz, LogotipoRuiz } from '@ruiz/ui'
import Link from 'next/link'
import { actorCliente } from '@/servidor/auth'
import { CabeceraPortalCliente, type EnlaceNavPortal, EnlacePerfilPortal, NavPortal } from './nav-portal'
import { BotonSalir } from './salir'

function inicialesDe(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export async function EncabezadoPortal() {
  const sesion = await actorCliente()
  const autenticado = sesion.estado === 'ok'

  const enlaces: EnlaceNavPortal[] = autenticado
    ? [
        { href: '/desarrollos', etiqueta: 'Proyectos' },
        { href: '/home', etiqueta: 'Resumen' },
        { href: '/mis-lotes', etiqueta: 'Mis lotes' },
        { href: '/mis-lotes#mis-contratos', etiqueta: 'Mis contratos' },
        { href: '/mis-pagos', etiqueta: 'Mis pagos' },
        { href: '/privacidad', etiqueta: 'Privacidad' },
        { href: '/soporte', etiqueta: 'Soporte' },
      ]
    : [
        { href: '/desarrollos', etiqueta: 'Proyectos' },
        { href: '/alianzas', etiqueta: 'Alianzas' },
        { href: '/nosotros', etiqueta: 'Conoce RI' },
        { href: '/cert-ri', etiqueta: 'Cert RI' },
        { href: '/financiamiento', etiqueta: 'Financiamiento' },
        { href: '/soporte', etiqueta: 'Contacto' },
      ]

  const enlacesMovil: EnlaceNavPortal[] = autenticado
    ? [
        { href: '/', etiqueta: 'Inicio' },
        ...enlaces,
        { href: '/mi-perfil', etiqueta: 'Mi perfil y documentos' },
      ]
    : [{ href: '/', etiqueta: 'Inicio' }, ...enlaces, { href: '/noticias', etiqueta: 'Noticias' }]

  return (
    <CabeceraPortalCliente autenticado={autenticado}>
      <div className="mx-auto flex h-18 max-w-[1440px] items-center justify-between gap-3 px-5 sm:h-20 md:px-10 lg:px-16">
        <Link
          href="/"
          aria-label="Ruiz Inmobiliaria, ir al inicio"
          className="shrink-0 rounded-sm transition-opacity duration-200 hover:opacity-90"
        >
          {autenticado ? (
            <>
              <IsotipoRuiz claro className="h-10 w-auto sm:hidden" />
              <LogotipoRuiz subtitulo="Portal de clientes" claro className="hidden sm:inline-flex" />
            </>
          ) : (
            <span className="inline-flex items-center gap-3">
              <IsotipoRuiz claro className="h-12 w-auto sm:h-14" />
              <span className="hidden text-xs font-medium tracking-[0.2em] text-sobre-marca/90 uppercase xl:inline">
                Ruiz Inmobiliaria
              </span>
            </span>
          )}
        </Link>

        <div className="flex items-center gap-3 lg:min-w-0 lg:flex-1 lg:justify-end">
          <NavPortal enlaces={enlaces} enlacesMovil={enlacesMovil} autenticado={autenticado} />
        </div>

        <div className="flex shrink-0 items-center gap-2 text-sm">
          {autenticado ? (
            <>
              <EnlacePerfilPortal nombre={sesion.nombre} iniciales={inicialesDe(sesion.nombre)} />
              <BotonSalir />
            </>
          ) : (
            <Link
              href="/login"
              className="btn-ri-dorado px-4 py-2 text-xs tracking-wide sm:px-5 sm:py-2.5 sm:text-sm"
            >
              <span>Iniciar sesión</span>
              <IconoFlecha className="hidden size-3.5 sm:block" />
            </Link>
          )}
        </div>
      </div>
    </CabeceraPortalCliente>
  )
}
