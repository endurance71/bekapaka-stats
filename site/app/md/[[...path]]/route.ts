import { getMarkdownForPath } from '../../../lib/llms/load'

export const revalidate = 60

/** Adres + .md (np. /aktualnosci/slug.md) trafia tu przez rewrite w next.config.mjs. */
export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params
  const markdown = await getMarkdownForPath(path)
  if (markdown === null) {
    return new Response('# Nie znaleziono\n\nTej strony nie ma w wersji Markdown.\n', {
      status: 404,
      headers: { 'Content-Type': 'text/markdown; charset=utf-8' }
    })
  }
  return new Response(markdown, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 's-maxage=60, stale-while-revalidate=3600' }
  })
}
