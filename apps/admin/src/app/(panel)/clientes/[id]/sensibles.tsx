'use client'
import { type EstadoSensibles, verDatosSensiblesAccion } from '@/acciones/clientes'
import { FormularioAccion } from '@/componentes/formulario-accion'

/** Los datos restringidos solo se piden al pulsar el botón, y cada consulta queda registrada. */
export function DatosSensibles({ clienteId }: { clienteId: number }) {
  return (
    <FormularioAccion<EstadoSensibles>
      accion={verDatosSensiblesAccion}
      textoBoton="Mostrar CURP, RFC y clave de elector"
      textoEnviando="Consultando…"
      variante="secundario"
      extra={(estado) =>
        estado.datos ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-3" data-testid="datos-sensibles">
            {(
              [
                ['CURP', estado.datos.curp],
                ['RFC', estado.datos.rfc],
                ['Clave de elector', estado.datos.claveElector],
              ] as const
            ).map(([etiqueta, valor]) => (
              <div key={etiqueta}>
                <dt className="text-xs text-tenue">{etiqueta}</dt>
                <dd className="font-mono">{valor ?? '—'}</dd>
              </div>
            ))}
          </dl>
        ) : null
      }
    >
      <input type="hidden" name="clienteId" value={clienteId} />
      <p className="text-sm text-tenue">Esta consulta queda registrada en la bitácora con tu nombre, la fecha y la hora.</p>
    </FormularioAccion>
  )
}
