import { createHmac } from 'node:crypto'

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32(texto: string): Buffer {
  let bits = ''
  for (const c of texto.replace(/=+$/, '').toUpperCase()) {
    const v = ALFABETO.indexOf(c)
    if (v < 0) throw new Error('Secreto TOTP inválido')
    bits += v.toString(2).padStart(5, '0')
  }
  const bytes = bits.match(/.{8}/g) ?? []
  return Buffer.from(bytes.map((b) => Number.parseInt(b, 2)))
}

/** Código TOTP (RFC 6238: SHA-1, 6 dígitos, 30 s), como el de una app de autenticación. */
export function codigoTotp(secreto: string, ahora = Date.now()): string {
  const contador = Buffer.alloc(8)
  contador.writeBigUInt64BE(BigInt(Math.floor(ahora / 30_000)))
  const hmac = createHmac('sha1', base32(secreto)).update(contador).digest()
  const i = hmac[hmac.length - 1]! & 0xf
  const n = ((hmac[i]! & 0x7f) << 24) | (hmac[i + 1]! << 16) | (hmac[i + 2]! << 8) | hmac[i + 3]!
  return String(n % 1_000_000).padStart(6, '0')
}
