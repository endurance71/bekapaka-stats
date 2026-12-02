import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { approvedMedia } from '../lib/data/media-review'
describe('Media publication gate', () => {
  it.each(['unknown', 'revoked'] as const)('rejects %s photos', (consentStatus) =>
    expect(
      approvedMedia(
        [{ url: 'https://cms.bekapaka.pl/a.jpg', alt: 'Opis', author: 'Autor', consentStatus }],
        'https://cms.bekapaka.pl/a.jpg'
      )
    ).toBeUndefined()
  )
  it('requires an individual alt text', () =>
    expect(
      approvedMedia(
        [{ url: '/a.jpg', alt: '', author: 'Autor', consentStatus: 'granted' }],
        '/a.jpg'
      )
    ).toBeUndefined())
  it.each(['granted', 'not_required'] as const)(
    'accepts a %s image without an author (no credit is shown)',
    (consentStatus) => {
      for (const author of ['', undefined, '  ']) {
        const found = approvedMedia([{ url: '/a.jpg', alt: 'Opis', author, consentStatus }], '/a.jpg')
        expect(found?.alt).toBe('Opis')
      }
    }
  )
  it.each(['unknown', 'revoked'] as const)('still rejects %s consent when there is no author either', (consentStatus) =>
    expect(approvedMedia([{ url: '/a.jpg', alt: 'Opis', consentStatus }], '/a.jpg')).toBeUndefined()
  )
  it('the CMS does not require an author on a media record (existing records keep theirs)', () => {
    const schema = JSON.parse(
      readFileSync(resolve(__dirname, '../../cms-app/src/api/media-record/content-types/media-record/schema.json'), 'utf8')
    )
    expect(schema.attributes.author).toEqual({ type: 'string' })
    expect(schema.attributes.alt.required).toBe(true)
    expect(schema.attributes.consentStatus.required).toBe(true)
  })
  it('accepts a reviewed record', () =>
    expect(
      approvedMedia(
        [{ url: '/a.jpg', alt: 'Opis', author: 'Autor', consentStatus: 'granted' }],
        '/a.jpg'
      )?.alt
    ).toBe('Opis'))
})

import { hasPlayerPhoto, resolvePlayerPhoto } from '../lib/data/utils'
describe('Existing local portraits', () => {
  it('resolves a known portrait when the source reverses name order', () => {
    const player = { firstName: 'Samusionek', lastName: 'Paweł' }
    expect(hasPlayerPhoto(player)).toBe(true)
    expect(resolvePlayerPhoto(player)).toBe('/photos/pawel-samusionek.png')
  })
  it('does not invent a portrait for a player without an existing asset', () =>
    expect(hasPlayerPhoto({ firstName: 'Nieznany', lastName: 'Zawodnik' })).toBe(false))
})
