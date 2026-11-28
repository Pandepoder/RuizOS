import type { Metadata } from 'next'
import { Alerta, FondoCrossfade, IconoEscudo, type ImagenGaleria, LogotipoRuiz, SelloSeguridad } from '@ruiz/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { actorCliente } from '@/servidor/auth'
import { FormularioLogin } from './formulario'

export const metadata: Metadata = {
  title: 'Acceso al portal',
  robots: { index: false, follow: false },
}

const FONDOS_LOGIN: ImagenGaleria[] = [
  { src: '/imagenes/barranca-panoramica.jpg', alt: 'Vista panorámica de fraccionamiento en la Barranca de Jalisco' },
  { src: '/imagenes/mirador-colimilla.jpg', alt: 'Conjunto Mirador Colimilla al atardecer' },
  { src: '/imagenes/amenidad-rooftop-terraza.jpg', alt: 'Terraza arquitectónica de convivencia' },
  { src: '/imagenes/casa-club.jpg', alt: 'Casa club contemporánea y jardines' },
]

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ motivo?: string; invitado?: string }> }) {
  const s = await actorCliente()
  if (s.estado === 'ok') redirect('/mis-lotes')
  if (s.estado === 'falta_consentimiento') redirect('/consentimiento')
  const { motivo, invitado } = await searchParams
  /** Credenciales demo inyectadas exclusivamente fuera de producción para evitar exposición en bundles públicos. */
  const demo = process.env.NODE_ENV !== 'production' ? { email: 'cliente@ruiz.test', password: 'PortalCliente2026Seguro!' } : undefined

  return (
    <main className="mx-auto grid min-h-[82dvh] max-w-5xl place-items-center px-4 py-10 sm:px-6">
      <div className="animar-entrada sombra-elevada grid w-full overflow-hidden rounded-none border border-borde bg-superficie lg:grid-cols-[1.02fr_0.98fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-oscuro p-9 text-sobre-marca lg:flex">
          <FondoCrossfade imagenes={FONDOS_LOGIN} intervaloMs={5500} className="opacity-45" />
          <div className="absolute inset-0 z-10 bg-linear-to-b from-oscuro/90 via-oscuro/68 to-oscuro/94" />

          <div className="relative z-20 flex items-center justify-between gap-4">
            <LogotipoRuiz subtitulo="Portal patrimonial" claro />
            <Link href="/desarrollos" className="text-[11px] font-semibold tracking-widest text-acento uppercase underline-offset-4 hover:underline">
              Ver catálogo →
            </Link>
          </div>

          <div className="relative z-20 space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-xs border border-sobre-marca/25 bg-oscuro-suave/80 px-3 py-1 text-[11px] font-semibold tracking-widest text-acento uppercase">
              <IconoEscudo className="size-3.5" />
              Acceso exclusivo para titulares
            </span>
            <h2 className="font-serif text-3xl leading-tight font-semibold tracking-tight text-sobre-marca">
              Tu patrimonio territorial, claro y auditable en todo momento.
            </h2>
            <p className="text-xs leading-relaxed text-sobre-marca/85">
              Consulta tu avance financiero al centavo, revisa calendarios de mensualidades, descarga recibos PDF y realiza pagos en línea cifrados con Quentli.
            </p>
            <ul className="grid gap-2 border-t border-sobre-marca/15 pt-4 text-xs text-sobre-marca/90">
              <li className="flex items-center gap-2">
                <span className="size-1.5 bg-acento" />
                <span>Resumen patrimonial y avance por lote</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="size-1.5 bg-acento" />
                <span>Contratos, recibos oficiales y mesa de soporte</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="size-1.5 bg-acento" />
                <span>Gestión directa de privacidad y derechos ARCO</span>
              </li>
            </ul>
          </div>

          <p className="relative z-20 text-[11px] tracking-wide text-sobre-marca/65">OTRU ASOCIADOS S.A. DE C.V. · Cumplimiento LFPDPPP</p>
        </aside>

        <div className="p-7 sm:p-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-widest text-botanico uppercase">Acceso a titulares</span>
            <SelloSeguridad texto="Sesión cifrada" />
          </div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight text-texto">Portal de clientes</h1>
          <p className="mt-1.5 mb-6 text-sm text-tenue">
            Inicia sesión con el correo y contraseña de tu expediente patrimonial en Ruiz Inmobiliaria.
          </p>

          {invitado === '1' ? <Alerta tono="exito" className="mb-4">Tu cuenta fue activada. Inicia sesión con tu contraseña.</Alerta> : null}
          {motivo === 'sin-acceso' ? (
            <Alerta className="mb-4">Esta cuenta no corresponde a un expediente activo de cliente.</Alerta>
          ) : null}

          <FormularioLogin demo={demo} />

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-borde pt-4 text-xs text-tenue">
            <span>¿Aún no activas tu invitación?</span>
            <Link href="/soporte" className="font-semibold text-editorial underline-offset-4 hover:underline">
              Solicitar asistencia →
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
