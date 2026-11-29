import { defineConfig, devices } from '@playwright/test'

const enCI = !!process.env.CI
const adminUrl = process.env.ADMIN_URL ?? 'http://localhost:3000'
const portalUrl = process.env.PORTAL_URL ?? 'http://localhost:3001'
const puertoQuentli = Number(process.env.QUENTLI_MOCK_PORT ?? '8787')
const puertoDe = (url: string, defecto: number) => Number(new URL(url).port || defecto)
const quentliApiKey =
  !process.env.QUENTLI_API_KEY || process.env.QUENTLI_API_KEY === 'llave-ficticia-mock-local'
    ? 'llave-ficticia-e2e-local'
    : process.env.QUENTLI_API_KEY
const quentliWebhookSecret =
  !process.env.QUENTLI_WEBHOOK_SECRET || process.env.QUENTLI_WEBHOOK_SECRET === 'secreto-webhook-ficticio-local-1234'
    ? 'secreto-webhook-e2e-local-1234'
    : process.env.QUENTLI_WEBHOOK_SECRET
const servidor = (app: 'admin' | 'portal', urlBase: string, defecto: number) => ({
  command: `pnpm --filter @ruiz/${app} exec dotenv -e ../../.env -- next start --port ${puertoDe(urlBase, defecto)}`,
  url: `${urlBase}/api/salud`,
  reuseExistingServer: !enCI,
  timeout: 120_000,
  env: {
    ...process.env,
    ALLOW_CONSOLE_EMAIL: 'true',
    QUENTLI_API_KEY: quentliApiKey,
    QUENTLI_WEBHOOK_SECRET: quentliWebhookSecret,
  },
})

/**
 * Flujos completos contra las apps COMPILADAS (como en producción, con la CSP estricta) y
 * una base real con el seed. `pnpm test:e2e` compila antes de correr: el servidor de
 * desarrollo recarga la página mientras compila en frío y vuelve inestables las pruebas.
 * Si ya hay algo en los puertos 3000/3001 (p. ej. `pnpm dev`), se reutiliza.
 * `pnpm test:e2e` vuelve a sembrar antes de correr (el flujo de 2FA cambia al admin de prueba).
 * Todo corre en serie y en orden: `acceso` activa el 2FA del admin y deja el secreto TOTP
 * en e2e/.estado para que los demás proyectos puedan iniciar sesión.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: enCI,
  retries: 0,
  reporter: enCI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: adminUrl, trace: 'retain-on-failure', locale: 'es-MX', timezoneId: 'America/Mexico_City', ...devices['Desktop Chrome'] },
  projects: [
    { name: 'acceso', testMatch: 'acceso-staff.spec.ts' },
    { name: 'catalogo', testMatch: 'catalogo.spec.ts', dependencies: ['acceso'] },
    { name: 'ventas', testMatch: 'ventas.spec.ts', dependencies: ['catalogo'] },
    { name: 'cobranza', testMatch: 'cobranza-posventa.spec.ts', dependencies: ['ventas'] },
    { name: 'portal', testMatch: 'portal-pagos.spec.ts', dependencies: ['cobranza'] },
    { name: 'cierre', testMatch: 'fases-cierre.spec.ts', dependencies: ['portal'] },
    { name: 'personalizacion', testMatch: 'personalizacion-y-gobierno.spec.ts', dependencies: ['cierre'] },
  ],
  webServer: [
    servidor('admin', adminUrl, 3000),
    servidor('portal', portalUrl, 3001),
    {
      command: 'pnpm --filter @ruiz/quentli mock',
      url: `http://127.0.0.1:${puertoQuentli}/__log`,
      reuseExistingServer: !enCI,
      timeout: 60_000,
    },
  ],
})
