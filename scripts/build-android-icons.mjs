// Draws the Android app's icon and splash pictures (android/) from build/icon.svg:
//   node scripts/build-android-icons.mjs      (needs `npx playwright install chromium` once)
// Android cuts the icon to the phone's own shape, so the picture sits on its own layer inside the safe area.
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('build/icon.svg', 'utf8')
const art = svg.replace(/<rect width="512" height="512" rx="96"[^>]*\/>/, '')
if (art === svg) throw new Error("Couldn't find the background in build/icon.svg")
const res = 'android/app/src/main/res'
const browser = await chromium.launch()

async function draw(source, size, scale, path) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  const side = Math.round(size * scale)
  await page.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center"><img style="width:${side}px" src="data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}">`,
  )
  await page.locator('img').evaluate((img) => img.decode())
  await page.screenshot({ path: `${res}/${path}`, omitBackground: true })
  await page.close()
}

await draw(art, 432, 0.6, 'drawable-xxxhdpi/icon_foreground.png')
await draw(svg, 768, 1, 'drawable-xxxhdpi/splash.png')
await draw(svg, 192, 1, 'mipmap-xxxhdpi/ic_launcher.png') // Android 7, which has no adaptive icons
await browser.close()
