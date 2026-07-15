import type { Metadata, Viewport } from 'next'
import { Geist, Orbitron, Rajdhani } from 'next/font/google'
import './globals.css'
import ToastHost from '@/components/ToastHost'
import EscalationWatch from '@/components/EscalationWatch'
import ChannelWatch from '@/components/ChannelWatch'
import CameraRecovery from '@/components/CameraRecovery'

// Fonts — all self-hosted by next/font so they ship in the offline Capacitor
// bundle. Geist Sans is the body/chrome font to MATCH Core (Core uses Geist via
// geist/font); Orbitron stays the LCARS heading face (matches Core's reader),
// Rajdhani is kept available for any reader styling that still references it.
const geist = Geist({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-geist-sans', display: 'swap' })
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
    <html lang="en" className={`${geist.variable} ${orbitron.variable} ${rajdhani.variable}`}>
      <body>
        {children}
        <ToastHost />
        <EscalationWatch />
        <ChannelWatch />
        <CameraRecovery />
      </body>
    </html>
  )
}
