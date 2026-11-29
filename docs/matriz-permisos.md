# Matriz de permisos

Fuente legible de `packages/auth/src/capacidades.ts`. La prueba `packages/auth/test/matriz.test.ts` lee **esta tabla** y falla si no coincide con el código: para cambiar un permiso se cambian los dos.

- **T** = todos los registros.
- **P** = propios (el vendedor externo: sus clientes, apartados y ventas).
- **—** = sin acceso.
- ⚠ = cambio respecto al sistema anterior que **negocio debe confirmar**. Mientras no se confirme, rige lo que dice la tabla.

| Capacidad | admin | finanzas | vendedor | vendedor_externo | contratos | cobranza_caja | desarrollo_ri |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `ver_desarrollos` | T | T | T ⚠ | T ⚠ | T ⚠ | T ⚠ | T |
| `editar_desarrollos` | T | — | — | — | — | — | T |
| `ver_lotes` | T | T | T | T | T | T | T |
| `ver_datos_internos_lote` | T | T | T | — | T | T | T |
| `editar_lotes` | T | — | — | — | — | — | T |
| `bloquear_lote` | T | T | T | — | T | — | T |
| `desbloquear_lote` | T | — | — | — | — | — | — |
| `aprobar_extension_vigencia` | T | — | — | — | — | — | — |
| `apartar_lote` | T | T | T | P | T | — | T |
| `cancelar_apartado` | T | T | — | — | — | — | T |
| `ver_clientes` | T | T | T | P | T | T | T ⚠ |
| `editar_clientes` | T | — | T | P | T | — | T ⚠ |
| `ver_datos_sensibles` | T | — ⚠ | — ⚠ | P | T | — | — |
| `ver_ventas` | T | T | T | P | T | T | — ⚠ |
| `crear_venta` | T | — ⚠ | T | — | T | — | — |
| `formalizar_venta` | T | — ⚠ | T | — | T | — | — |
| `autorizar_descuento` | T | — ⚠ | — | — | — | — | — |
| `cancelar_venta` | T | T ⚠ | — | — | — | — | — |
| `traspasar_venta` | T | — | — | — | — ⚠ | — | — |
| `ver_pagos` | T | T | — | — | T | T | — |
| `ver_estado_cuenta` | T | T | — | — | T | T | — |
| `registrar_pago` | T | T | — | — | — | T | — |
| `cancelar_pago` | T | T ⚠ | — | — | — | — | — |
| `condonar_recargo` | T | — ⚠ | — | — | — | — | — |
| `crear_convenio` | T | — ⚠ | — | — | — | — | — |
| `gestionar_cargos_extra` | T | — | — | — | — | — | — |
| `gestionar_cuentas_bancarias` | T | — | — | — | — | — | — |
| `generar_contrato` | T | — | — | — | T | — | — |
| `invitar_cliente_portal` | T | — | — ⚠ | — | T ⚠ | — | — |
| `administrar_usuarios` | T | — | — | — | — | — | — |
| `ver_bitacora` | T | — | — | — | — | — | — |
| `gestionar_arco` | T | — | — | — | — | — | — |
| `exportar_datos` | T | T ⚠ | — | — | — | — | — |
| `importar_lotes` | T | — | — | — | — | — | T ⚠ |
| `atender_soporte` | T | T | T | — | T | T | T |
| `gestionar_cotizaciones` | T | T | T | P | T | — | T |
| `gestionar_configuracion_sistema` | T | — | — | — | — | — | — |
| `gestionar_contenido_portal` | T | — | — | — | — | — | T |
| `ver_auditoria_catalogo` | T | T | — | — | — | — | T |

Notas:

- `gestionar_configuracion_sistema` permite modificar identidad institucional, contacto, avisos de privacidad versionados, plantillas de correo y políticas comerciales globales (solo `admin`, con motivo obligatorio y registro en bitácora).
- `gestionar_contenido_portal` permite gestionar noticias, banners, FAQs, etapas consolidadas, tipologías, contenido editorial y medios públicos de desarrollos sin acceder a configuración sensible ni datos de clientes (`admin` y `desarrollo_ri`).
- `ver_auditoria_catalogo` permite consultar el historial detallado (diffs antes/después) de cambios sobre desarrollos, mapas, medios públicos y lotes (`admin`, `finanzas` y `desarrollo_ri`).

- `crear_venta` es la venta directa del personal; `apartar_lote` es solo el apartado. Un apartado sin formalizar lo cancela quien tenga `cancelar_apartado`; una venta formalizada, quien tenga `cancelar_venta`.
- `autorizar_descuento`: quien formaliza una venta con descuento debe tenerla. Negocio aún no define si alguien además del admin puede autorizar.

- **Confirmado por negocio (12 nov 2026):** el vendedor interno hace todo el ciclo de venta (clientes, apartado, crear y formalizar); el vendedor externo solo ve y captura lo suyo, y la venta la formaliza personal interno.
- **Confirmado por usuario (26 nov 2026):** ningún terreno se libera automáticamente al vencer apartados, enganches ni bloqueos manuales; los lotes con pagos atrasados o plazos vencidos quedan marcados con **saldo pendiente**, solo personal autorizado cancela ventas y **únicamente `admin`** quita bloqueos (`desbloquear_lote`) o aprueba extensiones y vigencias (`aprobar_extension_vigencia`).
- Queda por confirmar si el vendedor interno puede **ver** CURP, RFC y clave de elector después de capturarlos (`ver_datos_sensibles`, hoy no).

- `ver_datos_internos_lote` cubre propietario, comentarios internos y datos del bloqueo. El vendedor externo no la tiene: recibe esas columnas vacías desde la consulta.
- Cada lectura con `ver_datos_sensibles` (CURP, RFC, clave de elector) queda en la bitácora.
- Los clientes del portal no usan esta matriz: su alcance siempre es su propio expediente.
