import type { Metadata } from 'next'
import { infra, obtenerAvisoPrivacidadVigente, validarTokenInvitacion } from '@ruiz/operaciones'
import { Alerta, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { FormularioInvitacion } from './formulario'

export const metadata: Metadata = {
  title: 'Activar invitación',
  robots: { index: false, follow: false },
}

export default async function PaginaAceptarInvitacion({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const { db, env } = infra()
  const aviso = await obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION)
  const avisoVersion = aviso.version
  const avisoHash = aviso.contenidoHash
  const estado = token ? await validarTokenInvitacion(db, token, new Date()) : { valida: false as const }

  return (
    <main className="mx-auto grid min-h-[75dvh] max-w-lg place-items-center px-4 py-10">
      <div className="w-full space-y-0">
        <div className="border border-b-0 border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-widest text-acento uppercase">Activación patrimonial</span>
            <SelloSeguridad texto="Invitación personal" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-sobre-marca">Activar acceso al portal</h1>
          {estado.valida ? (
            <p className="mt-1 text-sm text-sobre-marca/80">
              Hola <strong>{estado.nombre}</strong> ({estado.email}). Define tu contraseña y revisa el Aviso de Privacidad ({avisoVersion}).
            </p>
          ) : null}
        </div>

        <Tarjeta className="rounded-none p-7">
          {estado.valida ? (
            <FormularioInvitacion
              token={token!}
              avisoVersion={avisoVersion}
              avisoHash={avisoHash}
              telefonoMascara={estado.telefonoMascara}
            />
          ) : (
            <div className="grid gap-4">
              <Alerta>La invitación no es válida, ya fue utilizada o expiró. Solicita un nuevo enlace a tu asesor o en administración.</Alerta>
              <Link href="/login" className="text-sm font-medium text-editorial underline-offset-4 hover:underline">
                Ir al inicio de sesión
              </Link>
            </div>
          )}
        </Tarjeta>
      </div>
    </main>
  )
}
