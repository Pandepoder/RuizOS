'use server'

/**
 * @module admin/acciones/configuracion
 * Server Actions para personalización del sistema, CMS del portal (noticias y bloques),
 * biblioteca de medios públicos, publicación de avisos de privacidad y restauración histórica.
 */

import {
  LIMITE_BYTES_MEDIO_PUBLICO,
  actualizarConfiguracionSeccion,
  actualizarMedioPublico,
  alternarBloquePortal,
  archivarMedioPublico,
  cambiarEstadoNoticiaPortal,
  guardarBloquePortal,
  guardarNoticiaPortal,
  infra,
  publicarNuevaVersionAvisoPrivacidad,
  restaurarVersionConfiguracion,
  subirMedioPublico,
} from '@ruiz/operaciones'
import { revalidatePath } from 'next/cache'
import type { EstadoForm } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { ejecutar } from '@/servidor/ejecutar'

async function ctx() {
  const { actor } = await requerirStaff()
  return contextoDe(actor)
}

function lineas(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function paresPorLinea(raw: FormDataEntryValue | null): [string, string][] {
  return lineas(raw)
    .map((linea) => {
      const idx = linea.indexOf('|')
      if (idx === -1) return null
      const a = linea.slice(0, idx).trim()
      const b = linea.slice(idx + 1).trim()
      return a && b ? ([a, b] as [string, string]) : null
    })
    .filter((v): v is [string, string] => v !== null)
}

export async function guardarConfigIdentidadAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const logoMedioRaw = String(form.get('logoMedioId') ?? '').trim()
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'identidad',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        nombreComercial: String(form.get('nombreComercial') ?? ''),
        razonSocial: String(form.get('razonSocial') ?? ''),
        eslogan: String(form.get('eslogan') ?? ''),
        descripcionCorta: String(form.get('descripcionCorta') ?? ''),
        logoMedioId: logoMedioRaw || null,
        logoFallback: String(form.get('logoFallback') ?? '/imagenes/logo-ruiz.png'),
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Identidad institucional guardada (v${r.datos.version}).` }
}

export async function guardarConfigContactoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const redes = paresPorLinea(form.get('redesSociales')).map(([nombre, url]) => ({ nombre, url }))
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'contacto',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        domicilio: String(form.get('domicilio') ?? ''),
        ciudadEstado: String(form.get('ciudadEstado') ?? ''),
        telefonoPrincipal: String(form.get('telefonoPrincipal') ?? ''),
        whatsapp: String(form.get('whatsapp') ?? ''),
        correoVentas: String(form.get('correoVentas') ?? ''),
        correoSoporte: String(form.get('correoSoporte') ?? ''),
        correoArco: String(form.get('correoArco') ?? ''),
        horarioAtencion: String(form.get('horarioAtencion') ?? ''),
        mapsUrl: String(form.get('mapsUrl') ?? '').trim() || null,
        redesSociales: redes,
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Datos de contacto actualizados (v${r.datos.version}).` }
}

export async function guardarConfigPortadaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'portada',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        tituloHero: String(form.get('tituloHero') ?? ''),
        subtituloHero: String(form.get('subtituloHero') ?? ''),
        ctaPrincipalTexto: String(form.get('ctaPrincipalTexto') ?? ''),
        ctaPrincipalUrl: String(form.get('ctaPrincipalUrl') ?? '/desarrollos'),
        ctaSecundarioTexto: String(form.get('ctaSecundarioTexto') ?? ''),
        ctaSecundarioUrl: String(form.get('ctaSecundarioUrl') ?? '/financiamiento'),
        mostrarBanners: form.get('mostrarBanners') === 'si',
        mostrarNoticias: form.get('mostrarNoticias') === 'si',
        mostrarEtapasConsolidadas: form.get('mostrarEtapasConsolidadas') === 'si',
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Configuración de portada actualizada (v${r.datos.version}).` }
}

export async function guardarConfigNosotrosAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const estadisticas = paresPorLinea(form.get('estadisticas')).map(([valor, etiqueta]) => ({ valor, etiqueta }))
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'nosotros',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        titulo: String(form.get('titulo') ?? ''),
        intro: String(form.get('intro') ?? ''),
        mision: String(form.get('mision') ?? ''),
        vision: String(form.get('vision') ?? ''),
        valores: lineas(form.get('valores')),
        estadisticas,
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Sección Nosotros actualizada (v${r.datos.version}).` }
}

export async function guardarConfigFinanciamientoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const pasos = paresPorLinea(form.get('pasos')).map(([titulo, detalle]) => ({ titulo, detalle }))
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'financiamiento',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        titulo: String(form.get('titulo') ?? ''),
        subtitulo: String(form.get('subtitulo') ?? ''),
        notaLegal: String(form.get('notaLegal') ?? ''),
        requisitos: lineas(form.get('requisitos')),
        pasos,
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Sección de financiamiento actualizada (v${r.datos.version}).` }
}

export async function guardarConfigCorreosAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'correos',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        asuntoConfirmacionPago: String(form.get('asuntoConfirmacionPago') ?? ''),
        cuerpoConfirmacionPago: String(form.get('cuerpoConfirmacionPago') ?? ''),
        asuntoInvitacionPortal: String(form.get('asuntoInvitacionPortal') ?? ''),
        cuerpoInvitacionPortal: String(form.get('cuerpoInvitacionPortal') ?? ''),
        firmaEquipo: String(form.get('firmaEquipo') ?? ''),
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Plantillas de correo actualizadas (v${r.datos.version}).` }
}

export async function guardarConfigPoliticaFinancieraAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    actualizarConfiguracionSeccion(c, {
      clave: 'politica_financiera',
      motivo: String(form.get('motivo') ?? ''),
      datos: {
        version: String(form.get('version') ?? ''),
        diasPorVencer: form.get('diasPorVencer'),
        devolucion: {
          version: String(form.get('devolucionVersion') ?? ''),
          umbralPctSobrePrecio: form.get('umbralPctSobrePrecio'),
          porcentajeDevolucionSobrePrecio: form.get('porcentajeDevolucionSobrePrecio'),
          base: String(form.get('base') ?? 'precio'),
          devolverApartadoVencido: form.get('devolverApartadoVencido') === 'si',
          devolverEngancheVencido: form.get('devolverEngancheVencido') === 'si',
        },
        convenios: {
          maxConveniosEnVentana: form.get('maxConveniosEnVentana'),
          ventanaMesesMoviles: form.get('ventanaMesesMoviles'),
          contarCancelados: form.get('contarCancelados') === 'si',
        },
      },
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return {
    ok: true,
    mensaje: `Política comercial global actualizada (v${r.datos.version}). Solo aplicará a ventas formalizadas a partir de este momento.`,
  }
}

export async function restaurarConfigAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    restaurarVersionConfiguracion(c, {
      auditLogId: form.get('auditLogId'),
      origen: String(form.get('origen') ?? 'despues'),
      motivo: String(form.get('motivo') ?? 'Restauración solicitada desde panel de configuración'),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Se restauró la sección "${r.datos.clave}" como versión v${r.datos.version}.` }
}

export async function publicarAvisoPrivacidadAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    publicarNuevaVersionAvisoPrivacidad(c, {
      version: String(form.get('version') ?? ''),
      responsable: String(form.get('responsable') ?? ''),
      domicilio: String(form.get('domicilio') ?? ''),
      correoArco: String(form.get('correoArco') ?? ''),
      finalidadesPrimarias: lineas(form.get('finalidadesPrimarias')),
      finalidadesSecundarias: lineas(form.get('finalidadesSecundarias')),
      transferencias: lineas(form.get('transferencias')),
      motivo: String(form.get('motivo') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  revalidatePath('/privacidad')
  return { ok: true, mensaje: `Aviso de privacidad "${r.datos.version}" publicado como versión vigente inmutable.` }
}

export async function guardarNoticiaPortalAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const idRaw = String(form.get('id') ?? '').trim()
  const medioRaw = String(form.get('medioId') ?? '').trim()
  const imgFallback = String(form.get('imagenFallback') ?? '').trim()
  const r = await ejecutar(() =>
    guardarNoticiaPortal(c, {
      ...(idRaw ? { id: idRaw } : {}),
      slug: String(form.get('slug') ?? ''),
      categoria: String(form.get('categoria') ?? ''),
      medio: String(form.get('medio') ?? ''),
      fechaPublicacion: String(form.get('fechaPublicacion') ?? ''),
      titulo: String(form.get('titulo') ?? ''),
      resumen: String(form.get('resumen') ?? ''),
      contenido: lineas(form.get('contenido')),
      medioId: medioRaw || null,
      imagenFallback: imgFallback || null,
      estado: String(form.get('estado') ?? 'borrador'),
      destacada: form.get('destacada') === 'si',
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Noticia "${r.datos.titulo}" guardada (${r.datos.estado}).` }
}

export async function cambiarEstadoNoticiaAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    cambiarEstadoNoticiaPortal(c, {
      id: form.get('id'),
      estado: String(form.get('estado') ?? 'archivada'),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Estado de noticia actualizado a "${r.datos.estado}".` }
}

export async function guardarBloquePortalAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const tipo = String(form.get('tipo') ?? '')
  const idRaw = String(form.get('id') ?? '').trim()
  const medioRaw = String(form.get('medioId') ?? '').trim()

  let datos: Record<string, unknown> = {}
  if (tipo === 'banner') {
    datos = {
      etiqueta: String(form.get('etiqueta') ?? ''),
      titulo: String(form.get('titulo') ?? ''),
      detalle: String(form.get('detalle') ?? ''),
      ctaTexto: String(form.get('ctaTexto') ?? ''),
      ctaHref: String(form.get('ctaHref') ?? '/desarrollos'),
      imagenFallback: String(form.get('imagenFallback') ?? '').trim() || null,
    }
  } else if (tipo === 'faq') {
    datos = {
      categoria: String(form.get('categoria') ?? '').trim() || null,
      pregunta: String(form.get('pregunta') ?? ''),
      respuesta: String(form.get('respuesta') ?? ''),
    }
  } else if (tipo === 'etapa_consolidada') {
    datos = {
      nombre: String(form.get('nombre') ?? ''),
      zona: String(form.get('zona') ?? ''),
      anio: String(form.get('anio') ?? ''),
      descripcion: String(form.get('descripcion') ?? ''),
      hitos: lineas(form.get('hitos')),
      imagenFallback: String(form.get('imagenFallback') ?? '').trim() || null,
    }
  } else if (tipo === 'tipologia') {
    datos = {
      nombre: String(form.get('nombre') ?? ''),
      subtitulo: String(form.get('subtitulo') ?? ''),
      superficie: String(form.get('superficie') ?? ''),
      descripcion: String(form.get('descripcion') ?? ''),
      caracteristicas: lineas(form.get('caracteristicas')),
      imagenFallback: String(form.get('imagenFallback') ?? '').trim() || null,
    }
  } else if (tipo === 'hero_slide') {
    datos = {
      titulo: String(form.get('titulo') ?? '').trim() || 'Imagen personalizada del portal',
      subtitulo: String(form.get('subtitulo') ?? '').trim() || 'Ranura visual gestionada desde configuración',
      ctaTexto: String(form.get('ctaTexto') ?? '').trim() || null,
      ctaHref: String(form.get('ctaHref') ?? '').trim() || null,
      imagenFallback: String(form.get('imagenFallback') ?? '').trim() || null,
    }
  }

  const r = await ejecutar(() =>
    guardarBloquePortal(c, {
      ...(idRaw ? { id: idRaw } : {}),
      tipo,
      clave: String(form.get('clave') ?? ''),
      orden: form.get('orden') ?? '0',
      activo: form.get('activo') !== 'no',
      medioId: medioRaw || null,
      datos,
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Bloque "${r.datos.clave}" guardado correctamente.` }
}

export async function alternarBloquePortalAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    alternarBloquePortal(c, {
      id: form.get('id'),
      activo: form.get('activo') === 'si',
    }),
  )
  if (!r.ok) return r
  revalidatePath('/configuracion')
  return { ok: true, mensaje: r.datos.activo ? 'Bloque activado.' : 'Bloque archivado.' }
}

export async function subirMedioPublicoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const archivo = form.get('archivo')
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { ok: false, mensaje: 'Selecciona una imagen JPEG, PNG o WEBP.' }
  }
  if (archivo.size > LIMITE_BYTES_MEDIO_PUBLICO) {
    return { ok: false, mensaje: 'La imagen supera el máximo permitido de 5 MB.' }
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  const entidadIdRaw = String(form.get('entidadId') ?? '').trim()

  const r = await ejecutar(() =>
    subirMedioPublico(
      c,
      infra().almacenamiento,
      {
        entidad: String(form.get('entidad') ?? 'desarrollo'),
        entidadId: entidadIdRaw || null,
        rol: String(form.get('rol') ?? 'galeria'),
        orden: form.get('orden') ?? '0',
        titulo: String(form.get('titulo') ?? '').trim() || null,
        subtitulo: String(form.get('subtitulo') ?? '').trim() || null,
        altText: String(form.get('altText') ?? ''),
        nombreOriginal: archivo.name,
      },
      bytes,
    ),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Imagen subida y saneada (ID #${r.datos.id}, EXIF eliminado, SHA-256 verificado).` }
}

export async function actualizarMedioPublicoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    actualizarMedioPublico(c, {
      medioId: form.get('medioId'),
      rol: String(form.get('rol') ?? 'galeria'),
      orden: form.get('orden') ?? '0',
      titulo: String(form.get('titulo') ?? '').trim() || null,
      subtitulo: String(form.get('subtitulo') ?? '').trim() || null,
      altText: String(form.get('altText') ?? ''),
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  revalidatePath('/configuracion')
  return { ok: true, mensaje: 'Metadatos de imagen actualizados.' }
}

export async function archivarMedioPublicoAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const r = await ejecutar(() =>
    archivarMedioPublico(c, {
      medioId: form.get('medioId'),
      motivo: String(form.get('motivo') ?? '').trim() || null,
    }),
  )
  if (!r.ok) return r
  revalidatePath('/desarrollos', 'layout')
  revalidatePath('/configuracion')
  return { ok: true, mensaje: 'Imagen archivada (ya no se publica en el portal).' }
}

/**
 * Sube una foto desde la computadora y la aplica de inmediato a un espacio fotográfico
 * del sitio público en un solo paso (sin tener que subir primero en biblioteca y luego elegir ID).
 */
export async function subirYAsignarFotoSitioAccion(form: FormData): Promise<EstadoForm> {
  const c = await ctx()
  const archivo = form.get('archivo')
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { ok: false, mensaje: 'Elige una foto (JPG, PNG o WEBP) desde tu computadora.' }
  }
  if (archivo.size > LIMITE_BYTES_MEDIO_PUBLICO) {
    return { ok: false, mensaje: 'La foto supera el máximo permitido de 5 MB.' }
  }

  const clave = String(form.get('clave') ?? '').trim()
  const pagina = String(form.get('pagina') ?? '').trim() || 'Sitio'
  const tituloSlot = String(form.get('tituloSlot') ?? '').trim() || 'Foto del portal'
  const altText = String(form.get('altText') ?? '').trim() || tituloSlot
  const orden = String(form.get('orden') ?? '0')
  const bloqueIdRaw = String(form.get('bloqueId') ?? '').trim()
  const bytes = new Uint8Array(await archivo.arrayBuffer())

  const subido = await ejecutar(() =>
    subirMedioPublico(
      c,
      infra().almacenamiento,
      {
        entidad: 'sitio',
        entidadId: null,
        rol: 'hero',
        orden,
        titulo: `${pagina} · ${tituloSlot}`.slice(0, 140),
        subtitulo: `Foto aplicada en ${pagina}`.slice(0, 240),
        altText: altText.slice(0, 200),
        nombreOriginal: archivo.name,
      },
      bytes,
    ),
  )
  if (!subido.ok) return subido

  const asignado = await ejecutar(() =>
    guardarBloquePortal(c, {
      ...(bloqueIdRaw ? { id: bloqueIdRaw } : {}),
      tipo: 'hero_slide',
      clave,
      orden,
      activo: true,
      medioId: subido.datos.id,
      datos: {
        titulo: altText.slice(0, 180),
        subtitulo: `Foto de ${pagina} · ${tituloSlot}`,
        ctaTexto: null,
        ctaHref: null,
        imagenFallback: null,
      },
    }),
  )
  if (!asignado.ok) return asignado

  revalidatePath('/configuracion')
  return { ok: true, mensaje: `Foto actualizada en "${tituloSlot}". Ya se refleja en tu página pública.` }
}
