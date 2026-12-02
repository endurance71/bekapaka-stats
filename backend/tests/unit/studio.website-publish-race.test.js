import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Publishing the website article against taking the channel back to a draft, without a database or a CMS.
const state = {};
vi.mock('../../studio/publications/service.js', async (importOriginal) => ({
  ...(await importOriginal()),
  publicationView: vi.fn(async () => state.view),
  updateItem: vi.fn(async (_db, _owner, _pubId, itemId, input, actor) => {
    state.order.push('reopen');
    state.updated = { itemId, input, actor };
    return state.view;
  }),
}));
vi.mock('../../studio/publications/custom-images.js', async (importOriginal) => ({
  ...(await importOriginal()),
  customImageFile: vi.fn(async () => ({ storageKey: 'k', sha256: 'sha' })),
}));

const { publishWebsite, publishDueWebsite, syncWebsiteDraft } = await import('../../studio/publications/website.js');
const { reopenChannel } = await import('../../studio/agent/changes.js');
const { tools } = await import('../../studio/agent/mcp.js');
const { updateItem } = await import('../../studio/publications/service.js');
const { hash } = await import('../../studio/storage.js');

const PUB = '3b2f2a7e-6f4d-4f43-9d0e-0a1b2c3d4e5f';
const ITEM = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const copy = { title: 'Wynik', excerpt: 'e', content: 'c', tags: [] };
const viewItem = (extra = {}) => ({
  id: ITEM, channel: 'website', status: 'approved', revision: 4, stale: false, externalId: 'doc-1', copy, format: 'feed',
  graphic: { custom: true, exportJobId: PUB }, ...extra,
});

// A small fake of the rows publishWebsite touches. `row` is the stored item; hooks run at chosen moments.
function fakeDb({ row, autoPublish = true } = {}) {
  const events = [];
  const db = {
    row,
    events,
    studioPublishEvent: {
      findFirst: vi.fn(async ({ where }) => {
        if (where.action === 'cms-draft') return { payload: { copyHash: hash(copy), coverSha: 'sha', slug: 'wynik' } };
        if (where.action === 'approved') return { payload: { autoPublish } };
        return null;
      }),
      create: vi.fn(async ({ data }) => events.push(data)),
    },
    studioPublicationItem: {
      findUnique: vi.fn(async () => ({ status: db.row.status, revision: db.row.revision, approvedHash: db.row.approvedHash ?? 'h1' })),
      findMany: vi.fn(async ({ where }) => (db.row.status === where.status ? [{ id: ITEM, publicationId: PUB, revision: db.row.revision }] : [])),
      updateMany: vi.fn(async ({ where, data }) => {
        if (db.row.id !== where.id || db.row.status !== where.status || db.row.revision !== where.revision) return { count: 0 };
        Object.assign(db.row, { ...data, revision: db.row.revision + 1 });
        return { count: 1 };
      }),
      update: vi.fn(async ({ data }) => Object.assign(db.row, data)),
    },
    $transaction: async (fn) => fn(db),
  };
  return db;
}

let cmsCalls;
beforeEach(() => {
  process.env.STUDIO_CMS_URL = 'https://cms.example.test';
  process.env.STUDIO_CMS_WRITE_TOKEN = 'write-token';
  delete process.env.SITE_BASE_URL;
  cmsCalls = [];
  state.order = [];
  state.view = { id: PUB, title: 'Wynik', facts: { date: '2026-12-02' }, items: [viewItem()] };
  state.hook = undefined;
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    cmsCalls.push({ url: String(url), method: init?.method });
    await state.hook?.();
    return new Response(JSON.stringify({ data: { documentId: 'doc-1' } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
  vi.mocked(updateItem).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('publishWebsite: the channel changes while it is being published', () => {
  it('publishes an approved channel and records it', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4 } });
    await publishWebsite(db, 'owner', PUB, ITEM, 4);
    expect(cmsCalls.map((c) => c.method)).toEqual(['PUT']);
    expect(db.row.status).toBe('published');
    expect(db.events.map((e) => e.action)).toEqual(['published']);
  });

  it('does not touch the CMS when the channel was taken back to a draft after the view was read', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'draft', revision: 5 } });
    await expect(publishWebsite(db, 'owner', PUB, ITEM, 4)).rejects.toMatchObject({ status: 409 });
    expect(cmsCalls).toEqual([]);
    expect(db.row.status).toBe('draft');
  });

  it('never overwrites a reopen that lands while the CMS call is running: stays a draft, the conflict is recorded loudly', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4 } });
    state.hook = async () => Object.assign(db.row, { status: 'draft', revision: 5 });
    await expect(publishWebsite(db, 'owner', PUB, ITEM, 4)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('Wycofaj go w panelu Strapi') });
    expect(db.row.status).toBe('draft');
    expect(db.events.map((e) => e.action)).toEqual(['publish-conflict']);
    expect(db.row.error).toContain('Strapi');
  });
});

describe('publishWebsite: only the revision moves while it is being published', () => {
  it('still records it as published when the approval stayed (e.g. the date was moved), no false conflict', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4, approvedHash: 'h1' } });
    state.hook = async () => Object.assign(db.row, { revision: 5 });
    await publishWebsite(db, 'owner', PUB, ITEM, 4);
    expect(db.row.status).toBe('published');
    expect(db.events.map((e) => e.action)).toEqual(['published']);
  });

  it('is a conflict when the approval itself changed meanwhile (new approval hash)', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4, approvedHash: 'h1' } });
    state.hook = async () => Object.assign(db.row, { revision: 5, approvedHash: 'h2' });
    await expect(publishWebsite(db, 'owner', PUB, ITEM, 4)).rejects.toMatchObject({ status: 409 });
    expect(db.row.status).toBe('approved');
    expect(db.events.map((e) => e.action)).toEqual(['publish-conflict']);
  });
});

describe('syncWebsiteDraft: author of the cover record', () => {
  const sync = async (graphic) => {
    state.view = { id: PUB, title: 'Wynik', facts: { date: '2026-12-02' }, items: [viewItem({ status: 'draft', graphic })] };
    const db = fakeDb({ row: { id: ITEM, status: 'draft', revision: 4 } });
    db.studioJob = { findFirst: vi.fn(async () => ({ id: 'j1', result: { expiresAt: new Date(Date.now() + 3600_000).toISOString(), files: [{ key: 'feed', mime: 'image/png' }] } })) };
    db.studioExport = { findUnique: vi.fn(async () => ({ manifest: { assets: [] } })) };
    db.studioPublishEvent.findFirst = vi.fn(async () => ({ payload: { coverSha: 'sha', coverFileId: 1, coverUrl: '/uploads/c.png', slug: 'wynik', copyHash: 'x' } }));
    await syncWebsiteDraft(db, 'owner', PUB, ITEM);
    return cmsCalls.find((c) => c.url.includes('/api/media-records'));
  };

  it('own cover image: the media record has no author (null), consent unchanged', async () => {
    fetch.mockImplementation(async (url, init) => {
      cmsCalls.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(init.body) : undefined });
      return new Response(JSON.stringify({ data: { documentId: 'doc-1' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const call = await sync({ custom: true, exportJobId: PUB });
    expect(call.body.data.author).toBeNull();
    expect(call.body.data.consentStatus).toBe('not_required');
  });
});

describe('syncWebsiteDraft: Studio graphic cover keeps its author', () => {
  it('a graphic exported by Studio still gets "BeKaPaKa Studio"', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'draft', revision: 4 } });
    state.view = { id: PUB, title: 'Wynik', facts: { date: '2026-12-02' }, items: [viewItem({ status: 'draft', graphic: { exportJobId: 'j1' } })] };
    db.studioJob = { findFirst: vi.fn(async () => ({ id: 'j1', result: { expiresAt: new Date(Date.now() + 3600_000).toISOString(), files: [{ key: 'feed', mime: 'image/png', sha256: 'sha', storageKey: 'k' }] } })) };
    db.studioExport = { findUnique: vi.fn(async () => ({ manifest: { assets: [] } })) };
    db.studioPublishEvent.findFirst = vi.fn(async () => ({ payload: { coverSha: 'sha', coverFileId: 1, coverUrl: '/uploads/c.png', slug: 'wynik', copyHash: 'x' } }));
    fetch.mockImplementation(async (url, init) => {
      cmsCalls.push({ url: String(url), method: init?.method, body: init?.body ? JSON.parse(init.body) : undefined });
      return new Response(JSON.stringify({ data: { documentId: 'doc-1' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    await syncWebsiteDraft(db, 'owner', PUB, ITEM);
    expect(cmsCalls.find((c) => c.url.includes('/api/media-records')).body.data.author).toBe('BeKaPaKa Studio');
  });
});

describe('publishDueWebsite', () => {
  it('publishes an approved channel that is due', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4 } });
    expect(await publishDueWebsite(db, 'owner', new Date())).toEqual([ITEM]);
  });

  it('does not retry a channel after publish-conflict once it is a draft', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4 } });
    state.hook = async () => Object.assign(db.row, { status: 'draft', revision: 5 });
    expect(await publishDueWebsite(db, 'owner', new Date())).toEqual([]);
    expect(db.events.map((e) => e.action)).toEqual(['publish-conflict', 'publish-failed']);
    cmsCalls.length = 0;
    expect(await publishDueWebsite(db, 'owner', new Date(Date.now() + 11 * 60_000))).toEqual([]);
    expect(cmsCalls).toEqual([]);
  });

  it('skips a channel that was taken back to a draft: asks only for approved ones and calls no CMS', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'draft', revision: 5 } });
    expect(await publishDueWebsite(db, 'owner', new Date())).toEqual([]);
    expect(db.studioPublicationItem.findMany.mock.calls[0][0].where).toMatchObject({ channel: 'website', status: 'approved' });
    expect(cmsCalls).toEqual([]);
  });
});

describe('reopen_channel next to a running publication', () => {
  it('waits for the publication of the same channel to end, then finds it published and refuses', async () => {
    const db = fakeDb({ row: { id: ITEM, status: 'approved', revision: 4 } });
    let release;
    state.hook = () => new Promise((resolve) => (release = resolve));
    const publishing = publishWebsite(db, 'owner', PUB, ITEM, 4).then(() => state.order.push('published'));
    await vi.waitFor(() => expect(cmsCalls).toHaveLength(1));
    const reopening = reopenChannel(db, 'owner', state.view, 'website', { ownerApproval: 'cofnij' }).catch((e) => state.order.push(`refused:${e.status}`));
    await new Promise((r) => setTimeout(r, 20));
    expect(state.order).toEqual([]); // the reopen has not run while the CMS call is open
    release();
    await Promise.all([publishing, reopening]);
    expect(state.order[0]).toBe('published');
    expect(state.order).toContain('reopen'); // it runs only after, on a view that updateItem itself rejects once the row is published
  });

  it('the MCP tool passes the owner\'s words and the agent name, and refuses without them', async () => {
    const tool = tools.find((t) => t.name === 'reopen_channel');
    expect(tool.scope).toBe('draft');
    expect(tool.inputSchema.required).toEqual(['publicationId', 'channel', 'ownerApproval']);
    state.view = { id: PUB, title: 'Wynik', items: [viewItem()] };
    const out = await tool.run({}, 'owner', { publicationId: PUB, channel: 'website', ownerApproval: ' usuń akapit ' }, { name: 'Social BeKaPaKa' });
    expect(state.updated).toEqual({ itemId: ITEM, input: { expectedRevision: 4, status: 'draft', ownerApproval: 'usuń akapit' }, actor: 'agent:Social BeKaPaKa' });
    expect(JSON.stringify(out)).toContain('accept_publication');
    updateItem.mockClear();
    await expect(tool.run({}, 'owner', { publicationId: PUB, channel: 'website' }, { name: 'x' })).rejects.toThrow();
    await expect(tool.run({}, 'owner', { publicationId: PUB, channel: 'website', ownerApproval: ' ' }, { name: 'x' })).rejects.toThrow();
    expect(updateItem).not.toHaveBeenCalled();
  });
});
