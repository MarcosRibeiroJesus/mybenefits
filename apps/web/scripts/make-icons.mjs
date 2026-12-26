// Gera os ícones PNG do app instalável a partir de scripts/icon.svg (rodar à mão quando o ícone mudar).
// Uso: node scripts/make-icons.mjs <caminho do puppeteer-core> <caminho do Chrome>
import { readFileSync } from "node:fs";
import path from "node:path";
const [, , puppeteerPath, chrome] = process.argv;
const { default: puppeteer } = await import(puppeteerPath);
const svg = readFileSync(path.join(import.meta.dirname, "icon.svg"), "utf8");
const out = path.join(import.meta.dirname, "..", "public", "icons");
const b = await puppeteer.launch({ executablePath: chrome, headless: true });
const p = await b.newPage();
// maskable: o desenho encolhe para a "zona segura" (80%) porque o Android recorta o ícone em círculo ou gota.
for (const [name, size, pad] of [["icon-192.png", 192, 0], ["icon-512.png", 512, 0], ["maskable-512.png", 512, 0.1], ["apple-touch-icon.png", 180, 0]]) {
  await p.setViewport({ width: size, height: size });
  const inner = Math.round(size * (1 - 2 * pad));
  await p.setContent(`<html><body style="margin:0;background:#050506;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">
    <div style="width:${inner}px;height:${inner}px">${svg.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  await p.screenshot({ path: path.join(out, name), omitBackground: false });
}
await b.close();
console.log("ícones gerados em public/icons");
