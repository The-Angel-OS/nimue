import type { Metadata, Viewport } from 'next'
import { Orbitron, Rajdhani } from 'next/font/google'
import './globals.css'
import ToastHost from '@/components/ToastHost'

// Reading fonts — mirror the Core (Answer53) reader: Orbitron for headings,
// Rajdhani for body. Self-hosted by next/font so they ship in the offline
// Capacitor bundle. Exposed as CSS vars; the app chrome stays monospace.
const orbitron = Orbitron({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-orbitron', display: 'swap' })
const rajdhani = Rajdhani({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-rajdhani', display: 'swap' })

export const metadata: Metadata = {
  title: 'Nimue',
  description: 'The handheld Starfleet client for Angel OS',
  applicationName: 'Nimue',
}

export const viewport: Viewport = {
  themeColor: '#0a0a14',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${orbitron.variable} ${rajdhani.variable}`}>
      <body>
        {children}
        <ToastHost />
      </body>
    </html>
  )
}
