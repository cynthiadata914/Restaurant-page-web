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

const mk = t => `
:root {
  --deep-saffron: ${t.accent};
  --dark-orange: ${t.accent};
  --tangerine: ${t.accent};
  --cinnabar: ${t.red};
  --sonic-silver: ${t.gray};
  --gray-x-11-gray: ${t.del};
  --isabelline: ${t.sand};
}
body { background-color: ${t.page}; }
.hero-subtitle, .header:not(.active) .logo .span { color: #ffb34d; }
`;

const themes = {
    original: '',
    A_cream_orange: mk({ accent: '#a3480a', red: '#b3261e', gray: '#5a4a3a', del: '#6b6b6b', sand: '#f6e7cf', page: '#fff8ec' }),
    B_green: mk({ accent: '#0b6e3a', red: '#a8321f', gray: '#44403a', del: '#666666', sand: '#e6f0e4', page: '#f7fbf4' }),
    C_terracotta: mk({ accent: '#9a3412', red: '#8f1d2c', gray: '#4a3f3a', del: '#6b6b6b', sand: '#f5e1d8', page: '#fff6f0' }),
};

test('phase 3 compare themes', async ({ page }) => {
    test.setTimeout(240000);
    fs.mkdirSync('themes', { recursive: true });
    const summary = {};

    for (const [name, css] of Object.entries(themes)) {
        await page.goto('/', { waitUntil: 'load' });
        if (css) await page.addStyleTag({ content: css });
        await page.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 600) {
                window.scrollTo(0, y);
                await new Promise(r => setTimeout(r, 120));
            }
            window.scrollTo(0, 0);
        });
        await page.mouse.move(1, 300);
        await page.waitForTimeout(500);

        const rows = await page.evaluate(() => {
            const parse = s => {
                const m = s.match(/[\d.]+/g).map(Number);
                return { rgb: m.slice(0, 3), a: m.length > 3 ? m[3] : 1 };
            };
            const out = [];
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
                out.push({
                    text: el.textContent.trim().slice(0, 30),
                    tag: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''),
                    fg, bg, onImage, required: large ? 3 : 4.5,
                });
            }
            return out;
        });

        const checked = rows.map(r => ({ ...r, ratio: +ratio(r.fg, r.bg).toFixed(2) }));
        const failing = checked.filter(r => !r.onImage && r.ratio < r.required);
        const lowest = checked.filter(r => !r.onImage).reduce((m, r) => Math.min(m, r.ratio), 99);
        summary[name] = {
            failingOnSolid: failing.length,
            lowestRatio: lowest,
            overImages: checked.filter(r => r.onImage).length,
            failures: failing.map(r => `${r.ratio} (need ${r.required}) ${r.tag} "${r.text}"`),
        };
        await page.screenshot({ path: `themes/${name}.png`, fullPage: true });
    }

    fs.writeFileSync('themes/results.json', JSON.stringify(summary, null, 2));
    for (const [name, s] of Object.entries(summary)) {
        console.log(`${name}: failing=${s.failingOnSolid}  lowestRatio=${s.lowestRatio}  overImages=${s.overImages}`);
        s.failures.slice(0, 5).forEach(f => console.log('    ' + f));
    }
});