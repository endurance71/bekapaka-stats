import { describe, expect, it } from 'vitest'
import { buildPages, renderLlmsFull, renderLlmsTxt, type LlmsContent } from '../lib/llms/render'

const future = new Date(Date.now() + 7 * 86400000).toISOString()

const content: LlmsContent = {
  baseUrl: 'https://bekapaka.pl',
  contactEmail: 'kontakt@example.test',
  organizationName: 'Klub Testowy',
  news: [
    { id: '1', title: 'Wygrana [ważna] z Maxbau', slug: 'wygrana-z-maxbau', excerpt: 'Krótki opis meczu.', content: 'Pełna **treść** relacji.', publishedAt: '2026-11-14T12:00:00Z', attachments: [{ id: 'a', name: 'Protokół', url: 'https://cms.example.test/p.pdf' }] }
  ],
  events: [{ id: 'e1', title: 'Turniej', slug: 'turniej', type: 'other', description: 'Opis turnieju.', location: 'Hala', startAt: future, endAt: future, registrationUrl: '' }],
  documents: [{ id: 'd1', title: 'Regulamin', slug: 'regulamin', category: 'Regulaminy', effectiveDate: '2026-01-01', fileUrl: 'https://cms.example.test/r.pdf' }],
  sponsors: [{ id: 's1', name: 'Partner', slug: 'partner', websiteUrl: 'https://partner.example.test', order: 1 }],
  roster: [{
    id: 'p1', firstName: 'Jan', lastName: 'Testowy', position: 'PG', number: '7', ppg: 10.5, gamesPlayed: 3,
    birthDate: '1990-01-01', heightCm: 190, aiDevelopmentSummary: 'TAJNY OPIS AI'
  }],
  table: [{ name: 'BeKaPaKa Bobolice', position: 2, matches: 5, wins: 3, losses: 2, points: 8 }],
  tableMeta: { season: { label: '2026/27' }, division: 'Dywizja II', updatedAt: '2026-11-15T10:00:00Z' },
  games: [
    { id: '10', date: '2026-11-14T10:00:00Z', opponent: 'Maxbau', scoreUs: 70, scoreThem: 60, status: 'FINAL' },
    { id: '11', date: future, opponent: 'Rywal', scoreUs: null, scoreThem: null, status: 'SCHEDULED', coachNotes: 'TAJNA NOTATKA' }
  ]
}

describe('llms.txt', () => {
  const pages = buildPages(content)
  const txt = renderLlmsTxt(content, pages)

  it('follows llmstxt.org: H1, blockquote, sections with link lines', () => {
    const lines = txt.split('\n')
    expect(lines[0]).toBe('# BeKaPaKa')
    expect(lines.find((line) => line.startsWith('> '))).toBeTruthy()
    expect(txt).toContain('## Najważniejsze strony')
    expect(txt).toContain('- [Mecze i wyniki](https://bekapaka.pl/mecze.md): ')
    expect(txt).toContain('- [Wygrana ważna z Maxbau](https://bekapaka.pl/aktualnosci/wygrana-z-maxbau.md): Krótki opis meczu.')
    expect(txt).toContain('(https://bekapaka.pl/mecze/kalk-10.md)')
    for (const line of txt.split('\n').filter((l) => l.startsWith('- ['))) expect(line).toMatch(/^- \[[^\]]+\]\(https:\/\/[^)]+\): .+/)
  })

  it('links the home page to index.md', () => {
    expect(txt).toContain('(https://bekapaka.pl/index.md)')
  })

  it('has an .md page for every article, match, event and player', () => {
    const paths = pages.map((page) => page.path)
    expect(paths).toEqual(expect.arrayContaining(['/', '/mecze', '/tabela', '/sklad', '/klub', '/aktualnosci/wygrana-z-maxbau', '/mecze/kalk-10', '/mecze/turniej', '/sklad/p1']))
  })
})

describe('llms-full.txt and .md pages', () => {
  const pages = buildPages(content)
  const full = renderLlmsFull(content, pages)

  it('contains the full article text and table', () => {
    expect(full).toContain('Pełna **treść** relacji.')
    expect(full).toContain('[Protokół](https://cms.example.test/p.pdf)')
    expect(full).toContain('| 2 | BeKaPaKa Bobolice | 5 | 3 | 2 | 8 |')
    expect(full).toContain('Wynik (BeKaPaKa : Maxbau): 70:60')
  })

  it('never leaks non-public fields', () => {
    for (const secret of ['TAJNY OPIS AI', 'TAJNA NOTATKA', '1990-01-01', 'heightCm']) {
      expect(full).not.toContain(secret)
    }
    for (const page of pages) expect(page.markdown).not.toMatch(/panel|studio|noindex/i)
  })

  it('renders empty states instead of failing when data is missing', () => {
    const empty = { ...content, news: [], events: [], documents: [], sponsors: [], roster: [], table: [], tableMeta: undefined, games: [] }
    const emptyPages = buildPages(empty)
    expect(renderLlmsTxt(empty, emptyPages)).toContain('# BeKaPaKa')
    expect(renderLlmsFull(empty, emptyPages)).toContain('Brak danych tabeli.')
  })
})
