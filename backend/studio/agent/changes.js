// Agent-side changes to a publication that are not about content: moving the date of a channel (also one the owner
// already approved) and archiving a draft. Neither publishes anything; both are reversible by the owner in Studio.
import { fail } from '../config.js';
import { archivePublication, publicationView, updateItem } from '../publications/service.js';

/** Moves one channel to `plannedAt` (ISO string). Drafts and approved channels may move; published and skipped ones may not. */
export async function rescheduleChannel(db, owner, publication, channel, plannedAt, actor = 'agent') {
  const item = publication.items.find((i) => i.channel === channel);
  if (!item) fail(404, 'Ta publikacja nie ma takiego kanału');
  if (!['draft', 'approved'].includes(item.status)) fail(409, `Kanał ma status „${item.status}” — agent może przestawiać tylko robocze i zatwierdzone kanały`);
  const before = item.plannedAt;
  const view = await updateItem(db, owner, publication.id, item.id, { expectedRevision: item.revision, plannedAt }, actor);
  // An approval stays; the owner's OK covers the content, and the history shows who moved the date.
  if (item.status === 'approved') await db.studioPublishEvent.create({ data: { itemId: item.id, action: 'rescheduled', actor, payload: { from: before ?? null, to: plannedAt } } });
  return view;
}

/** Archives a publication whose channels are all still drafts (or skipped). The owner can restore it in Studio. */
export async function archiveDraftPublication(db, owner, publicationId) {
  const p = await publicationView(db, owner, publicationId);
  if (p.status === 'archived') return p;
  const busy = p.items.filter((i) => !['draft', 'skipped'].includes(i.status));
  if (busy.length) fail(409, `Nie archiwizuję: kanały ${busy.map((i) => `${i.channel} (${i.status})`).join(', ')} są już zatwierdzone albo opublikowane. Zapytaj właściciela.`);
  await archivePublication(db, owner, publicationId, true);
  return publicationView(db, owner, publicationId);
}
