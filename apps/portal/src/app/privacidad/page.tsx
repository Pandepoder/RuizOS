import type { Metadata } from 'next'
import { infra, listarSolicitudesArco, obtenerAvisoPrivacidadVigente, obtenerPreferenciaComercialPortal } from '@ruiz/operaciones'
import { Alerta, AreaTexto, Campo, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { actualizarPreferenciaComercialAccion, crearSolicitudArcoPortalAccion } from '@/acciones/portal'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirCliente } from '@/servidor/auth'

export const metadata: Metadata = {
  title: 'Privacidad y derechos ARCO',
  robots: { index: false, follow: false },
}

export default async function PaginaPrivacidadPortal() {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const { db, env } = infra()
  const [solicitudes, preferencia, aviso] = await Promise.all([
    listarSolicitudesArco(ctx),
    obtenerPreferenciaComercialPortal(ctx),
    obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION),
  ])
  const atendidas = solicitudes.filter((s) => s.estado === 'atendida').length
  const versionVigente = aviso.version

  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 py-10">
      <div className="border border-oscuro-suave border-l-4 border-l-acento bg-oscuro p-6 text-sobre-marca">
        <p className="text-xs font-bold tracking-widest text-acento uppercase">Cumplimiento LFPDPPP</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-sobre-marca">Privacidad y derechos ARCO</h1>
        <p className="mt-1 text-sm text-sobre-marca/80">
          Aviso de Privacidad vigente: <strong className="text-sobre-marca">{versionVigente}</strong> ·{' '}
          <Link href="/aviso-de-privacidad" className="font-semibold text-acento underline-offset-4 hover:underline">
            Consultar aviso
          </Link>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Versión de aviso vigente</p>
          <p className="mt-1.5 text-lg font-semibold text-texto">{versionVigente}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Solicitudes enviadas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-texto">{solicitudes.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Solicitudes atendidas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{atendidas}</p>
        </Tarjeta>
      </div>

      <Tarjeta>
        <h2 className="mb-2 font-semibold">Descargar copia de mis datos (ARCO · Acceso)</h2>
        <p className="mb-4 text-sm text-tenue">
          Descarga tu expediente completo, consentimientos registrados, ventas y pagos en formato electrónico JSON.
        </p>
        <a href="/api/arco" className="btn-tya-outline px-4 py-2 text-xs tracking-wider uppercase">
          Descargar mis datos personales (JSON)
        </a>
      </Tarjeta>

      <Tarjeta>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Comunicaciones comerciales opcionales (Oposición / Revocación)</h2>
          <Insignia tono={preferencia.aceptaFinalidadesSecundarias ? 'marca' : 'neutro'}>
            {preferencia.aceptaFinalidadesSecundarias ? 'Autorizadas' : 'Oposición activa'}
          </Insignia>
        </div>
        <FormularioAccion accion={actualizarPreferenciaComercialAccion} textoBoton="Guardar preferencia">
          <label className="flex items-start gap-2.5 text-sm text-texto">
            <input
              type="checkbox"
              name="aceptaFinalidadesSecundarias"
              value="si"
              defaultChecked={preferencia.aceptaFinalidadesSecundarias}
              className="mt-1 size-4 accent-marca"
            />
            <span>Acepto recibir comunicaciones promocionales opcionales sobre nuevos desarrollos de Ruiz Inmobiliaria.</span>
          </label>
        </FormularioAccion>
      </Tarjeta>

      <Tarjeta>
        <h2 className="mb-4 font-semibold">Nueva solicitud ARCO</h2>
        <FormularioAccion accion={crearSolicitudArcoPortalAccion} textoBoton="Enviar solicitud" limpiarAlTerminar>
          <Campo etiqueta="Derecho a ejercer" htmlFor="arco_tipo">
            <Seleccion id="arco_tipo" name="tipo" defaultValue="acceso">
              <option value="acceso">Acceso</option>
              <option value="rectificacion">Rectificación</option>
              <option value="cancelacion">Cancelación</option>
              <option value="oposicion">Oposición (incluye finalidades secundarias)</option>
              <option value="revocacion">Revocación de consentimiento</option>
            </Seleccion>
          </Campo>
          <Campo etiqueta="Descripción de tu solicitud" htmlFor="arco_desc">
            <AreaTexto id="arco_desc" name="descripcion" rows={3} minLength={5} maxLength={1000} required />
          </Campo>
        </FormularioAccion>
      </Tarjeta>

      <Tarjeta>
        <h2 className="mb-3 font-semibold">Historial de solicitudes ({solicitudes.length})</h2>
        {solicitudes.length === 0 ? (
          <p className="text-sm text-tenue">No has enviado solicitudes ARCO.</p>
        ) : (
          <div className="grid gap-3 text-sm">
            {solicitudes.map((s) => (
              <div key={s.id} className="rounded-control border border-borde p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium uppercase">
                    Solicitud #{s.id} · {s.tipo}
                  </span>
                  <Insignia tono={s.estado === 'atendida' ? 'exito' : s.estado === 'rechazada' ? 'peligro' : 'neutro'}>{s.estado}</Insignia>
                </div>
                <p className="mt-1">{s.descripcion}</p>
                <p className="mt-1 text-xs text-tenue">Fecha límite de respuesta: {s.venceAt}</p>
                {s.respuesta ? <Alerta tono="exito" className="mt-2">{s.respuesta}</Alerta> : null}
              </div>
            ))}
          </div>
        )}
      </Tarjeta>
    </main>
  )
}
