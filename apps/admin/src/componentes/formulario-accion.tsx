'use client'
import { Alerta, Boton, type PropsBoton } from '@ruiz/ui'
import { type FormEvent, type ReactNode, useRef, useState, useTransition } from 'react'

export interface EstadoForm {
  ok?: boolean
  mensaje?: string
}

/**
 * Formulario que llama a una Server Action y muestra su resultado. A diferencia de
 * `<form action>`, no borra lo capturado cuando la acción responde con un error.
 * `extra` permite dibujar datos adicionales del resultado (p. ej. un reporte).
 * Con `idempotente: true`, adjunta una `llaveIdempotencia` estable entre reintentos
 * fallidos y la regenera automáticamente tras un envío exitoso.
 */
export function FormularioAccion<E extends EstadoForm>({
  accion,
  children,
  textoBoton,
  textoEnviando = 'Guardando…',
  variante,
  className,
  limpiarAlTerminar = false,
  idempotente = false,
  extra,
}: {
  accion: (form: FormData) => Promise<E>
  children?: ReactNode
  textoBoton: string
  textoEnviando?: string
  variante?: PropsBoton['variante']
  className?: string
  limpiarAlTerminar?: boolean
  idempotente?: boolean
  extra?: (estado: E) => ReactNode
}) {
  const [estado, setEstado] = useState<E | null>(null)
  const [pendiente, iniciar] = useTransition()
  const llaveRef = useRef<string | null>(null)

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formulario = e.currentTarget
    const datos = new FormData(formulario)
    if (idempotente) {
      llaveRef.current ??= crypto.randomUUID()
      datos.set('llaveIdempotencia', llaveRef.current)
    }
    iniciar(async () => {
      const r = await accion(datos)
      setEstado(r)
      if (r.ok) {
        if (idempotente) llaveRef.current = null
        if (limpiarAlTerminar) formulario.reset()
      }
    })
  }

  return (
    <form method="post" onSubmit={enviar} className={className ?? 'grid gap-4'}>
      {estado?.mensaje ? (
        <Alerta tono={estado.ok ? 'exito' : 'error'} className="col-span-full">
          {estado.mensaje}
        </Alerta>
      ) : null}
      {children}
      <div className="col-span-full">
        <Boton type="submit" variante={variante} disabled={pendiente} cargando={pendiente}>
          {pendiente ? textoEnviando : textoBoton}
        </Boton>
      </div>
      {estado && extra ? <div className="col-span-full">{extra(estado)}</div> : null}
    </form>
  )
}
