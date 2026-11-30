import { puede } from '@ruiz/auth'
import { formatearMxn, hoyMx } from '@ruiz/dominio'
import { listarCargosExtra, listarDesarrollos, listarLotes } from '@ruiz/operaciones'
import { Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import { notFound } from 'next/navigation'
import { cancelarCargoExtraAccion, crearCargoExtraAccion } from '@/acciones/pagos'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { formatearFecha } from '../ventas/etiquetas'

export default async function PaginaCargosExtra() {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'gestionar_cargos_extra')) notFound()
  const ctx = await contextoDe(actor)

  const [cargos, desarrollos] = await Promise.all([listarCargosExtra(ctx), listarDesarrollos(ctx)])
  const lotesPorDes = await Promise.all(
    desarrollos.map(async (d) =>
      (await listarLotes(ctx, { desarrolloId: d.id })).map((l) => ({ id: l.id, texto: `${d.nombre} · ${l.clave}` })),
    ),
  )
  const lotes = lotesPorDes.flat()
  const cargosActivos = cargos.filter((c) => c.estado === 'activo')
  const montoActivoCentavos = cargosActivos.reduce((s, c) => s + c.montoCentavos, 0)

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Conceptos adicionales"
        titulo="Cargos extra por lote"
        subtitulo="Cuotas de mantenimiento, servicios extraordinarios y conceptos recurrentes aplicables a la cobranza de lotes."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Cargos registrados</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{cargos.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Activos</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{cargosActivos.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Monto activo</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-marca-fuerte">{formatearMxn(montoActivoCentavos)}</p>
        </Tarjeta>
      </div>

      <Tarjeta>
        <h2 className="mb-4 font-semibold">Registrar cargo extra</h2>
        <FormularioAccion accion={crearCargoExtraAccion} textoBoton="Crear cargo" limpiarAlTerminar className="grid gap-4 sm:grid-cols-2">
          <Campo etiqueta="Lote" htmlFor="ce_lote">
            <Seleccion id="ce_lote" name="loteId" required defaultValue="">
              <option value="" disabled>
                Elige un lote
              </option>
              {lotes.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.texto}
                </option>
              ))}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Concepto" htmlFor="ce_concepto">
            <Entrada id="ce_concepto" name="concepto" required minLength={2} maxLength={160} />
          </Campo>
          <Campo etiqueta="Monto (pesos)" htmlFor="ce_monto">
            <Entrada id="ce_monto" name="monto" inputMode="decimal" required />
          </Campo>
          <Campo etiqueta="Fecha de inicio de vigencia" htmlFor="ce_inicio">
            <Entrada id="ce_inicio" name="fechaInicio" type="date" defaultValue={hoyMx(ctx.ahora)} min={hoyMx(ctx.ahora)} required />
          </Campo>
          <Campo etiqueta="Fecha fin (opcional)" htmlFor="ce_fin">
            <Entrada id="ce_fin" name="fechaFin" type="date" />
          </Campo>
        </FormularioAccion>
      </Tarjeta>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Lote</th>
              <th scope="col" className="px-4 py-3 font-medium">Concepto</th>
              <th scope="col" className="px-4 py-3 font-medium">Vigencia</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Monto</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Acción</th>
            </tr>
          </thead>
          <tbody>
            {cargos.map((c) => (
              <tr key={c.id} className="border-b border-borde last:border-0">
                <td className="px-4 py-2">
                  {c.desarrolloNombre} · {c.loteClave}
                </td>
                <td className="px-4 py-2">{c.concepto}</td>
                <td className="px-4 py-2">
                  {formatearFecha(c.fechaInicio)} {c.fechaFin ? `al ${formatearFecha(c.fechaFin)}` : 'en adelante'}
                </td>
                <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatearMxn(c.montoCentavos)}</td>
                <td className="px-4 py-2">
                  <Insignia tono={c.estado === 'activo' ? 'exito' : 'peligro'}>{c.estado}</Insignia>
                </td>
                <td className="px-4 py-2 text-right">
                  {c.estado === 'activo' ? (
                    <details className="text-left">
                      <summary className="cursor-pointer text-xs text-peligro">Cancelar</summary>
                      <FormularioAccion accion={cancelarCargoExtraAccion} textoBoton="Confirmar" variante="peligro" className="mt-2 grid gap-2">
                        <input type="hidden" name="cargoId" value={c.id} />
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
