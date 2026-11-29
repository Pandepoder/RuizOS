'use client'
import { repartir } from '@ruiz/dominio'
import type { DesarrolloPublico, LotePublico } from '@ruiz/operaciones'
import { BarraProgreso, IconoCalculadora, IconoFlecha, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { useState } from 'react'

function formatoMxn(centavos: number): string {
  return (centavos / 100).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
}

const PORCENTAJES_ENGANCHE = [10, 15, 20, 30] as const
const PLAZOS_MESES = [12, 24, 36, 48, 60, 72] as const
const TASAS_ANUALES = [0, 6, 9, 12] as const

interface FilaAmortizacion {
  mes: number
  cuotaCentavos: number
  interesCentavos: number
  capitalCentavos: number
  saldoCentavos: number
}

function calcularProyeccion(capitalCentavos: number, meses: number, tasaAnualPct: number): {
  mensualidadCentavos: number
  totalInteresCentavos: number
  totalPagosCentavos: number
  filas: FilaAmortizacion[]
} {
  if (capitalCentavos <= 0 || meses <= 0) {
    return { mensualidadCentavos: 0, totalInteresCentavos: 0, totalPagosCentavos: 0, filas: [] }
  }
  if (tasaAnualPct <= 0) {
    const cuotas = repartir(capitalCentavos, meses)
    let saldo = capitalCentavos
    const filas: FilaAmortizacion[] = cuotas.map((cap, i) => {
      saldo = Math.max(0, saldo - cap)
      return { mes: i + 1, cuotaCentavos: cap, interesCentavos: 0, capitalCentavos: cap, saldoCentavos: saldo }
    })
    return { mensualidadCentavos: cuotas[0] ?? 0, totalInteresCentavos: 0, totalPagosCentavos: capitalCentavos, filas }
  }

  const r = tasaAnualPct / 100 / 12
  const factor = Math.pow(1 + r, meses)
  const cuotaExacta = (capitalCentavos * (r * factor)) / (factor - 1)
  const cuotaCentavos = Math.round(cuotaExacta)

  let saldo = capitalCentavos
  let totalInteres = 0
  let totalPagado = 0
  const filas: FilaAmortizacion[] = []

  for (let m = 1; m <= meses; m++) {
    const interes = Math.round(saldo * r)
    const capital = m === meses ? saldo : Math.max(0, cuotaCentavos - interes)
    const pagoReal = capital + interes
    saldo = Math.max(0, saldo - capital)
    totalInteres += interes
    totalPagado += pagoReal
    filas.push({ mes: m, cuotaCentavos: pagoReal, interesCentavos: interes, capitalCentavos: capital, saldoCentavos: saldo })
  }

  return {
    mensualidadCentavos: cuotaCentavos,
    totalInteresCentavos: totalInteres,
    totalPagosCentavos: totalPagado,
    filas,
  }
}

/**
 * Calculadora interactiva de apartado, enganche, plazos e intereses anuales.
 * Opera tanto en portada (entre múltiples desarrollos) como en la ficha de desarrollo por lote.
 */
export function SimuladorFinanciamiento({
  desarrollos,
  lotesDisponibles,
  montoApartadoCentavos,
  desarrolloIdActual,
  desarrolloNombreActual,
  simuladorConfig,
}: {
  desarrollos?: DesarrolloPublico[]
  lotesDisponibles?: LotePublico[]
  montoApartadoCentavos?: number
  desarrolloIdActual?: number
  desarrolloNombreActual?: string
  simuladorConfig?: DesarrolloPublico['simuladorConfig']
}) {
  const tieneCatalogo = (desarrollos?.length ?? 0) > 0
  const lotesOrdenados = [...(lotesDisponibles ?? [])].sort((a, b) => a.precioCentavos - b.precioCentavos)

  const [desarrolloSelId, setDesarrolloSelId] = useState<number>(desarrolloIdActual ?? desarrollos?.[0]?.id ?? 0)
  const desarrolloActivo = desarrollos?.find((d) => d.id === desarrolloSelId) ?? desarrollos?.[0]
  const simActivo = simuladorConfig ?? desarrolloActivo?.simuladorConfig ?? null

  const porcentajesEnganche = simActivo
    ? [...new Set([simActivo.engancheMinimoPct, simActivo.engancheDefaultPct, ...PORCENTAJES_ENGANCHE.filter((p) => p >= simActivo.engancheMinimoPct)])]
        .sort((a, b) => a - b)
        .slice(0, 4)
    : [...PORCENTAJES_ENGANCHE]
  const plazosDisponibles = simActivo && simActivo.plazosMeses.length > 0 ? simActivo.plazosMeses : [...PLAZOS_MESES]

  const [loteSelId, setLoteSelId] = useState<number>(lotesOrdenados[0]?.id ?? 0)
  const [precioPersonalPesos, setPrecioPersonalPesos] = useState<number>(
    desarrolloActivo?.precioDesdeCentavos ? Math.round(desarrolloActivo.precioDesdeCentavos / 100) : 350000,
  )
  const [incluirApartadoEnEnganche, setIncluirApartadoEnEnganche] = useState(true)
  const [pctEnganche, setPctEnganche] = useState<number>(simActivo?.engancheDefaultPct ?? 15)
  const [plazoMeses, setPlazoMeses] = useState<number>(simActivo?.plazoDefaultMeses ?? 36)
  const [tasaAnual, setTasaAnual] = useState<number>(0)

  const seleccionarDesarrollo = (nuevoId: number) => {
    setDesarrolloSelId(nuevoId)
    const encontrado = desarrollos?.find((d) => d.id === nuevoId)
    if (encontrado?.precioDesdeCentavos) {
      setPrecioPersonalPesos(Math.round(encontrado.precioDesdeCentavos / 100))
    }
    if (encontrado?.simuladorConfig) {
      setPctEnganche(encontrado.simuladorConfig.engancheDefaultPct)
      setPlazoMeses(encontrado.simuladorConfig.plazoDefaultMeses)
    }
  }

  const loteActivo = lotesOrdenados.find((l) => l.id === loteSelId) ?? lotesOrdenados[0]
  const precioCentavos = loteActivo ? loteActivo.precioCentavos : Math.max(50000, Math.round(precioPersonalPesos)) * 100
  const apartadoCentavos = montoApartadoCentavos ?? desarrolloActivo?.montoApartadoCentavos ?? 200000

  if (!tieneCatalogo && lotesOrdenados.length === 0) return null

  const engancheDeseado = Math.round((precioCentavos * pctEnganche) / 100)
  const engancheTotal = Math.min(precioCentavos, Math.max(apartadoCentavos, engancheDeseado))
  const apartadoAplicado = incluirApartadoEnEnganche ? Math.min(apartadoCentavos, engancheTotal) : 0
  const complementoEnganche = Math.max(0, engancheTotal - apartadoAplicado)
  const capitalFinanciar = Math.max(0, precioCentavos - engancheTotal)

  const { mensualidadCentavos, totalInteresCentavos, totalPagosCentavos, filas } = calcularProyeccion(
    capitalFinanciar,
    plazoMeses,
    tasaAnual,
  )

  const desembolsoTotalEstimado = engancheTotal + totalPagosCentavos
  const pctInicial = precioCentavos > 0 ? (engancheTotal * 100) / precioCentavos : 0

  return (
    <Tarjeta className="grid gap-0 overflow-hidden rounded-none border-borde bg-superficie p-0">
      <div className="border-b border-oscuro-suave bg-oscuro px-5 py-4 text-sobre-marca sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-none border border-sobre-marca/25 bg-oscuro-suave text-acento">
              <IconoCalculadora className="size-5" />
            </span>
            <div>
              <p className="text-xs font-bold tracking-wider text-acento uppercase">Calculadora financiera e intereses</p>
              <h2 className="mt-0.5 text-lg font-bold text-sobre-marca sm:text-xl">Simula tu apartado, enganche, plazos e interés</h2>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-none border border-sobre-marca/25 bg-oscuro-suave px-3 py-1 text-xs font-medium text-sobre-marca">
            <span className={`size-2 rounded-full ${tasaAnual === 0 ? 'bg-lote-disponible' : 'bg-lujo'}`} aria-hidden="true" />
            <span>{tasaAnual === 0 ? 'Plan directo 0% interés' : `Simulación al ${tasaAnual}% anual`}</span>
          </span>
        </div>
      </div>

      <div className="grid gap-5 p-5 sm:p-6">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {tieneCatalogo && desarrollos ? (
          <div className="grid gap-1.5">
            <label htmlFor="sim_desarrollo" className="text-xs font-medium text-tenue uppercase">
              Desarrollo
            </label>
            <select
              id="sim_desarrollo"
              value={desarrolloActivo?.id ?? 0}
              onChange={(e) => seleccionarDesarrollo(Number(e.target.value))}
              className="h-10 rounded-control border border-borde bg-superficie px-3 text-sm font-medium text-texto focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
            >
              {desarrollos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre} (aparta {formatoMxn(d.montoApartadoCentavos)})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {lotesOrdenados.length > 0 && loteActivo ? (
          <div className="grid gap-1.5">
            <label htmlFor="sim_lote" className="text-xs font-medium text-tenue uppercase">
              Lote disponible
            </label>
            <select
              id="sim_lote"
              value={loteActivo.id}
              onChange={(e) => setLoteSelId(Number(e.target.value))}
              className="h-10 rounded-control border border-borde bg-superficie px-3 text-sm font-medium text-texto focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
            >
              {lotesOrdenados.map((l) => (
                <option key={l.id} value={l.id}>
                  Lote {l.clave} · {l.superficieM2} m² · {formatoMxn(l.precioCentavos)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="grid gap-1.5">
            <label htmlFor="sim_precio" className="text-xs font-medium text-tenue uppercase">
              Valor estimado del lote (MXN)
            </label>
            <input
              id="sim_precio"
              type="number"
              min={80000}
              max={10000000}
              step={10000}
              value={precioPersonalPesos}
              onChange={(e) => setPrecioPersonalPesos(Math.max(50000, Number(e.target.value) || 0))}
              className="cifra h-10 rounded-control border border-borde bg-superficie px-3 text-sm font-semibold text-texto focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
            />
          </div>
        )}

        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-tenue uppercase">Enganche inicial</span>
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Porcentaje de enganche">
            {porcentajesEnganche.map((pct) => (
              <button
                key={pct}
                type="button"
                aria-pressed={pctEnganche === pct}
                onClick={() => setPctEnganche(pct)}
                className={`boton-animado cifra h-10 cursor-pointer rounded-none border text-xs font-semibold ${
                  pctEnganche === pct
                    ? 'border-marca bg-marca text-sobre-marca shadow-xs'
                    : 'border-borde bg-superficie text-texto hover:border-texto'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-tenue uppercase">Plazo en meses</span>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6" role="group" aria-label="Plazo en meses">
            {plazosDisponibles.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={plazoMeses === m}
                onClick={() => setPlazoMeses(m)}
                className={`boton-animado cifra h-10 cursor-pointer rounded-none border text-xs font-semibold ${
                  plazoMeses === m
                    ? 'border-marca bg-marca text-sobre-marca shadow-xs'
                    : 'border-borde bg-superficie text-texto hover:border-texto'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-1.5 md:col-span-2 lg:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-tenue uppercase">Escenario de tasa de interés anual</span>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tenue">
              <input
                type="checkbox"
                checked={incluirApartadoEnEnganche}
                onChange={(e) => setIncluirApartadoEnEnganche(e.target.checked)}
                className="size-4 accent-marca"
              />
              <span>Acreditar apartado al enganche</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Escenario de tasa de interés anual">
            {TASAS_ANUALES.map((tasa) => (
              <button
                key={tasa}
                type="button"
                aria-pressed={tasaAnual === tasa}
                onClick={() => setTasaAnual(tasa)}
                className={`boton-animado cifra h-9 cursor-pointer rounded-none border px-4 text-xs font-semibold ${
                  tasaAnual === tasa
                    ? 'border-marca bg-marca text-sobre-marca shadow-xs'
                    : 'border-borde bg-superficie text-texto hover:border-texto'
                }`}
              >
                {tasa === 0 ? '0% (Sin interés)' : `${tasa}% anual`}
              </button>
            ))}
            <div className="flex items-center gap-1.5 rounded-none border border-borde bg-superficie px-3 py-1">
              <label htmlFor="sim_tasa_custom" className="text-xs text-tenue">
                Otra (%):
              </label>
              <input
                id="sim_tasa_custom"
                type="number"
                min={0}
                max={36}
                step={0.5}
                value={tasaAnual}
                onChange={(e) => setTasaAnual(Math.max(0, Math.min(36, Number(e.target.value) || 0)))}
                className="cifra w-14 bg-transparent text-xs font-semibold text-texto focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
              />
            </div>
          </div>
        </div>
      </div>

      <BarraProgreso
        porcentaje={pctInicial}
        etiqueta="Proporción inicial cubierta (apartado + enganche)"
        detalle={`${Math.round(pctInicial)}% de enganche · ${(100 - Math.round(pctInicial))}% financiado`}
      />

      <dl className="grid gap-3 rounded-control border border-borde bg-superficie p-4 sm:grid-cols-3 lg:grid-cols-6">
        <div>
          <dt className="text-xs text-tenue">Precio estimado</dt>
          <dd className="cifra mt-0.5 text-sm font-semibold">{formatoMxn(precioCentavos)}</dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Apartado</dt>
          <dd className="cifra mt-0.5 text-sm font-semibold">{formatoMxn(apartadoCentavos)}</dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Complemento enganche</dt>
          <dd className="cifra mt-0.5 text-sm font-semibold">{formatoMxn(complementoEnganche)}</dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Saldo a financiar</dt>
          <dd className="cifra mt-0.5 text-sm font-semibold">{formatoMxn(capitalFinanciar)}</dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Intereses estimados</dt>
          <dd className={`cifra mt-0.5 text-sm font-semibold ${totalInteresCentavos > 0 ? 'text-aviso' : 'text-exito'}`}>
            {formatoMxn(totalInteresCentavos)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Mensualidad ({plazoMeses} m)</dt>
          <dd className="cifra mt-0.5 text-base font-semibold text-marca-fuerte">{formatoMxn(mensualidadCentavos)}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-3">
        <p className="text-xs text-tenue">
          Total estimado con plazo e intereses: <strong className="cifra text-texto">{formatoMxn(desembolsoTotalEstimado)}</strong>.{' '}
          {simActivo?.nota ?? 'Cálculos informativos; los términos finales se fijan al formalizar.'}
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          {tieneCatalogo && desarrolloActivo ? (
            <Link
              href={`/desarrollos/${desarrolloActivo.id}`}
              className="btn-tya px-5 py-2.5 text-xs"
            >
              <span>Explorar plano de {desarrolloActivo.nombre}</span>
              <IconoFlecha className="size-3.5" />
            </Link>
          ) : null}
          <Link
            href={`/soporte?asunto=${encodeURIComponent(
              `Cotización ${desarrolloNombreActual ?? desarrolloActivo?.nombre ?? 'de desarrollo'}${loteActivo ? ` · Lote ${loteActivo.clave}` : ''} · ${plazoMeses} meses`,
            )}&plan=${encodeURIComponent(
              `Solicito cotización personalizada${desarrolloNombreActual || desarrolloActivo?.nombre ? ` en ${desarrolloNombreActual ?? desarrolloActivo?.nombre}` : ''}:\n• Valor estimado: ${formatoMxn(precioCentavos)}\n• Enganche (${pctEnganche}%): ${formatoMxn(engancheTotal)}\n• Plazo: ${plazoMeses} meses (tasa ${tasaAnual}% anual)\n• Mensualidad estimada: ${formatoMxn(mensualidadCentavos)}`,
            )}${loteActivo ? `&loteId=${loteActivo.id}` : ''}`}
            className="btn-tya-outline px-4 py-2 text-xs"
          >
            Solicitar esta cotización
          </Link>
        </div>
      </div>

      {filas.length > 0 ? (
        <details className="rounded-control border border-borde bg-superficie px-4 py-3 text-xs">
          <summary className="cursor-pointer font-semibold text-marca">
            Ver proyección de cuotas ({filas.length} mensualidades)
          </summary>
          <div className="mt-3 max-h-64 overflow-y-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Proyección de mensualidades estimadas</caption>
              <thead className="border-b border-borde text-[11px] text-tenue uppercase">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Mes</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Cuota</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Capital</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Interés</th>
                  <th scope="col" className="py-2 text-right font-medium">Saldo restante</th>
                </tr>
              </thead>
              <tbody>
                {filas.slice(0, 24).map((f) => (
                  <tr key={f.mes} className="border-b border-borde/60 last:border-0">
                    <td className="cifra py-1.5 pr-3 font-medium">#{f.mes}</td>
                    <td className="cifra py-1.5 pr-3 text-right font-semibold">{formatoMxn(f.cuotaCentavos)}</td>
                    <td className="cifra py-1.5 pr-3 text-right">{formatoMxn(f.capitalCentavos)}</td>
                    <td className="cifra py-1.5 pr-3 text-right text-tenue">{formatoMxn(f.interesCentavos)}</td>
                    <td className="cifra py-1.5 text-right">{formatoMxn(f.saldoCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filas.length > 24 ? (
              <p className="pt-2 text-center text-[11px] text-tenue">Mostrando los primeros 24 meses de {filas.length} totales.</p>
            ) : null}
          </div>
        </details>
      ) : null}
      </div>
    </Tarjeta>
  )
}
