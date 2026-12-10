const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/
// Writer's notes (<!-- ... -->) aren't part of the story.
const COMMENT = /<!--[\s\S]*?(-->|$)/g
const SCENE_BREAK = /^\s*(\*\*\*|---|# ?# ?#)\s*$/gm
// A "word" is a run of letters/numbers, allowing inner apostrophes and hyphens (don't, well-known).
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu

/** Counts prose words in a Markdown chapter, ignoring front matter and scene-break lines. */
export function countWords(markdown: string): number {
  const body = markdown.replace(FRONT_MATTER, '').replace(COMMENT, ' ').replace(SCENE_BREAK, '')
  return body.match(WORD)?.length ?? 0
}
