/**
 * Generate Nimue's Android launcher icons + web favicon from a source crest,
 * using the project's existing adaptive-icon wiring (mipmap-anydpi-v26 →
 * @color/ic_launcher_background + @mipmap/ic_launcher_foreground).
 *
 *   node scripts/generate-icons.mjs && npx cap sync android
 *
 * Default = the canonical The Angel OS emblem. The source is overridable to
 * WHITE-LABEL a build for a specific Core endeavor/portal (build-time branding):
 *   ICON_SRC=resources/my-crest.png node scripts/generate-icons.mjs
 *   node scripts/generate-icons.mjs resources/my-crest.png
 * Note: an Android launcher icon is fixed at install time — runtime "inherit the
 * connected endeavor's branding" is a separate in-app theming concern (splash,
 * header, accent pulled from Core), not this generator.
 *
 * Emits per density (mdpi…xxxhdpi):
 *   ic_launcher_foreground.png  — crest on transparency, centered in the adaptive
 *                                 safe zone (~66%); the launcher masks it to any shape
 *   ic_launcher.png             — legacy square icon (crest on brand bg)
 *   ic_launcher_round.png       — legacy round icon (crest on a brand-bg circle)
 * Plus web favicons for the Next shell:
 *   src/app/icon.png (512), src/app/apple-icon.png (180)
 *
 * Reproducible: re-run after swapping the crest, then `npx cap sync android`.
 * Standalone on sharp (the @capacitor/assets CLI pins a legacy sharp that won't
 * build under pnpm on Windows).
 */
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_SRC = 'resources/TheAngelOS_TransparentSocial.png'
const SRC = resolve(ROOT, process.env.ICON_SRC || process.argv[2] || DEFAULT_SRC)
const RES = resolve(ROOT, 'android/app/src/main/res')
const BG = '#0C1019' // matches values/ic_launcher_background.xml
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 }

// density → [legacy/round size, adaptive foreground size]
const DENSITIES = {
  mdpi: [48, 108],
  hdpi: [72, 162],
  xhdpi: [96, 216],
  xxhdpi: [144, 324],
  xxxhdpi: [192, 432],
}

const out = (p) => resolve(ROOT, p)
const ensure = (p) => mkdir(dirname(p), { recursive: true })

/** Crest scaled to `scale` of `size`, centered on a canvas (color | transparent | circle). */
async function compose(size, dest, { bg = TRANSPARENT, scale = 0.66, circle = false } = {}) {
  const inner = Math.round(size * scale)
  const pad = Math.round((size - inner) / 2)
  const crest = await sharp(SRC).resize(inner, inner, { fit: 'contain', background: TRANSPARENT }).png().toBuffer()
  const layers = [{ input: crest, top: pad, left: pad }]
  let base
  if (circle) {
    const svg = `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${bg}"/></svg>`
    base = sharp(Buffer.from(svg))
  } else {
    base = sharp({ create: { width: size, height: size, channels: 4, background: bg === TRANSPARENT ? TRANSPARENT : bg } })
  }
  await ensure(out(dest))
  await base.composite(layers).png().toFile(out(dest))
}

console.log('Nimue icons from', SRC)
for (const [d, [legacy, fg]] of Object.entries(DENSITIES)) {
  const dir = `${RES}/mipmap-${d}`
  await compose(fg, `${dir}/ic_launcher_foreground.png`, { scale: 0.66 }) // transparent, masked by launcher
  await compose(legacy, `${dir}/ic_launcher.png`, { bg: BG, scale: 0.8 }) // legacy square
  await compose(legacy, `${dir}/ic_launcher_round.png`, { bg: BG, scale: 0.66, circle: true }) // legacy round
  console.log(`  mipmap-${d}: launcher ${legacy}, foreground ${fg}`)
}
// Web favicon for the Next shell (live-reload / PWA)
await compose(512, 'src/app/icon.png', { scale: 1 })
await compose(180, 'src/app/apple-icon.png', { bg: BG, scale: 0.85 })
console.log('  src/app/icon.png (512), src/app/apple-icon.png (180)')
console.log('done. Run `npx cap sync android` to push into the native project.')
