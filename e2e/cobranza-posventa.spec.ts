import { type Page, expect, test } from '@playwright/test'
import { alerta, entrarComoAdmin } from './sesion'

test.describe.configure({ mode: 'serial' })

let page: Page
const erroresConsola: string[] = []
const dialogosInesperados: string[] = []

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  page.on('dialog', async (d) => {
    dialogosInesperados.push(d.message())
    await d.dismiss()
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') erroresConsola.push(msg.text())
  })
  await entrarComoAdmin(page)
})

test.afterAll(async () => {
  expect(dialogosInesperados).toEqual([])
  expect(erroresConsola).toEqual([])
  await page.close()
})

test('dashboard KPIs y secciones administrativas cargan sin errores', async () => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hola, Admin de Prueba' })).toBeVisible()
  await expect(page.getByText('Inventario de lotes')).toBeVisible()
  await expect(page.getByText('Recaudado del mes')).toBeVisible()
  await expect(page.getByText('Cartera vencida hoy')).toBeVisible()

  for (const ruta of ['/pagos', '/pagos?tab=cartera', '/lotes', '/contratos', '/clientes/invitaciones', '/ventas-externas', '/soporte', '/cuentas-bancarias', '/cargos-extra', '/convenios', '/privacidad', '/bitacora']) {
    const res = await page.goto(ruta)
    expect(res?.status()).toBe(200)
  }

  // Verificar vista previa PDF de plantilla y CSV de cartera pendiente
  const prevRes = await page.request.get('/api/contratos/plantillas/1/pdf')
  expect(prevRes.status()).toBe(200)
  expect((await prevRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  const carteraCsv = await page.request.get('/api/reportes/pagos?tipo=cartera')
  expect(carteraCsv.status()).toBe(200)
  expect(await carteraCsv.text()).toContain('venta_id,cliente,desarrollo,lote')
})

test('caja, recibo PDF, contrato PDF y reporte CSV en la venta de Ana', async () => {
  await page.goto('/clientes')
  await page.getByRole('link', { name: 'Ana Ficticia De Prueba' }).click()
  await page.getByRole('link', { name: /^Venta \d+/ }).first().click()

  await expect(page.getByTestId('estado-cuenta-cuotas')).toBeVisible()

  // Registrar pago en caja de $500.00 (con llaveIdempotencia automática)
  await page.getByLabel('Monto (pesos)').fill('500.00')
  await page.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(page.getByText(/Pago #\d+ registrado\./)).toBeVisible()
  await expect(alerta(page)).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: 'Aplicado a' })).toBeVisible()

  // Descargar recibo PDF y verificar bytes %PDF-
  const reciboHref = await page.getByRole('link', { name: 'Recibo PDF' }).first().getAttribute('href')
  expect(reciboHref).toMatch(/^\/api\/pagos\/\d+\/recibo$/)
  const reciboRes = await page.request.get(reciboHref!)
  expect(reciboRes.status()).toBe(200)
  expect(reciboRes.headers()['content-type']).toContain('application/pdf')
  expect((await reciboRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  // Generar contrato PDF y verificar bytes %PDF-
  await page.getByRole('button', { name: 'Generar contrato PDF' }).click()
  await expect(page.getByText(/Contrato #\d+ generado en PDF\./)).toBeVisible()
  const contratoHref = await page.getByRole('link', { name: 'Descargar PDF' }).first().getAttribute('href')
  expect(contratoHref).toMatch(/^\/api\/contratos\/\d+\/pdf$/)
  const contratoRes = await page.request.get(contratoHref!)
  expect(contratoRes.status()).toBe(200)
  expect((await contratoRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  // Verificar reflejo en /ventas (columnas Pagado y Saldo restante) y en /pagos (Referencia y filtros)
  await page.goto('/ventas')
  await expect(page.getByRole('columnheader', { name: 'Pagado' })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Saldo restante' })).toBeVisible()

  await page.goto('/pagos?origen=caja')
  await expect(page.getByRole('columnheader', { name: 'Referencia' })).toBeVisible()
  await expect(page.getByText('$500.00').first()).toBeVisible()

  // Reporte CSV seguro (sin datos sensibles)
  const csvRes = await page.request.get('/api/reportes/pagos')
  expect(csvRes.status()).toBe(200)
  const csvTexto = await csvRes.text()
  expect(csvTexto).toContain('pago_id,venta_id,fecha_pago,monto_pesos')
  expect(csvTexto).not.toContain('FIPA900101MJCCRN08')
})
