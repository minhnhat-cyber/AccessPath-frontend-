import { generateAiDraftDescription } from './routeEvaluator.ts'
import type {
  ImpactLevel,
  NeedsGroupId,
  ObstacleCategory,
  ObstacleDuration,
  ObstacleTag,
  PathContext,
} from '../types/accesspath'

export interface AiDraftFormInput {
  locationName: string
  title?: string
  type: ObstacleCategory
  duration: ObstacleDuration
  pathContext?: PathContext
  impacts: Record<NeedsGroupId, ImpactLevel>
  tags: ObstacleTag[]
  userNotes?: string
  photo?: string
}

export interface AiDraftRequestPayload {
  facts: {
    locationName: string
    title?: string
    type: ObstacleCategory
    duration: ObstacleDuration
    pathContext?: PathContext
    impacts: Record<NeedsGroupId, ImpactLevel>
    tags: ObstacleTag[]
    userNotes?: string
  }
  photo?: string
}

export interface AiDraftResult {
  draft: string
  source: 'ai' | 'fallback'
  usedPhoto: boolean
  statusMessage: string
}

export function buildAiDraftRequestPayload(input: AiDraftFormInput): AiDraftRequestPayload {
  const cleanLocation = input.locationName.trim() || 'this footpath segment'
  const cleanTitle = input.title?.trim()
  const cleanNotes = input.userNotes?.trim().slice(0, 4000)

  const facts: AiDraftRequestPayload['facts'] = {
    locationName: cleanLocation,
    type: input.type,
    duration: input.duration,
    impacts: input.impacts,
    tags: input.tags,
  }
  if (cleanTitle) facts.title = cleanTitle.slice(0, 200)
  if (input.pathContext) facts.pathContext = input.pathContext
  if (cleanNotes) facts.userNotes = cleanNotes

  const payload: AiDraftRequestPayload = { facts }
  if (input.photo) payload.photo = input.photo
  return payload
}

export function buildFallbackDraftDescription(input: AiDraftFormInput): string {
  const base = generateAiDraftDescription({
    type: input.type,
    locationName: input.locationName,
    duration: input.duration,
    pathContext: input.pathContext,
    impacts: input.impacts,
    tags: input.tags,
  })
  const cleanNotes = input.userNotes?.trim()
  if (!cleanNotes || cleanNotes === base) return base
  const combined = `${base} Additional notes: ${cleanNotes}`
  return combined.length <= 4000 ? combined : cleanNotes
}

export async function requestAiDraft(
  input: AiDraftFormInput,
  fetchImpl: typeof fetch = fetch
): Promise<AiDraftResult> {
  const fallback = buildFallbackDraftDescription(input)
  const payload = buildAiDraftRequestPayload(input)

  try {
    const response = await fetchImpl('/api/ai/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!response.ok) throw new Error('Draft unavailable')
    const data = (await response.json()) as { draft?: string; usedPhoto?: boolean }
    const draft = data.draft?.trim()
    if (!draft || draft.length > 4000) throw new Error('Draft unavailable')

    const usedPhoto = Boolean(data.usedPhoto && input.photo)
    return {
      draft,
      source: 'ai',
      usedPhoto,
      statusMessage: usedPhoto
        ? 'AI drafted from your form details and attached photo. Review and edit before sending.'
        : 'AI drafted from your form details. Review and edit before sending.',
    }
  } catch {
    return {
      draft: fallback,
      source: 'fallback',
      usedPhoto: false,
      statusMessage: fallback === input.userNotes?.trim()
        ? 'AI unavailable. Your notes were kept unchanged to fit the 4,000 character limit.'
        : 'AI service unavailable. Created a template draft from your selections—review and edit before sending.',
    }
  }
}
