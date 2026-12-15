import { puede } from '@ruiz/auth'
import { listarCuentasBancarias, listarDesarrollos } from '@ruiz/operaciones'
import { BotonCopiar, Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import { notFound } from 'next/navigation'
import { crearCuentaBancariaAccion, editarCuentaBancariaAccion } from '@/acciones/pagos'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { GuiaRapidaPagina } from '@/componentes/guia-rapida-pagina'
import { contextoDe, requerirStaff } from '@/servidor/auth'

export default async function PaginaCuentasBancarias() {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'gestionar_cuentas_bancarias')) notFound()
  const ctx = await contextoDe(actor)

  const [cuentas, desarrollos] = await Promise.all([listarCuentasBancarias(ctx), listarDesarrollos(ctx)])
  const activas = cuentas.filter((c) => c.activa).length

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Tesorería receptora"
        titulo="Cuentas bancarias"
        subtitulo="Registra las cuentas donde recibes apartados y mensualidades. El sistema valida automáticamente que la CLABE tenga 18 dígitos."
      />

      <GuiaRapidaPagina guiaId="cobranza-caja" abiertaPorDefecto={cuentas.length === 0} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Cuentas registradas</p>
          <p className="cifra mt-1.5 text-2xl font-bold">{cuentas.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Cuentas activas</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-exito">{activas}</p>
        </Tarjeta>
      </div>

      <Tarjeta className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-borde text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Nombre</th>
              <th scope="col" className="px-4 py-3 font-medium">Banco</th>
              <th scope="col" className="px-4 py-3 font-medium">CLABE</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 font-medium">Edición</th>
            </tr>
          </thead>
          <tbody>
            {cuentas.map((cb) => (
              <tr key={cb.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                <td className="px-4 py-2 font-medium">{cb.nombre}</td>
                <td className="px-4 py-2">{cb.banco}</td>
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="cifra font-mono">{cb.clabe}</span>
                    <BotonCopiar texto={cb.clabe} etiqueta="Copiar" />
                  </div>
                </td>
                <td className="px-4 py-2">
                  <Insignia tono={cb.activa ? 'exito' : 'neutro'}>{cb.activa ? 'Activa' : 'Inactiva'}</Insignia>
                </td>
                <td className="px-4 py-2">
                  <details>
                    <summary className="cursor-pointer text-xs text-marca">Editar</summary>
                    <FormularioAccion accion={editarCuentaBancariaAccion} textoBoton="Guardar" className="mt-2 grid gap-2">
                      <input type="hidden" name="id" value={cb.id} />
                      <Entrada name="nombre" aria-label="Nombre de cuenta" defaultValue={cb.nombre} required maxLength={120} />
                      <Entrada name="banco" aria-label="Banco" defaultValue={cb.banco} required maxLength={80} />
                      <Entrada name="clabe" aria-label="CLABE" defaultValue={cb.clabe} required pattern="\d{18}" maxLength={18} />
                      <Entrada
                        name="numeroCuenta"
                        aria-label="Número de cuenta"
                        defaultValue={cb.numeroCuenta ?? ''}
                        maxLength={40}
                        placeholder="Número de cuenta (opcional)"
                      />
                      <Seleccion name="desarrolloId" aria-label="Desarrollo" defaultValue={cb.desarrolloId ? String(cb.desarrolloId) : ''}>
                        <option value="">General (todos)</option>
                        {desarrollos.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.nombre}
                          </option>
                        ))}
                      </Seleccion>
                      <Seleccion name="activa" aria-label="Estado" defaultValue={cb.activa ? 'si' : 'no'}>
                        <option value="si">Activa</option>
                        <option value="no">Inactiva</option>
                      </Seleccion>
                    </FormularioAccion>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Tarjeta>

      <Tarjeta>
        <h2 className="mb-4 font-semibold">Nueva cuenta bancaria</h2>
        <FormularioAccion accion={crearCuentaBancariaAccion} textoBoton="Registrar cuenta" limpiarAlTerminar className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="activa" value="si" />
          <Campo etiqueta="Nombre identificador" htmlFor="cb_nombre">
            <Entrada id="cb_nombre" name="nombre" required minLength={2} maxLength={120} />
          </Campo>
          <Campo etiqueta="Banco" htmlFor="cb_banco">
            <Entrada id="cb_banco" name="banco" list="bancos-mx-sugeridos" required minLength={2} maxLength={80} placeholder="Ej. BBVA, Santander, Banorte…" />
            <datalist id="bancos-mx-sugeridos">
              <option value="BBVA" />
              <option value="Santander" />
              <option value="Banorte" />
              <option value="Citibanamex" />
              <option value="HSBC" />
              <option value="Scotiabank" />
              <option value="Banregio" />
              <option value="Inbursa" />
            </datalist>
          </Campo>
          <Campo etiqueta="CLABE interbancaria (18 dígitos)" htmlFor="cb_clabe">
            <Entrada id="cb_clabe" name="clabe" required pattern="\d{18}" maxLength={18} />
          </Campo>
          <Campo etiqueta="Número de cuenta (opcional)" htmlFor="cb_num">
            <Entrada id="cb_num" name="numeroCuenta" maxLength={40} />
          </Campo>
          <Campo etiqueta="Desarrollo específico (opcional)" htmlFor="cb_des">
            <Seleccion id="cb_des" name="desarrolloId" defaultValue="">
              <option value="">General (todos)</option>
              {desarrollos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nombre}
                </option>
              ))}
            </Seleccion>
          </Campo>
        </FormularioAccion>
      </Tarjeta>
    </div>
  )
}
