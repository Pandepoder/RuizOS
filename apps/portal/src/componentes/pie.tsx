import type { ConfiguracionPublica } from '@ruiz/operaciones'
import { LogoEnmarcadoRuiz } from '@ruiz/ui'
import Link from 'next/link'
import { BotonWhatsApp } from './boton-whatsapp'

// Afiliaciones institucionales alojadas localmente (CSP `img-src 'self'`).
const AFILIACIONES = [
  { src: '/marca/afiliaciones/contraloria-jalisco.png', alt: 'Contraloría del Estado de Jalisco', ancho: 440, alto: 158 },
  { src: '/marca/afiliaciones/camara-comercio-gdl.png', alt: 'Cámara de Comercio de Guadalajara', ancho: 420, alto: 160 },
  { src: '/marca/afiliaciones/pro-integridad.png', alt: 'Pro Integridad Empresas', ancho: 279, alto: 160 },
  { src: '/marca/afiliaciones/ampi.png', alt: 'AMPI México', ancho: 440, alto: 145 },
] as const

const REDES_DEFAULT = [
  { nombre: 'Facebook', url: 'https://www.facebook.com/RIruizinmobiliaria' },
  { nombre: 'Instagram', url: 'https://www.instagram.com/ruiz.inmobiliariamx/' },
  { nombre: 'YouTube', url: 'https://www.youtube.com/@RuizInmobiliariaMX' },
] as const

function enlaceTelefono(telefono: string): string {
  const digitos = telefono.replace(/\D/g, '')
  return `tel:${digitos.length === 10 ? `+52${digitos}` : digitos}`
}

function IconoRedSocial({ nombre }: { nombre: string }) {
  const clave = nombre.trim().toLowerCase()
  if (clave.includes('facebook')) {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-7">
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (clave.includes('instagram')) {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-7">
        <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (clave.includes('youtube')) {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-7">
        <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
        <path d="m10 15 5-3-5-3z" strokeLinejoin="round" />
      </svg>
    )
  }
  return <span className="text-xs font-semibold uppercase">{nombre.slice(0, 2)}</span>
}

export function PiePortal({ config }: { config?: ConfiguracionPublica }) {
  const domicilio = config?.contacto.domicilio ?? 'Loma Seca Nte. 8109, Loma Dorada Delegación A, 45402 Tonalá, Jal.'
  const telefono = config?.contacto.telefonoPrincipal ?? '(33) 2954 3360'
  const nombreComercial = config?.identidad.nombreComercial ?? 'Ruiz Inmobiliaria'
  const razonSocial = config?.identidad.razonSocial ?? 'OTRU ASOCIADOS S.A. DE C.V.'
  const redes = config?.contacto.redesSociales && config.contacto.redesSociales.length > 0
    ? config.contacto.redesSociales
    : REDES_DEFAULT

  return (
    <>
      <footer className="ri-pb-safe w-full bg-oscuro px-6 pt-12 text-sobre-marca md:px-14 md:pt-16 lg:px-20 lg:pt-20">
        <div className="mx-auto grid max-w-[1400px] items-start gap-12 md:grid-cols-3 md:gap-8">
          {/* Columna 1: domicilio, teléfono grande y aviso comercial (estilo webRi) */}
          <div className="flex flex-col items-start gap-5">
            <address className="not-italic text-xl leading-snug font-normal md:text-2xl lg:text-[28px]">
              {domicilio}
            </address>
            <a
              href={enlaceTelefono(telefono)}
              aria-label={`Llamar al ${telefono}`}
              className="cifra text-2xl font-normal tracking-tight text-sobre-marca transition-opacity duration-200 hover:opacity-80 md:text-3xl lg:text-[36px]"
            >
              {telefono}
            </a>
            <p className="max-w-sm text-sm leading-relaxed text-sobre-marca/85">
              Aplican restricciones. Sujeto a disponibilidad. La información puede cambiar sin previo aviso.
              <br />
              Las imágenes mostradas son ilustrativas.
            </p>
          </div>

          {/* Columna 2: logotipo enmarcado, iconos sociales y navegación */}
          <div className="flex flex-col items-center justify-center gap-6 text-center">
            <Link
              href="/"
              aria-label={`${nombreComercial}, ir al inicio`}
              className="rounded-sm transition-opacity duration-200 hover:opacity-85"
            >
              <LogoEnmarcadoRuiz claro className="h-36 lg:h-44" />
            </Link>

            <nav aria-label="Redes sociales" className="flex items-center justify-center gap-5">
              {redes.map((r) => (
                <a
                  key={r.url}
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${r.nombre} (se abre en una pestaña nueva)`}
                  className="rounded-full p-1.5 text-sobre-marca transition-all duration-200 hover:scale-110 hover:text-acento"
                >
                  <IconoRedSocial nombre={r.nombre} />
                </a>
              ))}
            </nav>

            <nav
              aria-label="Navegación pie de página"
              className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-sobre-marca/90"
            >
              <Link href="/desarrollos" className="transition-colors hover:text-acento">
                Proyectos
              </Link>
              <Link href="/alianzas" className="transition-colors hover:text-acento">
                Alianzas
              </Link>
              <Link href="/nosotros" className="transition-colors hover:text-acento">
                Conoce RI
              </Link>
              <Link href="/cert-ri" className="transition-colors hover:text-acento">
                Cert RI
              </Link>
              <Link href="/financiamiento" className="transition-colors hover:text-acento">
                Financiamiento
              </Link>
              <Link href="/login" className="transition-colors hover:text-acento">
                Portal de clientes
              </Link>
            </nav>
          </div>

          {/* Columna 3: afiliaciones y vínculos legales */}
          <div className="flex flex-col items-start gap-6 md:items-end">
            <ul aria-label="Afiliaciones institucionales" className="grid w-full max-w-[320px] grid-cols-2 gap-3">
              {AFILIACIONES.map((a) => (
                <li
                  key={a.src}
                  className="flex h-16 items-center justify-center rounded-xl bg-sobre-marca/95 px-3 py-2 shadow-xs"
                >
                  <img
                    src={a.src}
                    alt={a.alt}
                    width={a.ancho}
                    height={a.alto}
                    loading="lazy"
                    className="max-h-full w-auto object-contain"
                  />
                </li>
              ))}
            </ul>

            <div className="flex w-full max-w-[320px] flex-col items-start gap-3 text-sm leading-relaxed">
              <Link href="/soporte" className="font-medium text-sobre-marca transition-colors hover:text-acento">
                Atención al cliente RI.
              </Link>
              <p className="text-sobre-marca/85">
                © {new Date().getFullYear()} {nombreComercial} · {razonSocial}. Todos los derechos reservados. Consulta
                términos y condiciones.
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <Link href="/aviso-de-privacidad" className="underline underline-offset-2 transition-colors hover:text-acento">
                  Aviso de privacidad
                </Link>
                <Link href="/privacidad" className="underline underline-offset-2 transition-colors hover:text-acento">
                  Derechos ARCO
                </Link>
                <a href="/aviso-de-privacidad/pdf" className="underline underline-offset-2 transition-colors hover:text-acento">
                  Aviso en PDF
                </a>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <BotonWhatsApp whatsapp={config?.contacto.whatsapp} />
    </>
  )
}
