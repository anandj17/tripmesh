// Renders every store image with headless Chrome:
//   store/screenshots/<slot>/NN-name.png   captioned, framed app screens
//   store/feature-graphic.png, store/app-store-{header,search,universal}.png
// Run after build.mjs (npm run shots does both). Needs google-chrome on PATH (or $CHROME).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const H = dirname(fileURLToPath(import.meta.url));
const OUT = join(H, 'out');
const STORE = join(H, '..');
const CHROME = process.env.CHROME ?? 'google-chrome';
const app = (q) => `file://${OUT}/index.html?${q}`;
const ICONS = `file://${join(STORE, '..', 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf')}`;

const BRAND = { from: '#0F766E', to: '#0891B2', coral: '#F26B3A', light: '#FFC9AE', ink: '#0B1F26' };

function shoot(html, name, cssW, cssH, scale, file) {
  const page = join(OUT, 'frames', `${name}.html`);
  mkdirSync(dirname(page), { recursive: true });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(page, html);
  execFileSync(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files',
    '--virtual-time-budget=15000', `--force-device-scale-factor=${scale}`, `--window-size=${cssW},${cssH}`,
    `--screenshot=${file}`, `file://${page}`,
  ], { stdio: 'ignore' });
  console.log('wrote', file.replace(`${STORE}/`, 'store/'));
}

const head = (extra = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Ionicons;src:url(${ICONS})}
*{box-sizing:border-box}html,body{margin:0;overflow:hidden;font-family:Roboto,'Noto Sans',sans-serif}
.bg{position:absolute;inset:0;background:linear-gradient(150deg,${BRAND.from} 0%,${BRAND.to} 100%)}
.dots{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.10) 1.5px,transparent 1.6px);background-size:28px 28px}
h1{margin:0;color:#fff;font-weight:800;letter-spacing:-.02em;line-height:1.05}
h1 em{font-style:normal;color:${BRAND.light}}
p.sub{margin:0;color:rgba(255,255,255,.86);font-weight:500}
.phone{position:absolute;background:${BRAND.ink};box-shadow:0 30px 80px rgba(4,30,36,.45)}
.screen{position:relative;overflow:hidden;background:#F4F7F8}
.status{display:flex;justify-content:space-between;align-items:center;font-weight:600;color:${BRAND.ink};background:#F4F7F8}
.status i{font-family:Ionicons;font-style:normal;margin-left:.35em}
iframe{border:0;transform-origin:0 0;display:block}
${extra}</style></head><body>`;

/** A phone showing one app screen. Width in CSS px; the app renders at appW×appH and is scaled to fit. */
function phone({ left, top, width, q, appW = 390, appH = 844, rotate = 0, tablet = false }) {
  const bezel = width * (tablet ? 0.028 : 0.035);
  const inner = width - bezel * 2;
  const s = inner / appW;
  const bar = inner * (tablet ? 0.03 : 0.085);
  const r = width * (tablet ? 0.06 : 0.14);
  return `<div class="phone" style="left:${left}px;top:${top}px;width:${width}px;padding:${bezel}px;border-radius:${r}px;transform:rotate(${rotate}deg)">
  <div class="screen" style="border-radius:${r - bezel}px;width:${inner}px;height:${appH * s + bar}px">
    <div class="status" style="height:${bar}px;padding:0 ${inner * 0.08}px;font-size:${bar * (tablet ? 0.5 : 0.36)}px">
      <span>9:41</span><span><i>&#xf208;</i><i>&#xf631;</i><i>&#xf187;</i></span>
    </div>
    <iframe src="${app(q)}" style="width:${appW}px;height:${appH}px;transform:scale(${s})"></iframe>
  </div></div>`;
}

// ------------------------------------------------------------------ screenshots

const SHOTS = {
  trips: ['Android and iPhone,<br><em>one shared trip</em>', 'Photos and videos sync phone to phone'],
  trip: ['Share photos with<br><em>no internet</em>', 'Phones sync directly when you’re together'],
  invite: ['One scan and<br><em>they’re in</em>', 'Invite your group with a QR code'],
  network: ['No Wi‑Fi?<br><em>One phone hosts</em>', 'A private network, anywhere you go'],
  info: ['iPhone or Android,<br><em>everyone syncs</em>', 'See who’s nearby and how they’re connected'],
  expenses: ['Split costs,<br><em>see who owes whom</em>', 'Everyone sees the same books, even offline'],
  split: ['Split equally,<br><em>exactly or by %</em>', 'Shares always add up to the total'],
  settle: ['Simplify debts,<br><em>fewer payments</em>', 'Settle the whole trip in a few taps'],
  games: ['Games for<br><em>the whole group</em>', 'Mr. White, Mafia and more, all offline'],
  onboarding: ['Private by design.<br><em>No accounts.</em>', 'No cloud. Your trip stays with your group'],
};

const SETS = [
  // [folder, pixel W, pixel H, device scale, os, screens]
  ['ios-6.3', 1206, 2622, 3, 'ios', ['trips', 'trip', 'invite', 'info', 'expenses', 'split', 'settle', 'games', 'onboarding']],
  ['ios-6.1', 1179, 2556, 3, 'ios', ['trips', 'trip', 'invite', 'info', 'expenses', 'split', 'settle', 'games', 'onboarding']],
  ['ipad-13', 2064, 2752, 2, 'ios', ['trips', 'trip', 'invite', 'info', 'expenses', 'settle', 'games']],
  // Play allows 8 phone screenshots.
  ['play-phone', 1080, 1920, 3, 'android', ['trips', 'trip', 'invite', 'network', 'info', 'split', 'settle', 'games']],
];

for (const [folder, pw, ph, scale, os, screens] of SETS) {
  const W = pw / scale;
  const Hh = ph / scale;
  const tablet = folder.startsWith('ipad');
  screens.forEach((sc, i) => {
    const [title, sub] = SHOTS[sc];
    const textTop = Hh * (tablet ? 0.05 : 0.06);
    const titleSize = W * (tablet ? 0.062 : 0.088);
    const phoneTop = Hh * (tablet ? 0.21 : folder === 'play-phone' ? 0.25 : 0.23);
    const width = W * (tablet ? 0.84 : 0.8);
    const appW = tablet ? 820 : 390;
    const appH = tablet ? 1180 : 844;
    const html = `${head()}<div class="bg"></div><div class="dots"></div>
<div style="position:absolute;left:${W * 0.08}px;right:${W * 0.08}px;top:${textTop}px;text-align:center">
  <h1 style="font-size:${titleSize}px">${title}</h1>
  <p class="sub" style="font-size:${titleSize * 0.42}px;margin-top:${titleSize * 0.35}px">${sub}</p>
</div>
${phone({ left: (W - width) / 2, top: phoneTop, width, q: `screen=${sc}&os=${os}&w=${appW}&h=${appH}`, appW, appH, tablet })}
</body></html>`;
    shoot(html, `${folder}-${sc}`, W, Hh, scale, join(STORE, 'screenshots', folder, `${String(i + 1).padStart(2, '0')}-${sc}.png`));
  });
}

// ------------------------------------------------------------------ promo art

const polaroid = (src, x, y, w, rot) =>
  `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;padding:${w * 0.05}px ${w * 0.05}px ${w * 0.17}px;background:#fff;border-radius:${w * 0.02}px;box-shadow:0 ${w * 0.05}px ${w * 0.14}px rgba(4,30,36,.35);transform:rotate(${rot}deg)">
     <img src="${OUT}/photos/${src}" style="display:block;width:100%;aspect-ratio:1;object-fit:cover"></div>`;

/**
 * "Android ⇄ iPhone" pill: the cross-platform promise. Words only, no platform logos: Apple's
 * guideline 2.3.10 rejects other platforms' imagery in metadata, and the logos are trademarks.
 */
const crossBadge = (size) => `<div style="display:inline-flex;align-self:flex-start;align-items:center;gap:.4em;padding:.4em .9em;border-radius:999px;background:rgba(255,255,255,.16);border:1.5px solid rgba(255,255,255,.45);color:#fff;font-weight:700;font-size:${size}px;white-space:nowrap">
  Android<span style="font-family:Ionicons;color:${BRAND.light}">&#xf5b0;</span>iPhone</div>`;

const brand = (size) => `<div style="display:flex;align-items:center;gap:${size * 0.35}px">
  <img src="${STORE}/../assets/splash-icon.png" style="width:${size}px;height:${size}px;border-radius:${size * 0.26}px;box-shadow:0 0 0 ${size * 0.05}px rgba(255,255,255,.9)">
  <span style="color:#fff;font-weight:800;font-size:${size * 0.62}px;letter-spacing:-.02em">Trip<span style="color:${BRAND.light}">Mesh</span></span></div>`;

/** Logo, headline and tagline on the left; photos and a phone on the right. Units scale with the canvas height. */
function promo({ W, Hh, pad, textW, phoneQ = 'screen=trips&os=ios', phoneSide = true, tagline, titleU = 9, phoneU = 52, phoneVw = 0.42, badgeU = 3.4 }) {
  const u = Hh / 100;
  const visualsLeft = pad + textW;
  const vw = W - visualsLeft - pad;
  const pw = Math.min(vw * phoneVw, u * phoneU);
  const phoneLeft = visualsLeft + vw * 0.5;
  const pol = Math.min(vw * 0.3, u * 34);
  return `${head()}<div class="bg"></div><div class="dots"></div>
<svg style="position:absolute;left:${visualsLeft - u * 6}px;top:${u * 8}px" width="${vw * 0.7}" height="${u * 30}" viewBox="0 0 300 100" preserveAspectRatio="none">
  <path d="M5 90 Q90 10 180 50 T295 20" stroke="#fff" stroke-width="2.4" stroke-dasharray="6 9" fill="none" stroke-linecap="round" opacity=".7"/></svg>
${polaroid('beach1.svg', visualsLeft + vw * 0.02, u * 30, pol, -10)}
${polaroid('mountains0.svg', visualsLeft + vw * 0.24, u * 52, pol * 0.92, 7)}
${polaroid('desert0.svg', visualsLeft + vw * 0.08, u * 74, pol * 0.8, -3)}
${phoneSide ? phone({ left: phoneLeft, top: u * 12, width: pw, q: phoneQ, rotate: 5 }) : ''}
<div style="position:absolute;left:${pad}px;top:0;bottom:0;width:${textW - pad * 0.3}px;display:flex;flex-direction:column;justify-content:center;gap:${u * 4}px">
  ${brand(u * 11)}
  <h1 style="font-size:${u * titleU}px">${tagline}</h1>
  ${crossBadge(u * badgeU)}
  <p class="sub" style="font-size:${u * 3.6}px">Photos, expenses and games, phone to phone. No internet, no accounts.</p>
</div></body></html>`;
}

const TAG = 'Your group’s trip photos, <em>on everyone’s phone</em>';
// Google Play feature graphic: 1024×500, no device frame needed; keep key content central.
shoot(promo({ W: 512, Hh: 250, pad: 28, textW: 250, tagline: 'Trip photos for <em>the whole group</em>', phoneSide: true }), 'feature-graphic', 512, 250, 2, join(STORE, 'feature-graphic.png'));
// App Store promotional artwork.
shoot(promo({ W: 1920, Hh: 823, pad: 150, textW: 880, tagline: TAG }), 'app-store-header', 1920, 823, 2, join(STORE, 'app-store-header.png'));
shoot(promo({ W: 1920, Hh: 1280, pad: 150, textW: 820, tagline: TAG, titleU: 6.4, phoneU: 40, phoneVw: 0.5 }), 'app-store-search', 1920, 1280, 2, join(STORE, 'app-store-search.png'));
// Universal 16:9 is cropped to 21:9 and 3:2 from the centre: keep everything inside both crops.
shoot(promo({ W: 2622, Hh: 1475, pad: 330, textW: 1100, tagline: TAG, titleU: 6.2, phoneU: 34, phoneVw: 0.5 }), 'app-store-universal', 2622, 1475, 2, join(STORE, 'app-store-universal.png'));
