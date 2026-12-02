// Own images for a channel: an agent (or the owner) supplies a finished PNG/JPEG/WebP instead of the Studio render,
// e.g. a graphic made elsewhere. The image is kept as a `custom-image` event of the channel and, in the publication view,
// stands in for the exported graphic of its place in the set (1 = cover). Readiness, approval, the website cover, the
// package and the agent's file links then treat it like an export; nothing else about the channel changes.
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import sharp from 'sharp';
import { z } from 'zod';
import { fail } from '../config.js';
import { formats } from '../contracts.js';
import { filePath, saveImage } from '../storage.js';

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 12_000;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
// The image must have the proportions of the channel's format (1080×1350, 1080×1920, …) within 2%, and not be tiny.
const RATIO_TOLERANCE = 0.02;
const MIN_WIDTH_SHARE = 0.5;

export const customImageInput = z
  .object({
    publicationId: z.string().uuid(),
    channel: z.string(),
    index: z.number().int().min(1).max(10).default(1),
    url: z.string().trim().url().max(2000).optional(),
    base64: z.string().max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 16).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    clear: z.boolean().default(false),
  })
  .strict()
  .refine((v) => (v.clear ? !v.url && !v.base64 : Boolean(v.url) !== Boolean(v.base64)), 'Podaj dokładnie jedno: url albo base64 (albo clear: true bez obrazu)');

// ---------- safe download ----------
// Everything that is not a public unicast address. A BlockList compares parsed addresses, so every spelling of an
// address (::ffff:7f00:1, ::ffff:127.0.0.1, 0x7f.1, …) is caught, not only the dotted one. (No ::ffff:0:0/96 rule: Node
// would then also block every IPv4 address; mapped addresses are unwrapped and judged as IPv4 below.)
const blocked = new net.BlockList();
for (const [net4, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]])
  blocked.addSubnet(net4, prefix, 'ipv4');
for (const [net6, prefix] of [['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]])
  blocked.addSubnet(net6, prefix, 'ipv6');

/** Private, loopback, link-local, mapped/translated and other non-public addresses (IPv4 and IPv6). */
export function isPrivateAddress(address) {
  const ip = String(address).replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(ip)) return blocked.check(ip, 'ipv4');
  if (!net.isIPv6(ip)) return true;
  // The URL parser gives every spelling of an IPv6 address one canonical form; an IPv4-mapped one is judged as IPv4.
  let canonical;
  try {
    canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  } catch {
    return true;
  }
  const mapped = canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mapped) {
    const [hi, lo] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
    return blocked.check(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`, 'ipv4');
  }
  return blocked.check(canonical, 'ipv6');
}

/** Only https, no credentials, no IP literal pointing inside, no odd ports. */
export function assertPublicUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    fail(422, 'Nieprawidłowy adres obrazu');
  }
  if (url.protocol !== 'https:') fail(422, 'Adres obrazu musi zaczynać się od https://');
  if (url.username || url.password) fail(422, 'Adres obrazu nie może zawierać danych logowania');
  if (url.port && url.port !== '443') fail(422, 'Adres obrazu musi używać portu 443');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && isPrivateAddress(host)) fail(422, 'Adres obrazu wskazuje na adres niepubliczny');
  if (!net.isIP(host) && (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.'))) fail(422, 'Adres obrazu musi być publiczną nazwą hosta');
  return url;
}

/** DNS lookup that refuses non-public answers; used at connect time, so a rebinding host cannot slip through. */
export function safeLookup(resolver = dns.lookup) {
  return (hostname, options, callback) => {
    resolver(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err);
      const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIPv6(addresses) ? 6 : 4 }];
      if (!list.length || list.some((a) => isPrivateAddress(a.address))) return callback(Object.assign(new Error('Adres niepubliczny'), { code: 'EPRIVATE' }));
      if (options?.all) return callback(null, list);
      callback(null, list[0].address, list[0].family);
    });
  };
}

function defaultGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: safeLookup(), timeout: FETCH_TIMEOUT_MS, headers: { Accept: ALLOWED_TYPES.join(', '), 'User-Agent': 'BeKaPaKa-Studio/1' } }, (res) => resolve({ status: res.statusCode, headers: res.headers, body: res }));
    req.on('timeout', () => req.destroy(Object.assign(new Error('Przekroczono czas pobierania'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
  });
}

async function readLimited(body, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.length;
    if (size > limit) {
      body.destroy?.();
      fail(413, `Obraz przekracza ${limit / 1024 / 1024} MB`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Downloads an image from a public https address (no private hosts, at most 3 redirects, 8 MB, image types only). */
export async function fetchImage(rawUrl, { get = defaultGet } = {}) {
  let url = assertPublicUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await get(url);
    } catch (err) {
      fail(502, err.code === 'EPRIVATE' ? 'Adres obrazu wskazuje na adres niepubliczny' : `Nie udało się pobrać obrazu (${err.code || err.message})`);
    }
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      res.body?.resume?.();
      url = assertPublicUrl(new URL(res.headers.location, url).toString());
      continue;
    }
    if (res.status !== 200) {
      res.body?.resume?.();
      fail(502, `Serwer obrazu odpowiedział ${res.status}`);
    }
    const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.includes(type)) {
      res.body?.resume?.();
      fail(422, `Obraz musi być PNG, JPEG albo WebP (serwer podał „${type || 'brak typu'}”)`);
    }
    const declared = Number(res.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) {
      res.body?.resume?.();
      fail(413, `Obraz przekracza ${MAX_IMAGE_BYTES / 1024 / 1024} MB`);
    }
    return readLimited(res.body, MAX_IMAGE_BYTES);
  }
  fail(502, 'Za dużo przekierowań adresu obrazu');
}

/** A file name that cannot climb out of a folder (ZIP entry, download): no path, no odd characters, never empty. */
export function safeFileName(value, fallback = 'obraz') {
  const base = String(value || '').split(/[\\/]/).pop().replace(/\.(png|jpe?g|webp)$/i, '');
  const clean = base.replace(/[^\p{L}\p{N}._ -]/gu, '-').replace(/\.{2,}/g, '.').replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 100);
  return `${clean || fallback}.png`;
}

export function decodeBase64Image(value) {
  const clean = value.replace(/^data:image\/[a-z+.-]+;base64,/i, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || !clean.length) fail(422, 'base64 jest nieprawidłowy');
  const buffer = Buffer.from(clean, 'base64');
  if (buffer.length > MAX_IMAGE_BYTES) fail(413, `Obraz przekracza ${MAX_IMAGE_BYTES / 1024 / 1024} MB`);
  return buffer;
}

// ---------- the images of a channel ----------
/** Newest decision per place in the set: Map<itemId, Map<index, image | null>> (null = cleared). */
export async function customImagesFor(db, itemIds) {
  const result = new Map();
  if (!itemIds.length) return result;
  const events = await db.studioPublishEvent.findMany({ where: { itemId: { in: itemIds }, action: { in: ['custom-image', 'custom-image-cleared'] } }, orderBy: { createdAt: 'desc' } });
  for (const e of events) {
    const index = e.payload?.index;
    if (!Number.isInteger(index)) continue;
    const forItem = result.get(e.itemId) || new Map();
    if (!forItem.has(index)) forItem.set(index, e.action === 'custom-image' ? { eventId: e.id, uploadedAt: e.createdAt, actor: e.actor, ...e.payload } : null);
    result.set(e.itemId, forItem);
  }
  return result;
}

/** Stored file of one custom image event, or null. `eventId` is what an exported graphic carries as exportJobId. */
export async function customImageFile(db, owner, eventId) {
  if (!z.string().uuid().safeParse(eventId).success) return null;
  const e = await db.studioPublishEvent.findFirst({ where: { id: eventId, action: 'custom-image', item: { publication: { ownerId: owner } } } });
  return e?.payload?.storageKey ? { eventId: e.id, path: filePath(e.payload.storageKey), ...e.payload } : null;
}

/**
 * The graphic state of place `index` of a channel with the custom image in it: it looks exported and valid (the
 * owner approves the image itself), keeps the project when there is one and hashes by the image, so a new image
 * makes an earlier approval stale.
 */
export function withCustomImage(item, index, graphic, custom) {
  if (!custom) return graphic;
  return {
    ...(graphic || {}),
    projectId: graphic?.projectId ?? (index === 1 ? item.projectId : (item.extraProjectIds || [])[index - 2]) ?? null,
    name: graphic?.name || custom.name,
    // The channel's own format must be among the formats, or links to the file would name another one.
    formats: [...new Set([...(graphic?.formats || []), item.format])],
    format: item.format,
    hasFormat: true,
    valid: true,
    errors: [],
    status: 'draft',
    revision: graphic?.revision ?? 0,
    contentHash: `custom:${custom.sha256}`,
    signature: { composition: 'external' },
    exportJobId: custom.eventId,
    exportFiles: [{ key: custom.format, name: custom.name, mime: 'image/png', width: custom.width, height: custom.height, sha256: custom.sha256 }],
    custom: { index, name: custom.name, width: custom.width, height: custom.height, sha256: custom.sha256, uploadedAt: custom.uploadedAt, actor: custom.actor },
  };
}

/** Throws unless the image has the proportions and a sensible size for the channel's format. */
export function assertFits(format, width, height) {
  const target = formats[format];
  if (!target) fail(422, 'Nieznany format kanału');
  const ratio = width / height;
  const wanted = target.width / target.height;
  if (Math.abs(ratio - wanted) / wanted > RATIO_TOLERANCE)
    fail(422, `Obraz ma proporcje ${width}×${height}, a ten kanał publikuje ${target.label} (${target.width}×${target.height}). Dostarcz obraz w tych proporcjach.`);
  if (width < target.width * MIN_WIDTH_SHARE) fail(422, `Obraz jest za mały (${width}×${height}); minimum to ${Math.round(target.width * MIN_WIDTH_SHARE)} px szerokości.`);
}

// The event and the channel's revision change together (a concurrent approval or edit makes this a 409).
async function recordAndBump(db, item, data) {
  return db.$transaction(async (tx) => {
    const updated = await tx.studioPublicationItem.updateMany({ where: { id: item.id, revision: item.revision }, data: { revision: { increment: 1 } } });
    if (!updated.count) fail(409, 'Kanał zmienił się na innym urządzeniu. Odśwież widok i spróbuj ponownie.');
    return tx.studioPublishEvent.create({ data: { itemId: item.id, ...data } });
  });
}

/**
 * Stores an image for place `index` of a channel's graphics (draft channels only) and records who put it there, or,
 * with `buffer` null, clears it so the channel goes back to its Studio graphic. Returns the new state of the place.
 */
export async function setCustomImage(db, owner, { publication, item, index, buffer, name, source, actor }) {
  if (publication.status === 'archived') fail(409, 'Publikacja jest zarchiwizowana');
  if (item.status !== 'draft') fail(409, `Kanał ma status „${item.status}” — własny obraz można zmieniać tylko w roboczym kanale`);
  if (!item.graphic) fail(422, 'Ten kanał nie ma grafiki');
  if (index > 1 + (item.extraGraphics || []).length) fail(404, 'Ten kanał nie ma grafiki o takim numerze');
  if (!buffer) {
    await recordAndBump(db, item, { action: 'custom-image-cleared', actor, payload: { index } });
    return { index, cleared: true };
  }
  // Look at the image first: a broken file or wrong proportions are refused before anything is stored.
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: 40_000_000, animated: false }).metadata();
  } catch {
    fail(400, 'Nie można odczytać obrazu. Obsługiwane pliki: PNG, JPEG, WebP.');
  }
  if (!['png', 'jpeg', 'webp'].includes(meta.format)) fail(400, 'Obsługiwane pliki: PNG, JPEG, WebP');
  const swap = meta.orientation >= 5;
  assertFits(item.format, swap ? meta.height : meta.width, swap ? meta.width : meta.height);
  const saved = await saveImage(buffer);
  const payload = { index, storageKey: saved.storageKey, format: item.format, width: saved.width, height: saved.height, sha256: saved.contentHash, name: safeFileName(name, `${item.channel}-${index}`), source };
  const event = await recordAndBump(db, item, { action: 'custom-image', actor, payload });
  return { index, eventId: event.id, width: saved.width, height: saved.height, sha256: saved.contentHash, name: payload.name };
}
