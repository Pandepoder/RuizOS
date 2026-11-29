import { formatearMxn } from '@ruiz/dominio'
import { listarVentas } from '@ruiz/operaciones'
import { EncabezadoSeccion, Insignia, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'
import { ETIQUETA_ESTADO_VENTA } from './etiquetas'

export default async function PaginaVentas() {
  const { actor } = await requerirStaff()
  const ventas = await oNoEncontrado(async () => listarVentas(await contextoDe(actor)))
  const apartadasOEnganche = ventas.filter((v) => v.estado === 'apartada' || v.estado === 'en_enganche').length
  const activas = ventas.filter((v) => v.estado === 'activa').length
  const liquidadas = ventas.filter((v) => v.estado === 'liquidada').length

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Operación patrimonial"
        titulo="Ventas"
        subtitulo="Para iniciar una venta, abre el expediente del cliente y aparta un lote."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Total operaciones</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{ventas.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Apartadas / En enganche</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-aviso">{apartadasOEnganche}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Activas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-botanico">{activas}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-4 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Liquidadas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{liquidadas}</p>
        </Tarjeta>
      </div>
      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Venta</th>
              <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
              <th scope="col" className="px-4 py-3 font-medium">Lote</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Precio</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Pagado</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Saldo restante</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {ventas.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-tenue">
                  Aún no hay ventas.
                </td>
              </tr>
            ) : null}
            {ventas.map((v) => (
              <tr key={v.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                <td className="px-4 py-2.5">
                  <Link href={`/ventas/${v.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                    Venta {v.id}
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  <Link href={`/clientes/${v.clienteId}`} className="underline-offset-4 hover:underline">
                    {v.cliente}
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  {v.desarrollo} · {v.lote}
                </td>
                <td className="cifra px-4 py-2.5 text-right">{formatearMxn(v.precioCentavos)}</td>
                <td className="cifra px-4 py-2.5 text-right text-exito">{formatearMxn(v.totalPagadoCentavos)}</td>
                <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(v.saldoRestanteCentavos)}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Insignia punto tono={v.estado === 'cancelada' ? 'peligro' : v.estado === 'liquidada' ? 'exito' : 'neutro'}>
                      {ETIQUETA_ESTADO_VENTA[v.estado]}
                    </Insignia>
                    {v.saldoPendiente ? (
                      <Insignia tono={v.plazoVencido ? 'peligro' : 'aviso'}>Saldo pendiente</Insignia>
                    ) : null}
                    {!v.formalizada && v.estado !== 'cancelada' ? <span className="text-xs text-tenue">sin formalizar</span> : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>
    </div>
  )
}
