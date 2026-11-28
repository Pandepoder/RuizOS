import type { Metadata } from 'next'
import { Alerta, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { FormularioRestablecer } from './formulario'

export const metadata: Metadata = {
  title: 'Restablecer contraseña',
  robots: { index: false, follow: false },
}

export default async function PaginaRestablecerPassword({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  return (
    <main className="mx-auto grid min-h-[75dvh] max-w-lg place-items-center px-4 py-10">
      <div className="w-full space-y-0">
        <div className="border border-b-0 border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-widest text-acento uppercase">Seguridad de acceso</span>
            <SelloSeguridad texto="Contraseña robusta" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-sobre-marca">Nueva contraseña</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">Elige una contraseña de al menos 12 caracteres para proteger tu expediente.</p>
        </div>

        <Tarjeta className="rounded-none p-7">
          {token ? <FormularioRestablecer token={token} /> : <Alerta>Enlace inválido o incompleto. Solicita uno nuevo.</Alerta>}
          <p className="mt-5 border-t border-borde pt-4 text-center text-sm">
            <Link href="/login" className="font-medium text-editorial underline-offset-4 hover:underline">
              Volver al inicio de sesión
            </Link>
          </p>
        </Tarjeta>
      </div>
    </main>
  )
}
