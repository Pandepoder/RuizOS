import { puede } from '@ruiz/auth'
import {
  infra,
  listarClientesParaComunicacionComercial,
  listarSolicitudesArco,
  obtenerAvisoPrivacidadVigente,
} from '@ruiz/operaciones'
import { Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { atenderSolicitudArcoAccion, ejecutarCancelacionArcoAccion, recifrarExpedientesAccion } from '@/acciones/privacidad'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'

export default async function PaginaPrivacidad() {
  const { actor } = await requerirStaff()
  const puedeArco = puede(actor, 'gestionar_arco')
  const puedeLlaves = puede(actor, 'administrar_usuarios')
  const puedeAudiencia = puede(actor, 'ver_clientes')
  const puedeExportar = puede(actor, 'exportar_datos')
  if (!puedeArco && !puedeLlaves) notFound()

  const ctx = await contextoDe(actor)
  const { env } = infra()
  const [solicitudes, audiencia, avisoVigente] = await Promise.all([
    puedeArco ? listarSolicitudesArco(ctx) : Promise.resolve([]),
    puedeAudiencia ? listarClientesParaComunicacionComercial(ctx) : Promise.resolve([]),
    obtenerAvisoPrivacidadVigente(ctx.db, env.AVISO_PRIVACIDAD_VERSION),
  ])

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Gobierno de datos y LFPDPPP"
        titulo="Privacidad, ARCO y cifrado"
        subtitulo="Administración de solicitudes ARCO, retención programada y rotación de llaves AES-256-GCM."
      />

      <Tarjeta>
        <h2 className="mb-2 font-semibold">Configuración vigente</h2>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-tenue">Aviso de privacidad vigente</dt>
            <dd className="flex flex-wrap items-center gap-2 font-medium">
              <span>{avisoVigente.version}</span>
              {puede(actor, 'gestionar_configuracion_sistema') ? (
                <Link href="/configuracion?tab=privacidad" className="text-xs text-marca underline-offset-4 hover:underline">
                  Publicar nueva versión →
                </Link>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-tenue">Plazo de retención tras cierre/inactividad</dt>
            <dd className="font-medium">
              {env.RETENCION_MESES_INACTIVIDAD ? `${env.RETENCION_MESES_INACTIVIDAD} meses` : 'Sin definir (anonimización desactivada hasta confirmación legal)'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-tenue">Llaves de cifrado activas</dt>
            <dd className="font-mono text-xs">{env.LLAVES_CIFRADO.map(([v]) => v).join(' → ')}</dd>
          </div>
        </dl>
      </Tarjeta>

      {puedeLlaves ? (
        <Tarjeta>
          <h2 className="mb-2 font-semibold">Rotación de llaves de cifrado</h2>
          <p className="mb-4 text-sm text-tenue">
            Re-cifra hacia la llave más reciente ({env.LLAVES_CIFRADO.at(-1)?.[0]}) los expedientes (CURP, RFC, clave de elector) que todavía usen una versión anterior.
          </p>
          <FormularioAccion accion={recifrarExpedientesAccion} textoBoton="Ejecutar re-cifrado ahora" textoEnviando="Procesando…" />
        </Tarjeta>
      ) : null}

      {puedeArco ? (
        <Tarjeta className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Solicitudes ARCO ({solicitudes.length})</caption>
            <thead className="border-b border-borde text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Folio</th>
                <th scope="col" className="px-4 py-3 font-medium">Titular</th>
                <th scope="col" className="px-4 py-3 font-medium">Tipo</th>
                <th scope="col" className="px-4 py-3 font-medium">Descripción</th>
                <th scope="col" className="px-4 py-3 font-medium">Límite</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Resolución</th>
              </tr>
            </thead>
            <tbody>
              {solicitudes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-tenue">
                    No hay solicitudes ARCO registradas.
                  </td>
                </tr>
              ) : null}
              {solicitudes.map((s) => (
                <tr key={s.id} className="border-b border-borde last:border-0">
                  <td className="px-4 py-2 font-mono">#{s.id}</td>
                  <td className="px-4 py-2">
                    <Link href={`/clientes/${s.clienteId}`} className="text-marca underline-offset-4 hover:underline">
                      Cliente #{s.clienteId}
                    </Link>
                  </td>
                  <td className="px-4 py-2 uppercase">{s.tipo}</td>
                  <td className="px-4 py-2">{s.descripcion}</td>
                  <td className="px-4 py-2 font-mono text-xs">{s.venceAt}</td>
                  <td className="px-4 py-2">
                    <Insignia tono={s.estado === 'atendida' ? 'exito' : s.estado === 'rechazada' ? 'peligro' : 'neutro'}>{s.estado}</Insignia>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      <a href={`/api/arco/${s.clienteId}`} className="text-xs text-marca underline-offset-4 hover:underline">
                        Paquete JSON
                      </a>
                      {s.estado === 'pendiente' || s.estado === 'en_proceso' ? (
                        <div className="grid gap-2 text-left">
                          {s.tipo === 'cancelacion' ? (
                            <details>
                              <summary className="cursor-pointer text-xs font-medium text-peligro">Ejecutar anonimización</summary>
                              <FormularioAccion
                                accion={ejecutarCancelacionArcoAccion}
                                textoBoton="Anonimizar expediente"
                                variante="peligro"
                                className="mt-2 grid gap-2"
                              >
                                <input type="hidden" name="clienteId" value={s.clienteId} />
                                <input type="hidden" name="solicitudId" value={s.id} />
                                <Entrada
                                  name="motivo"
                                  aria-label={`Motivo de anonimización para solicitud #${s.id}`}
                                  placeholder="Motivo fundado de supresión"
                                  minLength={5}
                                  maxLength={500}
                                  required
                                />
                              </FormularioAccion>
                            </details>
                          ) : null}
                          <details>
                            <summary className="cursor-pointer text-xs text-marca">Atender</summary>
                            <FormularioAccion accion={atenderSolicitudArcoAccion} textoBoton="Guardar" className="mt-2 grid gap-2">
                              <input type="hidden" name="solicitudId" value={s.id} />
                              <Campo etiqueta="Estado" htmlFor={`est_${s.id}`}>
                                <Seleccion id={`est_${s.id}`} name="estado" defaultValue={s.tipo === 'cancelacion' ? 'en_proceso' : 'atendida'}>
                                  <option value="en_proceso">En proceso</option>
                                  {s.tipo !== 'cancelacion' ? <option value="atendida">Atendida</option> : null}
                                  <option value="rechazada">Rechazada</option>
                                </Seleccion>
                              </Campo>
                              <Entrada
                                name="respuesta"
                                aria-label={`Respuesta fundada para solicitud #${s.id}`}
                                placeholder="Respuesta fundada"
                                minLength={5}
                                maxLength={2000}
                                required
                              />
                            </FormularioAccion>
                          </details>
                        </div>
                      ) : (
                        <p className="max-w-xs text-left text-xs text-tenue">{s.respuesta ?? 'Resuelta'}</p>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      ) : null}

      {puedeAudiencia ? (
        <Tarjeta className="overflow-x-auto p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borde px-4 py-4">
            <div>
              <h2 className="font-semibold">Audiencia comercial autorizada ({audiencia.length})</h2>
              <p className="text-xs text-tenue">
                Clientes activos que aceptaron finalidades secundarias en su último consentimiento LFPDPPP. Quienes revocaron u opusieron consentimiento quedan excluidos automáticamente.
              </p>
            </div>
            {puedeExportar ? (
              <a
                href="/api/privacidad/audiencia"
                className="boton-animado rounded-control border border-marca px-3 py-1.5 text-xs font-semibold text-marca hover:bg-marca hover:text-sobre-marca"
              >
                Exportar audiencia CSV
              </a>
            ) : null}
          </div>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Listado de clientes con consentimiento comercial vigente</caption>
            <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
                <th scope="col" className="px-4 py-3 font-medium">Nombre</th>
                <th scope="col" className="px-4 py-3 font-medium">Correo electrónico</th>
              </tr>
            </thead>
            <tbody>
              {audiencia.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-tenue">
                    No hay clientes con consentimiento comercial activo bajo este alcance.
                  </td>
                </tr>
              ) : null}
              {audiencia.slice(0, 50).map((c) => (
                <tr key={c.clienteId} className="border-b border-borde last:border-0">
                  <td className="px-4 py-2 font-mono">
                    <Link href={`/clientes/${c.clienteId}`} className="text-marca underline-offset-4 hover:underline">
                      #{c.clienteId}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{c.nombre}</td>
                  <td className="px-4 py-2 font-mono text-xs">{c.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {audiencia.length > 50 ? (
            <p className="border-t border-borde px-4 py-2 text-xs text-tenue">Mostrando los primeros 50 de {audiencia.length}. Descarga el CSV para obtener la lista completa.</p>
          ) : null}
        </Tarjeta>
      ) : null}
    </div>
  )
}
