// Run against the running app with Playwright, as in sky-experiences.cjs.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = process.env.BASE_URL || 'http://localhost:3091';
    await page.goto(base + '/vr.html?instant=2026-06-21T12:00:00Z&figures=On&cloud=0.43');
    await page.waitForFunction(() => !document.querySelector('#cycle').disabled);
    // A change to the backing canvas alone leaves the Quest showing the old plaque.
    const plaque = await page.evaluate(async () => {
      const { Scene } = await import('./vendor/three/three.module.min.js');
      const { createPodium } = await import('./vr-podium.js');
      const scene = new Scene();
      const podium = createPodium(scene, [{ name: 'New Haven' }, { name: 'Yellowstone' }]);
      const face = scene.getObjectByName('Time podium').children[0];
      const texture = face.children.find(mesh => mesh.material?.map).material.map;
      podium.update(10, 'New Haven');
      const version = texture.version;
      const image = texture.image.toDataURL();
      podium.update(10, 'Yellowstone');
      const updated = texture.version;
      const repainted = texture.image.toDataURL() !== image;
      podium.update(10.5, 'Yellowstone');
      return { repainted, uploaded: updated > version, stable: texture.version === updated };
    });
    assert.deepEqual(plaque, { repainted: true, uploaded: true, stable: true });
    await page.getByRole('button', { name: 'Yellowstone', exact: true }).click();
    assert.equal(await page.locator('#place [aria-pressed=true]').getAttribute('value'), 'Yellowstone');
    assert.equal(await page.locator('#cloud').inputValue(), '0.43');
    assert.equal(await page.locator('#figures').inputValue(), 'On');
    await page.locator('summary').getByText('Explore').click();
    await page.locator('#visit-sky').click();
    assert.equal(await page.locator('#sky-date').inputValue(), '1969-07-20');
    await page.locator('#visit-sky').click();
    assert.equal(await page.locator('#sky-date').inputValue(), '2026-06-21');
    await page.goto(base + '/vr.html?instant=2026-10-18T00:00:00Z&target=Saturn');
    await page.locator('summary').getByText('Explore').click();
    await page.locator('#aim-scope').click();
    await page.waitForFunction(() => document.querySelector('#scope-caption').textContent.startsWith('Tracking Saturn'));
    const eyepiece = page.locator('#scope-view');
    const tracked = await eyepiece.evaluate(canvas => canvas.toDataURL());
    await eyepiece.press('ArrowRight');
    await page.waitForFunction(() => !document.querySelector('#scope-caption').textContent.startsWith('Tracking'));
    assert.notEqual(await eyepiece.evaluate(canvas => canvas.toDataURL()), tracked);
    await page.locator('[data-preset=Noon]').click();
    await page.waitForFunction(() => document.querySelector('#bearing').textContent.includes('below'));
    assert(await page.locator('#aim-scope').isDisabled());
    assert.deepEqual(errors, []);
    console.log('Passed podium texture refresh, place selection, settings and historical time restoration.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
