import { puede } from '@ruiz/auth'
import { ETIQUETA_ESTADO_LOTE, formatearMxn } from '@ruiz/dominio'
import { listarLotes, obtenerDesarrollo, obtenerLote } from '@ruiz/operaciones'
import { Alerta, Campo, EncabezadoSeccion, Entrada, Insignia, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { bloquearLoteAccion, desbloquearLoteAccion, editarLoteAccion, extenderVigenciaBloqueoAccion } from '@/acciones/catalogo'
import { CamposLote } from '@/componentes/campos-catalogo'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'

const fechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' })

const ETIQUETA_MOTIVO_SALDO = {
  apartado_vencido: 'Apartado con vigencia vencida',
  enganche_vencido: 'Enganche con plazo vencido',
  cuotas_vencidas: 'Cuotas vencidas con saldo pendiente',
  saldo_pendiente: 'Operación vigente con saldo pendiente',
} as const

export default async function PaginaLote({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requerirStaff()
  const { id } = await params
  const ctx = await contextoDe(actor)
  const lote = await oNoEncontrado(() => obtenerLote(ctx, id))
  const desarrollo = await oNoEncontrado(() => obtenerDesarrollo(ctx, lote.desarrolloId))

  const edita = puede(actor, 'editar_lotes')
  let figuras: string[] = []
  if (edita && desarrollo.mapa) {
    const ligadas = new Set((await listarLotes(ctx, { desarrolloId: desarrollo.id })).filter((l) => l.id !== lote.id).map((l) => l.mapaPathId))
    figuras = desarrollo.mapa.figuras.map((f) => f.id).filter((f) => !ligadas.has(f))
  }

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta={
          <Link href={`/desarrollos/${desarrollo.id}`} className="text-acento underline-offset-4 hover:underline">
            ← {desarrollo.nombre}
          </Link>
        }
        titulo={
          <span className="flex flex-wrap items-center gap-3">
            Lote {lote.clave}{' '}
            <Insignia tono={lote.estado === 'disponible' ? 'exito' : 'neutro'}>{ETIQUETA_ESTADO_LOTE[lote.estado]}</Insignia>
            {lote.saldoPendiente ? <Insignia tono="aviso">Saldo pendiente</Insignia> : null}
            {lote.bloqueoVencido ? <Insignia tono="peligro">Bloqueo vencido</Insignia> : null}
          </span>
        }
        subtitulo={
          <span className="cifra">
            {lote.tipo} · {lote.superficieM2} m² × {formatearMxn(lote.precioM2Centavos)} = <strong className="text-sobre-marca">{formatearMxn(lote.precioCentavos)}</strong>
          </span>
        }
      />

      {lote.saldoPendiente ? (
        <Alerta tono="aviso">
          <strong>Lote con saldo pendiente:</strong>{' '}
          {lote.motivoSaldoPendiente ? ETIQUETA_MOTIVO_SALDO[lote.motivoSaldoPendiente] : 'Existe un saldo pendiente por cubrir.'} Este terreno no se libera automáticamente.{' '}
          {lote.ventaVigenteId ? (
            <Link href={`/ventas/${lote.ventaVigenteId}`} className="font-medium underline underline-offset-4">
              Revisar Venta #{lote.ventaVigenteId} →
            </Link>
          ) : null}
        </Alerta>
      ) : null}

      {lote.estado === 'bloqueado' ? (
        <Alerta tono={lote.bloqueoVencido ? 'error' : 'aviso'}>
          {lote.motivoBloqueo ? (
            <>
              Bloqueado por {lote.bloqueadoPorNombre ?? 'una persona del equipo'}: «{lote.motivoBloqueo}».{' '}
              {lote.bloqueadoHasta ? `Vigencia hasta el ${fechaHora.format(lote.bloqueadoHasta)}.` : 'Sin fecha de vencimiento.'}
            </>
          ) : (
            'Este lote está bloqueado.'
          )}{' '}
          {lote.bloqueoVencido ? 'Vigencia vencida: permanece bloqueado hasta que un administrador quite el bloqueo o apruebe una extensión.' : 'Solo un administrador puede quitar el bloqueo o extender su vigencia.'}
        </Alerta>
      ) : null}

      {lote.estado === 'disponible' && puede(actor, 'bloquear_lote') ? (
        <Tarjeta>
          <h2 className="mb-4 font-semibold">Bloquear</h2>
          <FormularioAccion accion={bloquearLoteAccion} textoBoton="Bloquear lote" variante="secundario" className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <input type="hidden" name="loteId" value={lote.id} />
            <Campo etiqueta="Motivo" htmlFor="motivo">
              <Entrada id="motivo" name="motivo" required minLength={3} maxLength={200} />
            </Campo>
            {puede(actor, 'aprobar_extension_vigencia') ? (
              <Campo etiqueta="Días de vigencia (solo admin)" htmlFor="dias" ayuda="Vacío = sin vencimiento.">
                <Entrada id="dias" name="dias" type="number" min={1} max={365} />
              </Campo>
            ) : (
              <p className="self-end text-xs text-tenue">Solo un administrador puede asignar fecha de vigencia o quitar el bloqueo.</p>
            )}
          </FormularioAccion>
        </Tarjeta>
      ) : null}

      {lote.estado === 'bloqueado' && (puede(actor, 'desbloquear_lote') || puede(actor, 'aprobar_extension_vigencia')) ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {puede(actor, 'desbloquear_lote') ? (
            <Tarjeta>
              <h2 className="mb-2 font-semibold">Quitar bloqueo (Admin)</h2>
              <p className="mb-4 text-xs text-tenue">Libera manualmente el terreno a disponible.</p>
              <FormularioAccion accion={desbloquearLoteAccion} textoBoton="Desbloquear lote" variante="secundario">
                <input type="hidden" name="loteId" value={lote.id} />
              </FormularioAccion>
            </Tarjeta>
          ) : null}
          {puede(actor, 'aprobar_extension_vigencia') ? (
            <Tarjeta>
              <h2 className="mb-2 font-semibold">Aprobar / extender vigencia (Admin)</h2>
              <FormularioAccion accion={extenderVigenciaBloqueoAccion} textoBoton="Aprobar vigencia" className="grid gap-3">
                <input type="hidden" name="loteId" value={lote.id} />
                <Campo etiqueta="Días de vigencia a partir de hoy" htmlFor="ext_dias" ayuda="Vacío = bloqueo indefinido.">
                  <Entrada id="ext_dias" name="dias" type="number" min={1} max={365} />
                </Campo>
                <Campo etiqueta="Motivo de aprobación/extensión" htmlFor="ext_motivo">
                  <Entrada id="ext_motivo" name="motivo" required minLength={3} maxLength={200} />
                </Campo>
              </FormularioAccion>
            </Tarjeta>
          ) : null}
        </div>
      ) : null}

      {edita ? (
        <Tarjeta>
          <h2 className="mb-4 font-semibold">Datos del lote</h2>
          <FormularioAccion accion={editarLoteAccion} textoBoton="Guardar cambios" className="grid gap-4 sm:grid-cols-3">
            <CamposLote lote={lote} desarrolloId={desarrollo.id} figuras={figuras} />
          </FormularioAccion>
        </Tarjeta>
      ) : (
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Linderos</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {(['norte', 'sur', 'oriente', 'poniente'] as const).map((p) => (
              <div key={p} className="rounded-none border border-borde bg-superficie-tenue/55 p-3">
                <dt className="text-xs font-semibold tracking-wider text-tenue uppercase">{p}</dt>
                <dd className="mt-1 font-medium text-texto">
                  {[lote.linderos?.[p]?.metros && `${lote.linderos[p]!.metros} m`, lote.linderos?.[p]?.colinda].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
            ))}
          </dl>
        </Tarjeta>
      )}
    </div>
  )
}
