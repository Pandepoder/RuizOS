import { Tarjeta } from '@ruiz/ui'
import { FormularioCodigo } from './formulario'

export default function PaginaCodigo() {
  return (
    <Tarjeta className="liquid-glass-claro p-7 sm:p-8">
      <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">Seguridad TOTP</p>
      <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-texto">Verificación en dos pasos</h1>
      <p className="mt-1 mb-5 text-sm text-tenue">Escribe el código de 6 dígitos de tu aplicación de autenticación.</p>
      <FormularioCodigo />
    </Tarjeta>
  )
}
