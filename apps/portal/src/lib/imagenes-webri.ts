/**
 * @module portal/imagenes-webri
 * Catálogo central de las fotografías originales de la página institucional aprobada (`webRi`)
 * optimizadas localmente en WebP (100 % compatible con CSP `img-src 'self'`), con soporte
 * de reemplazo en caliente desde el panel Admin (`/configuracion` → bloques `hero_slide` + `medios_publicos`).
 */

import type { BloquePortalPublico } from '@ruiz/operaciones'

export interface SlotImagenSitio {
  clave: ClaveImagenSitio
  titulo: string
  pagina: 'Inicio' | 'Proyectos' | 'Alianzas' | 'Conoce RI' | 'Cert RI' | 'Contacto' | 'Galería Proyectos'
  rutaDefault: string
  altDefault: string
}

export const SLOTS_IMAGENES_SITIO = [
  {
    clave: 'hero-inicio',
    titulo: 'Portada principal (Hero Inicio y Conoce RI)',
    pagina: 'Inicio',
    rutaDefault: '/imagenes/webri/hero-inicio.webp',
    altDefault: 'Desarrollo residencial de Ruiz Inmobiliaria en Jalisco',
  },
  {
    clave: 'inicio-construimos',
    titulo: 'Banda "Construimos contigo" (Inicio)',
    pagina: 'Inicio',
    rutaDefault: '/imagenes/webri/inicio-construimos.webp',
    altDefault: 'Desarrollo inmobiliario y acompañamiento integral Ruiz Inmobiliaria',
  },
  {
    clave: 'inicio-planes',
    titulo: 'Banda "Enganches accesibles" (Inicio)',
    pagina: 'Inicio',
    rutaDefault: '/imagenes/webri/inicio-planes.webp',
    altDefault: 'Planes flexibles y patrimonio familiar Ruiz Inmobiliaria',
  },
  {
    clave: 'hero-proyectos',
    titulo: 'Portada "Nuestros Proyectos"',
    pagina: 'Proyectos',
    rutaDefault: '/imagenes/webri/hero-proyectos.webp',
    altDefault: 'Nuestros proyectos inmobiliarios en Jalisco',
  },
  {
    clave: 'emblema-separador',
    titulo: 'Emblema separador dorado (Proyectos y Alianzas)',
    pagina: 'Proyectos',
    rutaDefault: '/imagenes/webri/emblema-separador.webp',
    altDefault: '',
  },
  {
    clave: 'proyectos-firma',
    titulo: 'Fotografía "Firma de contrato" (Proyectos)',
    pagina: 'Proyectos',
    rutaDefault: '/imagenes/webri/proyectos-firma.webp',
    altDefault: 'Firma de contrato con certeza jurídica',
  },
  {
    clave: 'hero-alianzas',
    titulo: 'Portada "Alianzas que construyen legado"',
    pagina: 'Alianzas',
    rutaDefault: '/imagenes/webri/hero-alianzas.webp',
    altDefault: 'Alianzas estratégicas para desarrollo de terrenos',
  },
  {
    clave: 'alianzas-reunion',
    titulo: 'Fotografía reunión de alianza',
    pagina: 'Alianzas',
    rutaDefault: '/imagenes/webri/alianzas-reunion.webp',
    altDefault: 'Reunión de trabajo con apretón de manos',
  },
  {
    clave: 'alianzas-ciudad',
    titulo: 'Vista panorámica "¿Para quién es este modelo?"',
    pagina: 'Alianzas',
    rutaDefault: '/imagenes/webri/alianzas-ciudad.webp',
    altDefault: 'Vista panorámica de ciudad rodeada de montañas en Jalisco',
  },
  {
    clave: 'capitulo-tierra',
    titulo: 'Capítulo 1 · "De tierra somos"',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/capitulo-tierra.webp',
    altDefault: 'Raíces y tradición familiar Ruiz Inmobiliaria',
  },
  {
    clave: 'conoce-bascula',
    titulo: 'Historia · Báscula antigua de mercado',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/conoce-bascula.webp',
    altDefault: 'Báscula antigua de mercado',
  },
  {
    clave: 'capitulo-crecimiento',
    titulo: 'Capítulo 2 · "En crecimiento constante"',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/capitulo-crecimiento.webp',
    altDefault: 'Crecimiento constante de Ruiz Inmobiliaria',
  },
  {
    clave: 'capitulo-concretamente',
    titulo: 'Capítulo 3 · "Concretamente fuertes"',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/capitulo-concretamente.webp',
    altDefault: 'Misión, visión y valores de Ruiz Inmobiliaria',
  },
  {
    clave: 'conoce-edificio',
    titulo: 'Misión y Visión · Edificio en construcción',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/conoce-edificio.webp',
    altDefault: 'Edificio en construcción',
  },
  {
    clave: 'capitulo-hierro',
    titulo: 'Capítulo 4 · "Sólido como el hierro"',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/capitulo-hierro.webp',
    altDefault: 'Equipo directivo de Ruiz Inmobiliaria',
  },
  {
    clave: 'equipo-directivo',
    titulo: 'Retratos del equipo directivo',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/equipo-directivo.webp',
    altDefault: 'Equipo directivo: Jhonathan Ruiz, Gema Esmeralda y Áxel Díaz',
  },
  {
    clave: 'don-javier-ruiz',
    titulo: 'Homenaje · Javier Ruiz Coronado',
    pagina: 'Conoce RI',
    rutaDefault: '/imagenes/webri/don-javier-ruiz.webp',
    altDefault: 'Javier Ruiz Coronado, socio fundador',
  },
  {
    clave: 'hero-cert-ri',
    titulo: 'Portada "Cert RI"',
    pagina: 'Cert RI',
    rutaDefault: '/imagenes/webri/hero-cert-ri.webp',
    altDefault: 'Certificaciones y respaldo institucional Ruiz Inmobiliaria',
  },
  {
    clave: 'cert-banner',
    titulo: 'Banner certificaciones Ruiz Inmobiliaria',
    pagina: 'Cert RI',
    rutaDefault: '/imagenes/webri/cert-banner.webp',
    altDefault: 'Certificaciones Ruiz Inmobiliaria',
  },
  {
    clave: 'cert-pro-integridad',
    titulo: 'Distintivo Pro Integridad Empresas',
    pagina: 'Cert RI',
    rutaDefault: '/imagenes/webri/cert-pro-integridad.webp',
    altDefault: 'Pro Integridad Empresas',
  },
  {
    clave: 'hero-contacto',
    titulo: 'Portada "Contacto / Atención a clientes"',
    pagina: 'Contacto',
    rutaDefault: '/imagenes/webri/hero-contacto.webp',
    altDefault: 'Atención a clientes Ruiz Inmobiliaria',
  },
  {
    clave: 'contacto-conversacion',
    titulo: 'Fotografía lateral formulario Contacto',
    pagina: 'Contacto',
    rutaDefault: '/imagenes/webri/contacto-conversacion.webp',
    altDefault: 'Asesoría personalizada Ruiz Inmobiliaria',
  },
  {
    clave: 'galeria-01',
    titulo: 'Galería Proyectos · Foto 1',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-01.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 1 de 9',
  },
  {
    clave: 'galeria-02',
    titulo: 'Galería Proyectos · Foto 2',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-02.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 2 de 9',
  },
  {
    clave: 'galeria-03',
    titulo: 'Galería Proyectos · Foto 3',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-03.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 3 de 9',
  },
  {
    clave: 'galeria-04',
    titulo: 'Galería Proyectos · Foto 4',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-04.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 4 de 9',
  },
  {
    clave: 'galeria-05',
    titulo: 'Galería Proyectos · Foto 5',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-05.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 5 de 9',
  },
  {
    clave: 'galeria-06',
    titulo: 'Galería Proyectos · Foto 6',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-06.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 6 de 9',
  },
  {
    clave: 'galeria-07',
    titulo: 'Galería Proyectos · Foto 7',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-07.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 7 de 9',
  },
  {
    clave: 'galeria-08',
    titulo: 'Galería Proyectos · Foto 8',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-08.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 8 de 9',
  },
  {
    clave: 'galeria-09',
    titulo: 'Galería Proyectos · Foto 9',
    pagina: 'Galería Proyectos',
    rutaDefault: '/imagenes/webri/galeria-09.webp',
    altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 9 de 9',
  },
] as const

export type ClaveImagenSitio = (typeof SLOTS_IMAGENES_SITIO)[number]['clave']

export const ICONOS_CAPITULO_CONOCE = [
  '/imagenes/webri/icono-capitulo-1.webp',
  '/imagenes/webri/icono-capitulo-2.webp',
  '/imagenes/webri/icono-capitulo-3.webp',
  '/imagenes/webri/icono-capitulo-4.webp',
] as const

const MAPA_DEFAULTS: Record<ClaveImagenSitio, { src: string; alt: string }> = Object.fromEntries(
  SLOTS_IMAGENES_SITIO.map((s) => [s.clave, { src: s.rutaDefault, alt: s.altDefault }]),
) as Record<ClaveImagenSitio, { src: string; alt: string }>

export const CLAVES_GALERIA_PROYECTOS: readonly ClaveImagenSitio[] = [
  'galeria-01',
  'galeria-02',
  'galeria-03',
  'galeria-04',
  'galeria-05',
  'galeria-06',
  'galeria-07',
  'galeria-08',
  'galeria-09',
]

/**
 * Resuelve un mapa de imágenes del sitio combinando los bloques `hero_slide` editados
 * en Admin (`/configuracion`) con las fotografías originales locales de `webRi`.
 */
export function resolverImagenesSitio(bloques: readonly BloquePortalPublico[]): Record<ClaveImagenSitio, { src: string; alt: string }> {
  const resultado = { ...MAPA_DEFAULTS }
  for (const bloque of bloques) {
    const clave = bloque.clave as ClaveImagenSitio
    if (!(clave in resultado)) continue
    if (!bloque.imagenUrl) continue
    const altPersonalizado =
      typeof bloque.datos.titulo === 'string' && bloque.datos.titulo.trim().length > 0
        ? bloque.datos.titulo.trim()
        : resultado[clave].alt
    resultado[clave] = { src: bloque.imagenUrl, alt: altPersonalizado }
  }
  return resultado
}
