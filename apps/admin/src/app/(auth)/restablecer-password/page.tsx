import { Alerta, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { FormularioRestablecer } from './formulario'

export default async function PaginaRestablecerPassword({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  return (
    <Tarjeta className="liquid-glass-claro p-7 sm:p-8">
      <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">Seguridad de acceso</p>
      <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-texto">Nueva contraseña</h1>
      <p className="mt-1 mb-5 text-sm text-tenue">Elige una contraseña de al menos 12 caracteres.</p>
      {token ? (
        <FormularioRestablecer token={token} />
      ) : (
        <Alerta>Falta el token de recuperación. Solicita un enlace nuevo.</Alerta>
      )}
      <p className="mt-5 border-t border-borde pt-4 text-center text-sm">
        <Link href="/login" className="font-medium text-editorial underline-offset-4 hover:underline">
          Volver al inicio de sesión
        </Link>
      </p>
    </Tarjeta>
  )
}
