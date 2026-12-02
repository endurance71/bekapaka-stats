// Agent-side changes to a publication that are not about content: moving the date of a channel (also one the owner
// already approved) and archiving a draft. Neither publishes anything; both are reversible by the owner in Studio.
import { fail } from '../config.js';
import { archivePublication, publicationView, updateItem } from '../publications/service.js';
import { exclusive } from '../publications/item-lock.js';

/**
 * Moves one channel to `plannedAt` (ISO string). Drafts and approved channels may move; published and skipped ones may not.
 * Bringing the date of an approved channel forward (an approved article then goes live earlier than the owner agreed)
 * needs the owner's verbatim `ownerApproval`; moving it later does not. The history gets a `rescheduled` event (in updateItem).
 */
export async function rescheduleChannel(db, owner, publication, channel, plannedAt, { actor = 'agent', ownerApproval } = {}) {
  const item = publication.items.find((i) => i.channel === channel);
  if (!item) fail(404, 'Ta publikacja nie ma takiego kanału');
  if (!['draft', 'approved'].includes(item.status)) fail(409, `Kanał ma status „${item.status}” — agent może przestawiać tylko robocze i zatwierdzone kanały`);
  if (item.status === 'approved' && item.plannedAt && Date.parse(plannedAt) < Date.parse(item.plannedAt) && !ownerApproval)
    fail(409, 'Kanał jest zatwierdzony: przyspieszenie jego terminu wymaga ownerApproval (dosłowna odpowiedź właściciela). Przesunięcie na później nie wymaga.');
  return updateItem(db, owner, publication.id, item.id, { expectedRevision: item.revision, plannedAt, ...(ownerApproval ? { ownerApproval } : {}) }, actor);
}

/**
 * Takes one approved channel back to a draft (its text can be edited again, it needs a new approval and no longer goes
 * out by itself). Only on the owner's verbatim `ownerApproval`, which goes to the channel's history with the actor.
 * Other channels of the publication keep their approvals; a published channel cannot be reopened.
 */
export async function reopenChannel(db, owner, publication, channel, { ownerApproval, actor = 'agent' } = {}) {
  if (!ownerApproval || ownerApproval.trim().length < 2) fail(422, 'Cofnięcie zatwierdzonego kanału wymaga ownerApproval (dosłowna odpowiedź właściciela).');
  const item = publication.items.find((i) => i.channel === channel);
  if (!item) fail(404, 'Ta publikacja nie ma takiego kanału');
  if (item.status !== 'approved') fail(409, `Kanał ma status „${item.status}” — cofnąć do roboczego można tylko kanał zatwierdzony`);
  // Not while the same variant is being published (see item-lock.js); updateItem still checks status and revision.
  return exclusive(item.id, () => updateItem(db, owner, publication.id, item.id, { expectedRevision: item.revision, status: 'draft', ownerApproval: ownerApproval.trim() }, actor));
}

/** Archives a publication whose channels are all still drafts (or skipped); the check is part of the update. The owner can restore it in Studio. */
export async function archiveDraftPublication(db, owner, publicationId) {
  const p = await publicationView(db, owner, publicationId);
  if (p.status === 'archived') return p;
  const busy = p.items.filter((i) => !['draft', 'skipped'].includes(i.status));
  if (busy.length) fail(409, `Nie archiwizuję: kanały ${busy.map((i) => `${i.channel} (${i.status})`).join(', ')} są już zatwierdzone albo opublikowane. Zapytaj właściciela.`);
  await archivePublication(db, owner, publicationId, true, { onlyDraftItems: true });
  return publicationView(db, owner, publicationId);
}
