import { puede } from '@ruiz/auth'
import { formatearMxn } from '@ruiz/dominio'
import { listarConvenios } from '@ruiz/operaciones'
import { EncabezadoSeccion, Entrada, Insignia, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cancelarConvenioAccion } from '@/acciones/pagos'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { GuiaRapidaPagina } from '@/componentes/guia-rapida-pagina'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { formatearFecha } from '../ventas/etiquetas'

export default async function PaginaConvenios() {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'ver_pagos') && !puede(actor, 'crear_convenio')) notFound()
  const ctx = await contextoDe(actor)
  const convenios = await listarConvenios(ctx)
  const vigentes = convenios.filter((c) => c.estado === 'vigente').length
  const cumplidos = convenios.filter((c) => c.estado === 'cumplido').length

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Reestructuras y regularización"
        titulo="Convenios de pago"
        subtitulo="Para crear un nuevo convenio, entra al detalle de la venta correspondiente."
      />

      <GuiaRapidaPagina guiaId="cobranza-caja" />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Convenios totales</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{convenios.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Vigentes</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-aviso">{vigentes}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Cumplidos</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{cumplidos}</p>
        </Tarjeta>
      </div>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Convenio</th>
              <th scope="col" className="px-4 py-3 font-medium">Venta</th>
              <th scope="col" className="px-4 py-3 font-medium">Inicio</th>
              <th scope="col" className="px-4 py-3 font-medium">Plan</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Deuda incluida</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Acción</th>
            </tr>
          </thead>
          <tbody>
            {convenios.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-tenue">
                  Sin convenios registrados.
                </td>
              </tr>
            ) : null}
            {convenios.map((c) => (
              <tr key={c.id} className="border-b border-borde last:border-0">
                <td className="px-4 py-2 font-mono">#{c.id}</td>
                <td className="px-4 py-2">
                  <Link href={`/ventas/${c.ventaId}`} className="text-marca underline-offset-4 hover:underline">
                    Venta #{c.ventaId}
                  </Link>
                </td>
                <td className="px-4 py-2">{formatearFecha(c.fechaInicio)}</td>
                <td className="px-4 py-2">
                  {c.meses} meses × {formatearMxn(c.montoMensualCentavos)}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{formatearMxn(c.deudaCuotasCentavos + c.recargoAcordadoCentavos)}</td>
                <td className="px-4 py-2">
                  <Insignia tono={c.estado === 'cumplido' ? 'exito' : c.estado === 'incumplido' ? 'peligro' : 'neutro'}>{c.estado}</Insignia>
                </td>
                <td className="px-4 py-2 text-right">
                  {c.estado === 'vigente' && puede(actor, 'crear_convenio') ? (
                    <details className="text-left">
                      <summary className="cursor-pointer text-xs text-peligro">Cancelar</summary>
                      <FormularioAccion accion={cancelarConvenioAccion} textoBoton="Confirmar" variante="peligro" className="mt-2 grid gap-2">
                        <input type="hidden" name="convenioId" value={c.id} />
                        <Entrada name="motivo" placeholder="Motivo" minLength={5} maxLength={300} required />
                      </FormularioAccion>
                    </details>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>
    </div>
  )
}
