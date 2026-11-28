import type { MetadataRoute } from 'next'

export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  const base = process.env.PORTAL_URL?.replace(/\/+$/, '')
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/login',
          '/aceptar-invitacion',
          '/recuperar-password',
          '/restablecer-password',
          '/consentimiento',
          '/home',
          '/mi-perfil',
          '/mis-lotes',
          '/mis-pagos',
          '/privacidad',
        ],
      },
    ],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  }
}
