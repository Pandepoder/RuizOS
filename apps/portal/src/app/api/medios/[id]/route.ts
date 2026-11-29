import { infra, obtenerMedioPublicoArchivo } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request, contexto: { params: Promise<{ id: string }> }) {
  const { id } = await contexto.params
  try {
    const { db, almacenamiento } = infra()
    const medio = await obtenerMedioPublicoArchivo(db, almacenamiento, id)
    if (!medio) {
      return new Response('No encontrado', {
        status: 404,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      })
    }
    const etag = `"${medio.sha256}"`
    if (peticion.headers.get('if-none-match') === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    return new Response(new Blob([Uint8Array.from(medio.bytes)], { type: medio.mime }), {
      status: 200,
      headers: {
        'Content-Type': medio.mime,
        ETag: etag,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
        'Cross-Origin-Resource-Policy': 'same-origin',
      },
    })
  } catch {
    return new Response('Error al cargar imagen', {
      status: 500,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    })
  }
}
