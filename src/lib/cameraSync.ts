'use client'

import { Capacitor, registerPlugin } from '@capacitor/core'
import { getAuthToken } from './payload-client'
import { cameraDirectory } from './portals'

interface CameraSyncPluginInterface {
  getPhotoPermissionStatus(): Promise<{ granted: boolean }>
  requestPhotoPermission(): Promise<{ granted: boolean }>
  isOnWifi(): Promise<{ wifi: boolean }>
  listFolders(): Promise<{ folders: Array<{ path: string; count: number }> }>
  scanNewPhotos(opts: {
    folder: string
    sinceMs: number
    uploadedIds?: string[]
    omitScreenshots?: boolean
    limit?: number
  }): Promise<{
    photos: Array<{
      id: string
      displayName: string
      takenMs?: number
      dateAddedMs: number
      sizeBytes: number
      mimeType: string
      folder: string
    }>
  }>
  readPhotoBase64(opts: {
    id: string
    maxEdge?: number
    quality?: number
  }): Promise<{
    base64: string
    mimeType: string
    width: number
    height: number
    sizeBytes: number
  }>
}

const CameraSyncNative = registerPlugin<CameraSyncPluginInterface>('CameraSync')

export interface CameraSyncConfig {
  enabled: boolean
  wifiOnly: boolean
  folder: string
  syncScreenshots: boolean
  screenshotsFolder: string
  syncUserId?: number
  syncSpaceId?: number
  targetBaseUrl: string
  targetTenantId?: string | number
  targetPortalName: string
  mediaChannelSlug: string
  receiptsChannelSlug: string
  screenshotsChannelSlug: string
  smartRouting: boolean
  lastSyncedMs: number
}

export interface SyncedPhotoRecord {
  id: string
  displayName: string
  kind: string
  channel: string
  spaceId?: string
  portalBaseUrl?: string
  title: string
  extracted?: Record<string, string> | null
  sourceTime?: string
  sourceClock?: string
  syncedAt: string
}

const CFG_KEY = 'nimue.cameraSync.config'
const UPLOADED_KEY = 'nimue.cameraSync.uploadedIds'
const LOG_KEY = 'nimue.cameraSync.log'

// Global in-flight mutex + key lock so concurrent background polling and manual
// "SYNC FOLDER NOW" taps can NEVER upload the same photo or screenshot twice.
let syncInFlightPromise: Promise<FolderSyncSummary> | null = null
const inFlightKeys = new Set<string>()

function dedupeKeysFor(item: { id: string; displayName?: string }): string[] {
  const keys = [`id:${item.id}`, item.id]
  // Filenames are reused by cameras. Distinct MediaStore IDs are distinct items.
  return keys
}

export function getCameraSyncConfig(): CameraSyncConfig {
  const defaults: CameraSyncConfig = {
    enabled: false,
    wifiOnly: true,
    folder: 'DCIM/Camera',
    syncScreenshots: false,
    screenshotsFolder: 'DCIM/Screenshots',
    targetBaseUrl: '',
    targetPortalName: '',
    mediaChannelSlug: 'photos',
    receiptsChannelSlug: 'receipts',
    screenshotsChannelSlug: 'screenshots',
    smartRouting: true,
    // Default watermark to 24h ago so first sync never uploads years of old photos
    lastSyncedMs: Date.now() - 24 * 60 * 60 * 1000,
  }
  try {
    const raw = window.localStorage.getItem(CFG_KEY)
    if (!raw) return defaults
    const saved = JSON.parse(raw) as Partial<CameraSyncConfig>
    if (!saved.syncUserId || !saved.syncSpaceId) return {...defaults,folder:saved.folder || defaults.folder}
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

export function saveCameraSyncConfig(patch: Partial<CameraSyncConfig>): CameraSyncConfig {
  const next = { ...getCameraSyncConfig(), ...patch }
  try {
    window.localStorage.setItem(CFG_KEY, JSON.stringify(next))
  } catch {
    throw Error('Unable to save Camera Sync settings on this device.')
  }
  return next
}

function getUploadedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(UPLOADED_KEY)
    const arr = raw ? (JSON.parse(raw) as string[]) : []
    return new Set(arr)
  } catch {
    return new Set()
  }
}

function markUploadedItem(item: { id: string; displayName?: string }): void {
  const set = getUploadedIds()
  for (const k of dedupeKeysFor(item)) set.add(k)
  const arr = Array.from(set).slice(-2000)
  try {
    window.localStorage.setItem(UPLOADED_KEY, JSON.stringify(arr))
  } catch {
    /* ignore */
  }
}

export function getSyncLog(): SyncedPhotoRecord[] {
  try {
    const raw = window.localStorage.getItem(LOG_KEY)
    return raw ? (JSON.parse(raw) as SyncedPhotoRecord[]) : []
  } catch {
    return []
  }
}

function appendSyncLog(rec: SyncedPhotoRecord): SyncedPhotoRecord[] {
  const next = [rec, ...getSyncLog()].slice(0, 40)
  try {
    window.localStorage.setItem(LOG_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

export async function requestCameraSyncPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  const res = await CameraSyncNative.requestPhotoPermission()
  return Boolean(res?.granted)
}

export async function listDevicePhotoFolders(): Promise<Array<{ path: string; count: number }>> {
  if (!Capacitor.isNativePlatform()) return [{ path: 'DCIM/Camera', count: 0 }]
  const perm = await CameraSyncNative.getPhotoPermissionStatus()
  if (!perm.granted) {
    const req = await CameraSyncNative.requestPhotoPermission()
    if (!req.granted) return [{ path: 'DCIM/Camera', count: 0 }]
  }
  const res = await CameraSyncNative.listFolders()
  return Array.isArray(res?.folders) && res.folders.length
    ? res.folders
    : [{ path: 'DCIM/Camera', count: 0 }]
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mimeType })
}


function sameTarget(cfg:CameraSyncConfig) {
  const current=getCameraSyncConfig()
  return !!cfg.syncUserId && !!cfg.syncSpaceId && !!cfg.targetTenantId &&
    current.syncUserId===cfg.syncUserId && current.syncSpaceId===cfg.syncSpaceId &&
    current.targetTenantId===cfg.targetTenantId && current.targetBaseUrl===cfg.targetBaseUrl
}
async function checkDestination(cfg:CameraSyncConfig) {
  if (!sameTarget(cfg)) throw Error('Choose your photo destination in Camera Sync first.')
  const {userId,sites}=await cameraDirectory()
  if (cfg.syncUserId!==userId || !sites.some(p=>p.role==='owner' && String(p.tenantId)===String(cfg.targetTenantId) && p.baseUrl===cfg.targetBaseUrl) || !sameTarget(cfg))
    throw Error('Photo destination changed. Review Camera Sync.')
}

async function uploadAndAutoRouteBlob(
  blob: Blob,
  filename: string,
  width: number | undefined,
  height: number | undefined,
  cfg: CameraSyncConfig,
  isScreenshot = false,
  timing?: {takenMs?:number; dateAddedMs:number},
): Promise<SyncedPhotoRecord> {
  await checkDestination(cfg)
  if (isScreenshot && !getCameraSyncConfig().syncScreenshots) throw Error('Screenshots are switched off.')
  const token = getAuthToken()
  if (!token) throw new Error('Sign in first to sync photos.')

  const base = cfg.targetBaseUrl.replace(/\/$/, '')
  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `JWT ${token}`,
  }

  // 1. Mint presigned R2 upload URL
  const mintRes = await fetch(`${base}/api/media-ops/r2-upload-url`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      cameraSync:true, tenantId:cfg.targetTenantId,
      filename,
      mimeType: blob.type || 'image/jpeg',
      filesize: blob.size,
    }),
  })
  if (!sameTarget(cfg) || token!==getAuthToken()) throw Error('Destination or account changed.')
  const mintJson = await mintRes.json().catch(() => ({}))
  if (!mintRes.ok || !mintJson?.url || !mintJson?.key) {
    throw new Error(mintJson?.error || `R2 upload mint failed (HTTP ${mintRes.status})`)
  }

  // 2. Direct PUT to Cloudflare R2
  const putRes = await fetch(mintJson.url, {
    method: 'PUT',
    headers: { 'Content-Type': blob.type || 'image/jpeg' },
    body: blob,
  })
  if (!putRes.ok) {
    throw new Error(`R2 upload failed (HTTP ${putRes.status})`)
  }

  // 3. Register Media doc in Payload
  const regRes = await fetch(`${base}/api/media-ops/r2-register`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      cameraSync:true,
      key: mintJson.key,
      mimeType: blob.type || 'image/jpeg',
      filesize: blob.size,
      alt: filename,
      ...(width && height ? { width, height } : {}),
      ...(cfg.targetTenantId != null ? { tenant: cfg.targetTenantId } : {}),
    }),
  })
  const regJson = await regRes.json().catch(() => ({}))
  if (!sameTarget(cfg) || token!==getAuthToken()) throw Error('Destination or account changed.')
  const mediaId = regJson?.doc?.id
  if (!regRes.ok || !mediaId) {
    throw new Error(regJson?.error || `Media register failed (HTTP ${regRes.status})`)
  }

  const captured=timing?.takenMs
  const sourceClock=timing ? (captured ? 'taken' : 'added') : 'snap'
  const sourceTime=new Date(captured || timing?.dateAddedMs || Date.now()).toISOString()
  // 4. Smart Gemini auto-route to #receipts or #media
  const routeRes = await fetch(`${base}/api/media-ops/auto-route`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      cameraSync:true, syncSpaceId:cfg.syncSpaceId,
      mediaId,
      ...(cfg.targetTenantId != null ? { tenantId: cfg.targetTenantId } : {}),
      mediaChannelSlug: cfg.mediaChannelSlug || 'photos',
      receiptsChannelSlug: cfg.receiptsChannelSlug || 'receipts',
      screenshotsChannelSlug: cfg.screenshotsChannelSlug || 'screenshots',
      isScreenshot,
      smartRouting: cfg.smartRouting,
      deviceLabel: 'Nimue '+(isScreenshot?'screenshot ':'photo ')+sourceClock+' '+sourceTime,
    }),
  })
  const routeJson = await routeRes.json().catch(() => ({}))
  if (!routeRes.ok || !routeJson?.ok) {
    throw new Error(routeJson?.error || `Auto-route failed (HTTP ${routeRes.status})`)
  }

  const record: SyncedPhotoRecord = {
    id: String(mediaId),
    displayName: filename,
    kind: String(routeJson.kind || 'photo'),
    channel: String(routeJson.channel || cfg.mediaChannelSlug),
    spaceId: routeJson.spaceId != null ? String(routeJson.spaceId) : undefined,
    portalBaseUrl: base,
    title: String(routeJson.title || filename),
    extracted: routeJson.extracted ?? null,
    sourceTime, sourceClock,
    syncedAt: new Date().toISOString(),
  }
  appendSyncLog(record)
  return record
}

/** 1-tap camera snap → R2 upload → Gemini Flash auto-route (#receipts vs #media). */
export async function quickSnapAndRoute(): Promise<SyncedPhotoRecord> {
  const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera')
  const photo = await Camera.getPhoto({
    quality: 82,
    width: 1600,
    resultType: CameraResultType.Base64,
    source: CameraSource.Camera,
    correctOrientation: true,
  })
  if (!photo.base64String) throw new Error('No photo captured')
  const blob = base64ToBlob(photo.base64String, 'image/jpeg')
  const cfg = getCameraSyncConfig()
  const filename = `nimue-snap-${Date.now()}.jpg`
  return uploadAndAutoRouteBlob(blob, filename, undefined, undefined, cfg)
}

export interface FolderSyncSummary {
  scanned: number
  uploaded: number
  skippedWifi?: boolean
  records: SyncedPhotoRecord[]
  errors: string[]
}

/** Scan configured device folders (photos + screenshots, skips videos) and upload/route new items. */
export async function syncCameraFolderNow(opts?: { ignoreWifiCheck?: boolean; maxBatch?: number }): Promise<FolderSyncSummary> {
  // Coalesce concurrent triggers (e.g. background poll + manual tap) so the same
  // file can never be uploaded twice in parallel.
  if (syncInFlightPromise) {
    return syncInFlightPromise
  }
  const run = runCameraFolderSyncInternal(opts).finally(() => {
    syncInFlightPromise = null
  })
  syncInFlightPromise = run
  return run
}

async function runCameraFolderSyncInternal(opts?: { ignoreWifiCheck?: boolean; maxBatch?: number }): Promise<FolderSyncSummary> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Folder sync is available on Android devices.')
  }
  const cfg = getCameraSyncConfig()
  await checkDestination(cfg)
  const granted = await requestCameraSyncPermission()
  if (!granted) {
    throw new Error('Photo library permission is required to scan your camera folder.')
  }

  if (cfg.wifiOnly && !opts?.ignoreWifiCheck) {
    const net = await CameraSyncNative.isOnWifi()
    if (!net.wifi) {
      return { scanned: 0, uploaded: 0, skippedWifi: true, records: [], errors: [] }
    }
  }

  const uploadedIds=[...getUploadedIds()].filter(k=>/^[0-9]+$/.test(k))
  const limit=opts?.maxBatch ?? 10
  let batchEnd=Infinity
  function trackBatch(items:{dateAddedMs:number}[]) {
    if(items.length>=limit) batchEnd=Math.min(batchEnd,items[items.length-1].dateAddedMs)
  }
  const camScan = await CameraSyncNative.scanNewPhotos({
    folder: cfg.folder || 'DCIM/Camera',
    sinceMs: cfg.lastSyncedMs,
    limit, uploadedIds, omitScreenshots:!cfg.syncScreenshots,
  })
  trackBatch(camScan.photos)
  const seenScanIds = new Set<string>()
  const combined: Array<{ item: (typeof camScan.photos)[number]; isScreenshot: boolean }> = []
  for (const item of camScan.photos || []) {
    if (seenScanIds.has(item.id)) continue
    seenScanIds.add(item.id)
    const isShotByName = /^screenshot[_-]/i.test(item.displayName || '') || /screenshots/i.test(item.folder || '')
    if (!isShotByName || cfg.syncScreenshots) combined.push({ item, isScreenshot: isShotByName })
  }

  if (cfg.syncScreenshots) {
    const primaryShotFolder = cfg.screenshotsFolder || 'DCIM/Screenshots'
    let shotScan = await CameraSyncNative.scanNewPhotos({
      folder: primaryShotFolder,
      sinceMs: cfg.lastSyncedMs,
      limit, uploadedIds, omitScreenshots:!cfg.syncScreenshots,
    }).catch(() => ({ photos: [] }))
    if ((!shotScan.photos || shotScan.photos.length === 0) && primaryShotFolder === 'DCIM/Screenshots') {
      shotScan = await CameraSyncNative.scanNewPhotos({
        folder: 'Pictures/Screenshots',
        sinceMs: cfg.lastSyncedMs,
        limit, uploadedIds, omitScreenshots:!cfg.syncScreenshots,
      }).catch(() => ({ photos: [] }))
    }
    trackBatch(shotScan.photos)
    for (const item of shotScan.photos || []) {
      if (seenScanIds.has(item.id)) continue
      seenScanIds.add(item.id)
      combined.push({ item, isScreenshot: true })
    }
  }

  const uploadedSet = getUploadedIds()
  const candidates = combined.filter(({ item }) => {
    const keys = dedupeKeysFor(item)
    return !keys.some((k) => uploadedSet.has(k) || inFlightKeys.has(k))
  })
  const records: SyncedPhotoRecord[] = []
  const errors: string[] = []
  let newestMs = cfg.lastSyncedMs

  for (const { item, isScreenshot } of candidates) {
    const keys = dedupeKeysFor(item)
    if (keys.some((k) => inFlightKeys.has(k) || getUploadedIds().has(k))) continue
    for (const k of keys) inFlightKeys.add(k)
    try {
      const img = await CameraSyncNative.readPhotoBase64({ id: item.id, maxEdge: 1600, quality: 82 })
      const blob = base64ToBlob(img.base64, img.mimeType || 'image/jpeg')
      const rec = await uploadAndAutoRouteBlob(
        blob,
        item.displayName || `${isScreenshot ? 'screenshot' : 'camera'}-${item.id}.jpg`,
        img.width,
        img.height,
        cfg,
        isScreenshot,
        item,
      )
      markUploadedItem(item)
      records.push(rec)
      if (item.dateAddedMs > newestMs) newestMs = item.dateAddedMs
    } catch (e) {
      errors.push(`${item.displayName}: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      for (const k of keys) inFlightKeys.delete(k)
    }
  }

  if (records.length > 0 && errors.length === 0) {
    if (sameTarget(cfg)) saveCameraSyncConfig({ lastSyncedMs: Math.min(newestMs,batchEnd) })
  }

  return {
    scanned: combined.length,
    uploaded: records.length,
    records,
    errors,
  }
}

/** 1-tap Photoblog Draft Compiler — turns today's non-receipt photos into a Draft Post. */
export async function compileTodaysPhotoblog(topic?: string): Promise<{
  title: string
  photoCount: number
  channelUsed: string
  postId: string | number
  editUrl: string
}> {
  const token = getAuthToken()
  if (!token) throw new Error('Sign in first to draft a photoblog.')
  const cfg = getCameraSyncConfig()
  await checkDestination(cfg)
  const base = cfg.targetBaseUrl.replace(/\/$/, '')
  const res = await fetch(`${base}/api/media-ops/compile-photoblog`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `JWT ${token}`,
    },
    body: JSON.stringify({
      ...(cfg.targetTenantId != null ? { tenantId: cfg.targetTenantId } : {}),
      cameraSync:true, syncSpaceId:cfg.syncSpaceId,
      channelSlug: cfg.mediaChannelSlug || 'photos',
      topic: topic?.trim() || undefined,
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json?.ok) {
    throw new Error(json?.error || `Could not draft photoblog (HTTP ${res.status})`)
  }
  return {
    title: String(json.title || 'Photo Journal Draft'),
    photoCount: Number(json.photoCount ?? 0),
    channelUsed: String(json.channelUsed || cfg.mediaChannelSlug || 'photos'),
    postId: json.postId,
    editUrl: String(json.editUrl || ''),
  }
}

export interface PortalMediaUsage {
  plan: string
  exempt: boolean
  storage: {
    usedBytes: number
    limitBytes: number | null
    maxFileBytes: number
    fileCount: number
  }
  aiVision: {
    used: number
    limit: number | null
    remaining: number | null
    month: string
  }
  photoblogAllowed: boolean
}

/** Fetch live storage + AI Vision quota snapshot for the target portal. */
export async function fetchPortalMediaUsage(): Promise<PortalMediaUsage | null> {
  const token = getAuthToken()
  if (!token) return null
  const cfg = getCameraSyncConfig()
  const base = cfg.targetBaseUrl.replace(/\/$/, '')
  if (!sameTarget(cfg)) return null
  const q = cfg.targetTenantId != null ? `?tenantId=${encodeURIComponent(String(cfg.targetTenantId))}` : ''
  try {
    const res = await fetch(`${base}/api/media-ops/usage${q}`, {
      headers: { Authorization: `JWT ${token}` },
    })
    if (!res.ok) return null
    const json = await res.json()
    return json?.ok ? (json as PortalMediaUsage) : null
  } catch {
    return null
  }
}
