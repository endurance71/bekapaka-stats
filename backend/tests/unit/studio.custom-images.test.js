import { describe, it, expect, vi, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import sharp from 'sharp';

// Own images for a channel: safe download, proportions, storage as an event, and how the image stands in for the export.
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'bkpk-custom-'));
process.env.STUDIO_STORAGE_DIR = storage;
process.env.STUDIO_OWNER_ID = 'owner';
const mod = await import('../../studio/publications/custom-images.js');
const { readiness } = await import('../../studio/publications/service.js');
const { signedLink, resolveSignedLink } = await import('../../studio/agent/graphics.js');
const { assertPublicUrl, isPrivateAddress, safeLookup, fetchImage, decodeBase64Image, customImageInput, assertFits, withCustomImage, customImagesFor, customImageFile, setCustomImage } = mod;

const png = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#cc0000' } }).png().toBuffer();
const PUB = '7f3c2a1e-4b5d-4c6e-8f90-123456789abc';

describe('addresses', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1'])('%s is not public', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '2606:4700:4700::1111'])('%s is public', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
  it.each([
    ['http://example.com/a.png', /https/],
    ['https://user:pw@example.com/a.png', /logowania/],
    ['https://example.com:8443/a.png', /portu 443/],
    ['https://127.0.0.1/a.png', /niepubliczny/],
    ['https://[::1]/a.png', /niepubliczny/],
    ['https://localhost/a.png', /publiczn/],
    ['https://intranet/a.png', /publiczn/],
    ['https://db.internal/a.png', /publiczn/],
    ['nie adres', /Nieprawidłowy/],
  ])('refuses %s', (url, message) => {
    expect(() => assertPublicUrl(url)).toThrow(message);
  });
  it('accepts a normal https address', () => {
    expect(assertPublicUrl('https://example.com/a.png?x=1').hostname).toBe('example.com');
  });
  it('the connect-time lookup refuses a host that resolves inside (DNS rebinding) and passes public answers', async () => {
    const run = (answers) => new Promise((resolve) => safeLookup((_h, _o, cb) => cb(null, answers))('example.com', {}, (err, address) => resolve({ err, address })));
    expect((await run([{ address: '10.0.0.5', family: 4 }])).err?.code).toBe('EPRIVATE');
    expect((await run([{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.5', family: 4 }])).err?.code).toBe('EPRIVATE');
    expect((await run([{ address: '8.8.8.8', family: 4 }])).address).toBe('8.8.8.8');
  });
});

describe('fetchImage', () => {
  const reply = (status, headers, body = Buffer.alloc(0)) => ({ status, headers, body: Readable.from([body]) });
  it('returns the bytes of a PNG', async () => {
    const data = await png(10, 10);
    const out = await fetchImage('https://example.com/a.png', { get: async () => reply(200, { 'content-type': 'image/png' }, data) });
    expect(out.equals(data)).toBe(true);
  });
  it('follows a redirect but checks the new address too', async () => {
    const data = await png(10, 10);
    const get = vi.fn(async (url) => (url.hostname === 'example.com' ? reply(302, { location: 'https://cdn.example.org/b.png' }) : reply(200, { 'content-type': 'image/png' }, data)));
    await fetchImage('https://example.com/a.png', { get });
    expect(get).toHaveBeenCalledTimes(2);
    await expect(fetchImage('https://example.com/a.png', { get: async () => reply(302, { location: 'https://169.254.169.254/latest' }) })).rejects.toThrow(/niepubliczny/);
    await expect(fetchImage('https://example.com/a.png', { get: async () => reply(302, { location: 'http://example.org/x.png' }) })).rejects.toThrow(/https/);
  });
  it('gives up after 3 redirects', async () => {
    await expect(fetchImage('https://example.com/a.png', { get: async () => reply(301, { location: 'https://example.com/a.png' }) })).rejects.toThrow(/przekierowa/);
  });
  it('refuses wrong types, errors and too large files (declared and streamed)', async () => {
    await expect(fetchImage('https://example.com/a', { get: async () => reply(200, { 'content-type': 'text/html' }) })).rejects.toThrow(/PNG, JPEG albo WebP/);
    await expect(fetchImage('https://example.com/a', { get: async () => reply(404, {}) })).rejects.toThrow(/404/);
    await expect(fetchImage('https://example.com/a', { get: async () => reply(200, { 'content-type': 'image/png', 'content-length': String(9 * 1024 * 1024) }) })).rejects.toMatchObject({ status: 413 });
    const big = Buffer.alloc(9 * 1024 * 1024);
    await expect(fetchImage('https://example.com/a', { get: async () => reply(200, { 'content-type': 'image/png' }, big) })).rejects.toMatchObject({ status: 413 });
  });
  it('turns a refused connection into a clear error', async () => {
    await expect(fetchImage('https://example.com/a', { get: async () => { throw Object.assign(new Error('x'), { code: 'EPRIVATE' }); } })).rejects.toThrow(/niepubliczny/);
  });
});

describe('input', () => {
  const base = { publicationId: PUB, channel: 'website' };
  it('needs exactly one source, or clear alone', () => {
    expect(customImageInput.safeParse({ ...base, url: 'https://example.com/a.png' }).success).toBe(true);
    expect(customImageInput.safeParse({ ...base, base64: 'AAAA' }).success).toBe(true);
    expect(customImageInput.safeParse({ ...base, clear: true }).success).toBe(true);
    expect(customImageInput.safeParse({ ...base }).success).toBe(false);
    expect(customImageInput.safeParse({ ...base, url: 'https://example.com/a.png', base64: 'AAAA' }).success).toBe(false);
    expect(customImageInput.safeParse({ ...base, clear: true, url: 'https://example.com/a.png' }).success).toBe(false);
    expect(customImageInput.safeParse({ ...base, url: 'https://example.com/a.png', extra: 1 }).success).toBe(false);
  });
  it('decodes base64 (also a data URL) and refuses garbage', () => {
    expect(decodeBase64Image('data:image/png;base64,AAEC').equals(Buffer.from([0, 1, 2]))).toBe(true);
    expect(() => decodeBase64Image('to nie base64!')).toThrow(/base64/);
  });
  it.each([['feed', 1080, 1350], ['story', 1080, 1920], ['landscape', 1920, 1080], ['square', 1080, 1080], ['feed', 2160, 2700], ['feed', 1090, 1350]])('%s accepts %i×%i', (format, w, h) => {
    expect(() => assertFits(format, w, h)).not.toThrow();
  });
  it.each([['feed', 1080, 1080], ['story', 1080, 1350], ['landscape', 1080, 1350], ['feed', 400, 500]])('%s refuses %i×%i', (format, w, h) => {
    expect(() => assertFits(format, w, h)).toThrow(/proporcje|za mały/);
  });
});

describe('the image of a channel', () => {
  const item = { id: 'i1', channel: 'website', status: 'draft', format: 'landscape', projectId: 'p1', extraProjectIds: [], graphic: { projectId: 'p1' }, extraGraphics: [] };
  const publication = { id: PUB, status: 'draft' };
  const fakeDb = () => {
    const events = [];
    return {
      events,
      studioPublishEvent: {
        create: vi.fn(async ({ data }) => { const e = { id: `00000000-0000-4000-8000-00000000000${events.length + 1}`, createdAt: new Date(2026, 11, events.length + 1), ...data }; events.push(e); return e; }),
        findMany: vi.fn(async ({ where }) => events.filter((e) => where.itemId.in.includes(e.itemId) && where.action.in.includes(e.action)).sort((a, b) => b.createdAt - a.createdAt)),
        findFirst: vi.fn(async ({ where }) => events.find((e) => e.id === where.id && e.action === where.action) || null),
      },
    };
  };

  it('stores a fitting image as an event and replaces it later; clearing brings the Studio graphic back', async () => {
    const db = fakeDb();
    const first = await setCustomImage(db, 'owner', { publication, item, index: 1, buffer: await png(1920, 1080), name: 'okladka.png', source: 'upload', actor: 'agent:Social' });
    expect(first).toMatchObject({ index: 1, width: 1920, height: 1080, name: 'okladka.png' });
    expect(fs.existsSync(path.join(storage, db.events[0].payload.storageKey))).toBe(true);
    expect([...(await customImagesFor(db, ['i1'])).get('i1').keys()]).toEqual([1]);
    await setCustomImage(db, 'owner', { publication, item, index: 1, buffer: await png(1920, 1080), source: 'url', actor: 'agent:Social' });
    expect((await customImagesFor(db, ['i1'])).get('i1').get(1).eventId).toBe(db.events[1].id);
    await setCustomImage(db, 'owner', { publication, item, index: 1, buffer: null, actor: 'agent:Social' });
    expect((await customImagesFor(db, ['i1'])).get('i1').get(1)).toBeNull();
    expect(await customImageFile(db, 'owner', db.events[0].id)).toMatchObject({ format: 'landscape', path: expect.stringContaining(storage) });
  });

  it('refuses wrong proportions, broken files, approved or archived targets and unknown places, storing nothing', async () => {
    const db = fakeDb();
    const put = (over = {}, buffer) => setCustomImage(db, 'owner', { publication, item, index: 1, buffer, source: 'upload', actor: 'agent:Social', ...over });
    await expect(put({}, await png(1080, 1350))).rejects.toThrow(/proporcje/);
    await expect(put({}, Buffer.from('to nie obraz'))).rejects.toMatchObject({ status: 400 });
    await expect(put({ item: { ...item, status: 'approved' } }, await png(1920, 1080))).rejects.toMatchObject({ status: 409 });
    await expect(put({ publication: { ...publication, status: 'archived' } }, await png(1920, 1080))).rejects.toMatchObject({ status: 409 });
    await expect(put({ index: 2 }, await png(1920, 1080))).rejects.toMatchObject({ status: 404 });
    await expect(put({ item: { ...item, graphic: null } }, await png(1920, 1080))).rejects.toMatchObject({ status: 422 });
    expect(db.events).toEqual([]);
  });

  it('stands in for the export: nothing blocks the channel, the hash follows the image, other places stay as they were', async () => {
    const studio = { projectId: 'p1', name: 'Wynik', formats: ['landscape'], valid: false, errors: [{ message: 'Uzupełnij: numer' }], exportJobId: null, exportFiles: [], contentHash: 'abc', revision: 3 };
    const image = { eventId: '00000000-0000-4000-8000-000000000001', sha256: 'f'.repeat(64), format: 'landscape', width: 1920, height: 1080, name: 'okladka.png', uploadedAt: new Date(), actor: 'agent:Social' };
    const g = withCustomImage(item, 1, studio, image);
    expect(g).toMatchObject({ valid: true, errors: [], exportJobId: image.eventId, contentHash: `custom:${image.sha256}`, projectId: 'p1', format: 'landscape', hasFormat: true });
    expect(g.exportFiles).toEqual([{ key: 'landscape', name: 'okladka.png', mime: 'image/png', width: 1920, height: 1080, sha256: image.sha256 }]);
    expect(withCustomImage(item, 1, studio, undefined)).toBe(studio);
    expect(withCustomImage(item, 1, studio, null)).toBe(studio);
    const p = { factsConfirmedHash: 'h', factsHash: 'h' };
    expect(readiness(p, item, studio, [], [])).not.toEqual([]);
    expect(readiness(p, item, g, [], [])).toEqual([]);
    // Without any project (deleted graphic) the image still makes the place complete.
    expect(withCustomImage(item, 1, null, image)).toMatchObject({ valid: true, projectId: 'p1' });
  });

  it('is reachable through a signed link (event id + channel format), not for another key or after revoking', async () => {
    const db = fakeDb();
    const saved = await setCustomImage(db, 'owner', { publication, item, index: 1, buffer: await png(1920, 1080), source: 'upload', actor: 'agent:Social' });
    const agent = { id: 'abcdef0123456789abcdef0123456789' };
    const dbFor = (revoked) => ({ ...db, studioJob: { findFirst: vi.fn(async () => null) }, studioAgentToken: { findFirst: vi.fn(async () => (revoked ? null : agent)) } });
    const parse = (link) => { const u = new URL(link); const [, , , , , jobId, key] = u.pathname.split('/'); return { jobId, key: decodeURIComponent(key), t: u.searchParams.get('t'), exp: u.searchParams.get('exp'), sig: u.searchParams.get('sig') }; };
    const link = parse(signedLink(agent, saved.eventId, 'landscape'));
    expect(await resolveSignedLink(dbFor(false), link)).toMatchObject({ name: 'website-1.png' });
    expect(await resolveSignedLink(dbFor(false), { ...link, key: 'feed', sig: parse(signedLink(agent, saved.eventId, 'feed')).sig })).toBeNull();
    expect(await resolveSignedLink(dbFor(true), link)).toBeNull();
    expect(await resolveSignedLink(dbFor(false), { ...link, sig: 'x'.repeat(43) })).toBeNull();
  });
});
