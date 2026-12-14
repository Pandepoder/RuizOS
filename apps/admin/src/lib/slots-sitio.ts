/**
 * @module admin/slots-sitio
 * Catálogo de ranuras de imagen del sitio público (`webRi`), sincronizado con
 * `apps/portal/src/lib/imagenes-webri.ts` para editar fotografías desde `/configuracion?tab=imagenes`.
 */

export interface SlotImagenAdmin {
  clave: string
  titulo: string
  pagina: 'Inicio' | 'Proyectos' | 'Galería Proyectos' | 'Alianzas' | 'Conoce RI' | 'Cert RI' | 'Contacto'
  altDefault: string
}

export const SLOTS_IMAGENES_ADMIN: readonly SlotImagenAdmin[] = [
  { clave: 'hero-inicio', titulo: 'Portada principal (Hero Inicio y Conoce RI)', pagina: 'Inicio', altDefault: 'Desarrollo residencial de Ruiz Inmobiliaria en Jalisco' },
  { clave: 'inicio-construimos', titulo: 'Banda "Construimos contigo" (Inicio)', pagina: 'Inicio', altDefault: 'Desarrollo inmobiliario y acompañamiento integral' },
  { clave: 'inicio-planes', titulo: 'Banda "Enganches accesibles" y Hero Financiamiento', pagina: 'Inicio', altDefault: 'Planes flexibles y patrimonio familiar' },
  { clave: 'hero-proyectos', titulo: 'Portada "Nuestros Proyectos"', pagina: 'Proyectos', altDefault: 'Nuestros proyectos inmobiliarios en Jalisco' },
  { clave: 'emblema-separador', titulo: 'Emblema separador dorado (Proyectos y Alianzas)', pagina: 'Proyectos', altDefault: 'Emblema Ruiz Inmobiliaria' },
  { clave: 'proyectos-firma', titulo: 'Fotografía "Firma de contrato" (Proyectos)', pagina: 'Proyectos', altDefault: 'Firma de contrato con certeza jurídica' },
  { clave: 'galeria-01', titulo: 'Galería Proyectos · Foto 1', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 1 de 9' },
  { clave: 'galeria-02', titulo: 'Galería Proyectos · Foto 2', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 2 de 9' },
  { clave: 'galeria-03', titulo: 'Galería Proyectos · Foto 3', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 3 de 9' },
  { clave: 'galeria-04', titulo: 'Galería Proyectos · Foto 4', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 4 de 9' },
  { clave: 'galeria-05', titulo: 'Galería Proyectos · Foto 5', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 5 de 9' },
  { clave: 'galeria-06', titulo: 'Galería Proyectos · Foto 6', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 6 de 9' },
  { clave: 'galeria-07', titulo: 'Galería Proyectos · Foto 7', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 7 de 9' },
  { clave: 'galeria-08', titulo: 'Galería Proyectos · Foto 8', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 8 de 9' },
  { clave: 'galeria-09', titulo: 'Galería Proyectos · Foto 9', pagina: 'Galería Proyectos', altDefault: 'Proyecto de Ruiz Inmobiliaria, imagen 9 de 9' },
  { clave: 'hero-alianzas', titulo: 'Portada "Alianzas que construyen legado"', pagina: 'Alianzas', altDefault: 'Alianzas estratégicas para desarrollo de terrenos' },
  { clave: 'alianzas-reunion', titulo: 'Fotografía reunión de alianza', pagina: 'Alianzas', altDefault: 'Reunión de trabajo con apretón de manos' },
  { clave: 'alianzas-ciudad', titulo: 'Vista panorámica "¿Para quién es este modelo?"', pagina: 'Alianzas', altDefault: 'Vista panorámica de ciudad rodeada de montañas' },
  { clave: 'capitulo-tierra', titulo: 'Capítulo 1 · "De tierra somos"', pagina: 'Conoce RI', altDefault: 'Raíces y tradición familiar Ruiz Inmobiliaria' },
  { clave: 'conoce-bascula', titulo: 'Historia · Báscula antigua de mercado', pagina: 'Conoce RI', altDefault: 'Báscula antigua de mercado' },
  { clave: 'capitulo-crecimiento', titulo: 'Capítulo 2 · "En crecimiento constante"', pagina: 'Conoce RI', altDefault: 'Crecimiento constante de Ruiz Inmobiliaria' },
  { clave: 'capitulo-concretamente', titulo: 'Capítulo 3 · "Concretamente fuertes"', pagina: 'Conoce RI', altDefault: 'Misión, visión y valores de Ruiz Inmobiliaria' },
  { clave: 'conoce-edificio', titulo: 'Misión y Visión · Edificio en construcción', pagina: 'Conoce RI', altDefault: 'Edificio en construcción' },
  { clave: 'capitulo-hierro', titulo: 'Capítulo 4 · "Sólido como el hierro"', pagina: 'Conoce RI', altDefault: 'Equipo directivo de Ruiz Inmobiliaria' },
  { clave: 'equipo-directivo', titulo: 'Retratos del equipo directivo', pagina: 'Conoce RI', altDefault: 'Equipo directivo Ruiz Inmobiliaria' },
  { clave: 'don-javier-ruiz', titulo: 'Homenaje · Javier Ruiz Coronado', pagina: 'Conoce RI', altDefault: 'Javier Ruiz Coronado, socio fundador' },
  { clave: 'hero-cert-ri', titulo: 'Portada "Cert RI"', pagina: 'Cert RI', altDefault: 'Certificaciones y respaldo institucional' },
  { clave: 'cert-banner', titulo: 'Banner certificaciones Ruiz Inmobiliaria', pagina: 'Cert RI', altDefault: 'Certificaciones Ruiz Inmobiliaria' },
  { clave: 'cert-pro-integridad', titulo: 'Distintivo Pro Integridad Empresas', pagina: 'Cert RI', altDefault: 'Pro Integridad Empresas' },
  { clave: 'hero-contacto', titulo: 'Portada "Contacto / Atención a clientes"', pagina: 'Contacto', altDefault: 'Atención a clientes Ruiz Inmobiliaria' },
  { clave: 'contacto-conversacion', titulo: 'Fotografía lateral formulario Contacto', pagina: 'Contacto', altDefault: 'Asesoría personalizada Ruiz Inmobiliaria' },
]
