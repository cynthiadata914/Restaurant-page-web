const { test } = require('@playwright/test');
const fs = require('fs');

const lum = ([r, g, b]) => {
    const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

test('phase 1 baseline', async ({ page }) => {
    let bytes = 0;
    page.on('response', async r => { try { bytes += (await r.body()).length; } catch {} });
    await page.addInitScript(() => {
        window.__cls = 0;
        new PerformanceObserver(list => {
            for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
    });

    await page.goto('/', { waitUntil: 'load' });
    await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
            window.scrollTo(0, y);
            await new Promise(r => setTimeout(r, 150));
        }
        window.scrollTo(0, 0);
    });
    await page.mouse.move(1, 300);
    await page.waitForTimeout(500);

    const result = await page.evaluate(() => {
        const parse = s => {
            const m = s.match(/[\d.]+/g).map(Number);
            return { rgb: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 };
        };
        const rows = [];
        for (const el of document.body.querySelectorAll('*')) {
            const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
            if (!hasText || !el.getClientRects().length) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
            const fg = parse(cs.color).rgb;
            let bg = [255, 255, 255];
            let onImage = false;
            for (let cur = el; cur; cur = cur.parentElement) {
                const c = getComputedStyle(cur);
                if (c.backgroundImage !== 'none') { onImage = true; break; }
                const p = parse(c.backgroundColor);
                if (p.a > 0) { bg = p.rgb; break; }
                if (cur.matches('.header, .banner-card')) { onImage = true; break; }
            }
            const size = parseFloat(cs.fontSize);
            const bold = parseInt(cs.fontWeight) >= 700;
            const large = size >= 24 || (size >= 18.66 && bold);
            rows.push({
                text: el.textContent.trim().slice(0, 40),
                tag: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
                fg, bg, onImage, required: large ? 3 : 4.5,
            });
        }
        const nav = performance.getEntriesByType('navigation')[0];
        return { rows, cls: window.__cls, loadMs: Math.round(nav.loadEventEnd) };
    });

    const checked = result.rows.map(r => ({ ...r, ratio: +ratio(r.fg, r.bg).toFixed(2) }));
    const failing = checked.filter(r => !r.onImage && r.ratio < r.required);
    const needsPixelCheck = checked.filter(r => r.onImage);

    const report = {
        pageWeightKB: Math.round(bytes / 1024),
        loadMs: result.loadMs,
        cls: +result.cls.toFixed(4),
        textElements: checked.length,
        failingOnSolidBackground: failing,
        overImagesNeedPixelCheck: needsPixelCheck.length,
    };
    fs.mkdirSync('baseline', { recursive: true });
    fs.writeFileSync('baseline/baseline.json', JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, failingOnSolidBackground: failing.length }, null, 2));
    failing.forEach(r => console.log(`${r.ratio} (need ${r.required})  ${r.tag}  "${r.text}"`));
});