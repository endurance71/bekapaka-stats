import { describe, it, expect, vi, beforeEach } from 'vitest';

// Moving the date of a channel (also an approved one) and archiving drafts, without a database.
const state = {};
vi.mock('../../studio/publications/service.js', () => ({
  publicationView: vi.fn(async () => state.publication),
  updateItem: vi.fn(async (_db, _owner, _pubId, itemId, input) => {
    state.updated = { itemId, input };
    return state.publication;
  }),
  archivePublication: vi.fn(async () => {
    state.publication = { ...state.publication, status: 'archived' };
  }),
}));

const { rescheduleChannel, archiveDraftPublication } = await import('../../studio/agent/changes.js');
const { updateItem, archivePublication } = await import('../../studio/publications/service.js');

const item = (channel, status, extra = {}) => ({ id: `i-${channel}`, channel, status, revision: 4, plannedAt: '2026-12-05T10:00:00.000Z', ...extra });
const publication = (status, items) => ({ id: 'p1', title: 'Artykuł', status, items });
const db = () => ({ studioPublishEvent: { create: vi.fn(async () => ({})) } });
const NOW = '2026-12-01T12:00:00.000Z';

describe('rescheduleChannel', () => {
  beforeEach(() => {
    vi.mocked(updateItem).mockClear();
    state.updated = undefined;
  });

  it('moves a draft channel without writing an event', async () => {
    const d = db();
    const p = publication('draft', [item('website', 'draft')]);
    await rescheduleChannel(d, 'owner', p, 'website', NOW);
    expect(state.updated).toEqual({ itemId: 'i-website', input: { expectedRevision: 4, plannedAt: NOW } });
    expect(d.studioPublishEvent.create).not.toHaveBeenCalled();
  });

  it('moves an approved channel (e.g. the article to „now”) and records who moved it from when to when', async () => {
    const d = db();
    const p = publication('draft', [item('website', 'approved')]);
    await rescheduleChannel(d, 'owner', p, 'website', NOW);
    expect(state.updated.input.plannedAt).toBe(NOW);
    expect(d.studioPublishEvent.create).toHaveBeenCalledWith({ data: { itemId: 'i-website', action: 'rescheduled', actor: 'agent', payload: { from: '2026-12-05T10:00:00.000Z', to: NOW } } });
  });

  it.each(['published', 'skipped'])('refuses a %s channel and changes nothing', async (status) => {
    const d = db();
    const p = publication('draft', [item('website', status)]);
    await expect(rescheduleChannel(d, 'owner', p, 'website', NOW)).rejects.toMatchObject({ status: 409 });
    expect(updateItem).not.toHaveBeenCalled();
    expect(d.studioPublishEvent.create).not.toHaveBeenCalled();
  });

  it('refuses a channel the publication does not have', async () => {
    await expect(rescheduleChannel(db(), 'owner', publication('draft', [item('facebook', 'draft')]), 'website', NOW)).rejects.toMatchObject({ status: 404 });
    expect(updateItem).not.toHaveBeenCalled();
  });
});

describe('archiveDraftPublication', () => {
  beforeEach(() => vi.mocked(archivePublication).mockClear());

  it('archives a publication whose channels are drafts or skipped', async () => {
    state.publication = publication('draft', [item('facebook', 'draft'), item('website', 'skipped')]);
    const out = await archiveDraftPublication({}, 'owner', 'p1');
    expect(archivePublication).toHaveBeenCalledWith({}, 'owner', 'p1', true);
    expect(out.status).toBe('archived');
  });

  it.each([['approved'], ['published']])('does not archive when a channel is %s and names the channel', async (status) => {
    state.publication = publication('draft', [item('facebook', 'draft'), item('website', status)]);
    await expect(archiveDraftPublication({}, 'owner', 'p1')).rejects.toMatchObject({ status: 409, message: expect.stringContaining(`website (${status})`) });
    expect(archivePublication).not.toHaveBeenCalled();
  });

  it('leaves an already archived publication alone', async () => {
    state.publication = publication('archived', [item('facebook', 'draft')]);
    await archiveDraftPublication({}, 'owner', 'p1');
    expect(archivePublication).not.toHaveBeenCalled();
  });
});
