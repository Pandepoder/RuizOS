import { infra, obtenerPdfAvisoPrivacidad } from '@ruiz/operaciones'
import { respuestaDescarga } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET() {
  const pdf = await obtenerPdfAvisoPrivacidad(infra().env.AVISO_PRIVACIDAD_VERSION)
  return respuestaDescarga(pdf, 'aviso-de-privacidad-ruiz.pdf', 'application/pdf')
}
