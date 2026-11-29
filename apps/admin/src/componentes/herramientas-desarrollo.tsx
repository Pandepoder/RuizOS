'use client'

import { formatearMxn } from '@ruiz/dominio'
import { Campo, Entrada, Seleccion } from '@ruiz/ui'
import {
  type EstadoAjustePrecios,
  type EstadoAutoVincular,
  ajustarPreciosMasivoAccion,
  autoVincularMapaAccion,
} from '@/acciones/catalogo'
import { FormularioAccion } from './formulario-accion'

export function FormularioAutoVincularMapa({ desarrolloId }: { desarrolloId: number }) {
  return (
    <FormularioAccion<EstadoAutoVincular>
      accion={autoVincularMapaAccion}
      textoBoton="Evaluar / Auto-vincular figuras"
      textoEnviando="Analizando…"
      extra={(estado) => {
        const r = estado.resultado
        if (!r || r.emparejamientos.length === 0) return null
        return (
          <div className="mt-2 overflow-x-auto rounded-control border border-borde">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-borde bg-superficie-tenue text-tenue uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Lote</th>
                  <th scope="col" className="px-3 py-2 font-medium">Figura SVG detectada</th>
                </tr>
              </thead>
              <tbody>
                {r.emparejamientos.slice(0, 60).map((e) => (
                  <tr key={e.loteId} className="border-b border-borde last:border-0">
                    <td className="px-3 py-1.5 font-mono font-medium">{e.loteClave}</td>
                    <td className="px-3 py-1.5 font-mono text-marca">{e.figuraId}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }}
    >
      <input type="hidden" name="desarrolloId" value={desarrolloId} />
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-texto">
        <input type="checkbox" name="aplicar" value="si" className="size-4 accent-marca" />
        <span>Aplicar vinculación (sin marcar, solo muestra la vista previa de coincidencias 1 a 1)</span>
      </label>
    </FormularioAccion>
  )
}

export function FormularioAjustePreciosMasivo({
  desarrolloId,
  manzanas,
}: {
  desarrolloId: number
  manzanas: string[]
}) {
  return (
    <FormularioAccion<EstadoAjustePrecios>
      accion={ajustarPreciosMasivoAccion}
      textoBoton="Calcular / Aplicar ajuste"
      textoEnviando="Calculando…"
      className="grid gap-4 sm:grid-cols-3"
      extra={(estado) => {
        const r = estado.resultado
        if (!r || r.lotesAfectados.length === 0) return null
        return (
          <div className="mt-2 overflow-x-auto rounded-control border border-borde">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-borde bg-superficie-tenue text-tenue uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Lote</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">m²</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">$/m² antes</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">$/m² nuevo</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Precio total nuevo</th>
                </tr>
              </thead>
              <tbody>
                {r.lotesAfectados.slice(0, 60).map((l) => (
                  <tr key={l.loteId} className="border-b border-borde last:border-0">
                    <td className="px-3 py-1.5 font-mono font-medium">{l.clave}</td>
                    <td className="cifra px-3 py-1.5 text-right">{l.superficieM2}</td>
                    <td className="cifra px-3 py-1.5 text-right text-tenue">{formatearMxn(l.precioM2AntesCentavos)}</td>
                    <td className="cifra px-3 py-1.5 text-right font-semibold text-marca">{formatearMxn(l.precioM2DespuesCentavos)}</td>
                    <td className="cifra px-3 py-1.5 text-right font-semibold">{formatearMxn(l.precioDespuesCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }}
    >
      <input type="hidden" name="desarrolloId" value={desarrolloId} />
      <Campo etiqueta="Modo de ajuste" htmlFor="aj_modo">
        <Seleccion id="aj_modo" name="modo" defaultValue="porcentaje">
          <option value="porcentaje">Porcentaje (+/- % sobre precio/m² actual)</option>
          <option value="monto_m2">Fijar precio exacto por m² (MXN)</option>
        </Seleccion>
      </Campo>
      <Campo etiqueta="Valor" htmlFor="aj_valor" ayuda="Ej. 5 o -3 para %, o 2800.00 para monto/m².">
        <Entrada id="aj_valor" name="valor" required placeholder="5" />
      </Campo>
      <Campo etiqueta="Manzana (opcional)" htmlFor="aj_manzana">
        <Seleccion id="aj_manzana" name="manzana" defaultValue="">
          <option value="">Todas las manzanas</option>
          {manzanas.map((m) => (
            <option key={m} value={m}>
              Manzana {m}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <div className="sm:col-span-3">
        <Campo etiqueta="Motivo del ajuste (obligatorio al aplicar)" htmlFor="aj_motivo">
          <Entrada id="aj_motivo" name="motivo" maxLength={240} placeholder="Ej. Actualización de lista de precios Q4 2026" />
        </Campo>
      </div>
      <div className="sm:col-span-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-texto">
          <input type="checkbox" name="aplicar" value="si" className="size-4 accent-marca" />
          <span>Aplicar cambio real únicamente en lotes disponibles (sin marcar, solo vista previa)</span>
        </label>
      </div>
    </FormularioAccion>
  )
}
