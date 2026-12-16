import { puede } from '@ruiz/auth'
import { formatearMxn } from '@ruiz/dominio'
import { listarDesarrollos } from '@ruiz/operaciones'
import {
  Campo,
  EncabezadoSeccion,
  Entrada,
  Insignia,
  InsigniaLogoDesarrollo,
  Seleccion,
  Tarjeta,
  logoDeDesarrollo,
} from '@ruiz/ui'
import Link from 'next/link'
import { clonarDesarrolloAccion, crearDesarrolloAccion } from '@/acciones/catalogo'
import { CamposNuevoDesarrollo } from '@/componentes/campos-nuevo-desarrollo'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { GuiaRapidaPagina } from '@/componentes/guia-rapida-pagina'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'

const TONO_ESTADO = {
  activo: 'exito',
  borrador: 'aviso',
  vendido: 'neutro',
  inactivo: 'neutro',
} as const

export default async function PaginaDesarrollos() {
  const { actor } = await requerirStaff()
  const desarrollos = await oNoEncontrado(async () => listarDesarrollos(await contextoDe(actor)))
  const totalLotes = desarrollos.reduce((s, d) => s + d.totalLotes, 0)
  const totalDisponibles = desarrollos.reduce((s, d) => s + d.lotesDisponibles, 0)

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Catálogo maestro"
        titulo="Desarrollos"
        subtitulo="Crea tus fraccionamientos en 3 pasos: datos básicos, plano interactivo editable (imagen, PDF o SVG) y fotos del portal."
        acciones={
          puede(actor, 'importar_lotes') ? (
            <Link
              href="/lotes/importar"
              className="boton-animado rounded-xl border border-acento/60 bg-oscuro-suave px-3.5 py-2 text-xs font-semibold tracking-wider text-acento uppercase hover:bg-acento hover:text-oscuro"
            >
              Carga y actualización masiva CSV
            </Link>
          ) : null
        }
      />

      <GuiaRapidaPagina guiaId="desarrollos" abiertaPorDefecto={desarrollos.length === 0} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1">
          <p className="text-xs font-medium text-tenue uppercase">Desarrollos registrados</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{desarrollos.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2">
          <p className="text-xs font-medium text-tenue uppercase">Lotes totales</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{totalLotes}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3">
          <p className="text-xs font-medium text-tenue uppercase">Lotes disponibles</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{totalDisponibles}</p>
        </Tarjeta>
      </div>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Orden</th>
              <th scope="col" className="px-4 py-3 font-medium">Clave</th>
              <th scope="col" className="px-4 py-3 font-medium">Nombre</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Lotes</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Disponibles</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Apartado</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Plano</th>
            </tr>
          </thead>
          <tbody>
            {desarrollos.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-tenue">
                  Aún no hay desarrollos. Crea el primero en el formulario de abajo y luego sube su plano en imagen o PDF.
                </td>
              </tr>
            ) : null}
            {desarrollos.map((d) => {
              const logoDesarrollo = logoDeDesarrollo(d)
              return (
              <tr key={d.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                <td className="cifra px-4 py-3 text-xs text-tenue">#{d.ordenCatalogo}</td>
                <td className="px-4 py-3 font-mono">{d.clave}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {logoDesarrollo ? <InsigniaLogoDesarrollo logo={logoDesarrollo} tamano="xs" /> : null}
                    <Link href={`/desarrollos/${d.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                      {d.nombre}
                    </Link>
                    {d.destacado ? <Insignia tono="marca">Destacado</Insignia> : null}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Insignia punto tono={TONO_ESTADO[d.estado]}>
                    {d.estado}
                  </Insignia>
                </td>
                <td className="cifra px-4 py-3 text-right">{d.totalLotes}</td>
                <td className="cifra px-4 py-3 text-right">{d.lotesDisponibles}</td>
                <td className="cifra px-4 py-3 text-right">{formatearMxn(d.montoApartadoCentavos)}</td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/desarrollos/${d.id}?tab=mapa`}
                    className="inline-flex items-center rounded-control border border-borde bg-fondo px-2.5 py-1 text-xs font-semibold text-texto transition-colors hover:border-marca hover:text-marca"
                  >
                    {d.tieneMapa ? 'Editar plano' : 'Subir plano'}
                  </Link>
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
      </Tarjeta>

      {puede(actor, 'editar_desarrollos') ? (
        <div className="grid gap-6">
          <Tarjeta className="grid gap-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-borde pb-4">
              <div>
                <h2 className="text-lg font-semibold">Nuevo desarrollo desde cero</h2>
                <p className="mt-1 text-xs text-tenue">
                  Solo llena lo básico. Al guardar pasarás directo a su ficha para subir el plano (imagen JPG/PNG/WebP, PDF o SVG) y trazar los lotes visualmente.
                </p>
              </div>
              <ol className="flex flex-wrap items-center gap-2 text-xs font-medium text-tenue">
                <li className="rounded-control border border-marca/40 bg-marca/10 px-2.5 py-1 text-marca">1. Datos básicos</li>
                <li className="rounded-control border border-borde bg-fondo px-2.5 py-1">2. Subir plano y trazar lotes</li>
                <li className="rounded-control border border-borde bg-fondo px-2.5 py-1">3. Fotos y publicación</li>
              </ol>
            </div>
            <FormularioAccion accion={crearDesarrolloAccion} textoBoton="Crear desarrollo" className="grid gap-4 sm:grid-cols-3">
              <CamposNuevoDesarrollo />
            </FormularioAccion>
          </Tarjeta>

          {desarrollos.length > 0 ? (
            <Tarjeta>
              <details>
                <summary className="cursor-pointer font-semibold">Clonar desarrollo existente (nueva etapa en borrador)</summary>
                <p className="mt-2 mb-4 text-xs text-tenue">
                  Copia reglas de apartado/enganche, recargos, contenido editorial, simulador y plantillas de contrato activas en un nuevo desarrollo en estado <strong>borrador</strong> (oculto del portal hasta que lo actives).
                </p>
                <FormularioAccion accion={clonarDesarrolloAccion} textoBoton="Clonar en borrador" className="grid gap-4 sm:grid-cols-3">
                  <Campo etiqueta="Desarrollo origen" htmlFor="clon_origen">
                    <Seleccion id="clon_origen" name="desarrolloOrigenId" defaultValue={String(desarrollos[0]!.id)}>
                      {desarrollos.map((d) => (
                        <option key={d.id} value={String(d.id)}>
                          {d.nombre} ({d.clave})
                        </option>
                      ))}
                    </Seleccion>
                  </Campo>
                  <Campo etiqueta="Código del clon" htmlFor="clon_clave">
                    <Entrada id="clon_clave" name="clave" required maxLength={20} placeholder="Ej. PBAR2" />
                  </Campo>
                  <Campo etiqueta="Título del clon" htmlFor="clon_nombre">
                    <Entrada id="clon_nombre" name="nombre" required minLength={2} maxLength={120} placeholder="Ej. Pueblos de la Barranca Etapa II" />
                  </Campo>
                </FormularioAccion>
              </details>
            </Tarjeta>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
