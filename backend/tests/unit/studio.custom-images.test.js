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
const { assertPublicUrl, isPrivateAddress, safeFileName, safeLookup, fetchImage, decodeBase64Image, customImageInput, assertFits, withCustomImage, customImagesFor, customImageFile, setCustomImage } = mod;

const png = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#cc0000' } }).png().toBuffer();
const PUB = '7f3c2a1e-4b5d-4c6e-8f90-123456789abc';

describe('addresses', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1', '::127.0.0.1', '64:ff9b::7f00:1', '64:ff9b::a9fe:a9fe', '2002:7f00:1::', '2001:0:4136:e378:8000:63bf:3fff:fdd2', 'fec0::1', 'ff02::1', '[::1]', '0:0:0:0:0:ffff:7f00:1'])('%s is not public', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '1.1.1.1', '172.15.0.1', '172.32.0.1', '2606:4700:4700::1111', '2a00:1450:4001:81b::200e'])('%s is public', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
  it.each([
    ['http://example.com/a.png', /https/],
    ['https://user:pw@example.com/a.png', /logowania/],
    ['https://example.com:8443/a.png', /portu 443/],
    ['https://127.0.0.1/a.png', /niepubliczny/],
    ['https://[::1]/a.png', /niepubliczny/],
    ['https://[::ffff:127.0.0.1]/a.png', /niepubliczny/],
    ['https://[::ffff:7f00:1]/a.png', /niepubliczny/],
    ['https://[0:0:0:0:0:ffff:a9fe:a9fe]/a.png', /niepubliczny/],
    ['https://[64:ff9b::7f00:1]/a.png', /niepubliczny/],
    ['https://0x7f.1/a.png', /niepubliczny/],
    ['https://2130706433/a.png', /niepubliczny/],
    ['https://127.1/a.png', /niepubliczny/],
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
  const item = { id: 'i1', channel: 'website', status: 'draft', revision: 3, format: 'landscape', projectId: 'p1', extraProjectIds: [], graphic: { projectId: 'p1' }, extraGraphics: [] };
  const publication = { id: PUB, status: 'draft' };
  const fakeDb = () => {
    const events = [];
    const db = {
      events,
      revision: 3,
      $transaction: async (cb) => cb(db),
      studioPublicationItem: { updateMany: vi.fn(async ({ where }) => { if (where.revision !== db.revision) return { count: 0 }; db.revision += 1; return { count: 1 }; }) },
      studioPublishEvent: {
        create: vi.fn(async ({ data }) => { const e = { id: `00000000-0000-4000-8000-00000000000${events.length + 1}`, createdAt: new Date(2026, 11, events.length + 1), ...data }; events.push(e); return e; }),
        findMany: vi.fn(async ({ where }) => events.filter((e) => where.itemId.in.includes(e.itemId) && where.action.in.includes(e.action)).sort((a, b) => b.createdAt - a.createdAt)),
        findFirst: vi.fn(async ({ where }) => events.find((e) => e.id === where.id && e.action === where.action) || null),
      },
    };
    return db;
  };

  it('stores a fitting image as an event and replaces it later; clearing brings the Studio graphic back', async () => {
    const db = fakeDb();
    const first = await setCustomImage(db, 'owner', { publication, item: { ...item, revision: db.revision }, index: 1, buffer: await png(1920, 1080), name: 'okladka.png', source: 'upload', actor: 'agent:Social' });
    expect(first).toMatchObject({ index: 1, width: 1920, height: 1080, name: 'okladka.png' });
    expect(fs.existsSync(path.join(storage, db.events[0].payload.storageKey))).toBe(true);
    expect([...(await customImagesFor(db, ['i1'])).get('i1').keys()]).toEqual([1]);
    await setCustomImage(db, 'owner', { publication, item: { ...item, revision: db.revision }, index: 1, buffer: await png(1920, 1080), source: 'url', actor: 'agent:Social' });
    expect((await customImagesFor(db, ['i1'])).get('i1').get(1).eventId).toBe(db.events[1].id);
    await setCustomImage(db, 'owner', { publication, item: { ...item, revision: db.revision }, index: 1, buffer: null, actor: 'agent:Social' });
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
    const saved = await setCustomImage(db, 'owner', { publication, item: { ...item, revision: db.revision }, index: 1, buffer: await png(1920, 1080), source: 'upload', actor: 'agent:Social' });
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

describe('file names and formats', () => {
  it.each([
    ['../../etc/passwd', 'passwd.png'],
    ['..\\..\\windows\\system32\\x.PNG', 'x.png'],
    ['Instagram/../../../home/x/.ssh/authorized_keys.png', 'authorized_keys.png'],
    ['okładka meczu.jpeg', 'okładka meczu.png'],
    ['.hidden', 'hidden.png'],
    ['a<b>:c*.png', 'a-b--c.png'],
    ['...', 'obraz.png'],
    ['', 'obraz.png'],
  ])('%j becomes %j', (input, expected) => {
    expect(safeFileName(input)).toBe(expected);
  });
  it('never contains a path separator or a dot-dot, whatever comes in', () => {
    for (const input of ['a/../b', '../', '..\\', '%2e%2e/x', 'x/..', '....//....//y', 'a\u0000b']) {
      const out = safeFileName(input);
      expect(out).not.toMatch(/[\\/]/);
      expect(out).not.toContain('..');
      expect(out.endsWith('.png')).toBe(true);
    }
  });
  it('stores the sanitised name', async () => {
    const db = fakeDbForNames();
    const out = await setCustomImage(db, 'owner', { publication: { id: PUB, status: 'draft' }, item: { id: 'i1', channel: 'website', status: 'draft', revision: 3, format: 'landscape', graphic: { projectId: 'p1' }, extraGraphics: [] }, index: 1, buffer: await png(1920, 1080), name: '../../x/evil.png', source: 'upload', actor: 'agent:Social' });
    expect(out.name).toBe('evil.png');
  });
  it('lists the channel format among the formats even when the Studio project lacks it (so links name the right file)', () => {
    const feedItem = { id: 'i2', channel: 'instagram_feed', format: 'feed', projectId: 'p2', extraProjectIds: [] };
    const image = { eventId: '00000000-0000-4000-8000-000000000002', sha256: 'e'.repeat(64), format: 'feed', width: 1080, height: 1350, name: 'a.png', uploadedAt: new Date(), actor: 'x' };
    const storyOnly = { projectId: 'p2', name: 'Relacja', formats: ['story'], valid: false, errors: [], exportJobId: null, exportFiles: [], contentHash: 'x', revision: 1 };
    const g = withCustomImage(feedItem, 1, storyOnly, image);
    expect(g.formats).toContain('feed');
    // The same choice channelGraphics makes: the channel's format when the graphic has it.
    expect(g.formats.includes(feedItem.format) ? feedItem.format : g.formats[0]).toBe('feed');
  });
});

function fakeDbForNames() {
  const db = {
    $transaction: async (cb) => cb(db),
    studioPublicationItem: { updateMany: vi.fn(async () => ({ count: 1 })) },
    studioPublishEvent: { create: vi.fn(async ({ data }) => ({ id: '00000000-0000-4000-8000-0000000000aa', ...data })) },
  };
  return db;
}

describe('a concurrent change of the channel', () => {
  it('turns into a 409 and stores no event', async () => {
    const db = fakeDbForNames();
    db.studioPublicationItem.updateMany = vi.fn(async () => ({ count: 0 }));
    await expect(setCustomImage(db, 'owner', { publication: { id: PUB, status: 'draft' }, item: { id: 'i1', channel: 'website', status: 'draft', revision: 3, format: 'landscape', graphic: { projectId: 'p1' }, extraGraphics: [] }, index: 1, buffer: null, actor: 'agent:Social' })).rejects.toMatchObject({ status: 409 });
    expect(db.studioPublishEvent.create).not.toHaveBeenCalled();
  });
});

describe('the package with an own image', () => {
  it('puts the image under a harmless name, even if a stored name climbs out of the folder', async () => {
    const { publicationPackage } = await import('../../studio/publications/service.js');
    const { hash } = await import('../../studio/storage.js');
    const { unzipSync } = await import('fflate');
    const bytes = await png(1920, 1080);
    const key = 'assets/package-test.png';
    fs.mkdirSync(path.join(storage, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(storage, key), bytes);
    const sha = 'a'.repeat(64);
    const copy = { title: 'Wygrana', excerpt: 'Krótko.', content: 'Treść.', tags: [], coverAlt: 'Okładka' };
    const row = { id: 'i1', publicationId: PUB, channel: 'website', status: 'approved', revision: 2, format: 'landscape', projectId: null, extraProjectIds: [], copy, copyOrigin: 'manual', plannedAt: null, events: [], approvedHash: hash({ copy, graphic: `custom:${sha}`, format: 'landscape' }) };
    const event = { id: '00000000-0000-4000-8000-0000000000bb', itemId: 'i1', action: 'custom-image', actor: 'agent:Social', createdAt: new Date(), payload: { index: 1, storageKey: key, format: 'landscape', width: 1920, height: 1080, sha256: sha, name: '../../../home/x/.ssh/authorized_keys.png' } };
    const db = {
      studioPublication: { findFirst: vi.fn(async () => ({ id: PUB, ownerId: 'owner', title: 'T', status: 'draft', playbook: 'news', facts: { kind: 'manual' }, factsHash: 'h', items: [row] })) },
      studioPublishEvent: { findMany: vi.fn(async () => [event]), findFirst: vi.fn(async () => event) },
    };
    const { zip } = await publicationPackage(db, 'owner', PUB);
    const names = Object.keys(unzipSync(zip));
    expect(names.some((n) => n.endsWith('/authorized_keys.png'))).toBe(true);
    for (const n of names) {
      expect(n).not.toContain('..');
      expect(n.startsWith('/')).toBe(false);
    }
  });
});
