import { CAPACIDADES, type Capacidad, alcanceDe } from '@ruiz/auth'
import { Alerta, Insignia, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import { requerirStaff } from '@/servidor/auth'
import { ETIQUETA_ROL } from '../layout'
import { SeguridadStaff } from './seguridad-staff'

const ETIQUETAS_CAPACIDAD: Record<Capacidad, string> = {
  ver_desarrollos: 'Ver desarrollos',
  editar_desarrollos: 'Editar desarrollos y mapas',
  ver_lotes: 'Ver inventario de lotes',
  ver_datos_internos_lote: 'Ver datos internos de lotes',
  editar_lotes: 'Editar lotes',
  bloquear_lote: 'Bloquear lotes',
  desbloquear_lote: 'Desbloquear lotes (solo admin)',
  aprobar_extension_vigencia: 'Aprobar extensiones o vigencias (solo admin)',
  apartar_lote: 'Apartar lotes',
  cancelar_apartado: 'Cancelar apartados',
  ver_clientes: 'Ver expedientes de clientes',
  editar_clientes: 'Crear y editar clientes',
  ver_datos_sensibles: 'Ver CURP, RFC e INE',
  ver_ventas: 'Ver ventas',
  crear_venta: 'Crear ventas',
  formalizar_venta: 'Formalizar planes de venta',
  autorizar_descuento: 'Autorizar descuentos',
  cancelar_venta: 'Cancelar ventas',
  traspasar_venta: 'Traspasar ventas',
  ver_pagos: 'Ver pagos',
  ver_estado_cuenta: 'Ver estados de cuenta',
  registrar_pago: 'Registrar pagos en caja',
  cancelar_pago: 'Cancelar pagos',
  condonar_recargo: 'Condonar recargos',
  crear_convenio: 'Crear convenios de pago',
  gestionar_cargos_extra: 'Gestionar cargos extra',
  gestionar_cuentas_bancarias: 'Gestionar cuentas bancarias',
  generar_contrato: 'Generar contratos PDF',
  invitar_cliente_portal: 'Invitar clientes al portal',
  administrar_usuarios: 'Administrar personal de staff',
  ver_bitacora: 'Consultar bitácora de auditoría',
  gestionar_arco: 'Gestionar solicitudes ARCO',
  exportar_datos: 'Exportar reportes CSV',
  importar_lotes: 'Importar lotes por CSV',
  atender_soporte: 'Atender tickets y prospectos',
  gestionar_cotizaciones: 'Usar cotizador y cartera comercial',
  gestionar_configuracion_sistema: 'Configurar identidad, avisos, correos y políticas (solo admin)',
  gestionar_contenido_portal: 'Gestionar contenido editorial, noticias y medios del portal',
  ver_auditoria_catalogo: 'Consultar auditoría e historial de desarrollos y lotes',
}

export default async function PaginaMiCuentaStaff() {
  const { actor, nombre, email, requiereCambioPassword } = await requerirStaff({ permitirCambioPasswordPendiente: true })
  const permisos = CAPACIDADES.map((c) => ({ capacidad: c, alcance: alcanceDe(actor, c) })).filter((p) => p.alcance !== 'ninguno')

  return (
    <div className="grid gap-6">
      {requiereCambioPassword ? (
        <Alerta tono="error">
          <strong>Cambio obligatorio de contraseña inicial:</strong> Por seguridad, antes de acceder al resto del panel debes sustituir la contraseña temporal con la que se creó tu cuenta por una clave personal.
        </Alerta>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
        <div>
          <p className="text-xs font-bold tracking-widest text-acento uppercase">Cuenta de personal · {ETIQUETA_ROL[actor.rol]}</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-sobre-marca">{nombre}</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">
            Correo institucional: <strong className="font-medium text-sobre-marca">{email}</strong> · Segundo factor TOTP activo
          </p>
        </div>
        <SelloSeguridad texto="Doble factor verificado" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
      </div>

      <SeguridadStaff />

      <Tarjeta className="grid gap-3 rounded-none">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde pb-3">
          <div>
            <h2 className="font-semibold">Capacidades habilitadas para tu rol ({permisos.length})</h2>
            <p className="text-xs text-tenue">Matriz aplicada por el servidor en cada acción operativa y consulta.</p>
          </div>
          <Insignia tono="exito">{ETIQUETA_ROL[actor.rol]}</Insignia>
        </div>
        <div className="flex flex-wrap gap-2">
          {permisos.map((p) => (
            <span key={p.capacidad} className="inline-flex items-center gap-1.5 border border-borde bg-fondo px-2.5 py-1 text-xs">
              <span className="font-medium text-texto">{ETIQUETAS_CAPACIDAD[p.capacidad]}</span>
              <span className="text-tenue">({p.alcance === 'todos' ? 'Todos' : 'Propios'})</span>
            </span>
          ))}
        </div>
      </Tarjeta>
    </div>
  )
}
