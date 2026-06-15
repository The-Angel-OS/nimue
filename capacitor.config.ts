/**
 * Nimue — Capacitor configuration (Android-first).
 *
 * webDir 'out' = the Next.js static export. For live-reload on the S23 Ultra
 * during dev, point the shell at the LAN dev server:
 *   CAP_SERVER_URL=http://192.168.0.234:3002 npx cap run android
 * In production the web assets are bundled from webDir.
 */
type CapacitorConfigShape = Record<string, unknown>

const config: CapacitorConfigShape = {
  appId: 'com.angels.nimue',
  appName: 'Nimue',
  webDir: 'out',
  backgroundColor: '#0a0a14',
  server: {
    url: process.env.CAP_SERVER_URL,
    cleartext: !!process.env.CAP_SERVER_URL,
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    backgroundColor: '#0a0a14',
  },
  plugins: {
    // Route fetch() through the native HTTP stack so cross-origin calls to Angel OS
    // enterprises bypass the WebView CORS sandbox. This is why Nimue can hit
    // https://spacesangels.com/api/* directly with no backend CORS changes.
    CapacitorHttp: {
      enabled: true,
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
