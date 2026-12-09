const { test, expect } = require('@playwright/test');
const fs = require('fs');

const widths = [360, 768, 1200];

test('no sideways scrolling at 360, 768 and 1200 px', async ({ page }) => {
    test.setTimeout(120000);
    fs.mkdirSync('responsive', { recursive: true });
    const rows = [];

    for (const w of widths) {
        await page.setViewportSize({ width: w, height: 800 });
        await page.goto('/', { waitUntil: 'load' });
        await page.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 600) {
                window.scrollTo(0, y);
                await new Promise(r => setTimeout(r, 120));
            }
            window.scrollTo(0, 0);
        });
        await page.mouse.move(1, 300);
        await page.waitForTimeout(500);

        const r = await page.evaluate(() => {
            const de = document.documentElement;
            const hidden = [getComputedStyle(de).overflowX, getComputedStyle(document.body).overflowX].includes('hidden');
            const clipped = [];
            for (const el of document.body.querySelectorAll('*')) {
                const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
                if (!hasText || !el.getClientRects().length) continue;
                const cs = getComputedStyle(el);
                if (cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
                let inScroller = false;
                for (let a = el.parentElement; a; a = a.parentElement) {
                    const ox = getComputedStyle(a).overflowX;
                    if (ox === 'auto' || ox === 'scroll') { inScroller = true; break; }
                }
                if (inScroller) continue;
                if (el.getBoundingClientRect().right > window.innerWidth + 2) {
                    clipped.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]);
                }
            }
            return {
                viewport: window.innerWidth,
                contentWidth: de.scrollWidth,
                bodyOverflowHidden: hidden,
                userCanScrollSideways: de.scrollWidth > de.clientWidth + 1 && !hidden,
                clippedTextElements: clipped.length,
                clippedExamples: clipped.slice(0, 5),
            };
        });
        rows.push({ width: w, ...r });
        await page.screenshot({ path: `responsive/${w}.png`, fullPage: true });
    }

    fs.writeFileSync('responsive/results.json', JSON.stringify(rows, null, 2));
    for (const r of rows) {
        console.log(`${r.width}px: contentWidth=${r.contentWidth}  userCanScrollSideways=${r.userCanScrollSideways}  clippedText=${r.clippedTextElements} ${r.clippedExamples.join(', ')}`);
    }
    for (const r of rows) expect(r.userCanScrollSideways, `sideways scroll at ${r.width}px`).toBe(false);
});