import { getAllDocuments, getAllEvents, getAllNewsPosts } from '../data/cms'
import { getLeagueTableState, getRecentGamesState, getRosterState } from '../data/backend'
import { siteBaseUrl } from '../data/client'
import { allowFakeData } from '../data/fallback'
import { getSponsorsState } from '../data/sponsors'
import { siteSettings } from '../site-settings'
import { buildPages, renderLlmsFull, renderLlmsTxt, type LlmsContent, type LlmsPage } from './render'

/** Czyta publiczne dane strony. Dane próbne (fallback) nigdy nie trafiają do llms. */
export async function loadLlmsContent(): Promise<LlmsContent> {
  const fake = allowFakeData()
  const [news, events, documents, sponsorsState, rosterState, tableState, gamesState] = await Promise.all([
    getAllNewsPosts(),
    getAllEvents(),
    getAllDocuments(),
    getSponsorsState(100),
    getRosterState(),
    getLeagueTableState(),
    getRecentGamesState(500)
  ])
  const live = <T>(state: { source: string; data: T[] }): T[] => (state.source === 'live' ? state.data : [])
  return {
    baseUrl: siteBaseUrl.replace(/\/+$/, ''),
    contactEmail: siteSettings.contactEmail,
    organizationName: siteSettings.organizationName,
    news: fake ? [] : news,
    events: fake ? [] : events,
    documents: fake ? [] : documents,
    sponsors: live(sponsorsState),
    roster: live(rosterState),
    table: live(tableState),
    tableMeta: tableState.source === 'live' ? { season: tableState.meta?.season ?? null, division: tableState.meta?.division ?? null, updatedAt: tableState.meta?.updatedAt ?? null } : undefined,
    games: live(gamesState)
  }
}

export async function loadLlmsPages(): Promise<{ content: LlmsContent; pages: LlmsPage[] }> {
  const content = await loadLlmsContent()
  return { content, pages: buildPages(content) }
}

export async function getLlmsTxt(): Promise<string> {
  const { content, pages } = await loadLlmsPages()
  return renderLlmsTxt(content, pages)
}

export async function getLlmsFull(): Promise<string> {
  const { content, pages } = await loadLlmsPages()
  return renderLlmsFull(content, pages)
}

/** `path` to segmenty URL bez końcowego .md; pusta lista to strona główna. */
export async function getMarkdownForPath(segments: string[]): Promise<string | null> {
  const { pages } = await loadLlmsPages()
  const wanted = segments.length === 0 || (segments.length === 1 && segments[0] === 'index')
    ? '/'
    : `/${segments.map((segment) => encodeURIComponent(decodeURIComponent(segment))).join('/')}`
  return pages.find((page) => page.path === wanted)?.markdown ?? null
}
