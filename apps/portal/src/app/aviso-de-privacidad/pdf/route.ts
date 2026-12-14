import { extraerIpDeHeaders, infra, obtenerPdfAvisoPrivacidadCacheado } from '@ruiz/operaciones'
import { respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

const CACHE_CONTROL_AVISO = 'public, max-age=3600, stale-while-revalidate=86400'

export async function GET(request: Request) {
  try {
    const { db, env, almacenamiento } = infra()
    const ip = extraerIpDeHeaders(request.headers) ?? 'anon'
    const res = await obtenerPdfAvisoPrivacidadCacheado({
      db,
      almacenamiento,
      versionFallback: env.AVISO_PRIVACIDAD_VERSION,
      ip,
      ahora: new Date(),
    })

    const ifNoneMatch = request.headers.get('if-none-match')?.trim()
    if (ifNoneMatch && ifNoneMatch === res.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: res.etag,
          'Cache-Control': CACHE_CONTROL_AVISO,
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }

    return new Response(new Blob([Uint8Array.from(res.pdf)], { type: 'application/pdf' }), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="aviso-de-privacidad-ruiz.pdf"',
        ETag: res.etag,
        'Cache-Control': CACHE_CONTROL_AVISO,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    })
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
