import { describe, it, expect, vi, beforeEach } from 'vitest';

// Moving the date of a channel (also an approved one) and archiving drafts, without a database.
const state = {};
vi.mock('../../studio/publications/service.js', () => ({
  publicationView: vi.fn(async () => state.publication),
  updateItem: vi.fn(async (_db, _owner, _pubId, itemId, input, actor) => {
    state.updated = { itemId, input, actor };
    return state.publication;
  }),
  markPublished: vi.fn(async (_db, _owner, _pubId, itemId, input, opts) => {
    state.published = { itemId, input, opts };
    return state.publication;
  }),
  archivePublication: vi.fn(async () => {
    state.publication = { ...state.publication, status: 'archived' };
  }),
  updatePublication: vi.fn(async (_db, _owner, _id, input) => {
    state.publicationUpdate = input;
    state.publication = { ...state.publication, facts: { ...state.publication.facts, ...input.facts }, revision: state.publication.revision + 1 };
    return state.publication;
  }),
}));
vi.mock('../../studio/service.js', () => ({
  projectView: vi.fn(async (_db, _owner, id) => state.projects[id]),
  updateProject: vi.fn(async (_db, _owner, id, revision, payload) => {
    state.projectUpdates.push({ id, revision, content: payload.content });
    return { id };
  }),
}));

const { rescheduleChannel, archiveDraftPublication, reopenChannel, updatePublicationFacts, markChannelPublished } = await import('../../studio/agent/changes.js');
const { updateItem, archivePublication, markPublished } = await import('../../studio/publications/service.js');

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

describe('updatePublicationFacts', () => {
  const OLD = '2026-12-06T12:20:00.000Z';
  const facts = { kind: 'match', date: OLD, notes: 'Niedziela 13:20', venue: 'KOSiR Koszalin', opponent: 'Młode Wilki' };
  const graphic = (projectId) => ({ projectId });
  beforeEach(() => {
    state.publicationUpdate = undefined;
    state.projectUpdates = [];
    state.projects = {
      g1: { id: 'g1', name: 'Zapowiedź', status: 'draft', currentRevision: 2, payload: { content: { date: OLD, venue: 'KOSiR Koszalin', opponent: 'Młode Wilki' } } },
      // A date typed by hand on this graphic is not overwritten.
      g2: { id: 'g2', name: 'Terminarz', status: 'draft', currentRevision: 5, payload: { content: { date: '2026-12-13T12:20:00.000Z' } } },
    };
    state.publication = {
      id: 'p1',
      status: 'draft',
      revision: 3,
      facts,
      items: [item('facebook', 'draft', { graphic: graphic('g1'), extraGraphics: [] }), item('instagram_story', 'draft', { graphic: graphic('g1'), extraGraphics: [graphic('g2')] })],
    };
  });

  it('changes the kick-off and notes, carries the date into graphics that still hold the old fact (each project once)', async () => {
    const out = await updatePublicationFacts({}, 'owner', 'p1', { date: '2026-12-06T14:40:00+01:00', notes: 'Niedziela 14:40' });
    expect(state.publicationUpdate).toEqual({ expectedRevision: 3, facts: { date: '2026-12-06T13:40:00.000Z', notes: 'Niedziela 14:40' } });
    expect(out.changed).toEqual(['date', 'notes']);
    expect(state.projectUpdates).toEqual([{ id: 'g1', revision: 2, content: { date: '2026-12-06T13:40:00.000Z', venue: 'KOSiR Koszalin', opponent: 'Młode Wilki' } }]);
    expect(out.graphics).toEqual([{ name: 'Zapowiedź', fields: ['date'] }]);
  });

  it('refuses while a channel is approved, before changing anything', async () => {
    state.publication.items[0].status = 'approved';
    await expect(updatePublicationFacts({}, 'owner', 'p1', { date: '2026-12-06T14:40:00+01:00' })).rejects.toMatchObject({ status: 409, message: expect.stringContaining('reopen_channel') });
    expect(state.publicationUpdate).toBeUndefined();
  });

  it('accepts only public fact fields and a date with a zone', async () => {
    await expect(updatePublicationFacts({}, 'owner', 'p1', { scoreUs: 80 })).rejects.toThrow();
    await expect(updatePublicationFacts({}, 'owner', 'p1', { date: '2026-12-06 14:40' })).rejects.toThrow();
    await expect(updatePublicationFacts({}, 'owner', 'p1', {})).rejects.toThrow();
  });

  it('does nothing when the facts are the same', async () => {
    const out = await updatePublicationFacts({}, 'owner', 'p1', { date: '2026-12-06T13:20:00+01:00' });
    expect(out.changed).toEqual([]);
    expect(state.publicationUpdate).toBeUndefined();
  });
});

describe('markChannelPublished', () => {
  const FB = 'https://www.facebook.com/bekapaka/posts/pfbid02abc';
  const IG = 'https://www.instagram.com/p/Dg7E6QDDalL/';
  const AT = '2026-12-14T09:55:00+01:00';
  beforeEach(() => {
    vi.mocked(markPublished).mockClear();
    state.published = undefined;
  });

  it('marks an approved Facebook channel with the link and the real time, the agent being the actor', async () => {
    const p = publication('draft', [item('facebook', 'approved')]);
    await markChannelPublished({}, 'owner', p, 'facebook', { url: FB, publishedAt: AT, actor: 'agent:Studio' });
    expect(state.published).toEqual({ itemId: 'i-facebook', input: { expectedRevision: 4, url: FB, publishedAt: AT }, opts: { actor: 'agent:Studio' } });
  });

  it('accepts an Instagram post link on instagram_feed and a story without any link', async () => {
    const p = publication('draft', [item('instagram_feed', 'approved'), item('instagram_story', 'approved')]);
    await markChannelPublished({}, 'owner', p, 'instagram_feed', { url: IG });
    expect(state.published.input).toEqual({ expectedRevision: 4, url: IG });
    await markChannelPublished({}, 'owner', p, 'instagram_story', { publishedAt: AT });
    expect(state.published.input).toEqual({ expectedRevision: 4, url: '', publishedAt: AT });
  });

  it('needs a link for Facebook and the Instagram post, from the right host over https', async () => {
    const p = publication('draft', [item('facebook', 'approved'), item('instagram_feed', 'approved')]);
    await expect(markChannelPublished({}, 'owner', p, 'facebook', {})).rejects.toMatchObject({ status: 422, message: expect.stringContaining('url') });
    await expect(markChannelPublished({}, 'owner', p, 'facebook', { url: IG })).rejects.toMatchObject({ status: 422 });
    await expect(markChannelPublished({}, 'owner', p, 'facebook', { url: 'http://www.facebook.com/x' })).rejects.toMatchObject({ status: 422 });
    await expect(markChannelPublished({}, 'owner', p, 'facebook', { url: 'https://evilfacebook.com/x' })).rejects.toMatchObject({ status: 422 });
    await expect(markChannelPublished({}, 'owner', p, 'instagram_feed', { url: 'nie-link' })).rejects.toMatchObject({ status: 422 });
    expect(markPublished).not.toHaveBeenCalled();
  });

  it('refuses a draft, an already published channel and the website article, and changes nothing', async () => {
    const p = publication('draft', [item('facebook', 'draft'), item('instagram_feed', 'published', { externalUrl: IG }), item('website', 'approved')]);
    await expect(markChannelPublished({}, 'owner', p, 'facebook', { url: FB })).rejects.toMatchObject({ status: 409, message: expect.stringContaining('accept_publication') });
    await expect(markChannelPublished({}, 'owner', p, 'instagram_feed', { url: IG })).rejects.toMatchObject({ status: 409, message: expect.stringContaining(IG) });
    await expect(markChannelPublished({}, 'owner', p, 'website', { url: 'https://bekapaka.pl/x' })).rejects.toMatchObject({ status: 422 });
    await expect(markChannelPublished({}, 'owner', p, 'instagram_story', {})).rejects.toMatchObject({ status: 404 });
    expect(markPublished).not.toHaveBeenCalled();
  });
});
