import { puede } from '@ruiz/auth'
import { plantillaCsvLotes } from '@ruiz/operaciones'
import { verificarAccesoApiStaff } from '@/servidor/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta
  if (!puede(acceso.sesion.actor, 'importar_lotes')) return new Response('No encontrado', { status: 404 })
  return new Response(plantillaCsvLotes(), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="plantilla-lotes.csv"', 'Cache-Control': 'no-store' },
  })
}
