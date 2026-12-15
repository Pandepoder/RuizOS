import { Tarjeta } from '@ruiz/ui'
import { redirect } from 'next/navigation'
import { actorStaff } from '@/servidor/auth'
import { ActivarDosFactores } from './activar'

export default async function PaginaActivar() {
  const estado = (await actorStaff()).estado
  if (estado === 'ok') redirect('/')
  if (estado === 'sin_sesion') redirect('/login')
  if (estado === 'sin_perfil') redirect('/login?motivo=sin-acceso')

  return (
    <Tarjeta className="liquid-glass-claro p-7 sm:p-8">
      <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">Configuración obligatoria</p>
      <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-texto">Activa la verificación en dos pasos</h1>
      <p className="mt-1 mb-5 text-sm text-tenue">Es obligatoria para todo el personal. Necesitas una aplicación de autenticación en tu teléfono.</p>
      <ActivarDosFactores />
    </Tarjeta>
  )
}
