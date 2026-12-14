import { type Page, expect, test } from '@playwright/test'
import { PORTAL, alerta, entrarComoAdmin } from './sesion'

test.describe.configure({ mode: 'serial' })

const CLAVE = `E${Date.now().toString(36).slice(-6).toUpperCase()}`
const NOMBRE = `Desarrollo ${CLAVE}`
const ENCABEZADO = 'clavedesarrollo,manzana,nolote,superficie,preciopormt2,duenio,comentarios'

// Una sola sesión para todo el archivo: el login tiene límite de intentos por minuto.
let page: Page
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
  await entrarComoAdmin(page)
})
test.afterAll(() => page.close())

const subirCsv = (page: Page, contenido: string) => page.getByLabel('Archivo CSV').setInputFiles({ name: 'lotes.csv', mimeType: 'text/csv', buffer: Buffer.from(contenido, 'utf8') })

test('el admin crea un desarrollo; los montos se capturan en pesos', async () => {
  await page.goto('/desarrollos')
  await expect(page.getByRole('link', { name: 'Jardines de Demostración' })).toBeVisible()

  await page.getByLabel('Clave').fill(CLAVE)
  await page.getByLabel('Nombre').fill(NOMBRE)
  await page.getByLabel('Monto del apartado (pesos)').fill('abc')
  await page.getByLabel('Enganche mínimo (pesos)').fill('15,000')
  await page.getByRole('button', { name: 'Crear desarrollo' }).click()
  await expect(alerta(page)).toHaveText('Revisa los datos capturados.')
  // Un error no borra lo que la persona ya había escrito.
  await expect(page.getByLabel('Nombre')).toHaveValue(NOMBRE)

  await page.getByLabel('Monto del apartado (pesos)').fill('2,500.50')
  await page.getByRole('button', { name: 'Crear desarrollo' }).click()
  await expect(page.getByRole('heading', { name: new RegExp(NOMBRE) })).toBeVisible()
  await expect(page.getByText('apartado $2,500.50 · enganche mínimo $15,000.00')).toBeVisible()

  // El mapa: del SVG solo entran figuras y textos; lo demás se descarta.
  await page.getByText('Subir el mapa').click()
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><script>window.__inyectado = true</script><path id="a" d="M0 0h40v40h-40z" onclick="window.__inyectado = true"/><path id="b" d="M50 0h40v40h-40z"/><text x="5" y="20">Uno</text></svg>'
  await page.getByLabel('Archivo SVG').setInputFiles({ name: 'mapa.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg, 'utf8') })
  await page.getByRole('button', { name: 'Guardar mapa' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Mapa guardado: 2 figuras y 1 textos.' })).toBeVisible()
  await expect(page.locator('svg[role="group"] path')).toHaveCount(2)
  expect(await page.evaluate(() => '__inyectado' in window)).toBe(false)
})

test('carga masiva: con un error no entra nada; el archivo corregido entra completo', async () => {
  await page.goto('/lotes/importar')

  await subirCsv(page, [ENCABEZADO, `${CLAVE},1,1,120,2500,Propietario Reservado,Nota reservada`, `${CLAVE},1,2,ciento veinte,2500,,`, 'NOEXISTE,1,3,100,2000,,'].join('\n'))
  await page.getByLabel(/^Importar/).check()
  await page.getByRole('button', { name: 'Enviar archivo' }).click()
  await expect(alerta(page)).toContainText('No se importó nada: 2 de 3 filas tienen errores')
  const errores = page.getByTestId('errores-importacion')
  await expect(errores.getByRole('row').nth(1)).toContainText('3')
  await expect(errores.getByRole('row').nth(1)).toContainText('Superficie')
  await expect(errores.getByRole('row').nth(2)).toContainText('no existe la clave "NOEXISTE"')

  const bueno = [ENCABEZADO, `${CLAVE},1,1,120,2500,Propietario Reservado,Nota reservada`, `${CLAVE},1,2,120.50,"1,999.99",,`, `${CLAVE},2,1,200,1000,,`].join('\n')
  await subirCsv(page, bueno)
  await page.getByLabel(/^Importar/).uncheck()
  await page.getByRole('button', { name: 'Enviar archivo' }).click()
  await expect(page.getByRole('status')).toContainText('El archivo es válido: 3 lotes listos para importar')
  await expect(page.getByTestId('resumen-importacion')).toContainText('$740,998.80') // 300,000 + 240,998.80 + 200,000

  await subirCsv(page, bueno)
  await page.getByLabel(/^Importar/).check()
  await page.getByRole('button', { name: 'Enviar archivo' }).click()
  await expect(page.getByRole('status')).toContainText('Se importaron 3 lotes.')

  // Enviar el mismo archivo otra vez no duplica nada.
  await subirCsv(page, bueno)
  await page.getByRole('button', { name: 'Enviar archivo' }).click()
  await expect(alerta(page)).toContainText('No se importó nada: 3 de 3 filas tienen errores')
})

test('el staff bloquea un lote; el portal lo muestra sin datos internos', async () => {
  await page.goto('/desarrollos')
  await page.getByRole('link', { name: NOMBRE }).click()
  await expect(page.getByText('3 lotes · 3 disponibles')).toBeVisible()
  await expect(page.getByRole('row', { name: /1-2/ })).toContainText('$240,998.80')

  await page.getByRole('link', { name: '1-1', exact: true }).click()
  await expect(page.getByLabel('Propietario')).toHaveValue('Propietario Reservado')
  await page.getByLabel('Motivo').fill('Motivo reservado')
  await page.getByLabel('Días de vigencia').fill('3')
  await page.getByRole('button', { name: 'Bloquear lote' }).click()
  await expect(page.getByText(/Bloqueado por Admin de Prueba: «Motivo reservado»\. Vigencia hasta el/)).toBeVisible()

  // Portal: otro origen, sin sesión.
  const visitante = await page.context().browser()!.newContext()
  const portal = await visitante.newPage()
  await portal.goto(PORTAL)
  const tarjeta = portal.getByRole('listitem').filter({ hasText: NOMBRE })
  await expect(tarjeta).toContainText('Disponibles2')
  await expect(tarjeta).toContainText('$200,000.00') // "desde": el lote bloqueado ($300,000) no cuenta
  await tarjeta.getByRole('link', { name: NOMBRE }).click()
  await expect(portal.getByRole('heading', { name: NOMBRE })).toBeVisible()
  await expect(portal.getByRole('row', { name: /1-2/ })).toBeVisible()
  await expect(portal.getByRole('row', { name: /1-1/ })).toHaveCount(0)
  const html = await portal.content()
  for (const reservado of ['Propietario Reservado', 'Nota reservada', 'Motivo reservado', 'Admin de Prueba', CLAVE.toLowerCase() + '@']) expect(html).not.toContain(reservado)

  // El mapa de demostración se dibuja con datos: un lote bloqueado es "no disponible" para el visitante.
  await portal.goto(PORTAL)
  await portal.getByRole('link', { name: 'Jardines de Demostración' }).click()
  // El seed deja 24 lotes: uno vendido, uno apartado, uno bloqueado y 21 disponibles.
  await expect(portal.locator('svg path[data-estado="disponible"]')).toHaveCount(21)
  await expect(portal.locator('svg path[data-estado="vendido"]')).toHaveCount(1)
  await expect(portal.locator('svg path[data-estado="apartado"]')).toHaveCount(1)
  await expect(portal.locator('svg path[data-estado="no_disponible"]')).toHaveCount(1)
  await expect(portal.locator('svg script, svg foreignObject, svg image')).toHaveCount(0)
  await visitante.close()

  // Las páginas del staff no existen para el visitante… ni el admin acepta ids raros.
  await page.goto('/lotes/999999')
  await expect(page.getByText('404')).toBeVisible()
})
