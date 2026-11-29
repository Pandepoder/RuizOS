import { puede } from '@ruiz/auth'
import { formatearMxn } from '@ruiz/dominio'
import { listarContratosVenta, listarDesarrollos, listarDocumentos, listarLotes, listarVentas, obtenerCliente } from '@ruiz/operaciones'
import { Alerta, Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { editarClienteAccion, guardarBeneficiariosAccion, invitarClientePortalAccion, subirDocumentoAccion } from '@/acciones/clientes'
import { apartarLoteAccion } from '@/acciones/ventas'
import { CamposCliente } from '@/componentes/campos-cliente'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'
import { ETIQUETA_ESTADO_VENTA } from '../../ventas/etiquetas'
import { DatosSensibles } from './sensibles'

export default async function PaginaCliente({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ loteId?: string }>
}) {
  const { actor } = await requerirStaff()
  const [{ id }, sp] = await Promise.all([params, searchParams])
  const ctx = await contextoDe(actor)
  const cliente = await oNoEncontrado(() => obtenerCliente(ctx, id))

  const ventas = puede(actor, 'ver_ventas') ? await listarVentas(ctx, { clienteId: cliente.id }) : []
  const contratosPorVenta = new Map(
    await Promise.all(ventas.map(async (v) => [v.id, (await listarContratosVenta(ctx, v.id)).filter((c) => c.estado !== 'cancelado')] as const)),
  )
  const docs = await listarDocumentos(ctx, { entidad: 'cliente', entidadId: cliente.id })
  const edita = puede(actor, 'editar_clientes')

  // Lotes disponibles para apartar (solo de desarrollos activos).
  let disponibles: { id: number; texto: string }[] = []
  if (puede(actor, 'apartar_lote') && cliente.estado === 'activo') {
    const desarrollos = (await listarDesarrollos(ctx)).filter((d) => d.estado === 'activo' && d.lotesDisponibles > 0)
    const porDesarrollo = await Promise.all(desarrollos.map(async (d) => (await listarLotes(ctx, { desarrolloId: d.id })).filter((l) => l.estado === 'disponible').map((l) => ({ id: l.id, texto: `${d.nombre} · ${l.clave} · ${formatearMxn(l.precioCentavos)}` }))))
    disponibles = porDesarrollo.flat()
  }
  const lotePreseleccionado = sp.loteId && disponibles.some((l) => String(l.id) === sp.loteId) ? sp.loteId : ''
  const filasBeneficiarios = [...cliente.beneficiarios, ...Array.from({ length: Math.max(1, 3 - cliente.beneficiarios.length) }, () => ({ nombre: '', parentesco: '', porcentaje: '' }))]

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta={
          <Link href="/clientes" className="text-acento underline-offset-4 hover:underline">
            ← Clientes
          </Link>
        }
        titulo={
          <span className="flex flex-wrap items-center gap-3">
            {[cliente.nombre, cliente.apellidoPaterno, cliente.apellidoMaterno].filter(Boolean).join(' ')}
            <Insignia tono={cliente.estado === 'activo' ? 'exito' : 'neutro'}>{cliente.estado}</Insignia>
          </span>
        }
        subtitulo={[cliente.telefono, cliente.email].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
      />

      {puede(actor, 'ver_ventas') ? (
        <Tarjeta className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Ventas</caption>
            <thead className="border-b border-borde text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Venta</th>
                <th scope="col" className="px-4 py-3 font-medium">Lote</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Precio</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Pagado</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Saldo restante</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                <th scope="col" className="px-4 py-3 font-medium">Contrato PDF</th>
              </tr>
            </thead>
            <tbody>
              {ventas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-tenue">
                    Este cliente no tiene ventas.
                  </td>
                </tr>
              ) : null}
              {ventas.map((v) => {
                const cts = contratosPorVenta.get(v.id) ?? []
                const ultimo = cts[0]
                return (
                  <tr key={v.id} className="border-b border-borde last:border-0">
                    <td className="px-4 py-2">
                      <Link href={`/ventas/${v.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                        Venta {v.id}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      {v.desarrollo} · {v.lote}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatearMxn(v.precioCentavos)}</td>
                    <td className="px-4 py-2 text-right text-exito tabular-nums">{formatearMxn(v.totalPagadoCentavos)}</td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatearMxn(v.saldoRestanteCentavos)}</td>
                    <td className="px-4 py-2">
                      <Insignia tono={v.estado === 'cancelada' ? 'peligro' : v.estado === 'liquidada' || v.estado === 'activa' ? 'exito' : 'neutro'}>
                        {ETIQUETA_ESTADO_VENTA[v.estado]}
                      </Insignia>
                      {v.formalizada ? null : v.estado === 'cancelada' ? null : <span className="ml-2 text-xs text-tenue">sin formalizar</span>}
                    </td>
                    <td className="px-4 py-2">
                      {ultimo ? (
                        <a href={`/api/contratos/${ultimo.id}/pdf`} className="font-medium text-marca underline-offset-4 hover:underline">
                          Descargar PDF (v{ultimo.plantillaVersion})
                        </a>
                      ) : v.formalizada ? (
                        <Link href={`/ventas/${v.id}`} className="text-xs font-medium text-tenue underline-offset-4 hover:text-marca hover:underline">
                          Emitir en venta →
                        </Link>
                      ) : (
                        <span className="text-xs text-tenue">Requiere formalizar</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Tarjeta>
      ) : null}

      {disponibles.length > 0 ? (
        <Tarjeta>
          <h2 className="mb-4 font-semibold">Apartar un lote</h2>
          <FormularioAccion accion={apartarLoteAccion} textoBoton="Apartar" textoEnviando="Apartando…" className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <input type="hidden" name="clienteId" value={cliente.id} />
            <Campo etiqueta="Lote disponible" htmlFor="loteId">
              <Seleccion id="loteId" name="loteId" required defaultValue={lotePreseleccionado}>
                <option value="" disabled>
                  Elige un lote
                </option>
                {disponibles.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.texto}
                  </option>
                ))}
              </Seleccion>
            </Campo>
          </FormularioAccion>
        </Tarjeta>
      ) : null}

      {puede(actor, 'ver_datos_sensibles') && (cliente.tieneCurp || cliente.tieneRfc || cliente.tieneClaveElector) ? (
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Identificaciones</h2>
          <DatosSensibles clienteId={cliente.id} />
        </Tarjeta>
      ) : null}

      {puede(actor, 'invitar_cliente_portal') || puede(actor, 'gestionar_arco') ? (
        <Tarjeta>
          <h2 className="mb-3 font-semibold">Portal y derechos ARCO</h2>
          <div className="flex flex-wrap items-center gap-4">
            {puede(actor, 'invitar_cliente_portal') ? (
              cliente.usuarioId ? (
                <Insignia tono="exito">Acceso al portal activado</Insignia>
              ) : !cliente.email ? (
                <Alerta tono="aviso">Captura el correo electrónico del cliente para poder invitarlo al portal.</Alerta>
              ) : cliente.estado === 'activo' ? (
                <FormularioAccion accion={invitarClientePortalAccion} textoBoton="Invitar al portal" textoEnviando="Enviando…">
                  <input type="hidden" name="clienteId" value={cliente.id} />
                </FormularioAccion>
              ) : null
            ) : null}
            {puede(actor, 'gestionar_arco') ? (
              <a href={`/api/arco/${cliente.id}`} className="text-sm font-medium text-marca underline underline-offset-4">
                Exportar paquete ARCO (JSON)
              </a>
            ) : null}
          </div>
        </Tarjeta>
      ) : null}

      <Tarjeta>
        <h2 className="mb-3 font-semibold">Documentos del expediente ({docs.length})</h2>
        {docs.length > 0 ? (
          <ul className="mb-4 divide-y divide-borde text-sm">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium">{d.nombreOriginal}</span>{' '}
                  <span className="text-xs text-tenue">({d.tipo} · {Math.ceil(d.tamanoBytes / 1024)} KB)</span>
                </span>
                <a href={`/api/documentos/archivo/${d.id}`} className="text-marca underline-offset-4 hover:underline">
                  Descargar
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-tenue">Sin documentos adjuntos todavía.</p>
        )}
        {edita ? (
          <FormularioAccion accion={subirDocumentoAccion} textoBoton="Subir documento" textoEnviando="Subiendo…" limpiarAlTerminar className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
            <input type="hidden" name="entidad" value="cliente" />
            <input type="hidden" name="entidadId" value={cliente.id} />
            <Campo etiqueta="Tipo" htmlFor="docTipo">
              <Seleccion id="docTipo" name="tipo" defaultValue="identificacion">
                <option value="identificacion">Identificación oficial</option>
                <option value="comprobante_domicilio">Comprobante de domicilio</option>
                <option value="acta_nacimiento">Acta / Poder</option>
                <option value="otro">Otro</option>
              </Seleccion>
            </Campo>
            <Campo etiqueta="Archivo (PDF, PNG, JPG o WEBP, máx. 10 MB)" htmlFor="docArchivo">
              <Entrada id="docArchivo" name="archivo" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required />
            </Campo>
          </FormularioAccion>
        ) : null}
      </Tarjeta>

      {edita ? (
        <>
          <Tarjeta>
            <h2 className="mb-4 font-semibold">Expediente</h2>
            <FormularioAccion accion={editarClienteAccion} textoBoton="Guardar cambios" className="grid gap-4 sm:grid-cols-3">
              <CamposCliente c={cliente} />
            </FormularioAccion>
          </Tarjeta>
          <Tarjeta>
            <h2 className="mb-1 font-semibold">Beneficiarios</h2>
            <p className="mb-4 text-sm text-tenue">Los porcentajes no pueden sumar más de 100. Deja una fila vacía para quitarla.</p>
            <FormularioAccion accion={guardarBeneficiariosAccion} textoBoton="Guardar beneficiarios" className="grid gap-3">
              <input type="hidden" name="clienteId" value={cliente.id} />
              {filasBeneficiarios.map((b, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[1fr_12rem_7rem]">
                  <Entrada name="nombre" aria-label={`Beneficiario ${i + 1}: nombre`} placeholder="Nombre completo" maxLength={160} defaultValue={b.nombre} autoComplete="off" />
                  <Entrada name="parentesco" aria-label={`Beneficiario ${i + 1}: parentesco`} placeholder="Parentesco" maxLength={60} defaultValue={b.parentesco ?? ''} />
                  <Entrada name="porcentaje" aria-label={`Beneficiario ${i + 1}: porcentaje`} placeholder="%" inputMode="decimal" maxLength={6} defaultValue={b.porcentaje} />
                </div>
              ))}
            </FormularioAccion>
          </Tarjeta>
        </>
      ) : null}
    </div>
  )
}
