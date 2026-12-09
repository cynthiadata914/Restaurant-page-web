const { test } = require('@playwright/test');

test('phase 2 silent failures', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'load' });

    const out = await page.evaluate(() => {
        const btn = document.querySelector('.footer-form .btn');
        const cs = getComputedStyle(btn);
        const defined = getComputedStyle(document.documentElement).getPropertyValue('--fs-15').trim();

        const preloads = [...document.querySelectorAll('link[rel="preload"]')].map(l => {
            const media = l.getAttribute('media');
            return {
                href: l.getAttribute('href'),
                media,
                browserReadsItAs: media ? window.matchMedia(media).media : '(no media attribute)',
                appliesAt1280px: media ? window.matchMedia(media).matches : true,
            };
        });

        return {
            footerButton: {
                usedFontSize: cs.fontSize,
                fs15Value: defined || '(not defined)',
            },
            preloads,
        };
    });

    console.log(JSON.stringify(out, null, 2));
});