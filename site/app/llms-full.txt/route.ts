import { getLlmsFull } from '../../lib/llms/load'

export const revalidate = 60

export async function GET() {
  return new Response(await getLlmsFull(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 's-maxage=60, stale-while-revalidate=3600' }
  })
}
