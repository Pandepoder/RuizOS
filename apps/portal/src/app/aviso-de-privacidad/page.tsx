import type { Metadata } from 'next'
import { infra, obtenerAvisoPrivacidadVigente } from '@ruiz/operaciones'
import { EncabezadoSeccion, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Aviso de Privacidad Integral',
  description: 'Aviso de Privacidad Integral LFPDPPP.',
}

export default async function PaginaAvisoPrivacidad() {
  const { db, env } = infra()
  const a = await obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION)
  const versionVigente = a.version
  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 py-10">
      <EncabezadoSeccion
        etiqueta={`Cumplimiento LFPDPPP · Versión ${versionVigente} · SHA-256 ${a.contenidoHash.slice(0, 12)}`}
        titulo="Aviso de Privacidad Integral"
        subtitulo={a.responsable}
        acciones={
          <div className="flex flex-wrap items-center gap-3">
            <SelloSeguridad texto="Datos cifrados AES-256-GCM" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
            <a
              href="/aviso-de-privacidad/pdf"
              className="boton-animado rounded-none border border-acento/60 bg-oscuro-suave px-3.5 py-2 text-xs font-semibold tracking-wider text-acento uppercase hover:bg-acento hover:text-oscuro"
            >
              Descargar PDF
            </a>
          </div>
        }
      />

      <Tarjeta className="grid gap-3 rounded-none border-t-2 border-t-oscuro text-sm leading-relaxed">
        <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">01 · Identidad y domicilio del responsable</p>
        <p>
          <strong>{a.responsable}</strong> (Ruiz Inmobiliaria), con domicilio en {a.domicilio}, es responsable del tratamiento, resguardo cifrado y protección de los datos personales que nos proporciones.
        </p>
      </Tarjeta>

      <div className="grid gap-6 md:grid-cols-2">
        <Tarjeta className="grid content-start gap-3 rounded-none border-t-2 border-t-oscuro text-sm leading-relaxed">
          <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">02 · Finalidades primarias</p>
          <h2 className="font-semibold text-texto">Necesarias para la relación jurídica</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-tenue">
            {a.finalidadesPrimarias.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Tarjeta>

        <Tarjeta className="grid content-start gap-3 rounded-none border-t-2 border-t-oscuro text-sm leading-relaxed">
          <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">03 · Finalidades secundarias</p>
          <h2 className="font-semibold text-texto">Comunicación comercial opcional</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-tenue">
            {a.finalidadesSecundarias.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Tarjeta>
      </div>

      <Tarjeta className="grid gap-3 rounded-none border-t-2 border-t-oscuro text-sm leading-relaxed">
        <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">04 · Transferencias y encargados</p>
        <h2 className="font-semibold text-texto">Terceros estrictamente vinculados a la operación</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-tenue">
          {a.transferencias.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Tarjeta>

      <Tarjeta className="grid gap-3 rounded-none border-t-2 border-t-oscuro text-sm leading-relaxed">
        <p className="text-[11px] font-bold tracking-widest text-botanico uppercase">05 · Derechos ARCO y revocación</p>
        <h2 className="font-semibold text-texto">Acceso, Rectificación, Cancelación u Oposición</h2>
        <p className="text-tenue">
          Puedes ejercer tus derechos ARCO o revocar consentimientos enviando una solicitud directa desde{' '}
          <Link href="/privacidad" className="font-semibold text-editorial underline underline-offset-4 hover:text-marca-fuerte">
            tu portal de privacidad
          </Link>{' '}
          o escribiendo al correo <span className="font-mono text-texto">{a.correoArco}</span>.
        </p>
      </Tarjeta>
    </main>
  )
}
