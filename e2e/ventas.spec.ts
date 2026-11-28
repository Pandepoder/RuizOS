import { type Page, expect, test } from '@playwright/test'
import { alerta, entrarComoAdmin } from './sesion'

test.describe.configure({ mode: 'serial' })

// Datos FICTICIOS con formato válido.
const SUFIJO = Date.now().toString(36).slice(-5).toUpperCase()
const APELLIDO = `Prueba${SUFIJO}`
const CURP = 'GOPE850315HJCMRD07'

let page: Page
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  await entrarComoAdmin(page)
})
test.afterAll(() => page.close())

test('expediente: los datos restringidos no viajan en la página; verlos es una acción aparte', async () => {
  await page.goto('/clientes')
  await expect(page.getByRole('link', { name: 'Ana Ficticia De Prueba' })).toBeVisible()

  await page.getByText('Nuevo cliente').click()
  await page.getByLabel('Nombre(s)').fill('Eduardo')
  await page.getByLabel('Apellido paterno').fill(APELLIDO)
  await page.getByLabel('Teléfono', { exact: true }).fill('33 5550 0177')
  await page.getByLabel('CURP').fill('no-es-una-curp')
  await page.getByRole('button', { name: 'Crear cliente' }).click()
  await expect(alerta(page)).toHaveText('Revisa los datos capturados.')

  await page.getByLabel('CURP').fill(CURP.toLowerCase())
  await page.getByRole('button', { name: 'Crear cliente' }).click()
  await expect(page.getByRole('heading', { name: `Eduardo ${APELLIDO}` })).toBeVisible()

  // Ni el HTML ni el formulario de edición traen la CURP.
  expect(await page.content()).not.toContain(CURP)
  await expect(page.getByLabel('CURP')).toHaveValue('')
  await expect(page.getByText('Ya capturado. Déjalo vacío para conservarlo.')).toBeVisible()

  await page.getByRole('button', { name: 'Mostrar CURP, RFC y clave de elector' }).click()
  await expect(page.getByTestId('datos-sensibles')).toContainText(CURP)

  await page.goto(`/clientes?q=${APELLIDO}`)
  await expect(page.getByRole('row')).toHaveCount(2) // encabezado + el cliente
})

test('venta: apartar, revisar el plan, formalizar y cancelar', async () => {
  await page.goto(`/clientes?q=${APELLIDO}`)
  await page.getByRole('link', { name: `Eduardo ${APELLIDO}` }).click()

  // Lote 1-4 del desarrollo DEMO: 120 m² × $2,400 = $288,000.
  await page.getByLabel('Lote disponible').selectOption({ label: 'Jardines de Demostración · 1-4 · $288,000.00' })
  await page.getByRole('button', { name: 'Apartar' }).click()
  await expect(page.getByRole('heading', { name: /^Venta \d+/ })).toContainText('Apartada')
  await expect(page.getByText(/Apartado sin formalizar/)).toBeVisible()
  const plan = page.getByTestId('plan-de-pagos')
  await expect(plan.getByRole('row')).toHaveCount(3) // encabezado, apartado, total

  // Enganche menor que el mínimo: regla de negocio, con su mensaje.
  await page.getByLabel('Enganche total (pesos)').fill('10,000')
  await page.getByLabel('Plazo (meses)').fill('12')
  await page.getByLabel('Primera mensualidad').fill('2027-01-31')
  await page.getByRole('button', { name: 'Calcular o formalizar' }).click()
  await expect(alerta(page)).toHaveText('El enganche es menor que el mínimo del desarrollo.')

  // Vista previa: no escribe nada.
  await page.getByLabel('Enganche total (pesos)').fill('18,000')
  await page.getByLabel('Descuento (pesos)').fill('8,000')
  await page.getByLabel('Motivo del descuento').fill('Promoción de prueba')
  await page.getByRole('button', { name: 'Calcular o formalizar' }).click()
  const previa = page.getByTestId('vista-previa-plan')
  await expect(previa).toContainText('$280,000.00') // 288,000 − 8,000
  await expect(previa).toContainText('$16,000.00') // enganche 18,000 − apartado 2,000
  await expect(previa).toContainText('$262,000.00')
  await expect(previa).toContainText('12 pagos: 11 de $21,833.33 y el último de $21,833.37')
  await expect(plan.getByRole('row')).toHaveCount(3)

  await page.getByLabel(/^Formalizar la venta/).check()
  await page.getByRole('button', { name: 'Calcular o formalizar' }).click()
  await expect(page.getByText('12 meses, sin interés')).toBeVisible()
  await expect(plan.getByRole('row')).toHaveCount(16) // encabezado + apartado + enganche + 12 + total
  await expect(plan.getByRole('row').nth(3)).toContainText('31 ene 2027')
  await expect(plan.getByRole('row').nth(4)).toContainText('28 feb 2027') // no se salta febrero
  await expect(plan.getByRole('row').last()).toContainText('$280,000.00') // todo suma el precio de venta
  await expect(page.getByRole('button', { name: 'Calcular o formalizar' })).toHaveCount(0)

  // El lote quedó vendido en el catálogo.
  await page.getByRole('link', { name: /lote 1-4/ }).click()
  await expect(page.getByRole('heading', { name: /Lote 1-4/ })).toContainText('Vendido')
  await page.goBack()

  await page.getByText('Cancelar esta venta').click()
  await page.getByLabel('Motivo de la cancelación').fill('Cancelación de prueba')
  await page.getByRole('button', { name: 'Cancelar venta' }).click()
  await expect(page.getByRole('heading', { name: /^Venta \d+/ })).toContainText('Cancelada')
  await expect(alerta(page).filter({ hasText: 'Cancelación de prueba' })).toBeVisible()
  await expect(plan.locator('tr.line-through')).toHaveCount(14)

  await page.getByRole('link', { name: /lote 1-4/ }).click()
  await expect(page.getByRole('heading', { name: /Lote 1-4/ })).toContainText('Disponible')
})

test('la tarea programada exige su secreto', async ({ request }) => {
  expect((await request.get('/api/cron/vencer-apartados')).status()).toBe(401)
  expect((await request.get('/api/cron/vencer-apartados', { headers: { authorization: 'Bearer secreto-equivocado' } })).status()).toBe(401)
  const secreto = process.env.CRON_SECRET
  test.skip(!secreto, 'CRON_SECRET no está en el entorno de la prueba')
  const ok = await request.get('/api/cron/vencer-apartados', { headers: { authorization: `Bearer ${secreto}` } })
  expect(ok.status()).toBe(200)
  expect(await ok.json()).toEqual({ vencidos: 0, alertados: 0, ventasPendientesIds: [] })
})
