import { puede } from '@ruiz/auth'
import { ETIQUETA_ESTADO_LOTE, formatearMxn } from '@ruiz/dominio'
import { listarDesarrollos, listarLotesGlobal } from '@ruiz/operaciones'
import { Alerta, Boton, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { contextoDe, requerirStaff } from '@/servidor/auth'

const TONO = { disponible: 'exito', apartado: 'aviso', vendido: 'peligro', bloqueado: 'neutro', no_disponible: 'neutro' } as const

export default async function PaginaLotesGlobal({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; desarrolloId?: string; estado?: string; saldo?: string }>
}) {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'ver_lotes')) notFound()
  const ctx = await contextoDe(actor)
  const sp = await searchParams

  const busqueda = (sp.q ?? '').slice(0, 80)
  const desarrolloId = sp.desarrolloId && /^\d+$/.test(sp.desarrolloId) ? sp.desarrolloId : ''
  const estado = sp.estado && ['disponible', 'apartado', 'vendido', 'bloqueado', 'no_disponible'].includes(sp.estado) ? sp.estado : ''
  const soloSaldoPendiente = sp.saldo === 'si'

  const [desarrollos, resultado] = await Promise.all([
    listarDesarrollos(ctx),
    listarLotesGlobal(ctx, {
      busqueda: busqueda || undefined,
      desarrolloId: desarrolloId || undefined,
      estado: estado || undefined,
      ...(soloSaldoPendiente ? { soloSaldoPendiente: true } : {}),
    }),
  ])

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Inventario inmobiliario"
        titulo="Buscador global de lotes"
        subtitulo="Localiza lotes entre todos los desarrollos por clave, manzana, estatus o proyecto."
        acciones={
          puede(actor, 'importar_lotes') ? (
            <Link
              href="/lotes/importar"
              className="boton-animado rounded-none border border-acento/60 bg-oscuro-suave px-3.5 py-2 text-xs font-semibold tracking-wider text-acento uppercase hover:bg-acento hover:text-oscuro"
            >
              Importación masiva CSV
            </Link>
          ) : null
        }
      />

      <Alerta tono="aviso">
        Política operativa: los terrenos no se liberan automáticamente al vencer plazos o bloqueos; permanecen marcados con{' '}
        <strong>saldo pendiente</strong> hasta atención del personal y únicamente un <strong>administrador</strong> puede quitar bloqueos o aprobar extensiones/vigencias.
      </Alerta>

      <Tarjeta>
        <form className="grid gap-3 sm:grid-cols-[1fr_13rem_11rem_12rem_auto]" role="search">
          <Entrada
            name="q"
            defaultValue={busqueda}
            placeholder="Buscar clave (N-12, 1-4), manzana o desarrollo…"
            aria-label="Buscar lotes"
            maxLength={80}
          />
          <Seleccion name="desarrolloId" defaultValue={desarrolloId} aria-label="Filtrar por desarrollo">
            <option value="">Todos los desarrollos</option>
            {desarrollos.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {d.nombre} ({d.clave})
              </option>
            ))}
          </Seleccion>
          <Seleccion name="estado" defaultValue={estado} aria-label="Filtrar por estatus">
            <option value="">Todos los estatus</option>
            <option value="disponible">Disponible</option>
            <option value="apartado">Apartado</option>
            <option value="vendido">Vendido</option>
            <option value="bloqueado">Bloqueado</option>
            <option value="no_disponible">No disponible</option>
          </Seleccion>
          <Seleccion name="saldo" defaultValue={soloSaldoPendiente ? 'si' : ''} aria-label="Filtrar por saldo pendiente">
            <option value="">Cualquier saldo</option>
            <option value="si">Solo con saldo pendiente</option>
          </Seleccion>
          <Boton type="submit" variante="secundario">
            Filtrar
          </Boton>
        </form>
      </Tarjeta>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <caption className="px-4 pt-4 text-left font-semibold">
            Mostrando {resultado.totalMostrados} lotes{resultado.totalMostrados === 150 ? ' (máximo 150 resultados; afina tu búsqueda)' : ''}
          </caption>
          <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Lote</th>
              <th scope="col" className="px-4 py-3 font-medium">Desarrollo</th>
              <th scope="col" className="px-4 py-3 font-medium">Manzana</th>
              <th scope="col" className="px-4 py-3 font-medium">Tipo</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Superficie</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Precio</th>
              <th scope="col" className="px-4 py-3 font-medium">Estatus</th>
            </tr>
          </thead>
          <tbody>
            {resultado.lotes.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-tenue">
                  Ningún lote coincide con los filtros actuales.
                </td>
              </tr>
            ) : null}
            {resultado.lotes.map((l) => (
              <tr key={l.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                <td className="px-4 py-2.5 font-medium">
                  <Link href={`/lotes/${l.id}`} className="text-marca underline-offset-4 hover:underline">
                    {l.clave}
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  <Link href={`/desarrollos/${l.desarrolloId}`} className="text-tenue hover:text-texto hover:underline">
                    {l.desarrolloNombre}
                  </Link>
                </td>
                <td className="px-4 py-2.5">{l.manzana}</td>
                <td className="px-4 py-2.5 text-tenue">{l.tipo}</td>
                <td className="cifra px-4 py-2.5 text-right">{l.superficieM2} m²</td>
                <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(l.precioCentavos)}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Insignia tono={TONO[l.estado]} punto>
                      {ETIQUETA_ESTADO_LOTE[l.estado]}
                    </Insignia>
                    {l.saldoPendiente ? (
                      <Insignia tono={l.motivoSaldoPendiente && l.motivoSaldoPendiente !== 'saldo_pendiente' ? 'peligro' : 'aviso'}>
                        Saldo pendiente
                      </Insignia>
                    ) : null}
                    {l.bloqueoVencido ? <Insignia tono="peligro">Vigencia vencida</Insignia> : null}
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
