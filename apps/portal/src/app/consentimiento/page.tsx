import type { Metadata } from 'next'
import { infra, obtenerAvisoPrivacidadVigente } from '@ruiz/operaciones'
import { SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { registrarConsentimientoAccion } from '@/acciones/portal'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { actorCliente } from '@/servidor/auth'

export const metadata: Metadata = {
  title: 'Consentimiento de privacidad',
  robots: { index: false, follow: false },
}

export default async function PaginaConsentimiento() {
  const s = await actorCliente()
  if (s.estado === 'sin_sesion' || s.estado === 'sin_cliente') redirect('/login')
  if (s.estado === 'ok') redirect('/mis-lotes')
  const { db, env } = infra()
  const aviso = await obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION)
  const versionVigente = aviso.version

  return (
    <main className="mx-auto grid min-h-[75dvh] max-w-lg place-items-center px-4 py-10">
      <div className="w-full space-y-0">
        <div className="border border-b-0 border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-widest text-acento uppercase">Privacidad y cumplimiento</span>
            <SelloSeguridad texto="LFPDPPP · Consentimiento" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
          </div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-sobre-marca">Actualización del Aviso de Privacidad</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">
            Hola <strong>{s.nombre}</strong>. Para continuar en tu portal necesitamos registrar tu aceptación de la versión vigente (
            <strong>{versionVigente}</strong>).
          </p>
        </div>

        <Tarjeta className="rounded-none p-7">
          <FormularioAccion accion={registrarConsentimientoAccion} textoBoton="Guardar y continuar" textoEnviando="Guardando…">
            <input type="hidden" name="avisoVersion" value={versionVigente} />
            <input type="hidden" name="avisoHash" value={aviso.contenidoHash} />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="aceptaAviso" value="si" required className="mt-1 size-4 accent-marca" />
              <span>
                He leído y acepto el{' '}
                <Link href="/aviso-de-privacidad" target="_blank" rel="noopener noreferrer" className="text-editorial underline underline-offset-4">
                  Aviso de Privacidad Integral ({versionVigente})
                  <span className="sr-only"> (se abre en nueva pestaña)</span>
                </Link>
                .
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-tenue">
              <input type="checkbox" name="aceptaFinalidadesSecundarias" value="si" className="mt-1 size-4 accent-marca" />
              <span>Opcional: acepto recibir comunicaciones comerciales sobre nuevos desarrollos.</span>
            </label>
          </FormularioAccion>
        </Tarjeta>
      </div>
    </main>
  )
}
