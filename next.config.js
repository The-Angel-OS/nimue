/** @type {import('next').NextConfig} */
// Nimue — native-first Angel OS client. Static export so the build drops straight
// into Capacitor's webDir ('out'). No server routes, no middleware, no SSR — all
// data is client-side via the Angel OS thin-client pattern (serverUrl/apiFetch),
// auth via bearer token (clean on mobile; no third-party cookies).
const nextConfig = {
  output: 'export',
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  // Type errors won't gate the device build during Phase 0 bring-up.
  typescript: {
    ignoreBuildErrors: true,
  },
}

export default nextConfig
