// Agent-side changes to a publication that are not about content: moving the date of a channel (also one the owner
// already approved) and archiving a draft. Neither publishes anything; both are reversible by the owner in Studio.
import { z } from 'zod';
import { fail } from '../config.js';
import { projectView, updateProject } from '../service.js';
import { archivePublication, markPublished, publicationView, updateItem, updatePublication } from '../publications/service.js';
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

// Channels the owner publishes by hand (Business Suite, phone) and the hosts their post links may point to. The website
// article is published by Studio itself, so it is never marked by hand.
const MANUAL_CHANNELS = {
  facebook: ['facebook.com', 'fb.com', 'fb.watch'],
  instagram_feed: ['instagram.com', 'instagr.am'],
  instagram_story: ['instagram.com', 'instagr.am'],
};

/**
 * Records that the owner published an approved channel by hand: status „published” with the link and the real time, so the
 * publication stops hanging as „approved” (and cannot be published twice). Publishes nothing and approves nothing; a draft
 * channel stays a draft (accept_publication needs the owner's OK first). A story has no permanent link, so `url` may be
 * empty only there. `publishedAt` is when the post went out (not in the future); the history keeps the agent as actor.
 */
export async function markChannelPublished(db, owner, publication, channel, { url = '', publishedAt, actor = 'agent' } = {}) {
  const hosts = MANUAL_CHANNELS[channel];
  if (!hosts) fail(422, `Kanał „${channel}” nie jest oznaczany ręcznie (artykuł na stronie Studio publikuje samo)`);
  const item = publication.items.find((i) => i.channel === channel);
  if (!item) fail(404, 'Ta publikacja nie ma takiego kanału');
  if (item.status === 'published') fail(409, `Kanał jest już oznaczony jako opublikowany${item.externalUrl ? ` (${item.externalUrl})` : ''}`);
  if (item.status !== 'approved') fail(409, `Kanał ma status „${item.status}” — oznaczyć jako opublikowany można tylko kanał zatwierdzony (najpierw akceptacja właściciela: accept_publication)`);
  const link = url.trim();
  if (link) {
    let parsed;
    try {
      parsed = new URL(link);
    } catch {
      fail(422, 'Link do posta jest nieprawidłowy');
    }
    if (parsed.protocol !== 'https:' || !hosts.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))) fail(422, `Link musi być adresem https z ${hosts.join(' / ')}`);
  } else if (channel !== 'instagram_story') fail(422, 'Podaj link do opublikowanego posta (url). Bez linku można oznaczyć tylko relację Instagrama.');
  // Not while the same variant is being published or reopened (see item-lock.js); markPublished still checks status and revision.
  return exclusive(item.id, () => markPublished(db, owner, publication.id, item.id, { expectedRevision: item.revision, url: link, ...(publishedAt ? { publishedAt } : {}) }, { actor }));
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

// Public facts an agent may correct after the publication exists (a moved kick-off, a new venue, notes). The match
// report, leaders, scores and kind stay with the stats source and the owner.
const text = (max) => z.string().trim().max(max);
export const factsPatchSchema = z
  .object({
    title: text(180),
    competition: text(80),
    round: text(30),
    opponent: text(100),
    date: z.string().datetime({ offset: true }).or(z.literal('')),
    originalDate: z.string().datetime({ offset: true }).or(z.literal('')),
    venue: text(100),
    entryInfo: text(80),
    person: text(120),
    partner: text(180),
    edition: text(10),
    notes: text(1500),
    link: z.string().trim().max(500).url().or(z.literal('')),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Podaj co najmniej jedno pole faktów do zmiany');

// Graphic fields prefilled from the facts when the publication was created (projectFromFacts).
const GRAPHIC_KEYS = ['date', 'originalDate', 'venue', 'entryInfo', 'opponent'];
const iso = (v) => (v && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : v);
const same = (a, b) => (a ?? '') === (b ?? '') || (Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b));

/**
 * Corrects the facts of a draft publication and carries the change into its draft graphics, where a graphic field
 * still holds the old fact (a value edited by hand on the graphic stays). The facts then need the owner's confirmation
 * again (accept_publication does it after the owner's OK). Approved channels are refused: reopen them first (reopen_channel).
 */
export async function updatePublicationFacts(db, owner, publicationId, patchInput, { title } = {}) {
  const patch = factsPatchSchema.parse(patchInput);
  for (const k of ['date', 'originalDate']) if (patch[k]) patch[k] = iso(patch[k]);
  const p = await publicationView(db, owner, publicationId);
  if (p.status === 'archived') fail(409, 'Publikacja jest zarchiwizowana');
  const busy = p.items.filter((i) => !['draft', 'skipped', 'published'].includes(i.status));
  if (busy.length)
    fail(409, `Kanały ${busy.map((i) => `${i.channel} (${i.status})`).join(', ')} są zatwierdzone. Najpierw cofnij je do roboczych (reopen_channel z dosłowną zgodą właściciela).`);
  const before = p.facts;
  const changed = Object.keys(patch).filter((k) => !same(before[k], patch[k]));
  if (!changed.length && !title) return { view: p, changed, graphics: [] };
  let view = await updatePublication(db, owner, p.id, { expectedRevision: p.revision, facts: patch, ...(title ? { title: String(title).slice(0, 180) } : {}) });
  const graphics = [];
  const keys = changed.filter((k) => GRAPHIC_KEYS.includes(k));
  if (keys.length) {
    const projectIds = new Set(view.items.filter((i) => i.status === 'draft').flatMap((i) => [i.graphic, ...(i.extraGraphics || [])].filter(Boolean).map((g) => g.projectId)));
    for (const projectId of projectIds) {
      const project = await projectView(db, owner, projectId);
      if (project.status !== 'draft') continue;
      const payload = structuredClone(project.payload);
      const fields = keys.filter((k) => k in payload.content && same(payload.content[k], before[k]));
      if (!fields.length) continue;
      for (const k of fields) payload.content[k] = view.facts[k];
      await updateProject(db, owner, project.id, project.currentRevision, payload);
      graphics.push({ name: project.name, fields });
    }
    if (graphics.length) view = await publicationView(db, owner, p.id);
  }
  return { view, changed, graphics };
}
