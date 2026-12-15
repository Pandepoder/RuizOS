import { puede } from '@ruiz/auth'
import { formatearMxn } from '@ruiz/dominio'
import { listarClientes, listarDesarrollos, listarLotes, listarVentas } from '@ruiz/operaciones'
import { Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { apartarLoteAccion, crearYApartarLoteAccion } from '@/acciones/ventas'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { GuiaRapidaPagina } from '@/componentes/guia-rapida-pagina'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ETIQUETA_ESTADO_VENTA } from '../ventas/etiquetas'

const FILTROS_ESTADO = [
  { id: '', etiqueta: 'Todas' },
  { id: 'apartada', etiqueta: 'Apartadas' },
  { id: 'en_enganche', etiqueta: 'En enganche' },
  { id: 'activa', etiqueta: 'Activas' },
  { id: 'cancelada', etiqueta: 'Canceladas' },
] as const

export default async function PaginaVentasExternas({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; loteId?: string }>
}) {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'apartar_lote')) notFound()
  const ctx = await contextoDe(actor)
  const sp = await searchParams
  const estadoFiltro = sp.estado && ['apartada', 'en_enganche', 'activa', 'liquidada', 'cancelada'].includes(sp.estado) ? sp.estado : ''
  const loteIdParam = sp.loteId && /^\d+$/.test(sp.loteId) ? Number(sp.loteId) : null

  const [desarrollos, clientes, ventas] = await Promise.all([
    listarDesarrollos(ctx),
    puede(actor, 'ver_clientes') ? listarClientes(ctx) : Promise.resolve([]),
    puede(actor, 'ver_ventas') ? listarVentas(ctx) : Promise.resolve([]),
  ])

  const activos = desarrollos.filter((d) => d.estado === 'activo' && d.lotesDisponibles > 0)
  const lotesPorDes = await Promise.all(
    activos.map(async (d) =>
      (await listarLotes(ctx, { desarrolloId: d.id }))
        .filter((l) => l.estado === 'disponible')
        .map((l) => ({ id: l.id, texto: `${d.nombre} · ${l.clave} · ${l.superficieM2} m² · ${formatearMxn(l.precioCentavos)}` })),
    ),
  )
  const disponibles = lotesPorDes.flat()
  const lotePreseleccionado = loteIdParam && disponibles.some((l) => l.id === loteIdParam) ? String(loteIdParam) : ''
  const visibles = estadoFiltro ? ventas.filter((v) => v.estado === estadoFiltro) : ventas

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Mesa comercial y asesores"
        titulo="Apartados rápidos y asesores"
        subtitulo={
          actor.rol === 'vendedor_externo'
            ? 'Vista acotada a tus propios prospectos y apartados. La formalización la concluye el área interna de contratos.'
            : 'Aparta cualquier lote disponible en 1 paso (creando al cliente nuevo ahí mismo o eligiendo uno existente).'
        }
      />

      <GuiaRapidaPagina guiaId="ventas-apartados" />

      {lotePreseleccionado ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-acento/60 bg-aviso-fondo px-4 py-2.5 text-xs font-medium text-texto">
          <span>
            Lote preseleccionado desde el mapa:{' '}
            <strong>{disponibles.find((l) => String(l.id) === lotePreseleccionado)?.texto}</strong>
          </span>
          <Insignia tono="exito">Listo para apartar</Insignia>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {puede(actor, 'editar_clientes') ? (
          <Tarjeta>
            <h2 className="mb-1 text-lg font-semibold">Cliente nuevo + apartado en 1 paso</h2>
            <p className="mb-4 text-xs text-tenue">Da de alta al comprador y aparta el lote al mismo tiempo sin cambiar de pantalla.</p>
            <FormularioAccion accion={crearYApartarLoteAccion} textoBoton="Crear cliente y apartar lote" className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Campo etiqueta="Lote disponible" htmlFor="vr-lote">
                  <Seleccion id="vr-lote" name="loteId" required defaultValue={lotePreseleccionado}>
                    <option value="" disabled>
                      Selecciona un lote…
                    </option>
                    {disponibles.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.texto}
                      </option>
                    ))}
                  </Seleccion>
                </Campo>
              </div>
              <Campo etiqueta="Nombre" htmlFor="vr-nombre">
                <Entrada id="vr-nombre" name="nombre" required />
              </Campo>
              <Campo etiqueta="Apellido paterno" htmlFor="vr-paterno">
                <Entrada id="vr-paterno" name="apellidoPaterno" required />
              </Campo>
              <Campo etiqueta="Apellido materno" htmlFor="vr-materno">
                <Entrada id="vr-materno" name="apellidoMaterno" />
              </Campo>
              <Campo etiqueta="Teléfono" htmlFor="vr-tel">
                <Entrada id="vr-tel" name="telefono" placeholder="33 1234 5678" />
              </Campo>
              <div className="sm:col-span-2">
                <Campo etiqueta="Correo electrónico" htmlFor="vr-email">
                  <Entrada id="vr-email" name="email" type="email" />
                </Campo>
              </div>
            </FormularioAccion>
          </Tarjeta>
        ) : null}

        <Tarjeta>
          <h2 className="mb-1 text-lg font-semibold">Apartar para cliente existente</h2>
          <p className="mb-4 text-xs text-tenue">Selecciona uno de tus expedientes activos y reserva un lote disponible.</p>
          {clientes.length > 0 && disponibles.length > 0 ? (
            <FormularioAccion accion={apartarLoteAccion} textoBoton="Apartar lote" className="grid gap-3.5">
              <Campo etiqueta="Cliente" htmlFor="ve-cliente">
                <Seleccion id="ve-cliente" name="clienteId" required defaultValue="">
                  <option value="" disabled>
                    Selecciona un cliente…
                  </option>
                  {clientes
                    .filter((c) => c.estado === 'activo')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombreCompleto} {c.email ? `(${c.email})` : ''}
                      </option>
                    ))}
                </Seleccion>
              </Campo>
              <Campo etiqueta="Lote disponible" htmlFor="ve-lote">
                <Seleccion id="ve-lote" name="loteId" required defaultValue={lotePreseleccionado}>
                  <option value="" disabled>
                    Selecciona un lote…
                  </option>
                  {disponibles.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.texto}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
            </FormularioAccion>
          ) : (
            <p className="text-sm text-tenue">Necesitas al menos un cliente activo y un lote disponible.</p>
          )}
        </Tarjeta>
      </div>

      {puede(actor, 'ver_ventas') ? (
        <Tarjeta className="overflow-x-auto p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borde px-4 py-3">
            <h2 className="font-semibold">Operaciones registradas ({visibles.length})</h2>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {FILTROS_ESTADO.map((f) => (
                <Link
                  key={f.id || 'all'}
                  href={f.id ? `/ventas-externas?estado=${f.id}` : '/ventas-externas'}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    estadoFiltro === f.id ? 'bg-oscuro text-sobre-marca' : 'border border-borde bg-superficie text-texto hover:bg-superficie-tenue'
                  }`}
                >
                  {f.etiqueta}
                </Link>
              ))}
            </div>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Venta</th>
                <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
                <th scope="col" className="px-4 py-3 font-medium">Lote</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Precio</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-tenue">
                    No hay apartados o ventas bajo este filtro.
                  </td>
                </tr>
              ) : null}
              {visibles.map((v) => (
                <tr key={v.id} className="border-b border-borde last:border-0">
                  <td className="px-4 py-2.5">
                    <Link href={`/ventas/${v.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                      Venta #{v.id}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">{v.cliente}</td>
                  <td className="px-4 py-2.5">
                    {v.desarrollo} · {v.lote}
                  </td>
                  <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(v.precioCentavos)}</td>
                  <td className="px-4 py-2.5">
                    <Insignia tono={v.estado === 'cancelada' ? 'peligro' : 'neutro'}>{ETIQUETA_ESTADO_VENTA[v.estado]}</Insignia>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      ) : null}
    </div>
  )
}
