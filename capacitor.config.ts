/**
 * Nimue — Capacitor configuration (Android-first).
 *
 * webDir 'out' = the Next.js static export. For live-reload on the S23 Ultra
 * during dev, point the shell at the LAN dev server:
 *   CAP_SERVER_URL=http://192.168.0.234:3002 npx cap run android
 * In production the web assets are bundled from webDir.
 */
type CapacitorConfigShape = Record<string, unknown>

// An empty server.url prevents Capacitor from initializing its local origin.
const devUrl = process.env.CAP_SERVER_URL?.trim()

const config: CapacitorConfigShape = {
  appId: 'com.angels.nimue',
  appName: 'Nimue',
  webDir: 'out',
  backgroundColor: '#0a0a14',
  server: {
    ...(devUrl ? { url: devUrl } : {}),
    cleartext: !!devUrl,
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    // captureInput must stay OFF — when on, the WebView intercepts input events
    // and breaks Gboard glide + voice typing (the IME can't compose freely).
    captureInput: false,
    backgroundColor: '#0a0a14',
  },
  plugins: {
    // Disabled: the Angel OS backend now allows the native origin (https://localhost)
    // in CORS, so we use standard WebView fetch — which handles multipart uploads
    // and real SSE streaming correctly (CapacitorHttp corrupts binary bodies).
    CapacitorHttp: {
      enabled: false,
    },
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      backgroundColor: '#0a0a14',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0a0a14',
      overlaysWebView: false,
    },
    Preferences: {
      group: 'NimueGroup',
    },
  },
}

export default config
