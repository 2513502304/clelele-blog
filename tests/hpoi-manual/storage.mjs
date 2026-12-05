import { randomUUID } from 'node:crypto';

const originalFetch = globalThis.fetch;
const objects = new Map();
// Intercept only the test S3 origin. Astro, multipart parsing, image conversion and owner access run normally.
globalThis.fetch = async (url, init = {}) => {
  const target = new URL(url instanceof Request ? url.url : url);
  if (target.origin !== 'https://manual-figure-fixture.invalid') return originalFetch(url, init);
  const current = objects.get(target.pathname);
  if (init.method === 'PUT') {
    const headers = new Headers(init.headers);
    if ((headers.has('if-none-match') && current) || (headers.has('if-match') && headers.get('if-match') !== current?.etag))
      return new Response(null, { status: 412 });
    const etag = `"${randomUUID()}"`;
    objects.set(target.pathname, { etag, bytes: init.body, type: headers.get('content-type') });
    return new Response(null, { headers: { etag } });
  }
  if (!current) return new Response(null, { status: 404 });
  return new Response(init.method === 'HEAD' ? null : current.bytes, {
    headers: { etag: current.etag, 'content-type': current.type, 'content-length': String(current.bytes.byteLength) },
  });
};
