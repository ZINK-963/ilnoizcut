import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveApiUrl, resolveAssetUrl } from '../public/js/api-config.js';

test('API URLs use the configured HTTPS origin', () => {
  assert.equal(resolveApiUrl('/api/public', 'https://api.example.test'), 'https://api.example.test/api/public');
  assert.throws(() => resolveApiUrl('/api/public', 'https://api.example.test/v1'));
});

test('uploaded assets resolve against the API origin without accepting unsafe schemes', () => {
  assert.equal(resolveAssetUrl('/uploads/photo-1.webp', 'https://api.example.test'), 'https://api.example.test/uploads/photo-1.webp');
  assert.equal(resolveAssetUrl('/uploads/photo-1.webp'), '/uploads/photo-1.webp');
  assert.equal(resolveAssetUrl('javascript:alert(1)'), '');
  assert.equal(resolveAssetUrl('https://images.example.test/photo.webp'), 'https://images.example.test/photo.webp');
});
