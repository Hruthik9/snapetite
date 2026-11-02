// Generates PWA / Apple touch icons from an inline SVG. Run: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const logo = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a2a2e"/><stop offset="1" stop-color="#050506"/></linearGradient></defs>
  <rect width="512" height="512" rx="${pad ? 0 : 112}" fill="url(#g)"/>
  <g transform="translate(256 256) scale(${pad ? 0.72 : 0.9}) translate(-256 -256)" fill="none" stroke="#fff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round">
    <path d="M150 190v-40a30 30 0 0 1 30-30h40M292 120h40a30 30 0 0 1 30 30v40M362 322v40a30 30 0 0 1-30 30h-40M220 392h-40a30 30 0 0 1-30-30v-40"/>
    <path d="M196 256h120"/>
    <circle cx="256" cy="256" r="58" stroke-width="22" opacity=".55"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const out = [
  ["public/icons/icon-192.png", 192, false],
  ["public/icons/icon-512.png", 512, false],
  ["public/icons/maskable-512.png", 512, true],
  ["public/icons/apple-touch-icon.png", 180, true],
  ["public/favicon.png", 64, false],
];
for (const [file, size, pad] of out) {
  await sharp(Buffer.from(logo(pad))).resize(size, size).png().toFile(file);
  console.log("wrote", file);
}
