import { describe, it, expect, vi, beforeEach } from 'vitest';

// Moving the date of a channel (also an approved one) and archiving drafts, without a database.
const state = {};
vi.mock('../../studio/publications/service.js', () => ({
  publicationView: vi.fn(async () => state.publication),
  updateItem: vi.fn(async (_db, _owner, _pubId, itemId, input, actor) => {
    state.updated = { itemId, input, actor };
    return state.publication;
  }),
  archivePublication: vi.fn(async () => {
    state.publication = { ...state.publication, status: 'archived' };
  }),
}));

const { rescheduleChannel, archiveDraftPublication, reopenChannel } = await import('../../studio/agent/changes.js');
const { updateItem, archivePublication } = await import('../../studio/publications/service.js');

const item = (channel, status, extra = {}) => ({ id: `i-${channel}`, channel, status, revision: 4, plannedAt: '2026-12-05T10:00:00.000Z', ...extra });
const publication = (status, items) => ({ id: 'p1', title: 'Artykuł', status, items });
const LATER = '2026-12-06T10:00:00.000Z';
const EARLIER = '2026-12-01T12:00:00.000Z';

describe('rescheduleChannel', () => {
  beforeEach(() => {
    vi.mocked(updateItem).mockClear();
    state.updated = undefined;
  });

  it('moves a draft channel, earlier or later, without any approval', async () => {
    const p = publication('draft', [item('website', 'draft')]);
    await rescheduleChannel({}, 'owner', p, 'website', EARLIER);
    expect(state.updated).toEqual({ itemId: 'i-website', input: { expectedRevision: 4, plannedAt: EARLIER }, actor: 'agent' });
  });

  it('moves an approved channel later without the owner OK (the approval stays, nothing is published sooner)', async () => {
    const p = publication('draft', [item('website', 'approved')]);
    await rescheduleChannel({}, 'owner', p, 'website', LATER);
    expect(state.updated.input).toEqual({ expectedRevision: 4, plannedAt: LATER });
  });

  it('refuses to bring an approved channel forward („now”) without ownerApproval and changes nothing', async () => {
    const p = publication('draft', [item('website', 'approved')]);
    await expect(rescheduleChannel({}, 'owner', p, 'website', EARLIER)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('ownerApproval') });
    expect(updateItem).not.toHaveBeenCalled();
  });

  it('brings an approved channel forward with the owner\'s verbatim OK, which goes on to the history', async () => {
    const p = publication('draft', [item('website', 'approved')]);
    await rescheduleChannel({}, 'owner', p, 'website', EARLIER, { ownerApproval: 'OK, wypuść teraz' });
    expect(state.updated.input).toEqual({ expectedRevision: 4, plannedAt: EARLIER, ownerApproval: 'OK, wypuść teraz' });
  });

  it('an approved channel without a date is already due, so moving it needs no OK', async () => {
    const p = publication('draft', [item('website', 'approved', { plannedAt: null })]);
    await rescheduleChannel({}, 'owner', p, 'website', EARLIER);
    expect(updateItem).toHaveBeenCalledOnce();
  });

  it.each(['published', 'skipped'])('refuses a %s channel and changes nothing', async (status) => {
    const p = publication('draft', [item('website', status)]);
    await expect(rescheduleChannel({}, 'owner', p, 'website', LATER, { ownerApproval: 'OK' })).rejects.toMatchObject({ status: 409 });
    expect(updateItem).not.toHaveBeenCalled();
  });

  it('refuses a channel the publication does not have', async () => {
    await expect(rescheduleChannel({}, 'owner', publication('draft', [item('facebook', 'draft')]), 'website', LATER)).rejects.toMatchObject({ status: 404 });
    expect(updateItem).not.toHaveBeenCalled();
  });
});

describe('archiveDraftPublication', () => {
  beforeEach(() => vi.mocked(archivePublication).mockClear());

  it('archives a publication whose channels are drafts or skipped, with the check inside the update', async () => {
    state.publication = publication('draft', [item('facebook', 'draft'), item('website', 'skipped')]);
    const out = await archiveDraftPublication({}, 'owner', 'p1');
    expect(archivePublication).toHaveBeenCalledWith({}, 'owner', 'p1', true, { onlyDraftItems: true });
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

describe('reopenChannel', () => {
  beforeEach(() => {
    vi.mocked(updateItem).mockClear();
    state.updated = undefined;
  });
  const p = (status, channel = 'website') => publication('draft', [item('facebook', 'approved'), item(channel, status)]);

  it('takes an approved channel back to a draft with the owner\'s verbatim OK, in his words, and only that channel', async () => {
    await reopenChannel({}, 'owner', p('approved'), 'website', { ownerApproval: '  Usuń akapit, cofnij do poprawki ', actor: 'agent:Social' });
    expect(state.updated).toEqual({ itemId: 'i-website', input: { expectedRevision: 4, status: 'draft', ownerApproval: 'Usuń akapit, cofnij do poprawki' }, actor: 'agent:Social' });
    expect(updateItem).toHaveBeenCalledOnce();
  });

  it.each([undefined, '', ' ', 'x'])('refuses without a real ownerApproval (%j) and changes nothing', async (ownerApproval) => {
    await expect(reopenChannel({}, 'owner', p('approved'), 'website', { ownerApproval })).rejects.toMatchObject({ status: 422 });
    expect(updateItem).not.toHaveBeenCalled();
  });

  it.each(['draft', 'published', 'skipped'])('refuses a %s channel', async (status) => {
    await expect(reopenChannel({}, 'owner', p(status), 'website', { ownerApproval: 'OK' })).rejects.toMatchObject({ status: 409 });
    expect(updateItem).not.toHaveBeenCalled();
  });

  it('refuses a channel the publication does not have', async () => {
    await expect(reopenChannel({}, 'owner', p('approved'), 'instagram_feed', { ownerApproval: 'OK' })).rejects.toMatchObject({ status: 404 });
  });
});
