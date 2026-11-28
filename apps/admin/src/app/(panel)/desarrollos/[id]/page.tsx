import { puede } from '@ruiz/auth'
import { ETIQUETA_ESTADO_LOTE, formatearMxn } from '@ruiz/dominio'
import { listarLotes, obtenerDesarrollo } from '@ruiz/operaciones'
import { Alerta, Campo, EncabezadoSeccion, Entrada, Insignia, MapaLotes, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { crearLoteAccion, editarDesarrolloAccion, subirMapaAccion } from '@/acciones/catalogo'
import { CamposDesarrollo, CamposLote } from '@/componentes/campos-catalogo'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { VinculadorFigurasMapa } from '@/componentes/vinculador-figuras-mapa'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'

const TONO = { disponible: 'exito', apartado: 'neutro', vendido: 'peligro', bloqueado: 'neutro', no_disponible: 'neutro' } as const

export default async function PaginaDesarrollo({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requerirStaff()
  const { id } = await params
  const ctx = await contextoDe(actor)
  const { mapa, ...desarrollo } = await oNoEncontrado(() => obtenerDesarrollo(ctx, id))
  const lotes = await oNoEncontrado(() => listarLotes(ctx, { desarrolloId: desarrollo.id }))

  const editaDesarrollo = puede(actor, 'editar_desarrollos')
  const editaLotes = puede(actor, 'editar_lotes')
  const ligadas = new Set(lotes.map((l) => l.mapaPathId))
  const figurasLibres = mapa?.figuras.map((f) => f.id).filter((f) => !ligadas.has(f)) ?? []
  const etiqueta = (l: (typeof lotes)[number]) => `Lote ${l.clave} · ${ETIQUETA_ESTADO_LOTE[l.estado]} · ${l.superficieM2} m² · ${formatearMxn(l.precioCentavos)}`

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta={
          <Link href="/desarrollos" className="text-acento underline-offset-4 hover:underline">
            ← Desarrollos
          </Link>
        }
        titulo={
          <>
            {desarrollo.nombre} <span className="font-mono text-lg text-acento">{desarrollo.clave}</span>
          </>
        }
        subtitulo={
          <span className="cifra">
            {lotes.length} lotes · {lotes.filter((l) => l.estado === 'disponible').length} disponibles · apartado {formatearMxn(desarrollo.montoApartadoCentavos)} · enganche mínimo{' '}
            {formatearMxn(desarrollo.engancheMinimoCentavos)}
          </span>
        }
        acciones={
          <Insignia punto tono={desarrollo.estado === 'activo' ? 'exito' : 'neutro'}>
            {desarrollo.estado}
          </Insignia>
        }
      />

      {mapa ? (
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Mapa</h2>
          <MapaLotes
            mapa={mapa}
            titulo={`Mapa de ${desarrollo.nombre}`}
            lotes={lotes
              .filter((l) => l.mapaPathId)
              .map((l) => ({
                figura: l.mapaPathId!,
                estado: l.estado,
                etiqueta: etiqueta(l),
                href: `/lotes/${l.id}`,
                clave: l.clave,
                manzana: l.manzana,
                tipo: l.tipo ?? undefined,
                superficieM2: l.superficieM2,
                precioCentavos: l.precioCentavos,
                precioM2Centavos: l.precioM2Centavos,
                apartadoCentavos: desarrollo.montoApartadoCentavos ?? undefined,
              }))}
          />
          <VinculadorFigurasMapa
            totalFiguras={mapa.figuras.length}
            lotesTotales={lotes.length}
            figurasLibres={figurasLibres}
            puedeEditarLotes={editaLotes}
          />
        </Tarjeta>
      ) : null}

      <Alerta tono="aviso">
        Los terrenos no se liberan automáticamente al vencer apartados, enganches o bloqueos: quedan marcados con{' '}
        <strong>saldo pendiente</strong> o bloqueo vencido, solo personal autorizado cancela ventas y únicamente un{' '}
        <strong>administrador</strong> puede quitar bloqueos o aprobar vigencias.
      </Alerta>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Lote</th>
              <th scope="col" className="px-4 py-3 font-medium">Tipo</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Superficie</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Precio / m²</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Precio</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {lotes.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-tenue">
                  Este desarrollo aún no tiene lotes.
                </td>
              </tr>
            ) : null}
            {lotes.map((l) => (
              <tr key={l.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                <td className="px-4 py-2.5">
                  <Link href={`/lotes/${l.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                    {l.clave}
                  </Link>
                </td>
                <td className="px-4 py-2.5">{l.tipo}</td>
                <td className="cifra px-4 py-2.5 text-right">{l.superficieM2} m²</td>
                <td className="cifra px-4 py-2.5 text-right">{formatearMxn(l.precioM2Centavos)}</td>
                <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(l.precioCentavos)}</td>
                <td className="px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Insignia punto tono={TONO[l.estado]}>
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

      {editaLotes ? (
        <Tarjeta>
          <details id="panel-agregar-lote">
            <summary className="cursor-pointer font-semibold">Agregar un lote</summary>
            <FormularioAccion accion={crearLoteAccion} textoBoton="Crear lote" limpiarAlTerminar className="mt-4 grid gap-4 sm:grid-cols-3">
              <CamposLote desarrolloId={desarrollo.id} figuras={figurasLibres} />
            </FormularioAccion>
          </details>
        </Tarjeta>
      ) : null}

      {editaDesarrollo ? (
        <>
          <Tarjeta>
            <details>
              <summary className="cursor-pointer font-semibold">{mapa ? 'Reemplazar el mapa' : 'Subir el mapa'}</summary>
              <p className="mt-2 text-sm text-tenue">
                Archivo SVG de hasta 2 MB. Del archivo solo se conservan las figuras y los textos; después se liga cada lote con su figura (campo «Figura del mapa» del lote, o columna
                «figuramapa» de la carga masiva).
              </p>
              <FormularioAccion accion={subirMapaAccion} textoBoton="Guardar mapa" textoEnviando="Procesando…" className="mt-4 grid gap-4">
                <input type="hidden" name="desarrolloId" value={desarrollo.id} />
                <Campo etiqueta="Archivo SVG" htmlFor="archivo">
                  <Entrada id="archivo" name="archivo" type="file" accept=".svg,image/svg+xml" required className="py-1.5" />
                </Campo>
              </FormularioAccion>
            </details>
          </Tarjeta>
          <Tarjeta>
            <details>
              <summary className="cursor-pointer font-semibold">Editar datos del desarrollo</summary>
              <FormularioAccion accion={editarDesarrolloAccion} textoBoton="Guardar cambios" className="mt-4 grid gap-4 sm:grid-cols-3">
                <CamposDesarrollo d={desarrollo} />
              </FormularioAccion>
            </details>
          </Tarjeta>
        </>
      ) : null}
    </div>
  )
}
