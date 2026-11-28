import { Esqueleto, Tarjeta } from '@ruiz/ui'

export default function CargandoPanel() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Cargando contenido">
      <div className="grid gap-2">
        <Esqueleto className="h-7 w-56" />
        <Esqueleto className="h-4 w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta className="grid gap-2">
          <Esqueleto className="h-3 w-24" />
          <Esqueleto className="h-7 w-32" />
          <Esqueleto className="h-3 w-36" />
        </Tarjeta>
        <Tarjeta className="grid gap-2">
          <Esqueleto className="h-3 w-24" />
          <Esqueleto className="h-7 w-32" />
          <Esqueleto className="h-3 w-36" />
        </Tarjeta>
        <Tarjeta className="grid gap-2">
          <Esqueleto className="h-3 w-24" />
          <Esqueleto className="h-7 w-32" />
          <Esqueleto className="h-3 w-36" />
        </Tarjeta>
        <Tarjeta className="grid gap-2">
          <Esqueleto className="h-3 w-24" />
          <Esqueleto className="h-7 w-32" />
          <Esqueleto className="h-3 w-36" />
        </Tarjeta>
      </div>
      <Tarjeta className="grid gap-3">
        <Esqueleto className="h-5 w-40" />
        <Esqueleto className="h-10 w-full" />
        <Esqueleto className="h-10 w-full" />
        <Esqueleto className="h-10 w-full" />
      </Tarjeta>
    </div>
  )
}
