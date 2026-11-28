import { puede } from '@ruiz/auth'
import { COLUMNAS_IMPORTACION, MAX_FILAS_IMPORTACION } from '@ruiz/operaciones'
import { EncabezadoSeccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requerirStaff } from '@/servidor/auth'
import { FormularioImportacion } from './formulario'

export default async function PaginaImportar() {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'importar_lotes')) notFound()

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta={
          <Link href="/desarrollos" className="text-acento underline-offset-4 hover:underline">
            ← Desarrollos
          </Link>
        }
        titulo="Carga masiva de lotes"
        subtitulo={`Archivo CSV de hasta 1 MB y ${MAX_FILAS_IMPORTACION.toLocaleString('es-MX')} filas. En Excel: Archivo → Guardar como → «CSV UTF-8 (delimitado por comas)». Solo crea lotes nuevos; si una sola fila tiene un error, no se importa ninguna.`}
      />

      <Tarjeta>
        <FormularioImportacion />
      </Tarjeta>

      <Tarjeta>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Columnas</h2>
          <a href="/lotes/importar/plantilla" className="text-sm text-marca underline-offset-4 hover:underline">
            Descargar plantilla
          </a>
        </div>
        <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {COLUMNAS_IMPORTACION.map((c) => (
            <li key={c.nombre}>
              <code className={c.requerida ? 'font-mono font-semibold text-marca' : 'font-mono'}>{c.nombre}</code>
              {c.requerida ? ' (obligatoria)' : ''}: <span className="text-tenue">{c.descripcion}</span>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  )
}
