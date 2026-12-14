import type { MetadataRoute } from 'next'
import { infra, listarDesarrollosPublicos, logger } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseRaw = process.env.PORTAL_URL?.trim()
  if (!baseRaw) return []
  const base = baseRaw.replace(/\/+$/, '')
  const estaticas: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${base}/desarrollos`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/alianzas`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/nosotros`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/cert-ri`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/financiamiento`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${base}/noticias`, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${base}/soporte`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${base}/aviso-de-privacidad`, changeFrequency: 'yearly', priority: 0.3 },
  ]

  try {
    const desarrollos = await listarDesarrollosPublicos(infra().db, new Date())
    const dinamicas: MetadataRoute.Sitemap = desarrollos.map((d) => ({
      url: `${base}/desarrollos/${d.id}`,
      changeFrequency: 'daily',
      priority: 0.85,
    }))
    return [...estaticas, ...dinamicas]
  } catch (e) {
    logger.warn({ err: e instanceof Error ? e.message : 'sitemap' }, 'No se pudieron consultar desarrollos públicos para sitemap.xml')
    return estaticas
  }
}
