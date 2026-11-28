import { puede } from '@ruiz/auth'
import { listarDesarrollos, listarEstadoPortalClientes } from '@ruiz/operaciones'
import { Boton, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { invitarClientePortalAccion, invitarClientesLoteAccion } from '@/acciones/clientes'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'

const ETIQUETA_ESTADO = {
  activo: 'Cuenta activa',
  invitacion_pendiente: 'Invitación vigente',
  sin_cuenta: 'Listo para invitar',
  sin_email: 'Sin correo electrónico',
} as const

const TONO_ESTADO = {
  activo: 'exito',
  invitacion_pendiente: 'aviso',
  sin_cuenta: 'marca',
  sin_email: 'neutro',
} as const

export default async function PaginaInvitacionesClientes({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; desarrolloId?: string; estadoPortal?: string }>
}) {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'invitar_cliente_portal')) notFound()
  const ctx = await contextoDe(actor)
  const sp = await searchParams

  const busqueda = (sp.q ?? '').slice(0, 80)
  const desarrolloId = sp.desarrolloId && /^\d+$/.test(sp.desarrolloId) ? sp.desarrolloId : ''
  const estadoPortal = sp.estadoPortal && ['activo', 'invitacion_pendiente', 'sin_cuenta', 'sin_email'].includes(sp.estadoPortal) ? sp.estadoPortal : ''

  const [desarrollos, clientes] = await Promise.all([
    listarDesarrollos(ctx),
    listarEstadoPortalClientes(ctx, {
      desarrolloId: desarrolloId || undefined,
      estadoPortal: estadoPortal || undefined,
      busqueda: busqueda || undefined,
    }),
  ])

  const conteos = {
    activo: clientes.filter((c) => c.estadoPortal === 'activo').length,
    invitacion_pendiente: clientes.filter((c) => c.estadoPortal === 'invitacion_pendiente').length,
    sin_cuenta: clientes.filter((c) => c.estadoPortal === 'sin_cuenta').length,
    sin_email: clientes.filter((c) => c.estadoPortal === 'sin_email').length,
  }

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta={
          <Link href="/clientes" className="text-acento underline-offset-4 hover:underline">
            ← Clientes
          </Link>
        }
        titulo="Invitaciones al portal"
        subtitulo="Semáforo de acceso por cliente, envío individual y emisión masiva con tokens seguros de un solo uso."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Cuentas activas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{conteos.activo} activos</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Invitación vigente</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-aviso">{conteos.invitacion_pendiente} pendientes</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Listos para invitar</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-marca-fuerte">{conteos.sin_cuenta} por invitar</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-4 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Sin correo electrónico</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-tenue">{conteos.sin_email} sin correo</p>
        </Tarjeta>
      </div>

      <Tarjeta>
        <form className="grid gap-3 sm:grid-cols-[1fr_14rem_13rem_auto]" role="search">
          <Entrada name="q" defaultValue={busqueda} placeholder="Buscar por nombre o correo…" aria-label="Buscar cliente" maxLength={80} />
          <Seleccion name="desarrolloId" defaultValue={desarrolloId} aria-label="Filtrar por desarrollo">
            <option value="">Todos los desarrollos</option>
            {desarrollos.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.nombre}
              </option>
            ))}
          </Seleccion>
          <Seleccion name="estadoPortal" defaultValue={estadoPortal} aria-label="Filtrar por estatus portal">
            <option value="">Todos los estatus</option>
            <option value="sin_cuenta">Listo para invitar</option>
            <option value="invitacion_pendiente">Invitación vigente</option>
            <option value="activo">Cuenta activa</option>
            <option value="sin_email">Sin correo electrónico</option>
          </Seleccion>
          <Boton type="submit" variante="secundario">
            Filtrar
          </Boton>
        </form>
      </Tarjeta>

      <Tarjeta className="overflow-x-auto p-0">
        <FormularioAccion accion={invitarClientesLoteAccion} textoBoton="Enviar invitaciones seleccionadas" className="grid gap-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Selec.</th>
                <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
                <th scope="col" className="px-4 py-3 font-medium">Correo</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Lotes activos</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado portal</th>
              </tr>
            </thead>
            <tbody>
              {clientes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-tenue">
                    No hay clientes bajo los filtros seleccionados.
                  </td>
                </tr>
              ) : null}
              {clientes.map((c) => {
                const invitable = c.estadoPortal === 'sin_cuenta' || c.estadoPortal === 'invitacion_pendiente'
                return (
                  <tr key={c.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                    <td className="px-4 py-2.5">
                      {invitable ? (
                        <input
                          type="checkbox"
                          name="clienteIds"
                          value={c.id}
                          aria-label={`Seleccionar a ${c.nombreCompleto}`}
                          className="size-4 accent-marca"
                        />
                      ) : (
                        <span className="text-xs text-tenue">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <Link href={`/clientes/${c.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                        {c.nombreCompleto}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-tenue">{c.email ?? 'Sin correo'}</td>
                    <td className="cifra px-4 py-2.5 text-right">{c.lotesActivos}</td>
                    <td className="px-4 py-2.5">
                      <Insignia tono={TONO_ESTADO[c.estadoPortal]} punto>
                        {ETIQUETA_ESTADO[c.estadoPortal]}
                      </Insignia>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde bg-superficie-tenue/50 px-4 py-3 text-xs text-tenue">
            <span>Selecciona hasta 40 clientes elegibles y presiona el botón para emitir enlaces por correo.</span>
          </div>
        </FormularioAccion>
      </Tarjeta>

      <Tarjeta>
        <h2 className="mb-2 text-sm font-semibold">Reenvío individual rápido</h2>
        <div className="flex flex-wrap gap-2">
          {clientes
            .filter((c) => c.estadoPortal === 'sin_cuenta' || c.estadoPortal === 'invitacion_pendiente')
            .slice(0, 8)
            .map((c) => (
              <FormularioAccion
                key={c.id}
                accion={invitarClientePortalAccion}
                textoBoton={`Invitar: ${c.nombreCompleto}`}
                variante="secundario"
                className="inline-flex items-center gap-2"
              >
                <input type="hidden" name="clienteId" value={c.id} />
              </FormularioAccion>
            ))}
        </div>
      </Tarjeta>
    </div>
  )
}
