'use client'

import { experiences, type Experience } from '@/components/Interactive/experiences'
import { apiFetch, getCurrentEnterprise, serverUrl } from './payload-client'

export interface TranscriptSegment {
  startSec: number
  text: string
}

export interface PostItem {
  id: string
  slug: string
  title: string
  sourceUrl?: string
  sourceType?: string
  youtubeId: string | null
  durationSeconds?: number | null
  durationLabel?: string | null
  thumbnailUrl: string | null
  date: string | null
  access: string
  categories: string[]
  excerpt: string
  interactive?: Experience[]
  bodyParagraphs: string[]
  transcripts: Array<{ title: string; segments: TranscriptSegment[]; rawText?: string }>
}

const POST_NAV_KEY = 'nimue_post_nav_ids'

/** Persist the currently filtered Posts list order for swipe left/right navigation in /posts/view. */
export function savePostNavList(ids: string[]): void {
  if (typeof window === 'undefined') return
  try {
    const unique = Array.from(new Set(ids.map((id) => String(id).trim()).filter(Boolean)))
    window.sessionStorage.setItem(POST_NAV_KEY, JSON.stringify(unique))
  } catch {
    // Ignore storage quota errors
  }
}

export function getPostNavList(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.sessionStorage.getItem(POST_NAV_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : []
  } catch {
    return []
  }
}

/** Extract an 11-character YouTube video ID from watch, youtu.be, shorts, live, or embed URLs. */
export function extractYouTubeId(url?: string | null): string | null {
  if (!url) return null
  const m =
    url.match(/(?:youtube\.com\/(?:watch\?.*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) ||
    url.match(/[?&]v=([A-Za-z0-9_-]{11})/)
  return m ? m[1] : null
}

function resolveMediaUrl(raw?: string | null): string | null {
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) return raw
  return serverUrl(raw.startsWith('/') ? raw : `/${raw}`)
}

/** Walk a Payload Lexical JSON tree and extract clean readable paragraphs. */
function collectLexicalParagraphs(node: any, out: string[]): void {
  if (!node || typeof node !== 'object') return
  if (node.root) {
    collectLexicalParagraphs(node.root, out)
    return
  }
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'quote' || node.type === 'listitem') {
    const text = collectInlineText(node).trim()
    if (text) out.push(text)
    return
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectLexicalParagraphs(child, out)
  }
}

function collectInlineText(node: any): string {
  if (!node || typeof node !== 'object') return ''
  if (typeof node.text === 'string') return node.text
  if (node.type === 'linebreak') return '\n'
  if (Array.isArray(node.children)) {
    return node.children.map(collectInlineText).join('')
  }
  return ''
}

function parseTranscriptBlock(block: any): { title: string; segments: TranscriptSegment[]; rawText?: string } | null {
  const title = typeof block?.title === 'string' && block.title.trim() ? block.title.trim() : 'Transcript'
  const segments: TranscriptSegment[] = []
  if (Array.isArray(block?.segments)) {
    for (const s of block.segments) {
      const startSec = Number(s?.startSec ?? s?.start ?? s?.offset ?? 0)
      const text = String(s?.text ?? '').trim()
      if (text) segments.push({ startSec: Number.isFinite(startSec) ? Math.max(0, Math.floor(startSec)) : 0, text })
    }
  }
  const rawText = typeof block?.rawText === 'string' && block.rawText.trim() ? block.rawText.trim() : undefined
  if (segments.length === 0 && !rawText) return null
  return { title, segments, rawText }
}

function mapDoc(doc: any): PostItem {
  const sourceUrl = typeof doc?.sourceUrl === 'string' ? doc.sourceUrl : undefined
  const youtubeId = extractYouTubeId(sourceUrl)
  const heroUrl = resolveMediaUrl(doc?.heroImage?.url)
  const metaImg = resolveMediaUrl(doc?.meta?.image?.url)
  const thumbnailUrl =
    heroUrl || metaImg || (youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : null)

  const categories: string[] = Array.isArray(doc?.categories)
    ? doc.categories
        .map((c: any) => (typeof c === 'object' ? c?.title || c?.slug : String(c)))
        .filter(Boolean)
    : []

  const bodyParagraphs: string[] = []
  if (doc?.content) collectLexicalParagraphs(doc.content, bodyParagraphs)

  const transcripts: PostItem['transcripts'] = []
  if (Array.isArray(doc?.layout)) {
    for (const block of doc.layout) {
      if (block?.blockType === 'content' && Array.isArray(block.columns)) {
        for (const col of block.columns) {
          if (col?.richText) collectLexicalParagraphs(col.richText, bodyParagraphs)
        }
      } else if (block?.blockType === 'transcript') {
        const parsed = parseTranscriptBlock(block)
        if (parsed) transcripts.push(parsed)
      }
    }
  }

  const metaDesc = typeof doc?.meta?.description === 'string' ? doc.meta.description.trim() : ''
  const excerpt = metaDesc || bodyParagraphs[0] || ''
  const durationSeconds =
    typeof doc?.durationSeconds === 'number' && Number.isFinite(doc.durationSeconds) && doc.durationSeconds > 0
      ? Math.floor(doc.durationSeconds)
      : null
  const durationLabel =
    (typeof doc?.videoMeta?.durationLabel === 'string' && doc.videoMeta.durationLabel.trim()) ||
    (durationSeconds ? formatTimestamp(durationSeconds) : null)

  return {
    id: String(doc?.id ?? ''),
    slug: String(doc?.slug ?? ''),
    title: String(doc?.title ?? 'Untitled'),
    sourceUrl,
    sourceType: typeof doc?.sourceType === 'string' ? doc.sourceType : undefined,
    youtubeId,
    durationSeconds,
    durationLabel,
    thumbnailUrl,
    date: doc?.publishedAt || doc?.createdAt || null,
    access: String(doc?.access ?? 'public'),
    categories,
    excerpt,
    interactive: experiences(Array.isArray(doc?.layout) ? doc.layout : []),
    bodyParagraphs,
    transcripts,
  }
}

export function formatTimestamp(sec: number): string {
  const total = Math.max(0, Math.floor(sec))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export interface ListPostsResult {
  docs: PostItem[]
  hasNextPage: boolean
  totalDocs: number
  page: number
}

export interface PostCategoryOption {
  id: string
  title: string
  slug: string
}

export async function listPostCategories(): Promise<PostCategoryOption[]> {
  const ent = getCurrentEnterprise()
  const params = new URLSearchParams({ limit: '40', depth: '0', sort: 'title' })
  if (ent.tenantId != null) params.set('where[tenant][equals]', String(ent.tenantId))
  try {
    const res = await apiFetch(`/api/categories?${params.toString()}`)
    if (!res.ok) return []
    const json = await res.json()
    return (Array.isArray(json?.docs) ? json.docs : []).map((d: any) => ({
      id: String(d.id),
      title: String(d.title || d.slug || ''),
      slug: String(d.slug || ''),
    })).filter((c: PostCategoryOption) => c.title)
  } catch {
    return []
  }
}

export async function listPosts(opts: {
  page?: number
  limit?: number
  search?: string
  kind?: 'all' | 'videos' | 'posts'
  categoryId?: string
  sortOrder?: 'newest' | 'oldest'
} = {}): Promise<ListPostsResult> {
  const page = opts.page ?? 1
  const limit = opts.limit ?? 20
  const ent = getCurrentEnterprise()
  const params = new URLSearchParams()
  params.set('limit', String(limit))
  params.set('page', String(page))
  params.set('depth', '1')
  params.set('sort', opts.sortOrder === 'oldest' ? 'createdAt' : '-createdAt')
  if (ent.tenantId != null) {
    params.set('where[tenant][equals]', String(ent.tenantId))
  }
  if (opts.search?.trim()) {
    params.set('where[title][like]', opts.search.trim())
  }
  if (opts.kind === 'videos') {
    params.set('where[sourceType][equals]', 'youtube')
  } else if (opts.kind === 'posts') {
    params.set('where[sourceType][not_equals]', 'youtube')
  }
  if (opts.categoryId) {
    params.set('where[categories][in]', opts.categoryId)
  }

  const res = await apiFetch(`/api/posts?${params.toString()}`)
  if (!res.ok) {
    throw new Error(`Could not load posts (HTTP ${res.status})`)
  }
  const json = await res.json()
  const rawDocs = Array.isArray(json?.docs) ? json.docs : []
  return {
    docs: rawDocs.map(mapDoc),
    hasNextPage: Boolean(json?.hasNextPage),
    totalDocs: Number(json?.totalDocs ?? rawDocs.length),
    page: Number(json?.page ?? page),
  }
}

export async function getPostById(id: string): Promise<PostItem> {
  const res = await apiFetch(`/api/posts/${encodeURIComponent(id)}?depth=2`)
  if (!res.ok) {
    throw new Error(`Could not load post (HTTP ${res.status})`)
  }
  const doc = await res.json()
  return mapDoc(doc)
}
