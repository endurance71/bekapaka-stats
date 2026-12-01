import { describe, it, expect, vi, beforeEach } from 'vitest';

// update_graphic: schedule dates and shirt number. The project service is stubbed, the project and its validation are real.
const state = {};
vi.mock('../../studio/service.js', () => ({
  projectView: vi.fn(async () => state.view),
  updateProject: vi.fn(async (_db, _owner, id, revision, payload) => {
    state.saved = payload;
    return { ...state.view, id, currentRevision: revision + 1, payload };
  }),
  validation: vi.fn(async () => ({ errors: [] })),
}));
vi.mock('../../studio/publications/service.js', () => ({
  publicationView: vi.fn(async () => ({ status: 'draft', items: [{ channel: 'instagram_feed', graphic: { projectId: 'g1' }, extraGraphics: [] }] })),
  approveItem: vi.fn(),
  approveItemGraphics: vi.fn(),
  confirmFacts: vi.fn(),
}));
vi.mock('../../studio/publications/website.js', () => ({ publishWebsite: vi.fn(), websiteConfigured: vi.fn(() => false) }));
vi.mock('../../studio/agent/graphics.js', () => ({ signedLink: vi.fn() }));

const { updateChannelGraphic } = await import('../../studio/agent/accept.js');
const { updateProject } = await import('../../studio/service.js');
const { newPostProject } = await import('../../studio/contracts.js');
const { validateProject } = await import('../../studio/validation.js');

const input = (extra) => ({ publicationId: '7f3c2a1e-4b5d-4c6e-8f90-123456789abc', channel: 'instagram_feed', ...extra });
const view = (postType, style) => ({ id: 'g1', name: 'Grafika', status: 'draft', currentRevision: 1, payload: newPostProject(postType, style) });
const errorsOf = (payload) => validateProject(payload).errors.map((e) => e.field);

describe('update_graphic: terminarz dates', () => {
  beforeEach(() => {
    state.saved = undefined;
    vi.mocked(updateProject).mockClear();
  });

  const schedule = [
    { date: '2026-12-13T14:00:00+01:00', opponent: 'Pantery', round: '7' },
    { date: '2026-12-06T18:00:00+01:00', opponent: 'Młode Wilki' },
  ];

  it('an empty terminarz asks for dates; the update fills the list, keeps it in date order and adds the main date', async () => {
    state.view = view('schedule');
    state.view.payload.content.title = 'Terminarz grudnia';
    expect(errorsOf(state.view.payload)).toEqual(expect.arrayContaining(['date', 'schedule']));
    const out = await updateChannelGraphic({}, 'owner', input({ schedule }));
    expect(state.saved.content.schedule.map((r) => r.opponent)).toEqual(['Młode Wilki', 'Pantery']);
    expect(state.saved.content.schedule[0].round).toBe('');
    expect(state.saved.content.date).toBe('2026-12-06T18:00:00+01:00');
    expect(out).toMatchObject({ date: '2026-12-06T18:00:00+01:00', revision: 2 });
    expect(errorsOf(state.saved)).not.toEqual(expect.arrayContaining(['date']));
    expect(errorsOf(state.saved)).not.toContain('schedule');
  });

  it('an explicit main date wins over the earliest listed one and an existing date is kept', async () => {
    state.view = view('schedule');
    await updateChannelGraphic({}, 'owner', input({ schedule, date: '2026-12-01T12:00:00+01:00' }));
    expect(state.saved.content.date).toBe('2026-12-01T12:00:00+01:00');
    state.view = view('schedule');
    state.view.payload.content.date = '2026-11-30T10:00:00+01:00';
    await updateChannelGraphic({}, 'owner', input({ schedule }));
    expect(state.saved.content.date).toBe('2026-11-30T10:00:00+01:00');
  });

  it('rejects dates without a time zone, a missing rival and an empty list, and saves nothing', async () => {
    state.view = view('schedule');
    await expect(updateChannelGraphic({}, 'owner', input({ schedule: [{ date: '2026-12-06', opponent: 'Pantery' }] }))).rejects.toThrow();
    await expect(updateChannelGraphic({}, 'owner', input({ schedule: [{ date: '2026-12-06T18:00:00+01:00', opponent: ' ' }] }))).rejects.toThrow();
    await expect(updateChannelGraphic({}, 'owner', input({ schedule: [] }))).rejects.toThrow();
    await expect(updateChannelGraphic({}, 'owner', input({ date: 'jutro' }))).rejects.toThrow();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it('refuses dates on any other graphic', async () => {
    state.view = view('preview', 'sport');
    await expect(updateChannelGraphic({}, 'owner', input({ schedule }))).rejects.toMatchObject({ status: 422, message: 'Daty przyjmuje tylko grafika Terminarz' });
    await expect(updateChannelGraphic({}, 'owner', input({ date: '2026-12-06T18:00:00+01:00' }))).rejects.toMatchObject({ status: 422 });
    expect(updateProject).not.toHaveBeenCalled();
  });
});

describe('update_graphic: shirt number', () => {
  beforeEach(() => {
    state.saved = undefined;
    vi.mocked(updateProject).mockClear();
  });

  it('fills the number of a player profile and clears the "Uzupełnij: numer" blocker', async () => {
    state.view = view('profile', 'photo');
    Object.assign(state.view.payload.content, { firstName: 'Filip', lastName: 'Karpiński', photoAssetId: undefined });
    expect(validateProject(state.view.payload).errors.map((e) => e.message)).toContain('Uzupełnij: numer');
    const out = await updateChannelGraphic({}, 'owner', input({ number: ' 69 ' }));
    expect(state.saved.content.number).toBe('69');
    expect(out.number).toBe('69');
    expect(validateProject(state.saved).errors.map((e) => e.message)).not.toContain('Uzupełnij: numer');
  });

  it('works on the jersey composition of a match graphic too, and an empty string clears it', async () => {
    state.view = view('matchday', 'jersey');
    await updateChannelGraphic({}, 'owner', input({ number: '7' }));
    expect(state.saved.content.number).toBe('7');
    state.view = { ...view('matchday', 'jersey'), payload: { ...view('matchday', 'jersey').payload, content: { ...view('matchday', 'jersey').payload.content, number: '7' } } };
    await updateChannelGraphic({}, 'owner', input({ number: '' }));
    expect(state.saved.content.number).toBe('');
  });

  it('takes the number together with a switch to the jersey composition in one call', async () => {
    state.view = view('matchday', 'sport');
    await updateChannelGraphic({}, 'owner', input({ visualStyle: 'jersey', number: '12' }));
    expect(state.saved).toMatchObject({ visualStyle: 'jersey' });
    expect(state.saved.content.number).toBe('12');
  });

  it.each(['abc', '1234', '-5', '6 9', '1.5'])('rejects %j', async (number) => {
    state.view = view('profile', 'photo');
    await expect(updateChannelGraphic({}, 'owner', input({ number }))).rejects.toThrow();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it('refuses a number on a graphic that has none', async () => {
    state.view = view('five', 'editorial');
    await expect(updateChannelGraphic({}, 'owner', input({ number: '10' }))).rejects.toMatchObject({ status: 422, message: 'Ta grafika nie ma numeru zawodnika' });
    expect(updateProject).not.toHaveBeenCalled();
  });
});

describe('update_graphic: terminarz details', () => {
  beforeEach(() => vi.mocked(updateProject).mockClear());
  const list = (...dates) => dates.map((date, i) => ({ date, opponent: `Rywal ${i + 1}` }));

  it('refreshes an auto-derived main date when the list is replaced, but keeps one set by hand', async () => {
    state.view = view('schedule');
    await updateChannelGraphic({}, 'owner', input({ schedule: list('2026-12-13T14:00:00+01:00') }));
    const first = state.saved;
    expect(first.content.date).toBe('2026-12-13T14:00:00+01:00');
    state.view = { ...view('schedule'), payload: first };
    await updateChannelGraphic({}, 'owner', input({ schedule: list('2026-12-06T18:00:00+01:00', '2026-12-13T14:00:00+01:00') }));
    expect(state.saved.content.date).toBe('2026-12-06T18:00:00+01:00');
    state.view = { ...view('schedule'), payload: { ...first, content: { ...first.content, date: '2026-11-30T10:00:00+01:00' } } };
    await updateChannelGraphic({}, 'owner', input({ schedule: list('2026-12-06T18:00:00+01:00') }));
    expect(state.saved.content.date).toBe('2026-11-30T10:00:00+01:00');
  });

  it.each(['0000-01-01T00:00:00+01:00', '2019-12-31T23:59:59+01:00', '2100-01-01T12:00:00+01:00'])('rejects the date %s as out of range', async (date) => {
    state.view = view('schedule');
    await expect(updateChannelGraphic({}, 'owner', input({ schedule: list(date) }))).rejects.toThrow(/2020–2099/);
    await expect(updateChannelGraphic({}, 'owner', input({ date }))).rejects.toThrow(/2020–2099/);
    expect(updateProject).not.toHaveBeenCalled();
  });
});
