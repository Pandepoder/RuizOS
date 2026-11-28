import type { Metadata } from 'next'
import { Montserrat } from 'next/font/google'
import type { ReactNode } from 'react'
import './globals.css'

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-sans-ruiz',
  display: 'swap',
})

export const metadata: Metadata = { title: 'Ruiz Inmobiliaria · Administración', description: 'Panel del personal', robots: { index: false } }

// La CSP con nonce exige render por petición.
export const dynamic = 'force-dynamic'

export default function Raiz({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className={montserrat.variable}>
      <body className="bg-fondo text-texto antialiased">{children}</body>
    </html>
  )
}
