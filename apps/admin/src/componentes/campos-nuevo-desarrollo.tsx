'use client'

import { AreaTexto, Campo, Entrada, Seleccion } from '@ruiz/ui'
import { useState } from 'react'

const ESTADOS_DESARROLLO = {
  activo: 'Activo (visible en el portal público)',
  borrador: 'Borrador (oculto mientras preparas planos y lotes)',
  vendido: 'Vendido',
  inactivo: 'Inactivo',
} as const

/** Sugiere una clave corta y legible desde el nombre del desarrollo (ej. "Valle de Flores" -> "VDF"). */
function sugerirClave(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]+/g, ' ')
    .trim()
  if (!limpio) return ''
  const palabras = limpio.split(/\s+/).filter(Boolean)
  if (palabras.length === 1) return palabras[0]!.slice(0, 6).toUpperCase()
  const siglas = palabras
    .filter((p) => !/^(?:de|del|la|las|el|los|y|en)$/i.test(p))
    .map((p) => p[0]!)
    .join('')
  const base = siglas.length >= 2 ? siglas : palabras.map((p) => p[0]!).join('')
  return base.slice(0, 8).toUpperCase()
}

/**
 * Formulario simplificado para crear un desarrollo nuevo sin abrumar con parámetros técnicos.
 * Genera la clave automáticamente desde el nombre (editable) y agrupa las reglas avanzadas
 * con valores recomendados listos en un bloque desplegable.
 */
export function CamposNuevoDesarrollo() {
  const [nombre, setNombre] = useState('')
  const [clave, setClave] = useState('')
  const [claveEditadaManual, setClaveEditadaManual] = useState(false)

  return (
    <>
      <div className="col-span-full grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2">
          <Campo etiqueta="Nombre" htmlFor="dev_nombre" ayuda="Nombre comercial con el que aparecerá en el portal.">
            <Entrada
              id="dev_nombre"
              name="nombre"
              required
              minLength={2}
              maxLength={120}
              autoComplete="off"
              placeholder="Ej. Valle de Flores"
              value={nombre}
              onChange={(e) => {
                const v = e.target.value
                setNombre(v)
                if (!claveEditadaManual) setClave(sugerirClave(v))
              }}
            />
          </Campo>
        </div>

        <Campo etiqueta="Clave" htmlFor="dev_clave" ayuda="Se genera automática; puedes cambiarla (ej. VDF).">
          <Entrada
            id="dev_clave"
            name="clave"
            required
            maxLength={20}
            autoComplete="off"
            placeholder="Ej. VDF"
            value={clave}
            onChange={(e) => {
              setClaveEditadaManual(e.target.value.trim().length > 0)
              setClave(e.target.value.toUpperCase())
            }}
          />
        </Campo>

        <Campo etiqueta="Ubicación" htmlFor="dev_ubicacion">
          <Entrada id="dev_ubicacion" name="ubicacion" maxLength={200} placeholder="Ej. Tonalá, Jalisco" />
        </Campo>

        <Campo etiqueta="Monto del apartado (pesos)" htmlFor="dev_montoApartado">
          <Entrada id="dev_montoApartado" name="montoApartado" required inputMode="decimal" placeholder="Ej. 5,000" />
        </Campo>

        <Campo etiqueta="Enganche mínimo (pesos)" htmlFor="dev_engancheMinimo">
          <Entrada id="dev_engancheMinimo" name="engancheMinimo" required inputMode="decimal" placeholder="Ej. 15,000" />
        </Campo>

        <Campo etiqueta="Tipo" htmlFor="dev_tipo">
          <Entrada
            id="dev_tipo"
            name="tipo"
            maxLength={60}
            list="tipos-desarrollo-sugeridos"
            defaultValue="Habitacional"
            placeholder="Habitacional, Campestre…"
          />
          <datalist id="tipos-desarrollo-sugeridos">
            <option value="Habitacional" />
            <option value="Residencial" />
            <option value="Campestre" />
            <option value="Comercial" />
            <option value="Mixto" />
          </datalist>
        </Campo>

        <div className="sm:col-span-2">
          <Campo etiqueta="Descripción" htmlFor="dev_descripcion">
            <AreaTexto
              id="dev_descripcion"
              name="descripcion"
              rows={2}
              maxLength={2000}
              placeholder="Resumen breve para tus clientes: ubicación, acceso, amenidades y facilidad de pago."
            />
          </Campo>
        </div>
      </div>

      <details className="col-span-full rounded-control border border-borde bg-fondo/50 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-texto">
          Opciones avanzadas de cobranza y publicación{' '}
          <span className="font-normal text-tenue">(opcional · ya incluye valores recomendados: apartado 24 h, enganche 15 días, recargo $150/semana, estado Activo)</span>
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Campo etiqueta="Estado" htmlFor="dev_estado">
            <Seleccion id="dev_estado" name="estado" defaultValue="activo">
              {Object.entries(ESTADOS_DESARROLLO).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Vigencia del apartado (horas)" htmlFor="dev_horasApartado">
            <Entrada id="dev_horasApartado" name="horasApartado" type="number" min={1} max={720} required defaultValue={24} />
          </Campo>
          <Campo etiqueta="Plazo para el enganche (días)" htmlFor="dev_diasEnganche">
            <Entrada id="dev_diasEnganche" name="diasEnganche" type="number" min={1} max={180} required defaultValue={15} />
          </Campo>
          <Campo etiqueta="Días de tolerancia" htmlFor="dev_diasToleranciaDefault" ayuda="Se copia a cada venta nueva.">
            <Entrada id="dev_diasToleranciaDefault" name="diasToleranciaDefault" type="number" min={0} max={60} required defaultValue={0} />
          </Campo>
          <Campo etiqueta="Recargo por periodo (pesos)" htmlFor="dev_recargoTarifa" ayuda="Se copia a cada venta al formalizar.">
            <Entrada id="dev_recargoTarifa" name="recargoTarifa" required inputMode="decimal" defaultValue="150.00" />
          </Campo>
          <Campo etiqueta="Periodo del recargo (días)" htmlFor="dev_recargoPeriodoDias">
            <Entrada id="dev_recargoPeriodoDias" name="recargoPeriodoDias" type="number" min={1} max={60} required defaultValue={7} />
          </Campo>
          <Campo etiqueta="Enlace al mapa (https)" htmlFor="dev_mapsUrl">
            <Entrada id="dev_mapsUrl" name="mapsUrl" type="url" maxLength={500} placeholder="https://maps.google.com/…" />
          </Campo>
          <Campo etiqueta="Orden en catálogo" htmlFor="dev_ordenCatalogo" ayuda="Menor número aparece primero.">
            <Entrada id="dev_ordenCatalogo" name="ordenCatalogo" type="number" min={0} max={9999} defaultValue={100} />
          </Campo>
          <div className="flex items-end pb-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-texto">
              <input type="checkbox" name="destacado" value="si" className="size-4 accent-marca" />
              <span>Destacar en portada</span>
            </label>
          </div>
        </div>
      </details>
    </>
  )
}
