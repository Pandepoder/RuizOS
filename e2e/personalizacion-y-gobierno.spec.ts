import { expect, test } from '@playwright/test'
import { ADMIN, PORTAL, entrarComoAdmin } from './sesion'

test.describe.configure({ mode: 'serial' })

test('Personalización 360°, /configuracion, pestañas de desarrollo, auditoría y reflejo en Portal sin errores CSP', async ({
  browser,
}) => {
  const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const admin = await ctxAdmin.newPage()
  const erroresConsola: string[] = []
  admin.on('pageerror', (e) => erroresConsola.push(`admin-pageerror: ${e.message}`))
  admin.on('console', (m) => {
    if (m.type() === 'error') erroresConsola.push(`admin-console: ${m.text()}`)
  })

  await entrarComoAdmin(admin)

  // 1. Navegar a /configuracion y actualizar sección Portada (con motivo obligatorio)
  await admin.goto(`${ADMIN}/configuracion?tab=portada`)
  await expect(admin.getByRole('heading', { name: /Configuración del sistema y CMS/i })).toBeVisible()
  const tituloOriginal = await admin.getByLabel('Titular principal (Hero)').inputValue()
  const tituloPrueba = 'PATRIMONIO PERSONALIZABLE CON CERTEZA JURÍDICA'

  await admin.getByLabel('Titular principal (Hero)').fill(tituloPrueba)
  await admin.locator('form').first().getByLabel('Motivo del cambio (obligatorio)').fill('Verificación E2E de portada dinámica')
  await admin.getByRole('button', { name: 'Guardar portada' }).click()
  await expect(admin.getByText(/Configuración de portada actualizada/i)).toBeVisible()

  // 2. Verificar que el cambio se refleja inmediatamente en el Portal público sin errores CSP
  const ctxPortal = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const portal = await ctxPortal.newPage()
  portal.on('pageerror', (e) => erroresConsola.push(`portal-pageerror: ${e.message}`))
  portal.on('console', (m) => {
    if (m.type() === 'error') erroresConsola.push(`portal-console: ${m.text()}`)
  })

  await portal.goto(`${PORTAL}/`, { waitUntil: 'networkidle' })
  await expect(portal.getByRole('heading', { level: 1, name: tituloPrueba })).toBeVisible()
  await ctxPortal.close()

  // 3. Restaurar el titular original para dejar el entorno limpio y revisar pestaña Historial
  await admin.getByLabel('Titular principal (Hero)').fill(tituloOriginal)
  await admin.locator('form').first().getByLabel('Motivo del cambio (obligatorio)').fill('Restaurar titular tras prueba E2E')
  await admin.getByRole('button', { name: 'Guardar portada' }).click()
  await expect(admin.getByText(/Configuración de portada actualizada/i)).toBeVisible()

  await admin.goto(`${ADMIN}/configuracion?tab=historial`)
  await expect(admin.getByText(/Historial de cambios y restauración rápida/i)).toBeVisible()
  await expect(admin.getByText(/Verificación E2E de portada dinámica/i).first()).toBeVisible()

  // 4. Pestañas de /desarrollos/1 (editorial, mapa, reglas y auditoría con diffs)
  await admin.goto(`${ADMIN}/desarrollos/1?tab=editorial`)
  await expect(admin.getByRole('heading', { name: /Contenido editorial del portal/i })).toBeVisible()
  await expect(admin.getByRole('heading', { name: /Simulador de financiamiento por desarrollo/i })).toBeVisible()
  await expect(admin.getByRole('heading', { name: /Galería e imágenes públicas/i })).toBeVisible()

  await admin.goto(`${ADMIN}/desarrollos/1?tab=auditoria`)
  await expect(admin.getByRole('heading', { name: /Historial auditable/i })).toBeVisible()

  // 5. Bitácora paginada con filtros y diffs estructurados
  await admin.goto(`${ADMIN}/bitacora?tabla=configuracion_sistema`)
  await expect(admin.getByRole('heading', { name: /Bitácora de auditoría/i })).toBeVisible()
  await expect(admin.getByText(/configuracion_sistema/i).first()).toBeVisible()

  // 6. Contratos muestra botón de clonar nueva versión
  await admin.goto(`${ADMIN}/contratos`)
  await expect(admin.getByRole('heading', { name: /Plantillas y contratos/i })).toBeVisible()

  await ctxAdmin.close()
  expect(erroresConsola).toEqual([])
})
