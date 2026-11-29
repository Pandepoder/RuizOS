import type { ConfiguracionPublica } from '@ruiz/operaciones'
import { IconoEscudo, IconoSoporte, IconoUbicacion, LogotipoRuiz } from '@ruiz/ui'
import Link from 'next/link'

export function PiePortal({ config }: { config?: ConfiguracionPublica }) {
  const domicilio = config?.contacto.domicilio ?? 'Calle Paseo Loma Norte #7806, Col. Loma Dorada, Tonalá, Jalisco.'
  const telefono = config?.contacto.telefonoPrincipal ?? '33 3502 1654'
  const nombreComercial = config?.identidad.nombreComercial ?? 'Ruiz Inmobiliaria'
  const razonSocial = config?.identidad.razonSocial ?? 'OTRU ASOCIADOS S.A. DE C.V.'
  const descripcion =
    config?.identidad.descripcionCorta ??
    'Desarrollos residenciales con disponibilidad en vivo, pagos digitales verificados por pasarela y estado de cuenta transparente al centavo.'

  return (
    <>
      <footer className="border-t border-oscuro-suave bg-oscuro text-sobre-marca">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-10 md:grid-cols-3">
            {/* Columna 1: Dirección, teléfono y nota legal */}
            <div className="space-y-4">
              <p className="text-xs font-bold tracking-wider text-acento uppercase">Oficina de atención</p>
              <div className="space-y-2.5 text-xs text-sobre-marca/90">
                <p className="flex items-start gap-2 leading-relaxed">
                  <IconoUbicacion className="mt-0.5 size-4 shrink-0 text-acento" />
                  <span>{domicilio}</span>
                </p>
                <p className="flex items-center gap-2">
                  <IconoSoporte className="size-4 shrink-0 text-acento" />
                  <span className="cifra">Tel. {telefono}</span>
                </p>
              </div>
              <p className="text-[11px] leading-relaxed text-sobre-marca/65">
                Las características, disponibilidad, superficies y precios mostrados están sujetos a confirmación contractual al momento del apartado o formalización.
              </p>
            </div>

            {/* Columna 2: Marca y enlaces de exploración */}
            <div className="space-y-4">
              <LogotipoRuiz subtitulo="Patrimonio en tierra" claro />
              <p className="max-w-xs text-xs leading-relaxed text-sobre-marca/80">{descripcion}</p>
              <nav aria-label="Navegación pie de página" className="grid gap-2 text-xs text-sobre-marca/85">
                <Link href="/desarrollos" className="transition-colors hover:text-acento">
                  Desarrollos y mapas
                </Link>
                <Link href="/nosotros" className="transition-colors hover:text-acento">
                  Conoce {nombreComercial}
                </Link>
                <Link href="/financiamiento" className="transition-colors hover:text-acento">
                  Financiamiento y simulador
                </Link>
                <Link href="/noticias" className="transition-colors hover:text-acento">
                  Noticias y avances
                </Link>
                <Link href="/login" className="transition-colors hover:text-acento">
                  Portal de clientes
                </Link>
                <Link href="/soporte" className="transition-colors hover:text-acento">
                  Atención y citas
                </Link>
              </nav>
            </div>

            {/* Columna 3: Sellos de respaldo y vínculos legales */}
            <div className="space-y-4">
              <p className="text-xs font-bold tracking-wider text-acento uppercase">Respaldo y legal</p>
              <div className="grid gap-2">
                <span className="inline-flex items-center gap-2 rounded-xs border border-sobre-marca/20 bg-oscuro-suave/60 px-2.5 py-1.5 text-[11px] font-medium text-sobre-marca">
                  <IconoEscudo className="size-3.5 shrink-0 text-acento" />
                  <span>Cobros cifrados Quentli</span>
                </span>
                <span className="inline-flex items-center gap-2 rounded-xs border border-sobre-marca/20 bg-oscuro-suave/60 px-2.5 py-1.5 text-[11px] font-medium text-sobre-marca">
                  <IconoEscudo className="size-3.5 shrink-0 text-acento" />
                  <span>Cifrado AES-256</span>
                </span>
                <span className="inline-flex items-center gap-2 rounded-xs border border-sobre-marca/20 bg-oscuro-suave/60 px-2.5 py-1.5 text-[11px] font-medium text-sobre-marca">
                  <IconoEscudo className="size-3.5 shrink-0 text-acento" />
                  <span>Cumplimiento LFPDPPP</span>
                </span>
              </div>
              <div className="grid gap-2 pt-1 text-xs text-sobre-marca/85">
                <Link href="/aviso-de-privacidad" className="transition-colors hover:text-acento">
                  Aviso de Privacidad Integral
                </Link>
                <Link href="/privacidad" className="transition-colors hover:text-acento">
                  Derechos ARCO
                </Link>
                <a href="/aviso-de-privacidad/pdf" className="transition-colors hover:text-acento">
                  Descargar aviso en PDF
                </a>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-sobre-marca/15 pt-6 text-[11px] text-sobre-marca/65">
            <span>
              © 2026 {razonSocial} · {nombreComercial}
            </span>
            <span>LFPDPPP · Cuentas y pagos auditables al centavo</span>
          </div>
        </div>
      </footer>

      <Link
        href="/soporte"
        aria-label="Atención personalizada y citas"
        title="Atención personalizada y citas"
        className="btn-whatsapp-tya fixed right-6 bottom-6 z-30 flex size-13 items-center justify-center shadow-lg"
      >
        <IconoSoporte className="size-6" />
      </Link>
    </>
  )
}
