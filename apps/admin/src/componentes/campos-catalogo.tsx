import { centavosAPesos } from '@ruiz/dominio'
import type { Desarrollo, LoteStaff } from '@ruiz/operaciones'
import { AreaTexto, Campo, Entrada, Seleccion } from '@ruiz/ui'

const ESTADOS_DESARROLLO = {
  borrador: 'Borrador (oculto del portal mientras se prepara)',
  activo: 'Activo (se publica en el portal)',
  vendido: 'Vendido',
  inactivo: 'Inactivo',
} as const

/** Campos de un desarrollo. Los montos se capturan en pesos; el servidor los convierte a centavos. */
export function CamposDesarrollo({ d }: { d?: Omit<Desarrollo, 'mapa'> }) {
  return (
    <>
      {d ? <input type="hidden" name="id" value={d.id} /> : null}
      <Campo etiqueta="Clave" htmlFor="dev_clave" ayuda="Corta y única, p. ej. PRU. Se usa en la carga masiva.">
        <Entrada id="dev_clave" name="clave" required maxLength={20} defaultValue={d?.clave} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Nombre" htmlFor="dev_nombre">
        <Entrada id="dev_nombre" name="nombre" required minLength={2} maxLength={120} defaultValue={d?.nombre} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Tipo" htmlFor="dev_tipo" ayuda="Opcional: Habitacional, Campestre…">
        <Entrada id="dev_tipo" name="tipo" maxLength={60} defaultValue={d?.tipo ?? ''} />
      </Campo>
      <Campo etiqueta="Monto del apartado (pesos)" htmlFor="dev_montoApartado">
        <Entrada id="dev_montoApartado" name="montoApartado" required inputMode="decimal" defaultValue={d ? centavosAPesos(d.montoApartadoCentavos) : ''} />
      </Campo>
      <Campo etiqueta="Enganche mínimo (pesos)" htmlFor="dev_engancheMinimo">
        <Entrada id="dev_engancheMinimo" name="engancheMinimo" required inputMode="decimal" defaultValue={d ? centavosAPesos(d.engancheMinimoCentavos) : ''} />
      </Campo>
      <Campo etiqueta="Días de tolerancia" htmlFor="dev_diasToleranciaDefault" ayuda="Se copia a cada venta nueva.">
        <Entrada id="dev_diasToleranciaDefault" name="diasToleranciaDefault" type="number" min={0} max={60} required defaultValue={d?.diasToleranciaDefault ?? 0} />
      </Campo>
      <Campo etiqueta="Recargo por periodo (pesos)" htmlFor="dev_recargoTarifa" ayuda="Se copia a cada venta al formalizar.">
        <Entrada id="dev_recargoTarifa" name="recargoTarifa" required inputMode="decimal" defaultValue={centavosAPesos(d?.recargoTarifaCentavos ?? 15_000)} />
      </Campo>
      <Campo etiqueta="Periodo del recargo (días)" htmlFor="dev_recargoPeriodoDias">
        <Entrada id="dev_recargoPeriodoDias" name="recargoPeriodoDias" type="number" min={1} max={60} required defaultValue={d?.recargoPeriodoDias ?? 7} />
      </Campo>
      <Campo etiqueta="Vigencia del apartado (horas)" htmlFor="dev_horasApartado">
        <Entrada id="dev_horasApartado" name="horasApartado" type="number" min={1} max={720} required defaultValue={d?.horasApartado ?? 24} />
      </Campo>
      <Campo etiqueta="Plazo para el enganche (días)" htmlFor="dev_diasEnganche">
        <Entrada id="dev_diasEnganche" name="diasEnganche" type="number" min={1} max={180} required defaultValue={d?.diasEnganche ?? 15} />
      </Campo>
      <Campo etiqueta="Estado" htmlFor="dev_estado">
        <Seleccion id="dev_estado" name="estado" defaultValue={d?.estado ?? 'activo'}>
          {Object.entries(ESTADOS_DESARROLLO).map(([valor, texto]) => (
            <option key={valor} value={valor}>
              {texto}
            </option>
          ))}
        </Seleccion>
      </Campo>
      <Campo etiqueta="Ubicación" htmlFor="dev_ubicacion">
        <Entrada id="dev_ubicacion" name="ubicacion" maxLength={200} defaultValue={d?.ubicacion ?? ''} />
      </Campo>
      <Campo etiqueta="Enlace al mapa (https)" htmlFor="dev_mapsUrl">
        <Entrada id="dev_mapsUrl" name="mapsUrl" type="url" maxLength={500} defaultValue={d?.mapsUrl ?? ''} />
      </Campo>
      <Campo etiqueta="Orden en catálogo" htmlFor="dev_ordenCatalogo" ayuda="Menor número aparece primero en el portal.">
        <Entrada id="dev_ordenCatalogo" name="ordenCatalogo" type="number" min={0} max={9999} defaultValue={d?.ordenCatalogo ?? 100} />
      </Campo>
      <div className="flex items-end pb-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-texto">
          <input type="checkbox" name="destacado" value="si" defaultChecked={d?.destacado ?? false} className="size-4 accent-marca" />
          <span>Destacar en portada</span>
        </label>
      </div>
      <div className="col-span-full">
        <Campo etiqueta="Descripción" htmlFor="dev_descripcion">
          <AreaTexto id="dev_descripcion" name="descripcion" maxLength={2000} defaultValue={d?.descripcion ?? ''} />
        </Campo>
      </div>
    </>
  )
}

const PUNTOS = [
  ['norte', 'Norte'],
  ['sur', 'Sur'],
  ['oriente', 'Oriente'],
  ['poniente', 'Poniente'],
] as const

/** Campos de un lote. `figuras` son los ids del mapa que aún se pueden ligar. */
export function CamposLote({ lote, desarrolloId, figuras }: { lote?: LoteStaff; desarrolloId: number; figuras: string[] }) {
  return (
    <>
      {lote ? <input type="hidden" name="id" value={lote.id} /> : <input type="hidden" name="desarrolloId" value={desarrolloId} />}
      <Campo etiqueta="Coto" htmlFor="coto">
        <Entrada id="coto" name="coto" maxLength={30} defaultValue={lote?.coto ?? ''} />
      </Campo>
      <Campo etiqueta="Manzana" htmlFor="manzana">
        <Entrada id="manzana" name="manzana" required maxLength={30} defaultValue={lote?.manzana} />
      </Campo>
      <Campo etiqueta="Número de lote" htmlFor="numero">
        <Entrada id="numero" name="numero" required maxLength={30} defaultValue={lote?.numero} />
      </Campo>
      <Campo etiqueta="Clave" htmlFor="clave" ayuda="Vacía = coto-manzana-lote.">
        <Entrada id="clave" name="clave" maxLength={60} defaultValue={lote?.clave ?? ''} />
      </Campo>
      <Campo etiqueta="Tipo" htmlFor="tipo">
        <Entrada id="tipo" name="tipo" required maxLength={60} defaultValue={lote?.tipo ?? 'Habitacional'} />
      </Campo>
      <Campo etiqueta="Superficie (m²)" htmlFor="superficie">
        <Entrada id="superficie" name="superficie" required inputMode="decimal" defaultValue={lote?.superficieM2} />
      </Campo>
      <Campo etiqueta="Precio por m² (pesos)" htmlFor="precioM2" ayuda="El precio total se calcula: superficie × precio por m².">
        <Entrada id="precioM2" name="precioM2" required inputMode="decimal" defaultValue={lote ? centavosAPesos(lote.precioM2Centavos) : ''} />
      </Campo>
      <Campo etiqueta="Propietario" htmlFor="propietario" ayuda="Dato interno: nunca se publica.">
        <Entrada id="propietario" name="propietario" maxLength={120} defaultValue={lote?.propietario ?? ''} />
      </Campo>
      <Campo etiqueta="Figura del mapa" htmlFor="mapaPathId">
        <Seleccion id="mapaPathId" name="mapaPathId" defaultValue={lote?.mapaPathId ?? ''}>
          <option value="">Sin ligar</option>
          {figuras.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </Seleccion>
      </Campo>
      {lote && (lote.estado === 'disponible' || lote.estado === 'no_disponible') ? (
        <Campo etiqueta="Disponibilidad" htmlFor="disponibilidad">
          <Seleccion id="disponibilidad" name="disponibilidad" defaultValue={lote.estado}>
            <option value="disponible">Disponible</option>
            <option value="no_disponible">No disponible</option>
          </Seleccion>
        </Campo>
      ) : null}
      <fieldset className="col-span-full grid gap-3 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">Linderos</legend>
        {PUNTOS.map(([punto, etiqueta]) => (
          <div key={punto} className="grid grid-cols-[6rem_1fr] gap-2">
            <Entrada name={`lindero_${punto}_metros`} aria-label={`${etiqueta}: metros`} placeholder={`${etiqueta} (m)`} maxLength={20} defaultValue={lote?.linderos?.[punto]?.metros ?? ''} />
            <Entrada name={`lindero_${punto}_colinda`} aria-label={`${etiqueta}: colinda con`} placeholder="Colinda con…" maxLength={160} defaultValue={lote?.linderos?.[punto]?.colinda ?? ''} />
          </div>
        ))}
      </fieldset>
      <div className="col-span-full">
        <Campo etiqueta="Comentarios internos" htmlFor="comentariosInternos" ayuda="Solo los ve el personal.">
          <AreaTexto id="comentariosInternos" name="comentariosInternos" maxLength={2000} defaultValue={lote?.comentariosInternos ?? ''} />
        </Campo>
      </div>
    </>
  )
}
