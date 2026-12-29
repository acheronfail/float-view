import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Apple crops each placement differently. Keep the headline and gauge inside
// the central 1646×661 (header) and 2168×1030 (search) safe areas.
export async function storeArtwork(browser, uploads) {
  const embed = async (file, type) => 'data:image/' + type + ';base64,' + (await readFile(file)).toString('base64');
  const icon = await embed(new URL('../../tools/icon/FloatView.icon/Assets/rider.svg', import.meta.url), 'svg+xml');
  const live = await embed(path.join(uploads, 'ios/iphone/01-live.jpg'), 'jpeg');
  const charts = await embed(path.join(uploads, 'ios/iphone/02-charts.jpg'), 'jpeg');
  const assets = [
    { file: 'ios/creative/header.png', view: 'header', title: 'Product page header', width: 3840, height: 1646 },
    { file: 'ios/creative/search.png', view: 'search', title: 'Search results', width: 3840, height: 2560 },
  ];
  await mkdir(path.join(uploads, 'ios/creative'), { recursive: true });
  for (const { file, width, height, view } of assets) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    try {
      await page.setContent(`<!doctype html><meta charset="utf-8"><style>
        * { box-sizing:border-box }
        body { margin:0; height:100vh; overflow:hidden; background:radial-gradient(ellipse at 65% 38%,#302754,#151525 50%,#0b1017 88%); color:#fafaff; font-family:Arial,sans-serif }
        body:before { content:""; position:absolute; inset:0; background:linear-gradient(140deg,#a3d5db18,#a79aff0a); clip-path:polygon(74% 0,100% 0,100% 100%,40% 100%) }
        main { position:absolute; top:50%; left:50%; transform:scale(${view === 'search' ? 1.32 : 1}) }
        main:before { content:""; position:absolute; left:-160px; top:-610px; width:1220px; height:1220px; border:3px solid #a7f3e816; border-radius:50%; box-shadow:0 0 0 160px #b6a9ff09,0 0 0 320px #b6a9ff06 }
        article { position:absolute; left:-800px; top:-230px; white-space:nowrap }
        strong { display:flex; align-items:center; gap:24px; font-size:94px; letter-spacing:-4px }
        strong img { width:116px; border-radius:26px; background:#121418; box-shadow:0 16px 36px #0004 }
        h1 { margin:58px 0 0; font-size:126px; line-height:1.02; letter-spacing:-6px }
        span { color:#62e2cf }
        section { position:absolute; width:492px; height:904px; overflow:hidden; border-radius:48px; border:6px solid #b9b8db55; background:#080b17; box-shadow:0 42px 80px #0009 }
        section img { display:block; width:100%; margin-top:-147px }
        .charts { left:456px; top:-412px; transform:rotate(7deg) }
        .live { left:10px; top:-504px; transform:rotate(-7deg) }
      </style><main><article><strong><img src="${icon}" alt="">Float View</strong><h1>Your board.<br><span>Every ride.</span></h1></article>
        <section class="charts"><img src="${charts}" alt="Ride charts"></section>
        <section class="live"><img src="${live}" alt="Live dashboard"></section></main>`);
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((image) => image.decode()));
      });
      await page.screenshot();
      // WebKit includes an alpha channel even on opaque pages. Apple requires RGB.
      const png = execFileSync('magick', ['png:-', '-strip', 'png24:-'], {
        input: await page.screenshot(),
        maxBuffer: 32 * 1024 * 1024,
        timeout: 30000,
      });
      await writeFile(path.join(uploads, file), png);
    } finally {
      await page.close();
    }
  }
  return assets;
}
