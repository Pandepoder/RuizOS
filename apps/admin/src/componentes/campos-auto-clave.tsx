'use client'

/**
 * @module admin/componentes/campos-auto-clave
 * Genera automáticamente claves internas y enlaces amigables (slug) desde el título o pregunta
 * para que personal no técnico nunca tenga que inventar "slugs" ni "claves únicas".
 */

import { AreaTexto, Campo, Entrada } from '@ruiz/ui'
import { useState } from 'react'

function aSlug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

export function CamposTituloYSlugNoticia() {
  const [titulo, setTitulo] = useState('')
  const [slug, setSlug] = useState('')
  const [editadoManual, setEditadoManual] = useState(false)

  return (
    <>
      <div className="sm:col-span-2">
        <Campo etiqueta="Título de la noticia" htmlFor="not_tit">
          <Entrada
            id="not_tit"
            name="titulo"
            required
            minLength={4}
            maxLength={180}
            placeholder="Ej. Avance de obra en pavimentación de Etapa II"
            value={titulo}
            onChange={(e) => {
              const v = e.target.value
              setTitulo(v)
              if (!editadoManual) setSlug(aSlug(v))
            }}
          />
        </Campo>
      </div>
      <Campo etiqueta="Enlace web automático (slug)" htmlFor="not_slug" ayuda="Se genera solo desde el título; puedes ajustarlo si gustas.">
        <Entrada
          id="not_slug"
          name="slug"
          required
          placeholder="avance-obra-etapa-2"
          value={slug}
          onChange={(e) => {
            setEditadoManual(e.target.value.trim().length > 0)
            setSlug(e.target.value)
          }}
        />
      </Campo>
    </>
  )
}

export function CamposBannerAutoClave() {
  const [titulo, setTitulo] = useState('')
  const [clave, setClave] = useState('')
  const [editadoManual, setEditadoManual] = useState(false)

  return (
    <>
      <Campo etiqueta="Título del anuncio" htmlFor="bn_tit">
        <Entrada
          id="bn_tit"
          name="titulo"
          required
          placeholder="Ej. Preventa con enganche desde $15,000"
          value={titulo}
          onChange={(e) => {
            const v = e.target.value
            setTitulo(v)
            if (!editadoManual) setClave(`banner-${aSlug(v)}`.slice(0, 50))
          }}
        />
      </Campo>
      <Campo etiqueta="Identificador interno (automático)" htmlFor="bn_clave" ayuda="Se llena solo al escribir el título.">
        <Entrada
          id="bn_clave"
          name="clave"
          required
          placeholder="banner-preventa"
          value={clave}
          onChange={(e) => {
            setEditadoManual(e.target.value.trim().length > 0)
            setClave(e.target.value)
          }}
        />
      </Campo>
    </>
  )
}

export function CamposFaqAutoClave() {
  const [pregunta, setPregunta] = useState('')
  const [clave, setClave] = useState('')
  const [editadoManual, setEditadoManual] = useState(false)

  return (
    <>
      <Campo etiqueta="Pregunta frecuente" htmlFor="fq_preg">
        <Entrada
          id="fq_preg"
          name="pregunta"
          required
          placeholder="Ej. ¿Cómo aparto un terreno?"
          value={pregunta}
          onChange={(e) => {
            const v = e.target.value
            setPregunta(v)
            if (!editadoManual) setClave(`faq-${aSlug(v)}`.slice(0, 50))
          }}
        />
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Identificador interno (automático)" htmlFor="fq_clave">
          <Entrada
            id="fq_clave"
            name="clave"
            required
            placeholder="faq-apartado"
            value={clave}
            onChange={(e) => {
              setEditadoManual(e.target.value.trim().length > 0)
              setClave(e.target.value)
            }}
          />
        </Campo>
        <Campo etiqueta="Orden de aparición" htmlFor="fq_ord">
          <Entrada id="fq_ord" name="orden" type="number" min={0} defaultValue={0} />
        </Campo>
      </div>
      <Campo etiqueta="Respuesta clara para el visitante" htmlFor="fq_resp">
        <AreaTexto id="fq_resp" name="respuesta" rows={4} required placeholder="Explica paso a paso cómo funciona…" />
      </Campo>
    </>
  )
}
