---
name: ruizos-pasarela-quentli-y-ux
description: >-
  Guía operativa y técnica para la integración con la pasarela Quentli (sesiones ps_*,
  facturas inv_*, webhook HMAC+timestamp, verificación activa, conciliación y mock local)
  y para mantener la identidad visual de Ruiz Inmobiliaria, el editor visual de planos y
  la UX sin código en apps/portal y apps/admin. Usar al trabajar con cobros en línea,
  webhooks de pasarela, diseño de interfaz, logos, planos interactivos o guías de usuario.
---

# Pasarela Quentli e Identidad Visual / UX en RuizOS

Procedimiento de referencia para modificar o depurar cobros en línea con **Quentli** y la experiencia visual del **Portal** y **Panel Admin** sin romper invariantes financieras, de seguridad ni de accesibilidad.

## 1. Integración con Quentli (`@ruiz/quentli` + `packages/operaciones/src/pagos/`)

### Flujos de cobro y objetos en pasarela
- **Sesiones de pago (`ps_*` vía `POST /v1/payment-sessions`):** se usan para **apartados en línea**, **enganches** y **adelantos multi-cuota**.
- **Facturas (`inv_*` vía `POST /v1/invoices` + cliente `cus_*` en `/v1/customers`):** se usan para **mensualidades individuales** y **convenios**, con enlace obtenido por `GET /v1/invoices/:id/payment-link`.

### Reglas de seguridad del cliente (`packages/quentli/src/cliente.ts`)
- **Anti-open-redirect estricto (`validarUrlPago`):** cuando `QUENTLI_API_URL` inicia con `https://`, toda URL de pago devuelta por Quentli **debe** usar protocolo `https:`.
- **Paginación completa (`listarPaginado`):** `listarFacturas()` y `listarSesiones()` recorren cursor (`nextCursor`/`next_cursor`) o páginas (`nextPage`) hasta un tope de `100` páginas, manteniendo compatibilidad con arreglos planos del mock.
- **Timeouts y errores sanitizados:** timeout de `15 s` por petición; los detalles HTTP internos permanecen en `ErrorDePasarela.detalleInterno` (solo logs), nunca en mensajes al cliente.

### Receptor de webhooks (`POST /api/pasarela/quentli/webhook`)
Implementado en `apps/portal/src/app/api/pasarela/quentli/webhook/route.ts` y `packages/quentli/src/webhook.ts`:
1. Limita tamaño a `MAX_BYTES_WEBHOOK` (`256 KB`) y aplica rate-limit por IP (`limites_peticiones`).
2. Lee **bytes crudos** (`peticion.text()`) antes de parsear JSON y verifica firma **HMAC-SHA256** en tiempo constante (`x-quentli-signature`, `x-webhook-signature` o `x-signature`).
3. En producción con `QUENTLI_API_URL` no local (`exigirTimestamp = true`), exige encabezado de timestamp (`x-quentli-timestamp` o `x-webhook-timestamp`) dentro de **±5 minutos** y firma canónica `${timestamp}.${cuerpo}`.
4. Deduplica eventos por `[pasarela, eventoId]` y **siempre reconsulta la API de Quentli** (`obtenerFactura` / `obtenerSesionPago`) para confirmar monto y estado real antes de aplicar dinero.

### Resiliencia y pruebas locales
- **Verificación activa:** `verificarCobroCliente` al regresar del checkout (`/mis-lotes?cobro=...`, `/mis-pagos?cobro=...`), botón de verificación manual en Admin y crons `preparar_cobros`, `actualizar_cobros_vencidos` y `conciliar_quentli`.
- **Simulador local:** `packages/quentli/src/mock.ts` (`pnpm --filter @ruiz/quentli mock`, puerto `8787`) solo para desarrollo local y CI/Playwright; nunca en el VPS productivo.
- **En el VPS:** configurar `QUENTLI_API_URL`, `QUENTLI_API_KEY` y `QUENTLI_WEBHOOK_SECRET` con `sudo ruizos editar-config`, registrar `https://ruizinmobiliaria.com/api/pasarela/quentli/webhook` en Quentli y validar con `sudo ruizos verificar` y `sudo ruizos registros portal`.

## 2. Identidad visual Ruiz Inmobiliaria y UX sin código (`apps/portal`, `apps/admin`, `@ruiz/ui`)

- **Marca y estética:** respetar los logos oficiales en `public/marca/` (header limpio sin texto redundante junto al logotipo), paleta cálida arquitectónica en armonía con Ruiz Inmobiliaria, acentos *liquid glass* en el panel interno, contraste **WCAG AA** y **CSP estricta con nonces** (prohibido `dangerouslySetInnerHTML`).
- **Editor visual de planos (`apps/admin/src/componentes/editor-plano-visual.tsx` y `packages/operaciones/src/catalogo/desarrollos.ts`):**
  - `guardarFondoPlanoDesarrollo` archiva el medio `etapa` activo previo y preserva el `viewBox` existente cuando `conservarFiguras: true` y ya existen figuras trazadas.
  - `guardarMapaEditableDesarrollo` soporta `desvincularLotesSinFigura: boolean` para limpiar vínculos huérfanos en un clic.
- **Panel Admin para usuarios no técnicos y RBAC:**
  - Toda tarjeta de primeros pasos, acceso rápido o métrica del dashboard (`apps/admin/src/app/(panel)/page.tsx` y `obtenerResumenDashboard`) debe filtrarse con `puede(actor, ...)`, ocultando `lotes.bloqueados` para roles sin `ver_datos_internos_lote`.
  - Mantener redacción en lenguaje cotidiano (sin jerga técnica) y guías interactivas animadas en flujos clave.
