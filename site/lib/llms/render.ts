import type { DocumentItem, EventItem, GameSummary, NewsPost, RosterPlayer, SponsorItem, TeamStanding } from '../data/schemas'
import { formatDate, formatDateTime } from '../format'
import { formatVenue } from '../venue'

/**
 * Wersje Markdown publicznych stron dla agentów AI (llmstxt.org).
 * Tylko treści, które są na publicznej stronie: bez paneli, szkiców, dat urodzenia,
 * notatek trenera i opisów generowanych przez AI.
 */

export type LlmsContent = {
  baseUrl: string
  contactEmail: string
  organizationName: string
  news: NewsPost[]
  events: EventItem[]
  documents: DocumentItem[]
  sponsors: SponsorItem[]
  roster: RosterPlayer[]
  table: TeamStanding[]
  tableMeta?: { season?: { label: string } | null; division?: string | null; updatedAt?: string | null }
  games: GameSummary[]
}

export type LlmsPage = {
  /** Ścieżka bez .md, np. `/aktualnosci/slug`; strona główna to `/`. */
  path: string
  title: string
  description: string
  markdown: string
  /** Sekcja w llms.txt. */
  group: 'main' | 'news' | 'matches' | 'players' | 'club'
}

const SITE_NAME = 'BeKaPaKa Bobolice'
const LEAGUE_NAME = 'Koszalińska Amatorska Liga Koszykówki (KALK), Dywizja II'
const NEWS_IN_INDEX = 12
const GAMES_IN_INDEX = 12

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function linkText(value: string): string {
  return oneLine(value).replace(/[[\]]/g, '')
}

function sentence(value: string, fallback: string): string {
  const text = oneLine(value.replace(/[#*_>`]/g, ''))
  if (!text) return fallback
  return text.length > 220 ? `${text.slice(0, 217).trimEnd()}…` : text
}

export function mdUrl(baseUrl: string, path: string): string {
  return path === '/' ? `${baseUrl}/index.md` : `${baseUrl}${path}.md`
}

function cell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  return oneLine(String(value)).replace(/\|/g, '/')
}

function gameScore(game: GameSummary): string {
  if (game.scoreUs !== null && game.scoreUs !== undefined && game.scoreThem !== null && game.scoreThem !== undefined) {
    return `${game.scoreUs}:${game.scoreThem}`
  }
  return game.result ? oneLine(game.result) : ''
}

const GAME_STATUS: Record<string, string> = {
  SCHEDULED: 'zaplanowany',
  LIVE: 'trwa',
  BREAK: 'przerwa',
  FINAL: 'zakończony',
  POSTPONED: 'przełożony',
  CANCELLED: 'odwołany'
}

function gameDescription(game: GameSummary): string {
  const score = gameScore(game)
  const parts = [`${formatDateTime(game.date)}`, `BeKaPaKa — ${game.opponent}`]
  if (score) parts.push(`wynik ${score}`)
  else if (game.status) parts.push(GAME_STATUS[game.status] ?? '')
  return parts.filter(Boolean).join(', ')
}

function gameMarkdown(game: GameSummary): string {
  const score = gameScore(game)
  const lines = [`# BeKaPaKa — ${game.opponent}`, '']
  lines.push(`- Data: ${formatDateTime(game.date)}`)
  lines.push(`- Miejsce: ${formatVenue(game.venue)}`)
  if (game.competition) lines.push(`- Rozgrywki: ${oneLine(game.competition)}`)
  if (game.round) lines.push(`- Kolejka: ${oneLine(game.round)}`)
  if (game.status) lines.push(`- Status: ${GAME_STATUS[game.status] ?? game.status}`)
  if (score) lines.push(`- Wynik (BeKaPaKa : ${game.opponent}): ${score}`)
  if (game.statusMessage) lines.push(`- Komunikat: ${oneLine(game.statusMessage)}`)
  return `${lines.join('\n')}\n`
}

/** Backend wstawia „-” i „Brak”, gdy nie zna numeru albo pozycji. */
function known(value?: string | null): string {
  const text = oneLine(value ?? "")
  return text === "-" || text === "Brak" ? "" : text
}

function playerName(player: RosterPlayer): string {
  return oneLine(`${player.firstName} ${player.lastName}`)
}

function playerMarkdown(player: RosterPlayer): string {
  const lines = [`# ${playerName(player)}`, '']
  if (known(player.number)) lines.push(`- Numer: ${known(player.number)}`)
  if (known(player.position)) lines.push(`- Pozycja: ${known(player.position)}`)
  if (player.seasonLabel) lines.push(`- Sezon: ${oneLine(player.seasonLabel)}`)
  if (player.gamesPlayed !== undefined) lines.push(`- Rozegrane mecze: ${player.gamesPlayed}`)
  if (player.ppg !== undefined) lines.push(`- Punkty na mecz: ${player.ppg}`)
  if (player.rpg !== undefined) lines.push(`- Zbiórki na mecz: ${player.rpg}`)
  if (player.apg !== undefined) lines.push(`- Asysty na mecz: ${player.apg}`)
  return `${lines.join('\n')}\n`
}

function newsMarkdown(item: NewsPost): string {
  const lines = [`# ${oneLine(item.title)}`, '']
  const meta: string[] = []
  if (item.publishedAt) meta.push(`Data: ${formatDate(item.publishedAt)}`)
  if (item.type) meta.push(`Rodzaj: ${oneLine(item.type)}`)
  if (item.tags?.length) meta.push(`Tematy: ${item.tags.join(', ')}`)
  if (meta.length) lines.push(meta.join(' · '), '')
  if (item.excerpt && !item.content.includes(item.excerpt)) lines.push(`> ${oneLine(item.excerpt)}`, '')
  lines.push(item.content.trim())
  if (item.attachments.length) {
    lines.push('', '## Załączniki', '')
    for (const file of item.attachments) lines.push(`- [${linkText(file.name)}](${file.url})`)
  }
  return `${lines.join('\n')}\n`
}

function listOrEmpty(lines: string[], empty: string): string[] {
  return lines.length ? lines : [empty]
}

export function buildPages(content: LlmsContent): LlmsPage[] {
  const { baseUrl } = content
  const pages: LlmsPage[] = []
  const add = (page: LlmsPage) => pages.push(page)

  const finished = content.games
    .filter((game) => gameScore(game))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const upcoming = content.games
    .filter((game) => !gameScore(game) && Date.parse(game.date) >= Date.now())
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const ourRow = content.table.find((row) => /bekapaka|bobolice/i.test(row.name))
  const latestNews = content.news.slice(0, NEWS_IN_INDEX)

  const tableLines = [
    '| Miejsce | Drużyna | Mecze | Zwycięstwa | Porażki | Punkty |',
    '|---|---|---|---|---|---|',
    ...content.table.map((row) => `| ${cell(row.position)} | ${cell(row.name)} | ${cell(row.matches)} | ${cell(row.wins)} | ${cell(row.losses)} | ${cell(row.points)} |`)
  ]
  const tableIntro = [
    content.tableMeta?.season?.label ? `Sezon: ${content.tableMeta.season.label}.` : '',
    content.tableMeta?.division ? `Dywizja: ${content.tableMeta.division}.` : '',
    content.tableMeta?.updatedAt ? `Aktualizacja danych: ${formatDateTime(content.tableMeta.updatedAt)}.` : ''
  ].filter(Boolean).join(' ')

  // Strona główna
  add({
    path: '/',
    title: SITE_NAME,
    description: 'Amatorska drużyna koszykówki z Bobolic: terminarz, wyniki, tabela, skład i aktualności.',
    group: 'main',
    markdown: [
      `# ${SITE_NAME}`,
      '',
      `${SITE_NAME} to amatorska drużyna koszykówki z Bobolic, grająca w lidze: ${LEAGUE_NAME}. Strona publikuje terminarz, wyniki, tabelę, skład i aktualności klubu.`,
      '',
      '## Najbliższy mecz',
      '',
      ...(upcoming[0] ? [`- ${gameDescription(upcoming[0])}, ${formatVenue(upcoming[0].venue)}`] : ['Brak zaplanowanego meczu w danych.']),
      '',
      '## Ostatnie wyniki',
      '',
      ...listOrEmpty(finished.slice(0, 5).map((game) => `- ${gameDescription(game)}`), 'Brak rozegranych meczów w danych.'),
      '',
      ...(ourRow ? ['## Pozycja w tabeli', '', `BeKaPaKa: miejsce ${ourRow.position}, zwycięstwa ${ourRow.wins}, porażki ${ourRow.losses}.`, ''] : []),
      '## Najnowsze aktualności',
      '',
      ...listOrEmpty(latestNews.slice(0, 5).map((item) => `- [${linkText(item.title)}](${mdUrl(baseUrl, `/aktualnosci/${item.slug}`)}) (${formatDate(item.publishedAt)})`), 'Brak aktualności.')
    ].join('\n') + '\n'
  })

  // Listy
  add({
    path: '/aktualnosci',
    title: 'Aktualności',
    description: 'Relacje z meczów i turniejów oraz komunikaty klubu.',
    group: 'news',
    markdown: ['# Aktualności', '', ...listOrEmpty(content.news.map((item) => `- [${linkText(item.title)}](${mdUrl(baseUrl, `/aktualnosci/${item.slug}`)}) (${formatDate(item.publishedAt)}): ${sentence(item.excerpt, 'Aktualność klubu.')}`), 'Brak aktualności.')].join('\n') + '\n'
  })
  add({
    path: '/mecze',
    title: 'Mecze i wyniki',
    description: 'Terminarz i wyniki meczów BeKaPaKa w lidze KALK.',
    group: 'matches',
    markdown: [
      '# Mecze i wyniki',
      '',
      '## Nadchodzące',
      '',
      ...listOrEmpty(upcoming.map((game) => `- [${linkText(gameDescription(game))}](${mdUrl(baseUrl, `/mecze/kalk-${encodeURIComponent(game.id)}`)})`), 'Brak zaplanowanych meczów w danych.'),
      '',
      '## Rozegrane',
      '',
      ...listOrEmpty(finished.map((game) => `- [${linkText(gameDescription(game))}](${mdUrl(baseUrl, `/mecze/kalk-${encodeURIComponent(game.id)}`)})`), 'Brak rozegranych meczów w danych.'),
      ...(content.events.length ? ['', '## Wydarzenia klubowe', '', ...content.events.map((event) => `- [${linkText(event.title)}](${mdUrl(baseUrl, `/mecze/${event.slug}`)}) (${formatDateTime(event.startAt)})`)] : [])
    ].join('\n') + '\n'
  })
  add({
    path: '/tabela',
    title: 'Tabela ligowa',
    description: 'Tabela ligi KALK, Dywizja II.',
    group: 'matches',
    markdown: ['# Tabela ligowa', '', tableIntro, '', ...(content.table.length ? tableLines : ['Brak danych tabeli.'])].filter((line, index, arr) => !(line === '' && arr[index - 1] === '')).join('\n') + '\n'
  })
  add({
    path: '/sklad',
    title: 'Skład drużyny',
    description: 'Zawodnicy BeKaPaKa z numerami, pozycjami i statystykami sezonu.',
    group: 'players',
    markdown: [
      '# Skład drużyny',
      '',
      ...listOrEmpty(content.roster.map((player) => `- [${linkText(playerName(player))}](${mdUrl(baseUrl, `/sklad/${encodeURIComponent(player.id)}`)})${known(player.number) ? `, numer ${known(player.number)}` : ''}${known(player.position) ? `, ${known(player.position)}` : ''}`), 'Brak danych o składzie.')
    ].join('\n') + '\n'
  })
  add({
    path: '/sponsorzy',
    title: 'Partnerzy klubu',
    description: 'Lokalni partnerzy i sponsorzy BeKaPaKa Bobolice.',
    group: 'club',
    markdown: ['# Partnerzy klubu', '', ...listOrEmpty(content.sponsors.map((sponsor) => `- ${sponsor.websiteUrl ? `[${linkText(sponsor.name)}](${sponsor.websiteUrl})` : sponsor.name}`), 'Brak danych o partnerach.')].join('\n') + '\n'
  })
  add({
    path: '/wydarzenia',
    title: 'Wydarzenia',
    description: 'Turnieje, treningi i inne wydarzenia klubu.',
    group: 'club',
    markdown: ['# Wydarzenia', '', ...listOrEmpty(content.events.map((event) => `- [${linkText(event.title)}](${mdUrl(baseUrl, `/mecze/${event.slug}`)}) (${formatDateTime(event.startAt)})${event.location ? `, ${oneLine(event.location)}` : ''}`), 'Brak wydarzeń w danych.')].join('\n') + '\n'
  })
  add({
    path: '/dokumenty',
    title: 'Dokumenty',
    description: 'Dokumenty stowarzyszenia: regulaminy, formularze, RODO.',
    group: 'club',
    markdown: ['# Dokumenty', '', ...listOrEmpty(content.documents.map((doc) => `- ${doc.fileUrl && doc.fileUrl !== '#' ? `[${linkText(doc.title)}](${doc.fileUrl})` : linkText(doc.title)} (${oneLine(doc.category)}, od ${formatDate(doc.effectiveDate)})`), 'Brak dokumentów.')].join('\n') + '\n'
  })
  add({
    path: '/klub',
    title: 'O klubie',
    description: 'Kim jesteśmy: stowarzyszenie i drużyna z Bobolic, liga KALK, turnieje, kontakt.',
    group: 'club',
    markdown: [
      '# O klubie',
      '',
      `**${content.organizationName}** to stowarzyszenie pasjonatów i amatorów koszykówki z Bobolic oraz okolicznych miejscowości. Drużyna reprezentuje miasto i gminę w Koszalińskiej Amatorskiej Lidze Koszykówki.`,
      '',
      '- Miasto: Bobolice',
      '- Rozgrywki: KALK · Dywizja II',
      '- Mecze ligowe: KOSiR Koszalin, wstęp wolny',
      '- Turniej o Puchar Burmistrza: Hala CESiR, Bobolice',
      '',
      '## Działalność',
      '',
      '- Drużyna: gramy w KALK, terminarz, wyniki i statystyki są na stronie.',
      '- Społeczność: łączymy zawodników, kibiców i mieszkańców Bobolic; lokalni partnerzy i gmina wspierają działania klubu.',
      '- Wydarzenia: Turniej Koszykówki o Puchar Burmistrza Bobolic oraz udział w Turnieju Koszykówki Społecznika, w tym Parafiadzie o Puchar Proboszcza.',
      '',
      '## Kontakt',
      '',
      content.contactEmail ? `E-mail: ${content.contactEmail}` : 'Kontakt: przez stronę klubu.'
    ].join('\n') + '\n'
  })

  // Szczegóły
  for (const item of content.news) {
    add({ path: `/aktualnosci/${item.slug}`, title: item.title, description: sentence(item.excerpt, `Aktualność z ${formatDate(item.publishedAt)}.`), group: 'news', markdown: newsMarkdown(item) })
  }
  for (const game of content.games) {
    add({ path: `/mecze/kalk-${encodeURIComponent(game.id)}`, title: `BeKaPaKa — ${game.opponent}`, description: gameDescription(game), group: 'matches', markdown: gameMarkdown(game) })
  }
  for (const event of content.events) {
    const lines = [`# ${oneLine(event.title)}`, '', `- Termin: ${formatDateTime(event.startAt)}`]
    if (event.location) lines.push(`- Miejsce: ${oneLine(event.location)}`)
    if (event.registrationUrl) lines.push(`- Zapisy: ${event.registrationUrl}`)
    if (event.description) lines.push('', event.description.trim())
    add({ path: `/mecze/${event.slug}`, title: event.title, description: sentence(event.description, `Wydarzenie: ${formatDateTime(event.startAt)}.`), group: 'club', markdown: `${lines.join('\n')}\n` })
  }
  for (const player of content.roster) {
    add({ path: `/sklad/${encodeURIComponent(player.id)}`, title: playerName(player), description: `${known(player.position) ? `${known(player.position)}, ` : ''}${known(player.number) ? `numer ${known(player.number)}` : 'zawodnik BeKaPaKa'}`, group: 'players', markdown: playerMarkdown(player) })
  }
  // Dokumenty mają osobne adresy publiczne tylko jako pliki; lista jest w /dokumenty.

  return pages
}

export function renderLlmsTxt(content: LlmsContent, pages: LlmsPage[]): string {
  const { baseUrl } = content
  const link = (page: LlmsPage) => `- [${linkText(page.title)}](${mdUrl(baseUrl, page.path)}): ${sentence(page.description, linkText(page.title))}`
  const by = (group: LlmsPage['group'], paths?: string[]) => pages.filter((page) => page.group === group && (!paths || paths.includes(page.path)))
  const isList = (page: LlmsPage) => ['/', '/aktualnosci', '/mecze', '/tabela', '/sklad', '/sponsorzy', '/wydarzenia', '/dokumenty', '/klub'].includes(page.path)
  const newsDetails = pages.filter((page) => page.group === 'news' && !isList(page)).slice(0, NEWS_IN_INDEX)
  const recentGames = content.games
    .slice()
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, GAMES_IN_INDEX)
    .map((game) => pages.find((page) => page.path === `/mecze/kalk-${encodeURIComponent(game.id)}`))
    .filter((page): page is LlmsPage => Boolean(page))

  const lines = [
    `# BeKaPaKa`,
    '',
    `> ${SITE_NAME}: amatorska drużyna koszykówki z Bobolic w lidze ${LEAGUE_NAME}. Terminarz, wyniki, tabela, skład i aktualności klubu. Strona w języku polskim.`,
    '',
    `Każda strona ma wersję Markdown pod tym samym adresem z dopiskiem .md. Pełna treść publiczna: ${baseUrl}/llms-full.txt`,
    '',
    '## Najważniejsze strony',
    '',
    ...['/', '/mecze', '/tabela', '/sklad', '/aktualnosci'].map((path) => pages.find((page) => page.path === path)).filter((page): page is LlmsPage => Boolean(page)).map(link),
    '',
    '## Najnowsze aktualności',
    '',
    ...listOrEmpty(newsDetails.map(link), 'Brak aktualności.'),
    '',
    '## Ostatnie mecze',
    '',
    ...listOrEmpty(recentGames.map(link), 'Brak meczów w danych.'),
    '',
    '## Klub',
    '',
    ...['/klub', '/sponsorzy', '/wydarzenia', '/dokumenty'].map((path) => by('club', [path])[0]).filter((page): page is LlmsPage => Boolean(page)).map(link),
    ''
  ]
  return lines.join('\n')
}

export function renderLlmsFull(content: LlmsContent, pages: LlmsPage[]): string {
  const { baseUrl } = content
  const parts = [
    '# BeKaPaKa — pełna treść publiczna',
    '',
    `> Wszystkie publiczne strony ${baseUrl} w jednym pliku Markdown. Spis stron: ${baseUrl}/llms.txt`,
    ''
  ]
  for (const page of pages) {
    parts.push('---', '', `Źródło: ${baseUrl}${page.path === '/' ? '' : page.path}`, '', page.markdown.trim(), '')
  }
  return parts.join('\n')
}
