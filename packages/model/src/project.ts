/** Shared shapes for projects and chapters. Used by the client and the sync server. */

export const CHAPTER_STATUSES = ['idea', 'draft', 'revising', 'done'] as const
export type ChapterStatus = (typeof CHAPTER_STATUSES)[number]

export type DocKind = 'chapter' | 'note'

/** AO3's rating options, in AO3's order. */
export const RATINGS = ['not-rated', 'general', 'teen', 'mature', 'explicit'] as const
export type Rating = (typeof RATINGS)[number]

/** AO3's archive warnings. */
export const ARCHIVE_WARNINGS = [
  'Creator Chose Not To Use Archive Warnings',
  'Graphic Depictions Of Violence',
  'Major Character Death',
  'No Archive Warnings Apply',
  'Rape/Non-Con',
  'Underage Sex',
] as const

/**
 * Story details: the things AO3 (and most archives) ask for when you post, plus
 * the pen name used in exports. Every field is optional; original fiction can
 * leave the fandom fields empty.
 */
export interface StoryDetails {
  author: string
  summary: string
  fandoms: string[]
  relationships: string[]
  characters: string[]
  rating: Rating
  warnings: string[]
  tags: string[]
}

export const EMPTY_DETAILS: StoryDetails = {
  author: '',
  summary: '',
  fandoms: [],
  relationships: [],
  characters: [],
  rating: 'not-rated',
  warnings: [],
  tags: [],
}
