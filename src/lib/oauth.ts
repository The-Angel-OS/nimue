/**
 * oauth.ts — native social sign-in (Google, GitHub, Discord) for Nimue.
 *
 * Google blocks OAuth in embedded WebViews, so we open the flow in a system
 * browser / Android Custom Tab. The backend (auth-*.ts ?native=1 branch) returns
 * the Payload JWT to our custom scheme deep link `nimue://auth/callback?token=…`,
 * which @capacitor/app delivers here. We store it as a bearer token and resume.
 */

import { App, type URLOpenListenerEvent } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { serverUrl, setAuthToken } from './payload-client'
import { Preferences } from '@capacitor/preferences'
import { apexOf } from './enterprise'
import { getCurrentEnterprise } from './payload-client'

export type OAuthProvider = 'google' | 'github' | 'discord'

const TOKEN_PREFIX = 'nimue.token.'

async function persist(token: string): Promise<void> {
  setAuthToken(token)
  await Preferences.set({ key: `${TOKEN_PREFIX}${apexOf(getCurrentEnterprise())}`, value: token })
}

function extractToken(url: string): string | null {
  try {
    // nimue://auth/callback?token=...  (URL can't always parse custom schemes)
    const q = url.split('?')[1] ?? ''
    const params = new URLSearchParams(q)
    return params.get('token')
  } catch {
    return null
  }
}

/**
 * Start a native OAuth flow. Resolves with the JWT once the deep link returns,
 * or rejects on cancel/timeout. Caller persists nothing — we store the token.
 */
export function startOAuth(
  provider: OAuthProvider,
  timeoutMs = 180_000,
  switchAccount = false,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let settled = false
    let handle: { remove: () => void } | null = null
    let browserHandle: { remove: () => void } | null = null

    const cleanup = () => {
      if (handle) handle.remove()
      handle = null
      if (browserHandle) browserHandle.remove()
      browserHandle = null
    }

    const onUrl = async (event: URLOpenListenerEvent) => {
      if (!event?.url || !event.url.startsWith('nimue://auth')) return
      const token = extractToken(event.url)
      settled = true
      cleanup()
      try {
        await Browser.close()
      } catch {
        /* browser may already be closed */
      }
      if (token) {
        await persist(token)
        resolve(token)
      } else {
        reject(new Error('No token in callback'))
      }
    }

    App.addListener('appUrlOpen', onUrl).then((h) => {
      handle = h
      // If the deep link already fired before the listener attached, this is a no-op.
    })

    // If the user dismisses the Custom Tab manually, don't stay stuck on "Connecting..."
    Browser.addListener('browserFinished', () => {
      setTimeout(() => {
        if (!settled) {
          settled = true
          cleanup()
          reject(new Error('Sign-in was cancelled. Tap again to retry.'))
        }
      }, 1500)
    })
      .then((h) => {
        browserHandle = h
      })
      .catch(() => {})

    // switch=1 forces Google's account chooser so the user can pick a DIFFERENT
    // account (our logout clears only the Payload token, not Google's own session).
    const authPath = `/api/auth/${provider}?native=1${switchAccount ? '&switch=1' : ''}`
    Browser.open({ url: serverUrl(authPath) }).catch((e) => {
      cleanup()
      reject(e instanceof Error ? e : new Error(String(e)))
    })

    setTimeout(() => {
      if (!settled) {
        cleanup()
        reject(new Error('Sign-in timed out'))
      }
    }, timeoutMs)
  })
}

export const startGoogleLogin = (switchAccount = false) =>
  startOAuth('google', 180_000, switchAccount)
