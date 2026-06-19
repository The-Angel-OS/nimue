import type { Metadata, Viewport } from 'next'
import './globals.css'
import ToastHost from '@/components/ToastHost'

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
    <html lang="en">
      <body>
        {children}
        <ToastHost />
      </body>
    </html>
  )
}
