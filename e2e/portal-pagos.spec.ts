import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { ADMIN, PORTAL, alerta, entrarComoAdmin } from './sesion'

test.describe.configure({ mode: 'serial' })

const PASSWORD_CLIENTE = 'PortalCliente2026Seguro!'

function fijarTokenInvitacionAna(tokenHash: string) {
  const scriptPath = join(process.cwd(), 'e2e', 'fijar-invitacion.ts')
  const args = ['--filter', '@ruiz/operaciones', 'exec', 'tsx', '--conditions=react-server', scriptPath]
  execFileSync(
    process.platform === 'win32' ? 'cmd.exe' : 'pnpm',
    process.platform === 'win32' ? ['/c', 'pnpm', ...args] : args,
    { env: { ...process.env, TOKEN_HASH: tokenHash }, stdio: 'pipe' },
  )
}

test('C-04 y C-04b: sin registro abierto e invitación inválida rechazada', async ({ request, page }) => {
  const signup = await request.post(`${PORTAL}/api/auth/sign-up/email`, {
    data: { email: 'intruso@ruiz.test', password: PASSWORD_CLIENTE, name: 'Intruso' },
  })
  expect(signup.status()).toBeGreaterThanOrEqual(400)

  await page.goto(`${PORTAL}/aceptar-invitacion?token=token-falso-de-prueba-000`)
  await expect(alerta(page)).toContainText('La invitación no es válida, ya fue utilizada o expiró')
})

test('flujo completo: admin invita a Ana, Ana acepta consentimiento, paga cuota en Quentli mock y descarga recibo y ARCO', async ({ browser }) => {
  // 1. Admin envía invitación a Ana Ficticia (/clientes/1)
  const ctxAdmin = await browser.newContext()
  const adminPage = await ctxAdmin.newPage()
  await entrarComoAdmin(adminPage)
  await adminPage.goto('/clientes')
  await adminPage.getByRole('link', { name: 'Ana Ficticia De Prueba' }).click()
  await adminPage.getByRole('button', { name: 'Invitar al portal' }).click()
  await expect(adminPage.getByText('Invitación enviada por correo al cliente.')).toBeVisible()
  await ctxAdmin.close()

  // Asociar token conocido al hash guardado en BD (evita depender de SMTP externo en E2E)
  const token = randomBytes(24).toString('base64url')
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex')
  fijarTokenInvitacionAna(tokenHash)

  // 2. Cliente entra al portal por invitación y acepta Aviso de Privacidad (N-06)
  const ctxCliente = await browser.newContext()
  const portalPage = await ctxCliente.newPage()
  const dialogos: string[] = []
  portalPage.on('dialog', async (d) => {
    dialogos.push(d.message())
    await d.dismiss()
  })

  await portalPage.goto(`${PORTAL}/aceptar-invitacion?token=${encodeURIComponent(token)}`)
  await expect(portalPage.getByText(/Hola Ana Ficticia/)).toBeVisible()
  await portalPage.getByLabel('Contraseña (mínimo 12 caracteres)').fill(PASSWORD_CLIENTE)
  await portalPage.getByLabel('Confirmar contraseña').fill(PASSWORD_CLIENTE)
  await portalPage.getByLabel(/Últimos 4 dígitos de tu teléfono registrado/).fill('0101')
  await portalPage.getByLabel(/He leído y acepto el/).check()
  await portalPage.getByRole('button', { name: 'Activar mi cuenta' }).click()

  await expect(portalPage).toHaveURL(/\/mis-lotes$/)
  await expect(portalPage.getByRole('heading', { name: 'Mis lotes' })).toBeVisible()
  await expect(portalPage.getByRole('heading', { name: /Jardines de Demostración · Lote 1-1/ })).toBeVisible()

  // C-04b: el token es de un solo uso
  await portalPage.goto(`${PORTAL}/aceptar-invitacion?token=${encodeURIComponent(token)}`)
  await expect(alerta(portalPage)).toContainText('La invitación no es válida, ya fue utilizada o expiró')

  // A-17: el catálogo público detecta la sesión activa en el mapa/tabla y permite apartar directo en el inspector
  await portalPage.goto(`${PORTAL}/desarrollos/1`)
  await expect(portalPage.getByRole('button', { name: /Apartar \(\$2,000\.00\)/ }).first()).toBeVisible()
  await portalPage.locator('svg[role="group"] path[data-estado="disponible"]').first().click()
  await expect(portalPage.getByRole('button', { name: /Apartar ahora \(\$2,000\.00\)/ })).toBeVisible()

  // Tickets de soporte persistentes para clientes autenticados
  await portalPage.goto(`${PORTAL}/soporte`)
  await portalPage.getByLabel('Asunto').fill('Consulta de comprobante en portal')
  await portalPage.getByLabel('Detalle de tu solicitud').fill('Solicito verificación del recibo emitido hoy en mi cuenta.')
  await portalPage.getByRole('button', { name: 'Crear ticket' }).click()
  await expect(portalPage.getByText(/Ticket #\d+ registrado para seguimiento/)).toBeVisible()
  await expect(portalPage.getByText('Consulta de comprobante en portal')).toBeVisible()

  // 3. Pagar una cuota en línea usando Checkout Mock Quentli
  const puertoQuentli = process.env.QUENTLI_MOCK_PORT ?? '8787'
  await portalPage.goto(`${PORTAL}/mis-pagos`)
  await portalPage.getByRole('button', { name: 'Pagar en línea' }).first().click()
  await expect(portalPage).toHaveURL(new RegExp(`^http://127\\.0\\.0\\.1:${puertoQuentli}/checkout/`))
  await portalPage.getByRole('button', { name: 'Confirmar pago simulado' }).click()
  await expect(portalPage).toHaveURL(/\/mis-pagos\?cobro=\d+/)
  await expect(portalPage.getByText(/Pago confirmado y registrado/)).toBeVisible()
  // Verificar que la tabla de comprobantes refleja a qué cuota y concepto se aplicó el pago
  await expect(portalPage.getByRole('columnheader', { name: 'Aplicado a' })).toBeVisible()

  // Descargar recibo PDF y verificar bytes %PDF-
  const reciboHref = await portalPage.getByRole('link', { name: 'Descargar PDF' }).first().getAttribute('href')
  expect(reciboHref).toMatch(/^\/api\/recibos\/\d+$/)
  const reciboRes = await portalPage.request.get(`${PORTAL}${reciboHref}`)
  expect(reciboRes.status()).toBe(200)
  expect((await reciboRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  // Verificar que /mis-lotes refleja el capital cubierto sobre el precio pactado
  await portalPage.goto(`${PORTAL}/mis-lotes`)
  await expect(portalPage.getByText('Capital cubierto').first()).toBeVisible()

  // 4. Privacidad y derechos ARCO + Aviso de Privacidad PDF
  await portalPage.goto(`${PORTAL}/privacidad`)
  await portalPage.getByLabel('Descripción de tu solicitud').fill('Solicito copia de mi historial completo en el portal.')
  await portalPage.getByRole('button', { name: 'Enviar solicitud' }).click()
  await expect(portalPage.getByText(/Solicitud ARCO #\d+ recibida/)).toBeVisible()

  const arcoRes = await portalPage.request.get(`${PORTAL}/api/arco`)
  expect(arcoRes.status()).toBe(200)
  expect(await arcoRes.text()).toContain('Ana')

  const avisoPdfRes = await portalPage.request.get(`${PORTAL}/aviso-de-privacidad/pdf`)
  expect(avisoPdfRes.status()).toBe(200)
  expect((await avisoPdfRes.body()).subarray(0, 5).toString('ascii')).toBe('%PDF-')

  // Aislamiento de sesión: la cookie del portal NO autentica en el panel admin
  await portalPage.goto(`${ADMIN}/clientes`)
  await expect(portalPage).toHaveURL(new RegExp(`^${ADMIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/login`))

  expect(dialogos).toEqual([])
  await ctxCliente.close()
})
