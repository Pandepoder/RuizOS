import { EncabezadoSeccion } from '@ruiz/ui'
import { requerirStaff } from '@/servidor/auth'
import { CentroGuiasInteractivo } from './centro-guias'

export default async function PaginaGuias() {
  await requerirStaff({ permitirCambioPasswordPendiente: true })

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Capacitación integrada"
        titulo="Guías y tutoriales de RuizOS"
        subtitulo="Instrucciones paso a paso para operar desarrollos, planos editables, ventas, caja, clientes y portal público. También puedes pulsar «? Guía de esta pantalla» arriba en cualquier módulo."
      />
      <CentroGuiasInteractivo />
    </div>
  )
}
