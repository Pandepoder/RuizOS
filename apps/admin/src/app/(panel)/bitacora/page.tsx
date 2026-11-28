import { puede } from '@ruiz/auth'
import { listarBitacora } from '@ruiz/operaciones'
import { Boton, Campo, EncabezadoSeccion, Entrada, Tarjeta } from '@ruiz/ui'
import { notFound } from 'next/navigation'
import { contextoDe, requerirStaff } from '@/servidor/auth'

const fechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Mexico_City' })

export default async function PaginaBitacora({ searchParams }: { searchParams: Promise<{ tabla?: string; accion?: string }> }) {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'ver_bitacora')) notFound()
  const { tabla, accion } = await searchParams
  const ctx = await contextoDe(actor)

  const eventos = await listarBitacora(ctx, {
    tabla: tabla?.trim() || undefined,
    accion: accion?.trim() || undefined,
  })
  const tablasDistintas = new Set(eventos.map((e) => e.tabla)).size

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Trazabilidad forense"
        titulo="Bitácora de auditoría"
        subtitulo="Registro de solo inserción protegido por triggers PostgreSQL para eventos contables, accesos sensibles y cambios de estado."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Eventos mostrados</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{eventos.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Tablas auditadas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-botanico">{tablasDistintas}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Modo de bitácora</p>
          <p className="mt-1.5 text-lg font-semibold text-exito">Solo inserción activa</p>
        </Tarjeta>
      </div>

      <Tarjeta>
        <form method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Campo etiqueta="Tabla (opcional)" htmlFor="f_tabla">
            <Entrada id="f_tabla" name="tabla" defaultValue={tabla ?? ''} placeholder="ej. pagos, clientes, ventas" maxLength={60} />
          </Campo>
          <Campo etiqueta="Acción (opcional)" htmlFor="f_accion">
            <Entrada id="f_accion" name="accion" defaultValue={accion ?? ''} placeholder="insert, update, lectura_sensible" maxLength={40} />
          </Campo>
          <Boton type="submit">Filtrar</Boton>
        </form>
      </Tarjeta>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-borde text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Momento</th>
              <th scope="col" className="px-4 py-3 font-medium">Actor</th>
              <th scope="col" className="px-4 py-3 font-medium">Acción</th>
              <th scope="col" className="px-4 py-3 font-medium">Tabla / registro</th>
              <th scope="col" className="px-4 py-3 font-medium">IP</th>
              <th scope="col" className="px-4 py-3 font-medium">Detalle</th>
            </tr>
          </thead>
          <tbody>
            {eventos.map((e) => (
              <tr key={e.id} className="border-b border-borde last:border-0">
                <td className="px-4 py-2 whitespace-nowrap">{fechaHora.format(e.ocurridoAt)}</td>
                <td className="px-4 py-2">
                  {e.tipoActor} {e.usuarioId ? `(${e.usuarioId})` : ''}
                </td>
                <td className="px-4 py-2 font-mono">{e.accion}</td>
                <td className="px-4 py-2 font-mono">
                  {e.tabla}
                  {e.registroId ? `#${e.registroId}` : ''}
                </td>
                <td className="px-4 py-2 font-mono text-tenue">{e.ip ?? '—'}</td>
                <td className="px-4 py-2">
                  {e.antes !== null || e.despues !== null ? (
                    <details>
                      <summary className="cursor-pointer font-medium text-marca">Ver</summary>
                      <pre className="mt-1 max-w-xs overflow-x-auto rounded border border-borde bg-fondo p-2 text-[11px] leading-snug">
                        {JSON.stringify({ ...(e.antes !== null ? { antes: e.antes } : {}), ...(e.despues !== null ? { despues: e.despues } : {}) }, null, 2)}
                      </pre>
                    </details>
                  ) : (
                    <span className="text-tenue">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>
    </div>
  )
}
