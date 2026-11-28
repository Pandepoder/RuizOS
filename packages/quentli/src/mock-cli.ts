/**
 * @module @ruiz/quentli/mock-cli
 * Punto de entrada CLI para levantar el servidor simulador Quentli en `QUENTLI_MOCK_PORT`.
 */

import { iniciarMockQuentli } from './mock'

const puerto = Number(process.env.QUENTLI_MOCK_PORT ?? '8787')
const mock = await iniciarMockQuentli(puerto)
console.log(`Quentli mock activo en ${mock.url}`)
