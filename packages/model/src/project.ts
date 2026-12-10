/** Shared shapes for projects and chapters. Used by the client and the sync server. */

export const CHAPTER_STATUSES = ['idea', 'draft', 'revising', 'done'] as const
export type ChapterStatus = (typeof CHAPTER_STATUSES)[number]

export type DocKind = 'chapter' | 'note'

export interface DocMeta {
  id: string
  kind: DocKind
  title: string
  status: ChapterStatus
  synopsis?: string
  pov?: string
}

/** Fanfic-specific metadata shown on the project overview and used for AO3 export. */
export interface FanficMeta {
  fandoms: string[]
  relationships: string[]
  characters: string[]
  rating?: 'general' | 'teen' | 'mature' | 'explicit' | 'not-rated'
  warnings: string[]
  tags: string[]
  summary?: string
}

export interface ProjectMeta {
  id: string
  title: string
  /** Chapter ids in reading order. */
  chapterOrder: string[]
  docs: Record<string, DocMeta>
  fanfic?: FanficMeta
  createdAt: string
  updatedAt: string
}
