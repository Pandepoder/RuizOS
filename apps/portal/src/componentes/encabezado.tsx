import { IconoFlecha, IsotipoRuiz, cn } from '@ruiz/ui'
import Link from 'next/link'
import { actorCliente } from '@/servidor/auth'
import {
  BotonMenuMovilPortal,
  CabeceraPortalCliente,
  type EnlaceNavPortal,
  EnlacePerfilPortal,
  NavPortalEscritorio,
} from './nav-portal'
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
      <div
        className={cn(
          'mx-auto flex h-20 max-w-[1440px] items-center justify-between gap-4 px-5 sm:h-[86px] md:px-10 lg:grid lg:items-center lg:gap-6 lg:px-16',
          autenticado ? 'lg:grid-cols-[auto_1fr_auto]' : 'lg:grid-cols-[1fr_auto_1fr]',
        )}
      >
        <Link
          href="/"
          aria-label="Ruiz Inmobiliaria, ir al inicio"
          className="inline-flex shrink-0 items-center justify-self-start rounded-lg transition-transform duration-200 hover:scale-[1.03] hover:opacity-95"
        >
          <IsotipoRuiz
            claro
            className={cn(
              'w-auto drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]',
              autenticado ? 'h-[46px] sm:h-[54px]' : 'h-[53px] sm:h-[62px]',
            )}
          />
        </Link>

        <div className="hidden lg:flex lg:items-center lg:justify-center">
          <NavPortalEscritorio enlaces={enlaces} />
        </div>

        <div className="flex shrink-0 items-center justify-self-end gap-2.5 text-sm">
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
          <BotonMenuMovilPortal enlacesMovil={enlacesMovil} autenticado={autenticado} />
        </div>
      </div>
    </CabeceraPortalCliente>
  )
}
