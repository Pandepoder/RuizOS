import { puede } from '@ruiz/auth'
import { formatearMxn } from '@ruiz/dominio'
import { listarDesarrollos } from '@ruiz/operaciones'
import { EncabezadoSeccion, Insignia, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { crearDesarrolloAccion } from '@/acciones/catalogo'
import { CamposDesarrollo } from '@/componentes/campos-catalogo'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'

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
        subtitulo="Administración de fraccionamientos, reglas comerciales y planimetría SVG."
        acciones={
          puede(actor, 'importar_lotes') ? (
            <Link
              href="/lotes/importar"
              className="boton-animado rounded-none border border-acento/60 bg-oscuro-suave px-3.5 py-2 text-xs font-semibold tracking-wider text-acento uppercase hover:bg-acento hover:text-oscuro"
            >
              Carga masiva de lotes
            </Link>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Desarrollos registrados</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{desarrollos.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Lotes totales</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{totalLotes}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Lotes disponibles</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{totalDisponibles}</p>
        </Tarjeta>
      </div>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Clave</th>
              <th scope="col" className="px-4 py-3 font-medium">Nombre</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Lotes</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Disponibles</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Apartado</th>
            </tr>
          </thead>
          <tbody>
            {desarrollos.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-tenue">
                  Aún no hay desarrollos.
                </td>
              </tr>
            ) : null}
            {desarrollos.map((d) => (
              <tr key={d.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                <td className="px-4 py-3 font-mono">{d.clave}</td>
                <td className="px-4 py-3">
                  <Link href={`/desarrollos/${d.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                    {d.nombre}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <Insignia punto tono={d.estado === 'activo' ? 'exito' : 'neutro'}>{d.estado}</Insignia>
                </td>
                <td className="cifra px-4 py-3 text-right">{d.totalLotes}</td>
                <td className="cifra px-4 py-3 text-right">{d.lotesDisponibles}</td>
                <td className="cifra px-4 py-3 text-right">{formatearMxn(d.montoApartadoCentavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>

      {puede(actor, 'editar_desarrollos') ? (
        <Tarjeta>
          <h2 className="mb-4 font-semibold">Nuevo desarrollo</h2>
          <FormularioAccion accion={crearDesarrolloAccion} textoBoton="Crear desarrollo" className="grid gap-4 sm:grid-cols-3">
            <CamposDesarrollo />
          </FormularioAccion>
        </Tarjeta>
      ) : null}
    </div>
  )
}
