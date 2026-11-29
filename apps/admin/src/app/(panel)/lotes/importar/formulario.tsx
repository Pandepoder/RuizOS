'use client'
import { formatearMxn } from '@ruiz/dominio'
import { Campo, Entrada } from '@ruiz/ui'
import {
  type EstadoActualizacionCsv,
  type EstadoImportacion,
  actualizarLotesCsvAccion,
  importarLotesAccion,
} from '@/acciones/catalogo'
import { FormularioAccion } from '@/componentes/formulario-accion'

export function FormularioImportacion() {
  return (
    <FormularioAccion<EstadoImportacion> accion={importarLotesAccion} textoBoton="Enviar archivo" textoEnviando="Revisando…" extra={(estado) => <Reporte estado={estado} />}>
      <Campo etiqueta="Archivo CSV" htmlFor="archivo">
        <Entrada id="archivo" name="archivo" type="file" accept=".csv,text/csv" required className="py-1.5" />
      </Campo>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="aplicar" value="si" className="size-4 accent-marca" />
        Importar (sin marcar, solo se valida el archivo y se muestra el resumen)
      </label>
    </FormularioAccion>
  )
}

function Reporte({ estado }: { estado: EstadoImportacion }) {
  const r = estado.reporte
  if (!r) return null

  if (r.errores.length > 0) {
    return (
      <table className="w-full text-left text-sm" data-testid="errores-importacion">
        <thead className="border-b border-borde text-xs text-tenue uppercase">
          <tr>
            <th scope="col" className="w-20 py-2 font-medium">Fila</th>
            <th scope="col" className="py-2 font-medium">Problema</th>
          </tr>
        </thead>
        <tbody>
          {r.errores.slice(0, 200).map((e) => (
            <tr key={e.fila} className="border-b border-borde align-top last:border-0">
              <td className="py-2 tabular-nums">{e.fila}</td>
              <td className="py-2">{e.mensajes.join(' · ')}</td>
            </tr>
          ))}
          {r.errores.length > 200 ? (
            <tr>
              <td colSpan={2} className="py-2 text-tenue">
                …y {r.errores.length - 200} filas más con errores.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    )
  }

  return (
    <table className="w-full text-left text-sm" data-testid="resumen-importacion">
      <thead className="border-b border-borde text-xs text-tenue uppercase">
        <tr>
          <th scope="col" className="py-2 font-medium">Desarrollo</th>
          <th scope="col" className="py-2 text-right font-medium">Lotes</th>
          <th scope="col" className="py-2 text-right font-medium">Superficie</th>
          <th scope="col" className="py-2 text-right font-medium">Valor</th>
        </tr>
      </thead>
      <tbody>
        {r.resumen.map((d) => (
          <tr key={d.desarrollo} className="border-b border-borde last:border-0">
            <td className="py-2">{d.desarrollo}</td>
            <td className="py-2 text-right tabular-nums">{d.lotes}</td>
            <td className="py-2 text-right tabular-nums">{d.superficieM2} m²</td>
            <td className="py-2 text-right tabular-nums">{formatearMxn(d.valorCentavos)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function FormularioActualizacionCsv() {
  return (
    <FormularioAccion<EstadoActualizacionCsv>
      accion={actualizarLotesCsvAccion}
      textoBoton="Revisar / Actualizar lotes"
      textoEnviando="Validando cambios…"
      extra={(estado) => {
        const r = estado.reporte
        if (!r) return null
        if (r.errores.length > 0) {
          return (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-borde text-xs text-tenue uppercase">
                <tr>
                  <th scope="col" className="w-20 py-2 font-medium">Fila</th>
                  <th scope="col" className="py-2 font-medium">Problema</th>
                </tr>
              </thead>
              <tbody>
                {r.errores.slice(0, 100).map((e) => (
                  <tr key={e.fila} className="border-b border-borde align-top last:border-0">
                    <td className="py-2 tabular-nums">{e.fila}</td>
                    <td className="py-2">{e.mensajes.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
        if (r.cambios.length === 0) return null
        return (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-borde text-tenue uppercase">
              <tr>
                <th scope="col" className="py-2 font-medium">Desarrollo</th>
                <th scope="col" className="py-2 font-medium">Lote</th>
                <th scope="col" className="py-2 font-medium">Cambios detectados</th>
              </tr>
            </thead>
            <tbody>
              {r.cambios.slice(0, 100).map((c) => (
                <tr key={c.loteId} className="border-b border-borde align-top last:border-0">
                  <td className="py-2">{c.desarrollo}</td>
                  <td className="py-2 font-mono font-semibold">{c.clave}</td>
                  <td className="py-2">
                    {c.campos.map((f) => `${f.campo}: ${String(f.antes ?? '—')} → ${String(f.despues ?? '—')}`).join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      }}
    >
      <Campo etiqueta="Planilla de actualización (.csv)" htmlFor="archivo_act">
        <Entrada id="archivo_act" name="archivo" type="file" accept=".csv,text/csv" required className="py-1.5" />
      </Campo>
      <Campo etiqueta="Motivo de la actualización (obligatorio al aplicar)" htmlFor="motivo_act">
        <Entrada id="motivo_act" name="motivo" maxLength={240} placeholder="Ej. Ajuste de precios de lista y vinculación de figuras SVG" />
      </Campo>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="aplicar" value="si" className="size-4 accent-marca" />
        Aplicar actualización (sin marcar, solo muestra la vista previa de cambios; nunca toca lotes apartados, vendidos o bloqueados)
      </label>
    </FormularioAccion>
  )
}
