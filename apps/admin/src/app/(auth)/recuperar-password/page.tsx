import { Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { FormularioRecuperar } from './formulario'

export default function PaginaRecuperarPassword() {
  return (
    <Tarjeta className="liquid-glass-claro p-7 sm:p-8">
      <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">Recuperación</p>
      <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-texto">Recuperar contraseña</h1>
      <p className="mt-1 mb-5 text-sm text-tenue">Captura tu correo institucional para recibir un enlace de restablecimiento.</p>
      <FormularioRecuperar />
      <p className="mt-5 border-t border-borde pt-4 text-center text-sm">
        <Link href="/login" className="font-medium text-editorial underline-offset-4 hover:underline">
          Volver al inicio de sesión
        </Link>
      </p>
    </Tarjeta>
  )
}
