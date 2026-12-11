import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  buildAiDraftRequestPayload,
  buildFallbackDraftDescription,
  requestAiDraft,
} from '../src/engine/aiDraft.ts'

const BASE_INPUT = {
  locationName: 'Hua Mak Gate 1 walkway',
  title: 'Blocked ramp',
  type: 'Sidewalk obstruction / vendor',
  duration: 'temporary',
  pathContext: 'ramp',
  impacts: { wheelchair: 'impassable', vision: 'difficult', mobility: 'difficult' },
  tags: ['narrow_sidewalk'],
  userNotes: 'Food cart parked directly across the curb cut.',
}

const SAMPLE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

describe('AI Report Description Drafting (Core Scope)', () => {
  test('buildAiDraftRequestPayload includes all form details, userNotes and optional photo', () => {
    const withoutPhoto = buildAiDraftRequestPayload(BASE_INPUT)
    assert.equal(withoutPhoto.facts.locationName, 'Hua Mak Gate 1 walkway')
    assert.equal(withoutPhoto.facts.title, 'Blocked ramp')
    assert.equal(withoutPhoto.facts.pathContext, 'ramp')
    assert.equal(withoutPhoto.facts.userNotes, 'Food cart parked directly across the curb cut.')
    assert.equal(withoutPhoto.photo, undefined)

    const withPhoto = buildAiDraftRequestPayload({ ...BASE_INPUT, photo: SAMPLE_PHOTO })
    assert.equal(withPhoto.photo, SAMPLE_PHOTO)
  })

  test('requestAiDraft sends photo when attached and reports multimodal AI draft status', async () => {
    let sentBody
    const mockFetch = async (_url, init) => {
      sentBody = JSON.parse(String(init.body))
      return new Response(
        JSON.stringify({
          draft: 'A temporary vendor stall on the ramp near Hua Mak Gate 1 walkway blocks wheelchair passage.',
          usedPhoto: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    const result = await requestAiDraft({ ...BASE_INPUT, photo: SAMPLE_PHOTO }, mockFetch)
    assert.equal(result.source, 'ai')
    assert.equal(result.usedPhoto, true)
    assert.equal(sentBody.photo, SAMPLE_PHOTO)
    assert.equal(sentBody.facts.locationName, 'Hua Mak Gate 1 walkway')
    assert.match(result.statusMessage, /attached photo/i)
  })

  test('requestAiDraft falls back cleanly to template draft preserving userNotes when AI fails', async () => {
    const failingFetch = async () => new Response('unavailable', { status: 503 })
    const result = await requestAiDraft(BASE_INPUT, failingFetch)

    assert.equal(result.source, 'fallback')
    assert.equal(result.usedPhoto, false)
    assert.match(result.draft, /Hua Mak Gate 1 walkway/)
    assert.match(result.draft, /Food cart parked directly across the curb cut/)
    assert.match(result.statusMessage, /template draft/i)
    assert.equal(result.draft, buildFallbackDraftDescription(BASE_INPUT))
  })
})
