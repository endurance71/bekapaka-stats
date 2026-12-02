// Own images straight from a file: an agent cannot put a 1–8 MB PNG into a tool call (base64 in the arguments is far
// too long), and it may have no public place to host it. request_image_upload hands it a signed, 15-minute address
// for one place in one channel; the agent sends the raw file there (curl --data-binary) and Studio stores it exactly as
// upload_publication_image would. The address carries no token: the signature is keyed with the token's stored hash,
// so revoking the token kills its addresses too.
import crypto from 'node:crypto';
import { z } from 'zod';
import { fail, origin, ownerId } from '../config.js';
import { publicationView } from '../publications/service.js';
import { MAX_IMAGE_BYTES, setCustomImage } from '../publications/custom-images.js';

export const UPLOAD_TTL_MS = 15 * 60_000;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'];

const signature = (secret, p) => crypto.createHmac('sha256', secret).update(`upload/${p.publicationId}/${p.channel}/${p.index}/${p.exp}`).digest('base64url');

/** Signed upload address for one place (index) in one channel of a publication. */
export function signedUploadUrl(agent, { publicationId, channel, index }, now = Date.now()) {
  const exp = now + UPLOAD_TTL_MS;
  const query = new URLSearchParams({ channel, index: String(index), t: agent.id.slice(0, 16), exp: String(exp), sig: signature(agent.id, { publicationId, channel, index, exp }) });
  return { url: `${origin()}/api/studio/v1/agent-uploads/${publicationId}?${query}`, expiresAt: new Date(exp).toISOString() };
}

const uploadQuery = z.object({
  publicationId: z.string().uuid(),
  channel: z.string().min(1).max(40),
  index: z.coerce.number().int().min(1).max(10),
  t: z.string().regex(/^[a-f0-9]{16}$/),
  exp: z.coerce.number().int(),
  sig: z.string().min(20).max(100),
  name: z.string().trim().min(1).max(120).optional(),
});

/** The token behind a valid, unexpired upload address, or null. */
export async function resolveUpload(db, params, now = Date.now()) {
  const parsed = uploadQuery.safeParse(params);
  if (!parsed.success) return null;
  const q = parsed.data;
  if (q.exp < now || q.exp > now + UPLOAD_TTL_MS + 60_000) return null;
  const agent = await db.studioAgentToken.findFirst({ where: { id: { startsWith: q.t }, ownerId: ownerId(), revokedAt: null } });
  if (!agent || !agent.scopes.includes('draft')) return null;
  const expected = Buffer.from(signature(agent.id, q));
  const given = Buffer.from(q.sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return { agent, ...q };
}

/** Reads the raw request body, refusing anything over the image limit without buffering it. */
export function readBody(req, limit = MAX_IMAGE_BYTES) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.get?.('Content-Length') || 0);
    if (declared > limit) return reject(Object.assign(new Error(`Obraz przekracza ${limit / 1024 / 1024} MB`), { status: 413 }));
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        req.removeAllListeners('data');
        req.resume();
        reject(Object.assign(new Error(`Obraz przekracza ${limit / 1024 / 1024} MB`), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** Stores the uploaded file as the channel's own image (same rules as upload_publication_image). */
export async function storeUpload(db, upload, buffer) {
  if (!buffer.length) fail(400, 'Pusty plik. Wyślij obraz jako treść żądania (curl --data-binary @plik.png).');
  const publication = await publicationView(db, upload.agent.ownerId, upload.publicationId);
  const item = publication.items.find((i) => i.channel === upload.channel);
  if (!item) fail(404, 'Publikacja nie ma tego kanału');
  return setCustomImage(db, upload.agent.ownerId, {
    publication,
    item,
    index: upload.index,
    buffer,
    name: upload.name,
    source: 'upload',
    actor: `agent:${upload.agent.name}`.slice(0, 120),
  });
}

export function uploadRoutes(router, db) {
  const handler = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!ownerId()) return res.status(503).json({ error: 'Studio czeka na konfigurację właściciela' });
    const upload = await resolveUpload(db, { ...req.query, publicationId: req.params.publicationId });
    if (!upload) return res.status(404).json({ error: 'Adres wysyłki wygasł albo jest nieprawidłowy. Poproś o nowy (request_image_upload).' });
    const type = String(req.get('Content-Type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.includes(type)) return res.status(415).json({ error: 'Wyślij surowy plik PNG, JPEG albo WebP (Content-Type: image/png), nie formularz.' });
    try {
      const buffer = await readBody(req);
      const saved = await storeUpload(db, upload, buffer);
      res.json({ saved, channel: upload.channel, note: 'Własny obraz zapisany. Pokaż go właścicielowi (render_graphics) razem z tekstem.' });
    } catch (err) {
      const status = err.status || err.statusCode;
      if (!status) console.error('Studio agent upload failed', err.name);
      res.status(status || 500).json({ error: status ? err.message : 'Zapis obrazu nie powiódł się' });
    }
  };
  router.put('/agent-uploads/:publicationId', handler);
  router.post('/agent-uploads/:publicationId', handler);
}
