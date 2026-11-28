'use client'
import { Alerta, Boton, Campo, Entrada, Seleccion } from '@ruiz/ui'
import { useActionState } from 'react'
import { type EstadoAlta, darDeAltaStaffAccion } from '@/acciones/staff'

export function FormularioAlta({ roles }: { roles: [string, string][] }) {
  const [estado, accion, pendiente] = useActionState<EstadoAlta, FormData>(darDeAltaStaffAccion, {})

  return (
    <form action={accion} className="grid gap-4 sm:grid-cols-3">
      {estado.mensaje ? <Alerta className="sm:col-span-3">{estado.mensaje}</Alerta> : null}
      {estado.alta ? (
        <Alerta tono="exito" className="sm:col-span-3">
          Se creó la cuenta de <strong>{estado.alta.email}</strong>. Contraseña inicial:{' '}
          <code data-testid="password-inicial" className="font-mono select-all">
            {estado.alta.passwordInicial}
          </code>
          . Entrégala por un medio seguro: no se volverá a mostrar. Al entrar deberá activar su verificación en dos pasos.
        </Alerta>
      ) : null}
      <Campo etiqueta="Nombre" htmlFor="nombre">
        <Entrada id="nombre" name="nombre" required minLength={2} maxLength={120} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Correo" htmlFor="email">
        <Entrada id="email" name="email" type="email" required maxLength={254} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Rol" htmlFor="rol">
        <Seleccion id="rol" name="rol" required defaultValue="">
          <option value="" disabled>
            Elige un rol
          </option>
          {roles.map(([valor, etiqueta]) => (
            <option key={valor} value={valor}>
              {etiqueta}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <div className="sm:col-span-3">
        <Boton type="submit" disabled={pendiente} cargando={pendiente}>
          {pendiente ? 'Creando…' : 'Crear usuario'}
        </Boton>
      </div>
    </form>
  )
}
