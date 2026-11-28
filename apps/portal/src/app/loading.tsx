import { Esqueleto } from '@ruiz/ui'

export default function CargandoPortal() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10" aria-busy="true" aria-label="Cargando contenido">
      <div className="grid gap-6">
        <Esqueleto className="h-36 w-full rounded-tarjeta" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Esqueleto className="h-48 w-full rounded-tarjeta" />
          <Esqueleto className="h-48 w-full rounded-tarjeta" />
        </div>
      </div>
    </main>
  )
}
