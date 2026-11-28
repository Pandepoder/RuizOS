import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Page, expect } from '@playwright/test'
import { codigoTotp } from './totp'

// Credenciales FICTICIAS del seed (.env.example). Nunca apuntar esto a un entorno real.
export const EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@ruiz.test'
export const PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? ''
export const ADMIN = process.env.ADMIN_URL ?? 'http://localhost:3000'
export const PORTAL = process.env.PORTAL_URL ?? 'http://localhost:3001'

// Playwright corre desde la raíz del repositorio.
const CARPETA = join(process.cwd(), 'e2e', '.estado')
const ARCHIVO = join(CARPETA, 'secreto-totp.txt')

/** El proyecto `acceso` guarda aquí el secreto TOTP del admin de prueba al activar su 2FA. */
export function guardarSecreto(secreto: string): void {
  mkdirSync(CARPETA, { recursive: true })
  writeFileSync(ARCHIVO, secreto)
}

export function leerSecreto(): string {
  return readFileSync(ARCHIVO, 'utf8').trim()
}

/** Nuestras alertas, sin el anunciador de rutas de Next (que también es role=alert). */
export const alerta = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)')

export async function entrar(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Correo').fill(email)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

/** Inicio de sesión completo del admin de prueba (contraseña + código). */
export async function entrarComoAdmin(page: Page) {
  await entrar(page, EMAIL, PASSWORD)
  await page.getByLabel('Código').fill(codigoTotp(leerSecreto()))
  await page.getByRole('button', { name: 'Verificar' }).click()
  await expect(page.getByRole('heading', { name: 'Hola, Admin de Prueba' })).toBeVisible()
}
