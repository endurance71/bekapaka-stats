import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Readable } from 'node:stream';

// Own image sent as a raw file to a signed address (request_image_upload), without a public link or base64.
process.env.STUDIO_OWNER_ID = 'owner';
const state = {};
vi.mock('../../studio/publications/service.js', () => ({ publicationView: vi.fn(async () => state.publication) }));
vi.mock('../../studio/publications/custom-images.js', () => ({
  MAX_IMAGE_BYTES: 8 * 1024 * 1024,
  setCustomImage: vi.fn(async (_db, _owner, input) => {
    state.saved = input;
    return { index: input.index, width: 1080, height: 1350 };
  }),
}));

const { signedUploadUrl, resolveUpload, readBody, storeUpload, UPLOAD_TTL_MS } = await import('../../studio/agent/uploads.js');

const PUB = '7f3c2a1e-4b5d-4c6e-8f90-123456789abc';
const agent = { id: 'a'.repeat(64), name: 'OpenBot', ownerId: 'owner', scopes: ['draft', 'graphics'], revokedAt: null };
const db = { studioAgentToken: { findFirst: vi.fn(async ({ where }) => (agent.id.startsWith(where.id.startsWith) && !state.revoked ? agent : null)) } };
const paramsOf = (url) => {
  const u = new URL(url);
  return { ...Object.fromEntries(u.searchParams), publicationId: u.pathname.split('/').pop() };
};

describe('signed upload address', () => {
  beforeEach(() => {
    state.revoked = false;
  });
  it('carries no token and resolves to the agent, channel and place', async () => {
    const { url } = signedUploadUrl(agent, { publicationId: PUB, channel: 'facebook', index: 1 });
    expect(url).toContain(`/api/studio/v1/agent-uploads/${PUB}?`);
    expect(url).not.toContain(agent.id);
    const up = await resolveUpload(db, paramsOf(url));
    expect(up).toMatchObject({ publicationId: PUB, channel: 'facebook', index: 1, agent: { name: 'OpenBot' } });
  });
  it('refuses another channel, another place, an expired address and a revoked token', async () => {
    const { url } = signedUploadUrl(agent, { publicationId: PUB, channel: 'facebook', index: 1 });
    expect(await resolveUpload(db, { ...paramsOf(url), channel: 'website' })).toBeNull();
    expect(await resolveUpload(db, { ...paramsOf(url), index: '2' })).toBeNull();
    const old = signedUploadUrl(agent, { publicationId: PUB, channel: 'facebook', index: 1 }, Date.now() - UPLOAD_TTL_MS - 1000);
    expect(await resolveUpload(db, paramsOf(old.url))).toBeNull();
    state.revoked = true;
    expect(await resolveUpload(db, paramsOf(url))).toBeNull();
  });
});

describe('raw body', () => {
  const req = (chunks, length) => Object.assign(Readable.from(chunks), { get: (h) => (h === 'Content-Length' ? length : undefined) });
  it('reads a file of a few megabytes', async () => {
    const big = Buffer.alloc(3 * 1024 * 1024, 1);
    expect((await readBody(req([big]))).length).toBe(big.length);
  });
  it('refuses more than the limit, declared or streamed', async () => {
    await expect(readBody(req([Buffer.alloc(10)], String(9 * 1024 * 1024)))).rejects.toMatchObject({ status: 413 });
    await expect(readBody(req([Buffer.alloc(6), Buffer.alloc(6)]), 10)).rejects.toMatchObject({ status: 413 });
  });
});

describe('storeUpload', () => {
  it('saves the file as the channel own image, as upload_publication_image does', async () => {
    state.publication = { id: PUB, status: 'draft', items: [{ id: 'i1', channel: 'facebook', status: 'draft' }] };
    const buffer = Buffer.from('png');
    await storeUpload({}, { agent, publicationId: PUB, channel: 'facebook', index: 1, name: 'b.png' }, buffer);
    expect(state.saved).toMatchObject({ index: 1, buffer, name: 'b.png', source: 'upload', actor: 'agent:OpenBot', item: { id: 'i1' } });
  });
  it('refuses an empty body and a missing channel', async () => {
    await expect(storeUpload({}, { agent, publicationId: PUB, channel: 'facebook', index: 1 }, Buffer.alloc(0))).rejects.toMatchObject({ status: 400 });
    await expect(storeUpload({}, { agent, publicationId: PUB, channel: 'website', index: 1 }, Buffer.from('x'))).rejects.toMatchObject({ status: 404 });
  });
});
