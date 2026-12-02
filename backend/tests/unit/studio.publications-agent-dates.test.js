import { describe, it, expect, vi, beforeEach } from 'vitest';
import { archivePublication, updateItem, updatePublication } from '../../studio/publications/service.js';

// The service functions behind the agent's date and archive changes, on a fake database that runs transactions inline.
const OWNER = 'owner';
const PUB = '7f3c2a1e-4b5d-4c6e-8f90-123456789abc';
const T = (s) => new Date(s);

function fakeDb({ items = [], status = 'draft', exists = true, archiveCount = 1 } = {}) {
  const events = [];
  const db = {
    events,
    studioPublication: {
      findFirst: vi.fn(async () => (exists ? { id: PUB, ownerId: OWNER, status, facts: { kind: 'manual' }, items: [], playbook: 'news', revision: 3 } : null)),
      updateMany: vi.fn(async () => ({ count: archiveCount })),
    },
    studioPublicationItem: {
      findFirst: vi.fn(async ({ where }) => {
        const found = items.find((i) => i.id === where.id);
        return found ? { ...found, publication: { id: PUB, status } } : null;
      }),
      findMany: vi.fn(async ({ where }) => items.filter((i) => i.status === where.status)),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    studioPublishEvent: { create: vi.fn(async ({ data }) => events.push(data)) },
    $transaction: async (cb) => cb(db),
  };
  return db;
}
const item = (status, plannedAt = '2026-12-05T10:00:00.000Z') => ({ id: 'i1', channel: 'website', status, revision: 2, plannedAt: T(plannedAt), copy: {}, copyOrigin: 'manual' });

describe('updateItem: rescheduled event', () => {
  it('writes who moved an approved channel, from when to when, with the owner OK, in the same transaction', async () => {
    const db = fakeDb({ items: [item('approved')] });
    await updateItem(db, OWNER, PUB, 'i1', { expectedRevision: 2, plannedAt: '2026-12-01T12:00:00.000Z', ownerApproval: 'OK, teraz' }, 'agent');
    expect(db.events).toEqual([{ itemId: 'i1', action: 'rescheduled', actor: 'agent', payload: { from: '2026-12-05T10:00:00.000Z', to: '2026-12-01T12:00:00.000Z', ownerApproval: 'OK, teraz' } }]);
    // The approval stays: the update does not touch the status.
    expect(db.studioPublicationItem.updateMany.mock.calls[0][0].data).not.toHaveProperty('status');
  });

  it('writes no event for a draft channel or for the owner moving a date himself', async () => {
    const draft = fakeDb({ items: [item('draft')] });
    await updateItem(draft, OWNER, PUB, 'i1', { expectedRevision: 2, plannedAt: '2026-12-01T12:00:00.000Z' }, 'agent');
    const owner = fakeDb({ items: [item('approved')] });
    await updateItem(owner, OWNER, PUB, 'i1', { expectedRevision: 2, plannedAt: '2026-12-01T12:00:00.000Z' }, 'owner');
    expect(draft.events).toEqual([]);
    expect(owner.events).toEqual([]);
  });

  it('rejects an empty ownerApproval', async () => {
    await expect(updateItem(fakeDb({ items: [item('approved')] }), OWNER, PUB, 'i1', { expectedRevision: 2, plannedAt: '2026-12-01T12:00:00.000Z', ownerApproval: ' ' }, 'agent')).rejects.toThrow();
  });
});

describe('updateItem: reopening an approved channel', () => {
  it('returns it to a draft, drops the approval and records who reopened it with the owner OK', async () => {
    const db = fakeDb({ items: [item('approved')] });
    await updateItem(db, OWNER, PUB, 'i1', { expectedRevision: 2, status: 'draft', ownerApproval: 'cofnij do poprawki' }, 'agent:Social');
    expect(db.studioPublicationItem.updateMany.mock.calls[0][0].data).toMatchObject({ status: 'draft', approvedHash: null });
    expect(db.events).toEqual([{ itemId: 'i1', action: 'reopened', actor: 'agent:Social', payload: { ownerApproval: 'cofnij do poprawki' } }]);
  });

  it('refuses a published channel and writes nothing', async () => {
    const db = fakeDb({ items: [item('published')] });
    await expect(updateItem(db, OWNER, PUB, 'i1', { expectedRevision: 2, status: 'draft', ownerApproval: 'OK' }, 'agent:Social')).rejects.toMatchObject({ status: 409 });
    expect(db.events).toEqual([]);
  });
});

describe('updatePublication: agent guard for approved channels', () => {
  const meta = { actor: 'agent', guardApproved: true };
  const move = (db, plannedAt, extra = {}) => updatePublication(db, OWNER, PUB, { expectedRevision: 3, plannedAt }, { ...meta, ...extra });

  it('refuses to bring an approved channel forward without ownerApproval and moves no channel', async () => {
    const db = fakeDb({ items: [item('approved'), { ...item('draft'), id: 'i2' }] });
    await expect(move(db, '2026-12-01T12:00:00.000Z')).rejects.toMatchObject({ status: 409, message: expect.stringContaining('ownerApproval') });
    expect(db.studioPublicationItem.updateMany).not.toHaveBeenCalled();
    expect(db.events).toEqual([]);
  });

  it('brings it forward with the owner OK and records the move on the approved channel only', async () => {
    const db = fakeDb({ items: [item('approved'), { ...item('draft'), id: 'i2' }] });
    await move(db, '2026-12-01T12:00:00.000Z', { ownerApproval: 'akceptuję' });
    expect(db.events).toHaveLength(1);
    expect(db.events[0]).toMatchObject({ itemId: 'i1', action: 'rescheduled', actor: 'agent', payload: { to: '2026-12-01T12:00:00.000Z', ownerApproval: 'akceptuję' } });
    expect(db.studioPublicationItem.updateMany).toHaveBeenCalledOnce();
  });

  it('moving later needs no OK but is still recorded; without meta nothing changes (the owner\'s own path)', async () => {
    const later = fakeDb({ items: [item('approved')] });
    await move(later, '2026-12-09T10:00:00.000Z');
    expect(later.events).toHaveLength(1);
    const owner = fakeDb({ items: [item('approved')] });
    await updatePublication(owner, OWNER, PUB, { expectedRevision: 3, plannedAt: '2026-12-01T12:00:00.000Z' });
    expect(owner.events).toEqual([]);
    expect(owner.studioPublicationItem.updateMany).toHaveBeenCalledOnce();
  });
});

describe('archivePublication: onlyDraftItems', () => {
  it('puts the channel check into the same update statement', async () => {
    const db = fakeDb();
    await archivePublication(db, OWNER, PUB, true, { onlyDraftItems: true });
    expect(db.studioPublication.updateMany.mock.calls[0][0].where).toEqual({ id: PUB, ownerId: OWNER, items: { none: { status: { notIn: ['draft', 'skipped'] } } } });
  });

  it('answers 409 when a channel got approved in between and 404 for a missing publication', async () => {
    await expect(archivePublication(fakeDb({ archiveCount: 0 }), OWNER, PUB, true, { onlyDraftItems: true })).rejects.toMatchObject({ status: 409 });
    await expect(archivePublication(fakeDb({ archiveCount: 0, exists: false }), OWNER, PUB, true, { onlyDraftItems: true })).rejects.toMatchObject({ status: 404 });
  });

  it('without the option it archives and restores as before', async () => {
    const db = fakeDb();
    await archivePublication(db, OWNER, PUB, true);
    expect(db.studioPublication.updateMany.mock.calls[0][0].where).toEqual({ id: PUB, ownerId: OWNER });
    expect(db.studioPublication.updateMany.mock.calls[0][0].data).toMatchObject({ status: 'archived' });
  });
});
