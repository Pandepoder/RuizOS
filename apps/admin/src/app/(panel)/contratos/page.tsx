import { puede } from '@ruiz/auth'
import { listarDesarrollos, listarPlantillasContrato, obtenerConfiguracionPublica } from '@ruiz/operaciones'
import { Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import { notFound } from 'next/navigation'
import { alternarPlantillaContratoAccion, clonarPlantillaContratoAccion, crearPlantillaContratoAccion } from '@/acciones/contratos'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { GuiaRapidaPagina } from '@/componentes/guia-rapida-pagina'
import { contextoDe, requerirStaff } from '@/servidor/auth'

export default async function PaginaContratos() {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'generar_contrato')) notFound()
  const ctx = await contextoDe(actor)

  const [plantillas, desarrollos, cfg] = await Promise.all([
    listarPlantillasContrato(ctx),
    listarDesarrollos(ctx),
    obtenerConfiguracionPublica(ctx.db),
  ])
  const nombreDesarrollo = new Map(desarrollos.map((d) => [d.id, d.nombre]))
  const plantillasActivas = plantillas.filter((p) => p.activa).length

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Documentación jurídica"
        titulo="Plantillas y contratos"
        subtitulo="Administra versiones de contratos por desarrollo, previsualiza el PDF resultante y controla qué plantilla se usa al emitir."
      />

      <GuiaRapidaPagina guiaId="ventas-apartados" />

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Plantillas registradas</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{plantillas.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Plantillas activas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{plantillasActivas}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Desarrollos en catálogo</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{desarrollos.length}</p>
        </Tarjeta>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {plantillas.length === 0 ? (
          <Tarjeta className="lg:col-span-2">
            <p className="text-sm text-tenue">Aún no hay plantillas registradas. Crea la primera debajo.</p>
          </Tarjeta>
        ) : null}
        {plantillas.map((p) => (
          <Tarjeta key={p.id} className="grid gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-texto">{p.nombre}</h2>
                  <Insignia tono={p.activa ? 'exito' : 'neutro'} punto>
                    {p.activa ? 'Activa' : 'Inactiva'}
                  </Insignia>
                </div>
                <p className="mt-0.5 text-xs text-tenue">
                  Versión {p.version} · Tipo {p.tipo} · {p.desarrolloId ? nombreDesarrollo.get(p.desarrolloId) ?? `Desarrollo #${p.desarrolloId}` : 'General (todos)'}
                </p>
              </div>
              <a
                href={`/api/contratos/plantillas/${p.id}/pdf`}
                className="boton-animado rounded-control border border-borde bg-superficie px-3 py-1.5 text-xs font-medium text-marca hover:border-marca"
              >
                Vista previa PDF
              </a>
            </div>

            <div className="rounded-control border border-borde bg-superficie-tenue/60 p-3 text-xs text-tenue">
              <p className="font-medium text-texto">{p.textos.titulo}</p>
              <p className="mt-0.5">{p.textos.vendedorRepresentante}</p>
              <p className="mt-1">
                {p.textos.antecedentesPropiedad.length} antecedentes · {p.textos.clausulasAdicionales.length} cláusulas adicionales
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <FormularioAccion accion={clonarPlantillaContratoAccion} textoBoton={`Clonar v${p.version + 1}`} variante="secundario">
                <input type="hidden" name="plantillaOrigenId" value={p.id} />
                <input type="hidden" name="desarrolloId" value="__mantener__" />
              </FormularioAccion>
              <FormularioAccion accion={alternarPlantillaContratoAccion} textoBoton={p.activa ? 'Desactivar' : 'Activar plantilla'} variante="secundario">
                <input type="hidden" name="plantillaId" value={p.id} />
                <input type="hidden" name="activa" value={p.activa ? 'no' : 'si'} />
              </FormularioAccion>
            </div>
          </Tarjeta>
        ))}
      </div>

      <Tarjeta>
        <h2 className="mb-1 text-lg font-semibold">Nueva plantilla o versión de contrato</h2>
        <p className="mb-4 text-xs text-tenue">
          Los datos del cliente, lote y precio se rellenan solos al generar el PDF. Cambiar esta plantilla nunca altera contratos ya emitidos.
        </p>
        <FormularioAccion accion={crearPlantillaContratoAccion} textoBoton="Crear plantilla de contrato" className="grid gap-4 sm:grid-cols-2" limpiarAlTerminar>
          <Campo etiqueta="Nombre interno" htmlFor="p-nombre">
            <Entrada id="p-nombre" name="nombre" required placeholder="Ej. Promesa Pueblos de la Barranca v2" />
          </Campo>
          <Campo etiqueta="Desarrollo (opcional)" htmlFor="p-desarrollo">
            <Seleccion id="p-desarrollo" name="desarrolloId" defaultValue="">
              <option value="">General (aplica a todos)</option>
              {desarrollos.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.nombre} ({d.clave})
                </option>
              ))}
            </Seleccion>
          </Campo>
          <Campo etiqueta="Tipo" htmlFor="p-tipo">
            <Seleccion id="p-tipo" name="tipo" defaultValue="venta">
              <option value="venta">Promesa / Compraventa</option>
              <option value="convenio">Convenio de reestructura</option>
              <option value="traspaso">Cesión / Traspaso</option>
            </Seleccion>
          </Campo>
          <Campo etiqueta="Versión" htmlFor="p-version">
            <Entrada id="p-version" name="version" type="number" min="1" defaultValue="1" required />
          </Campo>
          <div className="sm:col-span-2">
            <Campo etiqueta="Título del documento" htmlFor="p-titulo">
              <Entrada id="p-titulo" name="titulo" required defaultValue="CONTRATO DE PROMESA DE COMPRAVENTA" />
            </Campo>
          </div>
          <Campo etiqueta="Razón social / representante vendedor" htmlFor="p-rep">
            <Entrada
              id="p-rep"
              name="vendedorRepresentante"
              required
              defaultValue={`${cfg.identidad.razonSocial} (${cfg.identidad.nombreComercial.toUpperCase()})`}
            />
          </Campo>
          <Campo etiqueta="Domicilio legal del vendedor" htmlFor="p-dom">
            <Entrada id="p-dom" name="vendedorDomicilio" required defaultValue={cfg.contacto.domicilio} />
          </Campo>
          <Campo etiqueta="Correo de contacto contractual" htmlFor="p-email">
            <Entrada id="p-email" name="vendedorEmail" type="email" required defaultValue={cfg.contacto.correoVentas} />
          </Campo>
          <Campo etiqueta="Teléfono de contacto" htmlFor="p-tel">
            <Entrada id="p-tel" name="vendedorTelefono" required defaultValue={cfg.contacto.telefonoPrincipal} />
          </Campo>
          <div className="sm:col-span-2">
            <Campo etiqueta="Antecedentes (uno por línea)" htmlFor="p-ant">
              <textarea
                id="p-ant"
                name="antecedentesPropiedad"
                rows={3}
                className="w-full rounded-control border border-borde bg-superficie px-3 py-2 text-sm text-texto focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
                defaultValue="EL PROMITENTE VENDEDOR manifiesta contar con las facultades legales y documentales para prometer en venta el lote objeto del presente instrumento, libre de todo gravamen."
              />
            </Campo>
          </div>
          <div className="sm:col-span-2">
            <Campo etiqueta="Cláusulas adicionales (una por línea)" htmlFor="p-claus">
              <textarea
                id="p-claus"
                name="clausulasAdicionales"
                rows={4}
                className="w-full rounded-control border border-borde bg-superficie px-3 py-2 text-sm text-texto focus:border-marca focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
                defaultValue={'CUARTA (CESIÓN). Toda cesión requiere autorización por escrito y cuenta al corriente.\nQUINTA (JURISDICCIÓN). Tribunales del Primer Partido Judicial del Estado de Jalisco.'}
              />
            </Campo>
          </div>
        </FormularioAccion>
      </Tarjeta>
    </div>
  )
}
