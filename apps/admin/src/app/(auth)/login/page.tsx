import { Alerta, Tarjeta } from '@ruiz/ui'
import { redirect } from 'next/navigation'
import { actorStaff } from '@/servidor/auth'
import { FormularioLogin } from './formulario'

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ motivo?: string }> }) {
  const estado = (await actorStaff()).estado
  if (estado === 'ok') redirect('/')
  if (estado === 'falta_2fa') redirect('/activar-2fa')
  const { motivo } = await searchParams
  /** Credenciales demo inyectadas únicamente desde servidor cuando `NODE_ENV !== 'production'`. */
  const demo =
    process.env.NODE_ENV !== 'production'
      ? { email: 'admin@ruiz.test', password: 'solo-local-admin-ficticio-2026' }
      : undefined

  return (
    <Tarjeta className="liquid-glass-claro p-7 sm:p-8">
      <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">Panel administrativo</p>
      <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-texto">Iniciar sesión</h1>
      <p className="mt-1 mb-5 text-sm text-tenue">Acceso exclusivo del personal de tesorería, ventas y administración.</p>
      {motivo === 'sin-acceso' ? (
        <Alerta className="mb-4">Tu cuenta no tiene acceso a la administración. Si crees que es un error, contacta a un administrador.</Alerta>
      ) : null}
      <FormularioLogin demo={demo} />
    </Tarjeta>
  )
}
