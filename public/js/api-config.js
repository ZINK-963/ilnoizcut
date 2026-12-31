export function resolveApiUrl(path, apiBaseUrl = '') {
  if (!path.startsWith('/api/')) throw new Error('API paths must start with /api/.');
  if (!apiBaseUrl) return path;

  const base = new URL(apiBaseUrl);
  if (!['https:', 'http:'].includes(base.protocol)) {
    throw new Error('The API URL must use HTTP or HTTPS.');
  }
  if (base.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(base.hostname)) {
    throw new Error('The API URL must use HTTPS outside localhost.');
  }
  if (base.pathname !== '/' || base.search || base.hash) {
    throw new Error('The API URL must be an origin without a path or query.');
  }
  return new URL(path, base.origin).href;
}

export function resolveAssetUrl(value, apiBaseUrl = '') {
  if (typeof value !== 'string' || !value) return '';
  if (/^\/uploads\/[a-zA-Z0-9-]+\.(?:jpe?g|png|webp)$/i.test(value)) {
    return apiBaseUrl ? new URL(value, resolveApiUrl('/api/health', apiBaseUrl)).href : value;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}
