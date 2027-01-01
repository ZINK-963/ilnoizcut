import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { ILNOIZ_CONFIG: {} };
const { assetUrl } = await import('../public/js/api.js');
delete globalThis.window;

test('demo mode serves only the bundled portfolio photo paths', () => {
  for (const name of ['portfolio-cut.jpg', 'portfolio-beard.jpg', 'portfolio-style.jpg']) {
    const path = `./images/${name}`;
    assert.equal(assetUrl(path), path);
  }
  assert.equal(assetUrl('../outside.jpg'), '');
});
