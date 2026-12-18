// Renders the app icon (red rounded square + rupee wallet glyph) to PNGs.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const glyph = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#dc2626"/>
  <g transform="translate(256 256) scale(${pad}) translate(-256 -256)" fill="none" stroke="#fff" stroke-width="28" stroke-linecap="round" stroke-linejoin="round">
    <path d="M120 176h272a24 24 0 0 1 24 24v168a24 24 0 0 1-24 24H120a24 24 0 0 1-24-24V152a40 40 0 0 1 40-40h216"/>
    <path d="M200 232h112M200 280h112M232 232c48 0 64 24 64 48s-24 48-64 48l64 40" stroke-width="22"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const browser = await chromium.launch();
for (const [name, size, scale] of [
  ["icon-192", 192, 1],
  ["icon-512", 512, 1],
  ["maskable-512", 512, 0.78], // content kept inside the maskable safe zone
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${glyph(scale)}`);
  await page.screenshot({ path: `public/icons/${name}.png` });
  await page.close();
}
await browser.close();
