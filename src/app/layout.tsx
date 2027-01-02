import Incoming from '@/components/Incoming'
import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import ToastHost from '@/components/ToastHost'
import EscalationWatch from '@/components/EscalationWatch'
import ChannelWatch from '@/components/ChannelWatch'
import CameraRecovery from '@/components/CameraRecovery'

// Fonts — all self-hosted by next/font so they ship in the offline Capacitor
// bundle. Geist Sans is the body/chrome font to MATCH Core (Core uses Geist via
// geist/font); Orbitron stays the LCARS heading face (matches Core's reader),
// Rajdhani is kept available for any reader styling that still references it.
const geist = localFont({ src: [
  {path: './fonts/geist-latin-400-normal.woff2', weight: '400', style: 'normal'},
  {path: './fonts/geist-latin-500-normal.woff2', weight: '500', style: 'normal'},
  {path: './fonts/geist-latin-600-normal.woff2', weight: '600', style: 'normal'},
  {path: './fonts/geist-latin-700-normal.woff2', weight: '700', style: 'normal'}
], variable: '--font-geist-sans', display: 'swap' })
const orbitron = localFont({ src: [
  {path: './fonts/orbitron-latin-500-normal.woff2', weight: '500', style: 'normal'},
  {path: './fonts/orbitron-latin-700-normal.woff2', weight: '700', style: 'normal'}
], variable: '--font-orbitron', display: 'swap' })
const rajdhani = localFont({ src: [
  {path: './fonts/rajdhani-latin-400-normal.woff2', weight: '400', style: 'normal'},
  {path: './fonts/rajdhani-latin-500-normal.woff2', weight: '500', style: 'normal'},
  {path: './fonts/rajdhani-latin-600-normal.woff2', weight: '600', style: 'normal'},
  {path: './fonts/rajdhani-latin-700-normal.woff2', weight: '700', style: 'normal'}
], variable: '--font-rajdhani', display: 'swap' })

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
        <Incoming />
        <CameraRecovery />
      </body>
    </html>
  )
}
