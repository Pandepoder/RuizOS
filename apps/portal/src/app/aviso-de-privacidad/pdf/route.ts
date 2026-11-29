import { infra, obtenerAvisoPrivacidadVigente, obtenerPdfAvisoPrivacidad } from '@ruiz/operaciones'
import { respuestaDescarga } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { db, env } = infra()
  const aviso = await obtenerAvisoPrivacidadVigente(db, env.AVISO_PRIVACIDAD_VERSION)
  const pdf = await obtenerPdfAvisoPrivacidad(aviso.version, db)
  return respuestaDescarga(pdf, 'aviso-de-privacidad-ruiz.pdf', 'application/pdf')
}
