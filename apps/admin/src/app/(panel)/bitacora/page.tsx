import { puede } from '@ruiz/auth'
import { listarBitacoraPaginada } from '@ruiz/operaciones'
import { Boton, Campo, EncabezadoSeccion, Entrada, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { DiffAuditoria } from '@/componentes/diff-auditoria'
import { contextoDe, requerirStaff } from '@/servidor/auth'

const fechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Mexico_City' })

export default async function PaginaBitacora({
  searchParams,
}: {
  searchParams: Promise<{ tabla?: string; accion?: string; registroId?: string; desde?: string; hasta?: string; pagina?: string }>
}) {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'ver_bitacora')) notFound()
  const sp = await searchParams
  const ctx = await contextoDe(actor)

  const resultado = await listarBitacoraPaginada(ctx, {
    tabla: sp.tabla?.trim() || undefined,
    accion: sp.accion?.trim() || undefined,
    registroId: sp.registroId?.trim() || undefined,
    desde: sp.desde?.trim() || undefined,
    hasta: sp.hasta?.trim() || undefined,
    pagina: sp.pagina ?? '1',
    porPagina: 50,
  })
  const { eventos, total, pagina, totalPaginas } = resultado
  const tablasDistintas = new Set(eventos.map((e) => e.tabla).filter(Boolean)).size

  const qs = (p: number) => {
    const params = new URLSearchParams()
    if (sp.tabla?.trim()) params.set('tabla', sp.tabla.trim())
    if (sp.accion?.trim()) params.set('accion', sp.accion.trim())
    if (sp.registroId?.trim()) params.set('registroId', sp.registroId.trim())
    if (sp.desde?.trim()) params.set('desde', sp.desde.trim())
    if (sp.hasta?.trim()) params.set('hasta', sp.hasta.trim())
    params.set('pagina', String(p))
    return `/bitacora?${params.toString()}`
  }

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Trazabilidad forense"
        titulo="Bitácora de auditoría"
        subtitulo="Registro de solo inserción protegido por triggers PostgreSQL con diffs estructurados para eventos contables, accesos sensibles y cambios de configuración."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Eventos coincidentes</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{total}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Tablas en página</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-botanico">{tablasDistintas}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Modo de bitácora</p>
          <p className="mt-1.5 text-lg font-semibold text-exito">Solo inserción activa</p>
        </Tarjeta>
      </div>

      <Tarjeta>
        <form method="get" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:items-end">
          <Campo etiqueta="Tabla" htmlFor="f_tabla">
            <Entrada id="f_tabla" name="tabla" defaultValue={sp.tabla ?? ''} placeholder="pagos, desarrollos…" maxLength={60} />
          </Campo>
          <Campo etiqueta="Acción" htmlFor="f_accion">
            <Entrada id="f_accion" name="accion" defaultValue={sp.accion ?? ''} placeholder="update, insert…" maxLength={60} />
          </Campo>
          <Campo etiqueta="ID registro" htmlFor="f_reg">
            <Entrada id="f_reg" name="registroId" defaultValue={sp.registroId ?? ''} placeholder="ej. 12 o identidad" maxLength={80} />
          </Campo>
          <Campo etiqueta="Desde" htmlFor="f_desde">
            <Entrada id="f_desde" name="desde" type="date" defaultValue={sp.desde ?? ''} />
          </Campo>
          <Campo etiqueta="Hasta" htmlFor="f_hasta">
            <Entrada id="f_hasta" name="hasta" type="date" defaultValue={sp.hasta ?? ''} />
          </Campo>
          <div className="flex gap-2">
            <Boton type="submit">Filtrar</Boton>
            <Link
              href="/bitacora"
              className="inline-flex items-center justify-center rounded-control border border-borde bg-superficie px-3 py-2 text-xs font-medium text-texto hover:border-oscuro"
            >
              Limpiar
            </Link>
          </div>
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
              <th scope="col" className="px-4 py-3 font-medium">Cambios / detalle</th>
            </tr>
          </thead>
          <tbody>
            {eventos.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-tenue">
                  Sin registros para los filtros seleccionados.
                </td>
              </tr>
            ) : null}
            {eventos.map((e) => (
              <tr key={e.id} className="border-b border-borde align-top last:border-0">
                <td className="px-4 py-2 whitespace-nowrap">{fechaHora.format(e.ocurridoAt)}</td>
                <td className="px-4 py-2">
                  <div className="font-medium text-texto">{e.actorNombre ?? e.tipoActor}</div>
                  {e.actorEmail ? <div className="text-[11px] text-tenue">{e.actorEmail}</div> : e.usuarioId ? <div className="font-mono text-[11px] text-tenue">{e.usuarioId}</div> : null}
                </td>
                <td className="px-4 py-2 font-mono">{e.accion}</td>
                <td className="px-4 py-2 font-mono">
                  {e.tabla ?? '—'}
                  {e.registroId ? `#${e.registroId}` : ''}
                </td>
                <td className="px-4 py-2 font-mono text-tenue">{e.ip ?? '—'}</td>
                <td className="px-4 py-2">
                  {e.cambios.length > 0 ? (
                    <details>
                      <summary className="cursor-pointer font-medium text-marca">Ver {e.cambios.length} cambio(s)</summary>
                      <div className="mt-2 max-w-xl">
                        <DiffAuditoria cambios={e.cambios} />
                      </div>
                    </details>
                  ) : e.antes !== null || e.despues !== null ? (
                    <details>
                      <summary className="cursor-pointer font-medium text-marca">Ver JSON</summary>
                      <pre className="mt-1 max-w-md overflow-x-auto rounded border border-borde bg-fondo p-2 text-[11px] leading-snug">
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

        {totalPaginas > 1 ? (
          <div className="flex items-center justify-between border-t border-borde px-4 py-3 text-xs">
            <span className="text-tenue">
              Página {pagina} de {totalPaginas} ({total} eventos)
            </span>
            <div className="flex gap-3">
              {pagina > 1 ? (
                <Link href={qs(pagina - 1)} className="text-marca underline-offset-4 hover:underline">
                  ← Anterior
                </Link>
              ) : null}
              {pagina < totalPaginas ? (
                <Link href={qs(pagina + 1)} className="text-marca underline-offset-4 hover:underline">
                  Siguiente →
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </Tarjeta>
    </div>
  )
}
