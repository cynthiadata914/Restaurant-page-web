const { test } = require('@playwright/test');
const fs = require('fs');

const URL = 'http://localhost:3000/';

const maskCss = f => `
  background-image: none !important;
  -webkit-mask-image: url("../images/${f}");
  mask-image: url("../images/${f}");
  -webkit-mask-repeat: repeat no-repeat;
  mask-repeat: repeat no-repeat;
  -webkit-mask-position: bottom;
  mask-position: bottom;
`;

const options = {
    C_keep_png: '',
    A_hide: `.section-divider::before, .section-divider::after { display: none !important; }`,
    B_recolor_mask: `
.section-divider.white::after { background-color: var(--page-bg); ${maskCss('shape-white.png')} }
.section-divider.gray::after { background-color: var(--isabelline); ${maskCss('shape-grey.png')} }
.cta::before { background-color: var(--isabelline); ${maskCss('shape-grey.png')} }
`,
};

async function avg(page, buf) {
    return page.evaluate(async b64 => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        return [r / n, g / n, b / n];
    }, buf.toString('base64'));
}

test('phase 4 divider options', async ({ browser }) => {
    test.setTimeout(300000);
    fs.mkdirSync('dividers', { recursive: true });
    const results = {};

    for (const [name, css] of Object.entries(options)) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();

        let totalBytes = 0, shapeBytes = 0, shapeRequests = 0;
        page.on('response', async r => {
            try {
                const len = (await r.body()).length;
                totalBytes += len;
                if (/shape-(white|grey)\.png/.test(r.url())) { shapeBytes += len; shapeRequests++; }
            } catch {}
        });

        await page.route('**/assets/css/style.css', async route => {
            const resp = await route.fetch();
            const body = await resp.text();
            await route.fulfill({ response: resp, body: body + '\n' + css });
        });

        await page.goto(URL, { waitUntil: 'load' });
        await page.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 600) {
                window.scrollTo(0, y);
                await new Promise(r => setTimeout(r, 120));
            }
            window.scrollTo(0, 0);
        });
        await page.mouse.move(1, 300);
        await page.waitForTimeout(1000);

        const dividers = await page.evaluate(() =>
            [...document.querySelectorAll('.section-divider')].map(el => ({
                name: el.className.replace('section ', '').slice(0, 40),
                bottom: Math.round(el.getBoundingClientRect().bottom + window.scrollY),
            })));

        const seams = [];
        for (const d of dividers) {
            const a = await avg(page, await page.screenshot({ fullPage: true, clip: { x: 0, y: d.bottom - 1, width: 1280, height: 1 } }));
            const b = await avg(page, await page.screenshot({ fullPage: true, clip: { x: 0, y: d.bottom + 1, width: 1280, height: 1 } }));
            seams.push({ section: d.name, mismatch: +Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]).toFixed(1) });
        }

        await page.screenshot({ path: `dividers/${name}.png`, fullPage: true });
        if (dividers[0]) {
            await page.screenshot({
                path: `dividers/${name}-seam1.png`, fullPage: true,
                clip: { x: 0, y: Math.max(0, dividers[0].bottom - 90), width: 1280, height: 180 },
            });
        }

        const mism = seams.map(s => s.mismatch);
        results[name] = {
            pageWeightKB: Math.round(totalBytes / 1024),
            waveImagesKB: +(shapeBytes / 1024).toFixed(1),
            waveImageRequests: shapeRequests,
            meanMismatch: +(mism.reduce((x, y) => x + y, 0) / mism.length).toFixed(1),
            maxMismatch: Math.max(...mism),
            seams,
        };
        await context.close();
    }

    fs.writeFileSync('dividers/results.json', JSON.stringify(results, null, 2));
    for (const [name, r] of Object.entries(results)) {
        console.log(`${name}: pageKB=${r.pageWeightKB}  waveImagesKB=${r.waveImagesKB}  waveRequests=${r.waveImageRequests}  meanMismatch=${r.meanMismatch}  maxMismatch=${r.maxMismatch}`);
    }
});