'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {TripBook} from '@/components/TripBook'
import { PortalRibbon } from '@/components/PortalRibbon'
import { getAuthToken, setCurrentEnterprise } from '@/lib/payload-client'
import {
  isIapSupported,
  loadIapPlanOptions,
  purchaseIapPlan,
  restoreIapPurchases,
  type IapPlanOption,
} from '@/lib/iap'
import { cameraDirectory, type SyncChannel, type MyPortal } from '@/lib/portals'
import {
  compileTodaysPhotoblog,
  fetchPortalMediaUsage,
  getCameraSyncConfig,
  getSyncLog,
  listDevicePhotoFolders,
  quickSnapAndRoute,
  saveCameraSyncConfig,
  syncCameraFolderNow,
  type CameraSyncConfig,
  type PortalMediaUsage,
  type SyncedPhotoRecord,
} from '@/lib/cameraSync'

function formatBytesShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function CameraSyncPage() {
  const router = useRouter()
  const [cfg, setCfg] = useState<CameraSyncConfig | null>(null)
  const [portals, setPortals] = useState<MyPortal[]>([])
  const [portalsLoaded, setPortalsLoaded] = useState(false)
  const [portalChannels, setPortalChannels] = useState<SyncChannel[]>([])
  const [uid,setUid]=useState(0)
  const [choice,setChoice]=useState('')
  const [channelOwner,setChannelOwner]=useState('')
  const [digest,setDigest]=useState('')
  const [draft,setDraft]=useState('')
  const [problem,setProblem]=useState('')
  const [retry,setRetry]=useState(0)
  const [folders, setFolders] = useState<Array<{ path: string; count: number }>>([])
  const [log, setLog] = useState<SyncedPhotoRecord[]>([])
  const [usage, setUsage] = useState<PortalMediaUsage | null>(null)
  const [iapOptions, setIapOptions] = useState<IapPlanOption[]>([])
  const [iapOpen, setIapOpen] = useState(false)
  const [busy, setBusy] = useState<'none' | 'snap' | 'sync' | 'folders' | 'photoblog' | 'iap'>('none')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [lastResult, setLastResult] = useState<SyncedPhotoRecord | null>(null)

  const refreshUsage = () => {
    void fetchPortalMediaUsage().then(setUsage)
  }

  useEffect(() => {
    const initial = getCameraSyncConfig()
    setCfg(initial)
    let live=true
    setProblem('')
    setPortalsLoaded(false)
    cameraDirectory().then(({sites,userId})=>{
      if (!live) return
      const owned=sites.filter(s=>s.role==='owner')
      setUid(userId)
      setPortals(owned)
      const saved=owned.find(p=>initial.syncUserId===userId && p.baseUrl===initial.targetBaseUrl && String(p.tenantId)===String(initial.targetTenantId))
      const created=sessionStorage.getItem('nimue.newPortal')
      if (saved) {
        setChoice(saved.baseUrl)
        setLog(getSyncLog().filter(item=>owned.some(p=>p.baseUrl===item.portalBaseUrl)))
        refreshUsage()
      } else setChoice(owned.find(p=>String(p.tenantId)===created)?.baseUrl || '')
      setPortalsLoaded(true)
    }).catch(e=>{if(live)setProblem(e.message)})
    return ()=>{live=false}
  }, [retry])

  const selected=portals.find(p=>p.baseUrl===choice)
  useEffect(()=>{
    let live=true
    setPortalChannels([])
    setChannelOwner('')
    setDigest('')
    setProblem('')
    if (!selected?.tenantId) return
    cameraDirectory(selected.tenantId).then(async ({channels,userId})=>{
      if (!live) return
      if (userId!==uid) throw Error('Your account changed. Please reconnect.')
      setPortalChannels(channels)
      setChannelOwner(selected.baseUrl)
      if(!channels.length)return
      const response=await fetch(selected.baseUrl+'/api/spaces-ops/email-prefs?spaceId='+channels[0].spaceId,
        {headers:{Authorization:'JWT '+getAuthToken()},cache:'no-store',redirect:'error'}).catch(()=>null)
      if(response?.ok){
        const data=await response.json()
        if(live) setDigest(data.mode)
      }
    }).catch(e=>{if(live)setProblem(e.message)})
    return ()=>{live=false}
  },[selected,uid])

  async function changeDigest(mode:string) {
    if(!selected || !portalChannels.length || channelOwner!==choice) return
    try {
      const response=await fetch(choice+'/api/spaces-ops/email-prefs',{method:'POST',redirect:'error',
        headers:{Authorization:'JWT '+getAuthToken(),'Content-Type':'application/json'},
        body:JSON.stringify({spaceId:portalChannels[0].spaceId,mode})})
      if(!response.ok) throw Error()
      setDigest(mode)
      setStatusMsg('My Nimue email preference saved.')
    } catch {setErr('Could not save your email preference. Try again.')}
  }

  function updateCfg(patch: Partial<CameraSyncConfig>) {
    const next = saveCameraSyncConfig(patch)
    setCfg(next)
    if (patch.targetBaseUrl !== undefined || patch.targetTenantId !== undefined) {
      refreshUsage()
    }
  }

  async function handleLoadFolders() {
    setBusy('folders')
    setErr(null)
    try {
      const f = await listDevicePhotoFolders()
      setFolders(f)
      setStatusMsg(`Found ${f.length} photo folder${f.length === 1 ? '' : 's'} on device.`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('none')
    }
  }

  async function handleQuickSnap() {
    setBusy('snap')
    setErr(null)
    setStatusMsg('Capturing & analyzing photo…')
    try {
      const rec = await quickSnapAndRoute()
      setLastResult(rec)
      setLog(getSyncLog().filter(item=>portals.some(p=>p.baseUrl===item.portalBaseUrl)))
      refreshUsage()
      setStatusMsg(`Routed "${rec.title}" → #${rec.channel}`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(msg)) setErr(msg)
      setStatusMsg(null)
    } finally {
      setBusy('none')
    }
  }

  async function handleOpenSyncedChannel(item: SyncedPhotoRecord) {
    setErr(null)
    try {
      const portal=portals.find(p=>p.baseUrl===item.portalBaseUrl)
      const spaceId=item.spaceId
      if (!portal || !spaceId) {setErr('This entry has no verified portal or space.');return}
      setCurrentEnterprise(portal)
      const q = new URLSearchParams({
        space: spaceId,
        channel: item.channel,
        name: item.channel,
      })
      router.push(`/chat?${q.toString()}`)
    } catch {
      router.push('/spaces')
    }
  }

  async function handleOpenUpgrade() {
    if (!isIapSupported()) {
      router.push('/plans')
      return
    }
    setBusy('iap')
    setErr(null)
    try {
      const opts = await loadIapPlanOptions({
        tenantId: cfg?.targetTenantId,
        portalSlug: cfg?.targetPortalName,
      })
      if (opts.length === 0) {
        router.push('/plans')
        return
      }
      setIapOptions(opts)
      setIapOpen(true)
    } catch {
      router.push('/plans')
    } finally {
      setBusy('none')
    }
  }

  async function handleBuyPlan(opt: IapPlanOption) {
    setBusy('iap')
    setErr(null)
    try {
      await purchaseIapPlan(opt, {
        tenantId: cfg?.targetTenantId,
        portalSlug: cfg?.targetPortalName,
      })
      setIapOpen(false)
      setStatusMsg(`Subscribed to ${opt.title}! Syncing your portal plan…`)
      setTimeout(refreshUsage, 2000)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (!/cancel/i.test(msg)) setErr(msg)
    } finally {
      setBusy('none')
    }
  }

  async function handleRestorePlans() {
    setBusy('iap')
    setErr(null)
    try {
      const res = await restoreIapPurchases({
        tenantId: cfg?.targetTenantId,
        portalSlug: cfg?.targetPortalName,
      })
      setStatusMsg(
        res.activeEntitlements.length > 0
          ? `Restored active plan (${res.activeEntitlements.join(', ')}).`
          : 'No prior Google Play subscriptions found for this account.',
      )
      setTimeout(refreshUsage, 1500)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('none')
    }
  }

  async function handleDraftPhotoblog() {
    setBusy('photoblog')
    setErr(null)
    setStatusMsg('Compiling today’s non-receipt photos into a draft post…')
    try {
      const res = await compileTodaysPhotoblog()
      if (res.editUrl && cfg) {
        const target=new URL(res.editUrl,cfg.targetBaseUrl)
        if (target.origin===cfg.targetBaseUrl) setDraft(target.href)
      }
      setStatusMsg(`Created draft "${res.title}" (${res.photoCount} photos from #${res.channelUsed})!`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setStatusMsg(null)
    } finally {
      setBusy('none')
    }
  }

  async function handleSyncNow(ignoreWifi = false) {
    setBusy('sync')
    setErr(null)
    setStatusMsg('Scanning camera folder (photos only)…')
    try {
      const res = await syncCameraFolderNow({ ignoreWifiCheck: ignoreWifi, maxBatch: 10 })
      setLog(getSyncLog().filter(item=>portals.some(p=>p.baseUrl===item.portalBaseUrl)))
      setCfg(getCameraSyncConfig())
      refreshUsage()
      if (res.skippedWifi) {
        setStatusMsg('Skipped — Wi-Fi Only is enabled. Connect to Wi-Fi or tap "Sync Over Cellular".')
      } else if (res.uploaded === 0) {
        setStatusMsg(`Scanned ${res.scanned} recent photo${res.scanned === 1 ? '' : 's'} — all already synced!`)
      } else {
        setStatusMsg(`Synced ${res.uploaded} new photo${res.uploaded === 1 ? '' : 's'} to ${cfg?.targetPortalName || 'your portal'}!`)
        if (res.records[0]) setLastResult(res.records[0])
      }
      if (res.errors.length) setErr(res.errors.join(' · '))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setStatusMsg(null)
    } finally {
      setBusy('none')
    }
  }

  if (!cfg) return null

  const ownedPortals=portals
  const needsOwnPortal=portalsLoaded && !ownedPortals.length
  const samePortal=!!selected && cfg.syncUserId===uid && cfg.targetBaseUrl===choice && String(cfg.targetTenantId)===String(selected.tenantId)
  const ready=!!portalChannels.length && !!selected && channelOwner===choice && cfg.targetBaseUrl===choice && cfg.syncUserId===uid &&
    String(cfg.targetTenantId)===String(selected.tenantId) && cfg.syncSpaceId===portalChannels[0]?.spaceId

  const channelOptions = (fallbackSlug: string) => {
    const slugs = new Set(portalChannels.map((c) => c.slug.toLowerCase()))
    const opts = portalChannels.map((c) => ({
      slug: c.slug,
      label: `${c.name} · #${c.slug}${c.spaceName ? ` (${c.spaceName})` : ''}`,
    }))
    if (!slugs.has(fallbackSlug.toLowerCase())) {
      opts.unshift({ slug: fallbackSlug, label: `#${fallbackSlug} (My Nimue · auto-create)` })
    }
    return opts
  }

  return (
    <main style={{ minHeight: '100dvh', padding: 'calc(4.4rem + env(safe-area-inset-top)) 1rem 3rem', maxWidth: 620, margin: '0 auto' }}>
      <PortalRibbon backHref="/" />

      <header style={{ marginBottom: '1rem' }}>
        <h1 style={{ fontSize: '1.45rem', letterSpacing: '0.18em', fontWeight: 700, color: 'var(--lcars-amber)', textShadow: '0 0 14px rgba(245,166,35,0.3)' }}>
          SNAP &amp; CAMERA SYNC
        </h1>
        <p style={{ marginTop: 4, fontSize: '0.72rem', lineHeight: 1.5, color: 'var(--lcars-text-muted)' }}>
          Choose where your photos go. Leo can sort receipts, read odometers and prepare a photo post for your review. Switching the portal you browse leaves sync unchanged.
        </p>
      </header>

      {selected&&<TripBook origin={selected.baseUrl.replace(/\/$/,'')} token={getAuthToken} expectedSite={Number(selected.tenantId)}/>}
      {/* Zero-Portal Onboarding Gate */}
      {needsOwnPortal && (
        <section
          style={{
            marginBottom: 16,
            padding: '1.1rem',
            borderRadius: 16,
            border: '1px solid rgba(245,166,35,0.55)',
            background: 'rgba(245,166,35,0.09)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ fontSize: '0.64rem', fontWeight: 800, letterSpacing: '0.16em', color: 'var(--lcars-amber)' }}>
            ✦ UNLOCK PRIVATE AUTO-SYNC
          </div>
          <div style={{ fontSize: '0.82rem', lineHeight: 1.5, color: '#eef2ff' }}>
            Create <strong>your own Guardian Angel portal</strong> to organize incoming photos and prepare posts. Return here to confirm where they go.
          </div>
          <button
            type="button"
            onClick={() => router.push('/start')}
            style={{
              width: '100%',
              padding: '0.85rem 1rem',
              borderRadius: 999,
              border: 'none',
              background: 'var(--lcars-amber)',
              color: '#0a0a14',
              fontSize: '0.78rem',
              fontWeight: 800,
              letterSpacing: '0.14em',
              cursor: 'pointer',
            }}
          >
            + CREATE MY FREE GUARDIAN ANGEL PORTAL →
          </button>
        </section>
      )}

      <section style={{display:'grid',gap:12,padding:16,background:'#101e31',borderRadius:18,marginBottom:16}}>
        <strong>1 · Choose one photo destination</strong>
        {problem ? <div role="alert">{problem} <button onClick={()=>setRetry(n=>n+1)}>Retry</button></div> :
          !portalsLoaded ? <p>Checking your portals…</p> : null}
        {!!portals.length && <>
          <select aria-label="Photo destination" disabled={busy!=='none'} value={choice} style={inp}
            onChange={e=>{setChoice(e.target.value);setDraft('');setStatusMsg(null)}}>
            <option value="">Choose a portal you own</option>
            {ownedPortals.map(p=><option key={p.baseUrl} value={p.baseUrl}>{p.name} · {p.baseUrl.split('//')[1]}</option>)}
          </select>
          {cfg.syncUserId===uid && <small>Saved destination · {cfg.targetPortalName} · {cfg.enabled?'Auto-sync on':'Auto-sync off'}</small>}
          {selected && channelOwner===choice && !ready &&
            <button disabled={busy!=='none'} style={{...inp,cursor:'pointer'}} onClick={async()=>{
              setBusy('sync')
              const token=getAuthToken()
              try{
                const {channels,userId}=await cameraDirectory(selected.tenantId,true)
                if(token!==getAuthToken()||userId!==uid||!channels.length||channels.some(c=>c.spaceId!==channels[0].spaceId))
                  throw Error('Your account or destination changed. Try again.')
                sessionStorage.removeItem('nimue.newPortal')
                updateCfg({targetBaseUrl:choice,targetTenantId:selected.tenantId,targetPortalName:selected.name,
                  syncUserId:uid,syncSpaceId:channels[0].spaceId,enabled:false,
                  ...(!samePortal?{wifiOnly:true,syncScreenshots:false,mediaChannelSlug:'photos',receiptsChannelSlug:'receipts',
                    screenshotsChannelSlug:'screenshots',lastSyncedMs:Date.now()}:{} )})
                setPortalChannels(channels)
                setLastResult(null)
                setStatusMsg('My Nimue is ready. Review your channels and turn on sync.')
                setRetry(n=>n+1)
              }catch(e){setProblem(e instanceof Error?e.message:'Could not prepare My Nimue.')}
              finally{setBusy('none')}
            }}>Use My Nimue on {selected.name} · {samePortal?'keep sync history':'new photos only'}</button>}
          {!ready && <small>Saving a destination pauses automatic sync. Your previous uploads stay where they are.</small>}
        </>}
        {ready && selected && <>
          <strong>2 · My Nimue channels</strong>
          {([['Photos','mediaChannelSlug'],['Receipts','receiptsChannelSlug'],['Screenshots','screenshotsChannelSlug']] as const).map(([title,key])=>
            <label key={key}>{title}
              <select disabled={busy!=='none'} style={inp} value={cfg[key]} onChange={e=>updateCfg({[key]:e.target.value})}>
                {channelOptions(cfg[key] || 'screenshots').map(o=><option value={o.slug} key={o.slug}>{o.label}</option>)}
              </select>
              <button style={{color:'#a8ddff',background:'transparent',minHeight:42}} onClick={()=>{
                setCurrentEnterprise(selected)
                router.push('/media?space='+cfg.syncSpaceId+'&channel='+encodeURIComponent(cfg[key] || 'screenshots')+'&name='+encodeURIComponent(title))
              }}>View #{cfg[key]} in Nimue →</button>
            </label>)}
          <details style={{padding:12,border:'1px solid #395671',borderRadius:12}}>
            <summary>My suitcase · review your sync history</summary>
            {portalChannels.map(c=><p key={c.slug}>#{c.slug} · {c.messages??0} messages · {c.originals??0} linked files · {c.owned??0} verified uploads</p>)}
            <small>Counts are per channel. Older files can lack owner records. This preview moves nothing.</small>
            <button type="button" style={{...inp,marginTop:10}} onClick={()=>router.push('/leo?draft='+encodeURIComponent(
              'Review My Nimue channels on '+selected.name+' (portal '+selected.tenantId+', space '+cfg.syncSpaceId+'). Explain the counts and what needs attention. Do not publish or move anything.'
            ))}>Ask Leo about this space →</button>
          </details>
          <strong>3 · Review sync and email</strong>
          <small>New photos go to {selected.name} even while you browse another portal. Private channels can still have other members. Uploaded files may be accessible by direct link.</small>
          <label>My Nimue email
            <select value={digest} style={inp} onChange={e=>void changeDigest(e.target.value)}>
              <option disabled value="">Choose email frequency</option>
              <option value="digest">Daily digest</option><option value="mentions">Mentions</option>
              <option value="all">Every message</option><option value="off">Off</option>
            </select>
          </label>
          <button style={toggleBtn(cfg.enabled)} onClick={()=>updateCfg({enabled:!cfg.enabled})}>{cfg.enabled?'Pause auto-sync':'Enable auto-sync'}</button>
          {draft && <a href={draft} target="_blank" rel="noopener noreferrer">Review draft on {selected.name} →</a>}
        </>}
      </section>
      {ready && <>
      {/* Store-compliant Plan & Usage Meter */}
      {usage && (
        <section
          style={{
            marginBottom: 14,
            padding: '0.8rem 0.9rem',
            borderRadius: 14,
            border: '1px solid rgba(153,204,255,0.22)',
            background: 'rgba(17,17,34,0.75)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.14em' }}>
            <span style={{ color: 'var(--lcars-amber)' }}>
              PLAN: {usage.plan.toUpperCase()}{usage.exempt ? ' · UNLIMITED' : ''}
            </span>
            <span style={{ color: 'var(--lcars-blue)' }}>
              AI SCANS: {usage.aiVision.used}{usage.aiVision.limit != null ? ` / ${usage.aiVision.limit}` : ' / ∞'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: '#dce4ff' }}>
            <span>
              Storage: <strong>{formatBytesShort(usage.storage.usedBytes)}</strong>
              {usage.storage.limitBytes != null ? ` / ${formatBytesShort(usage.storage.limitBytes)}` : ' (unlimited)'}
            </span>
            <span style={{ color: 'var(--lcars-text-muted)' }}>
              {usage.storage.fileCount} files
            </span>
          </div>
          {usage.storage.limitBytes != null && (
            <div style={{ height: 5, width: '100%', borderRadius: 999, background: 'rgba(255,255,255,0.1)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, Math.max(2, (usage.storage.usedBytes / usage.storage.limitBytes) * 100))}%`,
                  background:
                    usage.storage.usedBytes / usage.storage.limitBytes > 0.9
                      ? 'var(--lcars-red)'
                      : 'var(--lcars-green)',
                }}
              />
            </div>
          )}
          {!usage.exempt && usage.plan === 'free' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.64rem', color: 'var(--lcars-text-muted)', lineHeight: 1.4 }}>
                Starter plan includes 100 MB storage &amp; 5 AI receipt scans/month.
                {isIapSupported()
                  ? ' Upgrade via Google Play to unlock 5 GB+ storage, 300+ AI scans, and the AI Photoblog Compiler.'
                  : ' Manage your portal plan in your account for expanded allowances.'}
              </div>
              {isIapSupported() && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={busy !== 'none'}
                    onClick={() => void handleOpenUpgrade()}
                    style={{
                      padding: '0.42rem 0.85rem',
                      borderRadius: 999,
                      border: 'none',
                      background: 'var(--lcars-amber)',
                      color: '#0a0a14',
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      letterSpacing: '0.12em',
                      cursor: busy !== 'none' ? 'default' : 'pointer',
                    }}
                  >
                    {busy === 'iap' ? 'LOADING…' : '★ UPGRADE PLAN'}
                  </button>
                  <button
                    type="button"
                    disabled={busy !== 'none'}
                    onClick={() => void handleRestorePlans()}
                    style={{
                      padding: '0.42rem 0.75rem',
                      borderRadius: 999,
                      border: '1px solid rgba(153,204,255,0.35)',
                      background: 'transparent',
                      color: 'var(--lcars-blue)',
                      fontSize: '0.6rem',
                      fontWeight: 700,
                      letterSpacing: '0.1em',
                      cursor: busy !== 'none' ? 'default' : 'pointer',
                    }}
                  >
                    RESTORE
                  </button>
                </div>
              )}
              {iapOpen && iapOptions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                  {iapOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={busy !== 'none'}
                      onClick={() => void handleBuyPlan(opt)}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.6rem 0.8rem',
                        borderRadius: 10,
                        border: '1px solid rgba(245,166,35,0.45)',
                        background: 'rgba(245,166,35,0.1)',
                        color: '#eef2ff',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: busy !== 'none' ? 'default' : 'pointer',
                      }}
                    >
                      <span>{opt.title}</span>
                      <span style={{ color: 'var(--lcars-amber)' }}>{opt.priceString}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 1-Tap Quick-Snap CTA */}
      <button
        type="button"
        disabled={busy !== 'none'}
        onClick={() => void handleQuickSnap()}
        style={{
          width: '100%',
          padding: '0.95rem 1.2rem',
          borderRadius: 999,
          border: 'none',
          background: busy === 'snap' ? 'rgba(245,166,35,0.45)' : 'var(--lcars-amber)',
          color: '#0a0a14',
          fontSize: '0.82rem',
          fontWeight: 700,
          letterSpacing: '0.16em',
          cursor: busy !== 'none' ? 'default' : 'pointer',
          marginBottom: 8,
        }}
      >
        {busy === 'snap' ? '⟳ UPLOADING & ANALYZING…' : '📷 SNAP RECEIPT / PHOTO NOW'}
      </button>

      <button
        type="button"
        disabled={busy !== 'none'}
        onClick={() => void handleDraftPhotoblog()}
        style={{
          width: '100%',
          padding: '0.72rem 1rem',
          borderRadius: 999,
          border: '1px solid var(--lcars-lavender)',
          background: 'rgba(204,153,204,0.12)',
          color: 'var(--lcars-lavender)',
          fontSize: '0.7rem',
          fontWeight: 700,
          letterSpacing: '0.14em',
          cursor: busy !== 'none' ? 'default' : 'pointer',
          marginBottom: 12,
        }}
      >
        {busy === 'photoblog' ? '⟳ DRAFTING PHOTOBLOG…' : '📝 DRAFT TODAY’S PHOTOBLOG'}
      </button>

      {statusMsg && (
        <div style={{ marginBottom: 10, padding: '0.65rem 0.85rem', borderRadius: 12, border: '1px solid rgba(34,204,136,0.35)', background: 'rgba(34,204,136,0.1)', color: 'var(--lcars-green)', fontSize: '0.76rem' }}>
          {statusMsg}
        </div>
      )}
      {err && (
        <div style={{ marginBottom: 10, padding: '0.65rem 0.85rem', borderRadius: 12, border: '1px solid rgba(255,90,90,0.4)', background: 'rgba(255,60,60,0.1)', color: '#ffb4b4', fontSize: '0.76rem' }}>
          {err}
        </div>
      )}

      {lastResult && (
        <button
          type="button"
          onClick={() => void handleOpenSyncedChannel(lastResult)}
          style={{ width: '100%', textAlign: 'left', marginBottom: 14, padding: '0.85rem', borderRadius: 14, border: '1px solid rgba(245,166,35,0.45)', background: 'rgba(17,17,34,0.85)', display: 'flex', flexDirection: 'column', gap: 4, cursor: 'pointer' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.14em', color: 'var(--lcars-amber)' }}>
            <span>LAST ROUTED · #{lastResult.channel.toUpperCase()} ({lastResult.kind.toUpperCase()})</span>
            <span>OPEN CHANNEL →</span>
          </div>
          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#eef2ff' }}>{lastResult.title}</div>
          {lastResult.extracted && Object.keys(lastResult.extracted).length > 0 && (
            <div style={{ fontSize: '0.72rem', color: 'var(--lcars-blue)' }}>
              {Object.entries(lastResult.extracted)
                .filter(([, v]) => Boolean(v))
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </div>
          )}
        </button>
      )}

      {/* Auto-Sync Settings Card */}
      <section style={{ padding: '1rem', borderRadius: 14, border: '1px solid rgba(153,204,255,0.22)', background: 'rgba(17,17,34,0.72)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.18em', color: 'var(--lcars-blue)' }}>
          CAMERA FOLDER SYNC SETTINGS (PHOTOS ONLY)
        </div>

        {/* Toggles */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" onClick={() => updateCfg({ wifiOnly: !cfg.wifiOnly })} style={toggleBtn(cfg.wifiOnly)}>
            {cfg.wifiOnly ? '● WI-FI ONLY' : '○ WI-FI + CELLULAR'}
          </button>
          <button type="button" onClick={() => updateCfg({ smartRouting: !cfg.smartRouting })} style={toggleBtn(cfg.smartRouting)}>
            {cfg.smartRouting ? '● AI RECEIPT ROUTING' : '○ ALL TO PHOTOS'}
          </button>
          <button type="button" onClick={() => updateCfg({ syncScreenshots: !cfg.syncScreenshots })} style={toggleBtn(cfg.syncScreenshots)}>
            {cfg.syncScreenshots ? '● SCREENSHOTS SYNC' : '○ SCREENSHOTS OFF'}
          </button>
        </div>

        {/* Source Folder */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={lbl}>SOURCE FOLDER ON DEVICE</label>
            <button
              type="button"
              disabled={busy !== 'none'}
              onClick={() => void handleLoadFolders()}
              style={{ background: 'transparent', border: 'none', color: 'var(--lcars-amber)', fontSize: '0.6rem', fontWeight: 700, letterSpacing: '0.1em', cursor: 'pointer' }}
            >
              {busy === 'folders' ? 'SCANNING…' : '↻ SCAN FOLDERS'}
            </button>
          </div>
          {folders.length > 0 ? (
            <select
              value={cfg.folder}
              onChange={(e) => updateCfg({ folder: e.target.value })}
              style={inp}
            >
              {folders.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path} ({f.count} photos)
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={cfg.folder}
              onChange={(e) => updateCfg({ folder: e.target.value })}
              placeholder="DCIM/Camera"
              style={inp}
            />
          )}
        </div>

        {/* Screenshots Folder & Channel (My Nimue) */}
        {cfg.syncScreenshots && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <label style={lbl}>SCREENSHOTS FOLDER</label>
              <input
                type="text"
                value={cfg.screenshotsFolder}
                onChange={(e) => updateCfg({ screenshotsFolder: e.target.value })}
                placeholder="DCIM/Screenshots"
                style={inp}
              />
            </div>
          </div>
        )}

        {/* Sync Date Cutoff Filter (protects old SD card archives) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={lbl}>
            SYNC FROM DATE CUTOFF (IGNORES OLDER ARCHIVES)
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[
              { label: 'NEW ONLY (NOW)', ms: () => Date.now() },
              { label: 'LAST 24H', ms: () => Date.now() - 24 * 60 * 60 * 1000 },
              { label: '7 DAYS', ms: () => Date.now() - 7 * 24 * 60 * 60 * 1000 },
              { label: '30 DAYS', ms: () => Date.now() - 30 * 24 * 60 * 60 * 1000 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => updateCfg({ lastSyncedMs: p.ms() })}
                style={toggleBtn(false)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="date"
              value={new Date(cfg.lastSyncedMs || Date.now()).toISOString().slice(0, 10)}
              onChange={(e) => {
                const parsed = Date.parse(`${e.target.value}T00:00:00`)
                if (Number.isFinite(parsed)) updateCfg({ lastSyncedMs: parsed })
              }}
              style={{ ...inp, width: 'auto', flex: '0 0 auto' }}
            />
            <span style={{ fontSize: '0.62rem', color: 'var(--lcars-text-muted)' }}>
              Skipping photos older than {new Date(cfg.lastSyncedMs || Date.now()).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Sync Actions */}
        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button
            type="button"
            disabled={busy !== 'none'}
            onClick={() => void handleSyncNow(false)}
            style={{
              flex: 1,
              padding: '0.75rem',
              borderRadius: 999,
              border: 'none',
              background: 'var(--lcars-green)',
              color: '#0a0a14',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              cursor: busy !== 'none' ? 'default' : 'pointer',
            }}
          >
            {busy === 'sync' ? '⟳ SYNCING…' : '↻ SYNC FOLDER NOW'}
          </button>
          <button
            type="button"
            onClick={() => updateCfg({ lastSyncedMs: Date.now() - 24 * 60 * 60 * 1000 })}
            title="Reset scan window to last 24 hours"
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: 999,
              border: '1px solid rgba(153,204,255,0.3)',
              background: 'transparent',
              color: 'var(--lcars-blue)',
              fontSize: '0.62rem',
              fontWeight: 700,
              letterSpacing: '0.1em',
              cursor: 'pointer',
            }}
          >
            24H WINDOW
          </button>
        </div>
      </section>

      {/* Recent Synced History */}
      {log.length > 0 && (
        <section style={{ marginTop: 18 }}>
          <div style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.18em', color: 'var(--lcars-text-muted)', marginBottom: 8 }}>
            RECENTLY SYNCED ({log.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {log.slice(0, 15).map((item, idx) => (
              <button
                key={`${item.id}-${idx}`}
                type="button"
                onClick={() => void handleOpenSyncedChannel(item)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '0.7rem 0.85rem',
                  borderRadius: 12,
                  border: '1px solid rgba(153,204,255,0.22)',
                  background: 'rgba(17,17,34,0.68)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#eef2ff' }}>{item.title}</span>
                  <span style={{ fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.1em', color: item.channel === cfg.receiptsChannelSlug ? 'var(--lcars-green)' : 'var(--lcars-blue)', whiteSpace: 'nowrap' }}>
                    #{item.channel} →
                  </span>
                </div>
                <div style={{ fontSize: '0.62rem', color: 'var(--lcars-text-muted)' }}>
                  {item.kind} · {item.sourceClock || "synced"} {new Date(item.sourceTime || item.syncedAt).toLocaleString()}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
      </>}
    </main>
  )
}

function toggleBtn(on: boolean): React.CSSProperties {
  return {
    padding: '0.38rem 0.72rem',
    borderRadius: 999,
    fontSize: '0.6rem',
    fontWeight: 700,
    letterSpacing: '0.1em',
    border: `1px solid ${on ? 'var(--lcars-green)' : 'rgba(153,204,255,0.28)'}`,
    background: on ? 'rgba(34,204,136,0.15)' : 'rgba(10,10,20,0.65)',
    color: on ? 'var(--lcars-green)' : 'var(--lcars-text-muted)',
    cursor: 'pointer',
  }
}

const lbl: React.CSSProperties = {
  display: 'block',
  fontSize: '0.56rem',
  fontWeight: 700,
  letterSpacing: '0.14em',
  color: 'var(--lcars-text-muted)',
  marginBottom: 4,
}

const inp: React.CSSProperties = {
  width: '100%',
  padding: '0.6rem 0.75rem',
  borderRadius: 10,
  border: '1px solid rgba(153,204,255,0.28)',
  background: 'rgba(10,10,20,0.85)',
  color: '#eef2ff',
  fontSize: '0.84rem',
}
