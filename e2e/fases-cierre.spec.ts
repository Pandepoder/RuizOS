import { expect, test } from '@playwright/test'
import { ADMIN, EMAIL, PASSWORD, PORTAL, alerta, entrar, leerSecreto } from './sesion'
import { codigoTotp } from './totp'

test.describe.configure({ mode: 'serial' })

const CLIENTE_EMAIL = 'cliente@ruiz.test'
const CLIENTE_PASS = 'PortalCliente2026Seguro!'
const CLIENTE_PASS_TEMP = 'PortalCliente2026Nueva!'
const ADMIN_PASS_TEMP = 'AdminStaff2026NuevaClave!'

test('Portal cliente: responsive sin overflow, bóveda PDF, domicilioCobro, cambio de clave y pago real de 2 cuotas en Quentli', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()

  await page.goto(`${PORTAL}/login`)
  const btnDemo = page.getByRole('button', { name: 'Autocompletar cuenta demo' })
  if (await btnDemo.isVisible()) {
    await btnDemo.click()
  } else {
    await page.getByLabel('Correo').fill(CLIENTE_EMAIL)
    await page.getByLabel('Contraseña').fill(CLIENTE_PASS)
  }
  await Promise.all([page.waitForURL(/\/mis-lotes$/), page.getByRole('button', { name: 'Entrar' }).click()])

  // Verificar 0 desbordamiento horizontal del encabezado autenticado en todos los breakpoints clave
  for (const w of [390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width: w, height: 900 })
    const medidas = await page.evaluate(() => {
      const h = document.querySelector('header')
      return {
        win: window.innerWidth,
        docScroll: document.documentElement.scrollWidth,
        hdrScroll: h ? h.scrollWidth : 0,
        hdrClient: h ? h.clientWidth : 0,
      }
    })
    expect(medidas.docScroll).toBeLessThanOrEqual(medidas.win)
    expect(medidas.hdrScroll).toBeLessThanOrEqual(medidas.hdrClient)
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  // Fase 1: /mi-perfil -> beneficiario, archivo real en bóveda PDF, edición de domicilioCobro y cambio de contraseña
  await page.goto(`${PORTAL}/mi-perfil`)
  await expect(page.getByRole('cell', { name: 'María Ejemplo de Prueba' })).toBeVisible()

  const docHref = await page.getByRole('link', { name: 'Descargar archivo' }).first().getAttribute('href')
  expect(docHref).toMatch(/^\/api\/mis-documentos\/\d+$/)
  const docRes = await page.request.get(`${PORTAL}${docHref}`)
  expect(docRes.status()).toBe(200)
  expect((await docRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  await page.getByLabel('Calle de cobro').fill('Av. Patria')
  await page.getByLabel('Núm. exterior cobro').fill('880')
  await page.getByLabel('Código postal cobro').fill('45110')
  await page.getByRole('button', { name: 'Guardar cambios de contacto' }).click()
  await expect(page.getByText('Tus datos de contacto y domicilios quedaron actualizados.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Calle de cobro')).toHaveValue('Av. Patria')

  // Abrir segunda sesión simultánea y verificar revokeOtherSessions al cambiar contraseña
  const ctxSecundaria = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const secPage = await ctxSecundaria.newPage()
  await secPage.goto(`${PORTAL}/login`)
  await secPage.getByLabel('Correo').fill(CLIENTE_EMAIL)
  await secPage.getByLabel('Contraseña').fill(CLIENTE_PASS)
  await Promise.all([secPage.waitForURL(/\/mis-lotes$/), secPage.getByRole('button', { name: 'Entrar' }).click()])

  // Cambiar contraseña revocando otras sesiones -> verificar invalidación de secPage -> entrar con nueva clave -> restaurar original
  await page.getByLabel('Clave de acceso actual').fill(CLIENTE_PASS)
  await page.getByLabel('Nueva clave (mínimo 12 caracteres)').fill(CLIENTE_PASS_TEMP)
  await page.getByLabel('Confirmar nueva clave').fill(CLIENTE_PASS_TEMP)
  await page.getByLabel('Cerrar sesión en otros dispositivos al guardar').check()
  await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
  await expect(page.getByText('Contraseña actualizada correctamente.')).toBeVisible()

  await secPage.goto(`${PORTAL}/mis-lotes`)
  await expect(secPage).toHaveURL(/\/login/)
  await ctxSecundaria.close()

  await page.getByRole('button', { name: 'Salir' }).click()
  await page.waitForURL(/\/login$/)
  await page.getByLabel('Correo').fill(CLIENTE_EMAIL)
  await page.getByLabel('Contraseña').fill(CLIENTE_PASS_TEMP)
  await Promise.all([page.waitForURL(/\/mis-lotes$/), page.getByRole('button', { name: 'Entrar' }).click()])

  await page.goto(`${PORTAL}/mi-perfil`)
  await page.getByLabel('Clave de acceso actual').fill(CLIENTE_PASS_TEMP)
  await page.getByLabel('Nueva clave (mínimo 12 caracteres)').fill(CLIENTE_PASS)
  await page.getByLabel('Confirmar nueva clave').fill(CLIENTE_PASS)
  await page.getByRole('button', { name: 'Actualizar contraseña' }).click()
  await expect(page.getByText('Contraseña actualizada correctamente.')).toBeVisible()

  // Fase 2: Estado de cuenta PDF + pago real de 2 cuotas consecutivas con Quentli mock
  await page.goto(`${PORTAL}/mis-pagos`)
  const estadoHref = await page.getByRole('link', { name: 'Descargar estado de cuenta PDF' }).first().getAttribute('href')
  expect(estadoHref).toMatch(/^\/api\/estado-cuenta\/\d+\/pdf$/)
  const estadoPdf = await page.request.get(`${PORTAL}${estadoHref}`)
  expect(estadoPdf.status()).toBe(200)
  expect((await estadoPdf.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  const puertoQuentli = process.env.QUENTLI_MOCK_PORT ?? '8787'
  await page.getByRole('button', { name: '2 cuotas' }).first().click()
  await page.getByRole('button', { name: /Pagar 2 cuotas en línea/ }).first().click()
  await expect(page).toHaveURL(new RegExp(`^http://127\\.0\\.0\\.1:${puertoQuentli}/checkout/`))
  await page.getByRole('button', { name: 'Confirmar pago simulado' }).click()
  await expect(page).toHaveURL(/\/mis-pagos\?cobro=\d+/)
  await expect(page.getByText(/Pago confirmado y registrado/)).toBeVisible()

  await ctx.close()
})

test('Fase 3 y 4: embudo comercial visitante→cliente completo y /mi-cuenta en Admin (2FA y cambio de clave)', async ({ browser }) => {
  // 1. Visitante cotiza desde /desarrollos/1 -> tabla tiene columna Cotizar / Apartar y mapa envía solicitud con teléfono y loteId
  const ctxVis = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const vis = await ctxVis.newPage()

  await vis.goto(`${PORTAL}/desarrollos/1`, { waitUntil: 'networkidle' })
  await expect(vis.getByRole('link', { name: 'Cotizar / Apartar →' }).first()).toBeVisible()
  await vis.locator('svg[role="group"] path[data-estado="disponible"]').first().click()
  const campoNombreApartado = vis.getByLabel('Nombre completo para apartado')
  await expect(async () => {
    if (!(await campoNombreApartado.isVisible())) {
      await vis.getByRole('button', { name: 'Solicitar apartado con asesor' }).click()
    }
    await expect(campoNombreApartado).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
  await campoNombreApartado.fill('Carlos Prospecto Prueba')
  await vis.getByLabel('Teléfono de contacto').fill('33 4455 6677')
  await vis.getByLabel('Correo electrónico para apartado').fill('carlos.prospecto@ruiz.test')
  await vis.getByRole('checkbox', { name: 'Acepto el Aviso de Privacidad Integral.' }).check()
  // Respetar el tiempo mínimo anti-spam del formulario público (TIEMPO_MINIMO_FORMULARIO_MS = 1_500 ms)
  await vis.waitForTimeout(1_650)
  await vis.getByRole('button', { name: /Enviar solicitud/ }).click()
  await expect(vis.getByText('Recibimos tu mensaje. Nuestro equipo te contactará pronto.')).toBeVisible()
  await ctxVis.close()

  // 2. Admin convierte al prospecto desde /soporte -> /clientes -> /clientes/[id]?loteId=...
  const ctxAdm = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const adm = await ctxAdm.newPage()
  const secreto = leerSecreto()
  await entrar(adm, EMAIL, PASSWORD)
  await expect(adm).toHaveURL(/\/login\/2fa$/)
  await adm.getByLabel('Código').fill(codigoTotp(secreto))
  await adm.getByRole('button', { name: 'Verificar' }).click()
  await expect(adm.getByRole('heading', { name: 'Hola, Admin de Prueba' })).toBeVisible({ timeout: 15_000 })

  await adm.goto(`${ADMIN}/soporte?tipo=visitantes`)
  await adm.getByRole('link', { name: 'Registrar como cliente →' }).first().click()
  await expect(adm).toHaveURL(/\/clientes\?/)

  await expect(adm.getByLabel('Nombre(s)')).toHaveValue('Carlos')
  await expect(adm.getByLabel('Apellido paterno')).toHaveValue('Prospecto')
  await expect(adm.getByLabel('Apellido materno')).toHaveValue('Prueba')
  await expect(adm.getByLabel('Correo')).toHaveValue('carlos.prospecto@ruiz.test')
  await expect(adm.getByLabel('Teléfono', { exact: true })).toHaveValue('33 4455 6677')

  await adm.getByRole('button', { name: 'Crear cliente' }).click()
  await expect(adm).toHaveURL(/\/clientes\/\d+\?loteId=\d+/)
  await expect(adm.getByRole('heading', { name: 'Carlos Prospecto Prueba' })).toBeVisible()
  expect(await adm.getByLabel('Lote disponible').inputValue()).not.toBe('')

  // Comprobar que el ticket quedó vinculado al cliente y salió de la bandeja de visitantes
  await adm.goto(`${ADMIN}/soporte?tipo=visitantes`)
  await expect(adm.getByText('Carlos Prospecto Prueba (visitante)')).toHaveCount(0)
  await adm.goto(`${ADMIN}/soporte`)
  await expect(adm.getByRole('link', { name: 'Carlos Prospecto Prueba' }).first()).toBeVisible()

  // Comprobar sondas /api/salud en Portal y Admin (conectividad real PostgreSQL sin secretos)
  const saludPortal = await adm.request.get(`${PORTAL}/api/salud`)
  expect(saludPortal.status()).toBe(200)
  expect(await saludPortal.json()).toMatchObject({ ok: true, servicio: 'portal', db: 'ok' })

  const saludAdmin = await adm.request.get(`${ADMIN}/api/salud`)
  expect(saludAdmin.status()).toBe(200)
  expect(await saludAdmin.json()).toMatchObject({ ok: true, servicio: 'admin', db: 'ok' })

  // Comprobar descarga del Estado de Cuenta PDF desde Admin
  const adminPdf = await adm.request.get(`${ADMIN}/api/ventas/1/estado-cuenta/pdf`)
  expect(adminPdf.status()).toBe(200)
  expect((await adminPdf.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  // Verificar /mi-cuenta (enlazado desde la tarjeta inferior del sidebar) + correo visible + backup codes + cambio de contraseña
  await adm.getByRole('link', { name: /Admin de Prueba/ }).click()
  await expect(adm).toHaveURL(/\/mi-cuenta$/)
  await expect(adm.getByText('admin@ruiz.test')).toBeVisible()

  await adm.getByLabel('Confirma tu clave actual para generar códigos').fill(PASSWORD)
  await adm.getByRole('button', { name: 'Generar nuevos códigos de respaldo' }).click()
  await expect(adm.getByText('Guarda estos códigos en un lugar seguro')).toBeVisible()

  await adm.getByLabel('Clave actual', { exact: true }).fill(PASSWORD)
  await adm.getByLabel('Nueva clave (mínimo 12 caracteres)').fill(ADMIN_PASS_TEMP)
  await adm.getByLabel('Confirmar nueva clave').fill(ADMIN_PASS_TEMP)
  await adm.getByRole('button', { name: 'Actualizar contraseña' }).click()
  await expect(adm.getByText('Tu contraseña se actualizó correctamente.')).toBeVisible()

  // Restaurar contraseña de admin para consistencia local
  await adm.getByLabel('Clave actual', { exact: true }).fill(ADMIN_PASS_TEMP)
  await adm.getByLabel('Nueva clave (mínimo 12 caracteres)').fill(PASSWORD)
  await adm.getByLabel('Confirmar nueva clave').fill(PASSWORD)
  await adm.getByRole('button', { name: 'Actualizar contraseña' }).click()
  await expect(adm.getByText('Tu contraseña se actualizó correctamente.')).toBeVisible()

  await ctxAdm.close()
})

test('Fase 5: proceso completo en /cotizador, PDF con sello HMAC, conversión a apartado, bloqueo de referencia duplicada, crons y consola /integridad', async ({
  browser,
}) => {
  const ctxCot = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const adm = await ctxCot.newPage()

  const secreto = leerSecreto()
  await entrar(adm, EMAIL, PASSWORD)
  await expect(adm).toHaveURL(/\/login\/2fa$/)
  await adm.getByLabel('Código').fill(codigoTotp(secreto))
  await adm.getByRole('button', { name: 'Verificar' }).click()
  await expect(adm.getByRole('heading', { name: 'Hola, Admin de Prueba' })).toBeVisible({ timeout: 15_000 })

  await adm.goto(`${ADMIN}/cotizador`)
  await expect(adm.getByRole('heading', { name: 'Cotizador y cartera comercial' })).toBeVisible()
  await expect(adm.getByRole('row', { name: /Roberto Mendoza Silva/ }).first()).toBeVisible()

  await adm.getByLabel('Desarrollo').selectOption({ label: 'Jardines de Demostración (DEMO)' })
  await adm.getByRole('button', { name: '20%', exact: true }).click()
  await adm.getByRole('button', { name: '24 m', exact: true }).click()
  await adm.getByLabel('Nombre(s)').fill('Mariana')
  await adm.getByLabel('Apellido paterno').fill('Cotizada')
  await adm.getByLabel('Apellido materno').fill('Ruiz')
  await adm.getByLabel('Teléfono / WhatsApp').fill('33 9988 7766')
  await adm.getByLabel('Correo electrónico (opcional)').fill('mariana.cotizada@ruiz.test')
  await adm.getByRole('button', { name: 'Guardar cotización en cartera' }).click()
  await expect(adm.getByText(/Cotización #\d+ guardada en tu cartera\./)).toBeVisible()

  const fila = adm.getByRole('row', { name: /Mariana Cotizada Ruiz/ }).first()
  await expect(fila).toBeVisible()
  const celdaFolio = await fila.locator('td').first().innerText()
  const matchFolio = /#(\d+)/.exec(celdaFolio)
  const matchSello = /[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}/.exec(celdaFolio)
  expect(matchFolio).not.toBeNull()
  expect(matchSello).not.toBeNull()
  const folioId = matchFolio![1]!
  const selloCapturado = matchSello![0]!

  const cotPdfRes = await adm.request.get(`${ADMIN}/api/cotizaciones/${folioId}/pdf`)
  expect(cotPdfRes.status()).toBe(200)
  expect((await cotPdfRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  await Promise.all([adm.waitForURL(/\/ventas\/\d+$/), fila.getByRole('button', { name: 'Convertir a apartado' }).click()])
  await expect(adm.getByRole('heading', { name: /^Venta \d+/ })).toContainText('Apartada')
  await expect(adm.getByLabel('Plazo (meses)')).toHaveValue('24')
  expect(await adm.getByLabel('Enganche total (pesos)').inputValue()).not.toBe('')

  // Primer pago con referencia bancaria única
  await adm.getByLabel('Monto (pesos)').fill('2000.00')
  await adm.getByLabel('Forma de pago').selectOption('transferencia')
  await adm.getByLabel('Cuenta bancaria (si aplica)').selectOption({ label: 'BBVA · Cuenta Concentradora Demo' })
  await adm.getByLabel('Referencia / folio').fill('SPEI-E2E-COT-001')
  await adm.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(adm.getByText(/Pago #\d+ registrado\./)).toBeVisible()

  // Segundo intento antes de formalizar excede el saldo pendiente de la etapa de apartado
  await adm.getByLabel('Monto (pesos)').fill('1000.00')
  await adm.getByLabel('Forma de pago').selectOption('transferencia')
  await adm.getByLabel('Cuenta bancaria (si aplica)').selectOption({ label: 'BBVA · Cuenta Concentradora Demo' })
  await adm.getByLabel('Referencia / folio').fill('SPEI-E2E-COT-001')
  await adm.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(alerta(adm).filter({ hasText: 'El monto supera el saldo total pendiente de la venta.' })).toBeVisible()

  // Formalizar conservando enganche y plazo 24 prellenados desde la cotización
  await adm.getByLabel('Primera mensualidad').fill('2027-01-15')
  await adm.getByLabel(/^Formalizar la venta/).check()
  await adm.getByRole('button', { name: 'Calcular o formalizar' }).click()
  await expect(adm.getByText('24 meses, sin interés')).toBeVisible()

  // Ya con enganche/mensualidades exigibles, intentar reutilizar la misma referencia bancaria debe bloquearse
  await adm.getByLabel('Monto (pesos)').fill('1000.00')
  await adm.getByLabel('Forma de pago').selectOption('transferencia')
  await adm.getByLabel('Cuenta bancaria (si aplica)').selectOption({ label: 'BBVA · Cuenta Concentradora Demo' })
  await adm.getByLabel('Referencia / folio').fill('SPEI-E2E-COT-001')
  await adm.getByRole('button', { name: 'Registrar pago' }).click()
  await expect(alerta(adm).filter({ hasText: 'Esta referencia bancaria ya fue registrada en otro pago vigente.' })).toBeVisible()

  // Prospecto quedó automáticamente marcado como 'ganado'
  await adm.goto(`${ADMIN}/prospectos?etapa=ganado&q=Mariana`)
  await expect(adm.locator('section').filter({ hasText: 'Mariana Cotizada Ruiz' }).first()).toContainText('ganado')

  // Consola forense /integridad: 6 auditorías en verde + verificador HMAC positivo y negativo + registro en bitácora
  await adm.goto(`${ADMIN}/integridad`)
  await expect(adm.getByText('Sistema íntegro (6/6 auditorías)')).toBeVisible()
  await expect(adm.getByText('23 / 23 activos')).toBeVisible()

  await adm.getByLabel('Documento').selectOption('cotizacion')
  await adm.getByLabel('Folio #').fill(folioId)
  await adm.getByLabel('Sello digital').fill(selloCapturado)
  await adm.getByRole('button', { name: 'Verificar' }).click()
  await expect(adm.getByText('Comprobante auténtico verificado contra PostgreSQL.')).toBeVisible()

  await adm.getByLabel('Documento').selectOption('cotizacion')
  await adm.getByLabel('Folio #').fill(folioId)
  await adm.getByLabel('Sello digital').fill('AAAA-BBBB-CCCC-DDDD')
  await adm.getByRole('button', { name: 'Verificar' }).click()
  await expect(adm.getByText(/El sello no coincide/)).toBeVisible()

  await adm.getByRole('button', { name: 'Ejecutar auditoría y registrar en bitácora' }).click()
  await expect(adm.getByText('Las 6 auditorías del sistema completaron con 0 anomalías.')).toBeVisible()

  // Probar endpoint no autorizado (401) y los 8 procesos /api/cron/* autorizados con CRON_SECRET
  const cronSecret = process.env.CRON_SECRET ?? ''
  expect(cronSecret.length).toBeGreaterThanOrEqual(32)
  const cronSinAuth = await adm.request.get(`${ADMIN}/api/cron/vencer-apartados`)
  expect(cronSinAuth.status()).toBe(401)

  const rutasCron = [
    '/api/cron/vencer-apartados',
    '/api/cron/expirar-enganches',
    '/api/cron/preparar-cobros',
    '/api/cron/actualizar-cobros-vencidos',
    '/api/cron/conciliar-quentli',
    '/api/cron/reprocesar-eventos',
    '/api/cron/sincronizar-convenios',
    '/api/cron/retencion-datos',
  ]
  for (const ruta of rutasCron) {
    const res = await adm.request.get(`${ADMIN}${ruta}`, { headers: { authorization: `Bearer ${cronSecret}` } })
    expect(res.status()).toBe(200)
    const body = (await res.json()) as Record<string, unknown>
    expect(typeof body).toBe('object')
    expect(body).not.toBeNull()
  }

  await ctxCot.close()
})
