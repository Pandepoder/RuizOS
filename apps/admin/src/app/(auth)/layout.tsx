import { FondoCrossfade, IconoEscudo, type ImagenGaleria, LogotipoRuiz, SelloSeguridad } from '@ruiz/ui'
import type { ReactNode } from 'react'

const FONDOS_ADMIN: ImagenGaleria[] = [
  { src: '/imagenes/admin-arquitectura.jpg', alt: 'Pabellón arquitectónico contemporáneo Ruiz Inmobiliaria' },
  { src: '/imagenes/menu-atrio.jpg', alt: 'Atrio corporativo con iluminación arquitectónica' },
  { src: '/imagenes/producto-acceso-noche.jpg', alt: 'Acceso arquitectónico nocturno con espejo de agua' },
  { src: '/imagenes/casa-club.jpg', alt: 'Casa club contemporánea y jardines' },
]

export default function DisenoAuth({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-oscuro px-10 py-12 text-sobre-marca lg:flex">
        <FondoCrossfade imagenes={FONDOS_ADMIN} intervaloMs={6000} className="opacity-50" />
        <div className="absolute inset-0 z-10 bg-linear-to-b from-oscuro/90 via-oscuro/68 to-oscuro/95" />

        <div className="relative z-20 flex items-center justify-between gap-4">
          <LogotipoRuiz subtitulo="Administración" claro />
          <span className="liquid-glass-oscuro rounded-full px-3 py-1 text-[10px] font-bold tracking-widest text-acento uppercase">
            Uso interno
          </span>
        </div>

        <div className="relative z-20 max-w-md space-y-5">
          <span className="liquid-glass-oscuro inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-semibold tracking-widest text-acento uppercase">
            <IconoEscudo className="size-3.5" />
            Control interno y tesorería
          </span>
          <h2 className="font-serif text-3xl leading-tight font-semibold text-sobre-marca">
            Gestión patrimonial con trazabilidad al centavo.
          </h2>
          <p className="text-sm leading-relaxed text-sobre-marca/85">
            Cada operación financiera, contrato y acceso a expedientes sensibles queda auditado en bitácora inmutable y protegido con doble factor obligatorio.
          </p>
          <div className="grid gap-2.5 pt-2 text-xs text-sobre-marca/90">
            <div className="liquid-glass-oscuro flex items-center gap-2.5 rounded-2xl px-4 py-3">
              <span className="size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Doble factor TOTP obligatorio para todo el personal</span>
            </div>
            <div className="liquid-glass-oscuro flex items-center gap-2.5 rounded-2xl px-4 py-3">
              <span className="size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Expedientes e identificaciones cifrados con AES-256-GCM</span>
            </div>
            <div className="liquid-glass-oscuro flex items-center gap-2.5 rounded-2xl px-4 py-3">
              <span className="size-2 shrink-0 rounded-full bg-acento" aria-hidden="true" />
              <span>Conciliación diaria automática contra pasarela Quentli</span>
            </div>
          </div>
        </div>

        <p className="relative z-20 text-xs tracking-wide text-sobre-marca/70">OTRU ASOCIADOS S.A. DE C.V. · Ruiz Inmobiliaria</p>
      </aside>

      <main className="superficie-admin-moderna flex flex-col justify-center px-4 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <LogotipoRuiz subtitulo="Administración" />
            <SelloSeguridad texto="2FA activo" className="pill-cristal-claro rounded-xl" />
          </div>
          <div className="hidden justify-end lg:flex">
            <SelloSeguridad texto="Acceso protegido con 2FA" className="pill-cristal-claro rounded-xl" />
          </div>
          {children}
        </div>
      </main>
    </div>
  )
}
