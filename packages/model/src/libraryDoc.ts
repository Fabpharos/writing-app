import * as Y from 'yjs'
import { newId } from './projectDoc'

/*
 * The library: one Y.Doc per user listing their projects.
 *   projects: Y.Map projectId -> Y.Map { title, createdAt, openedAt, trashedAt }
 * The project's own doc holds its structure; the title here is what the project
 * switcher shows without opening every project.
 */

export interface ProjectEntry {
  id: string
  title: string
  createdAt: string
  openedAt: string
  trashedAt: string | null
}

const projectsMap = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('projects')

function readEntry(id: string, m: Y.Map<unknown>): ProjectEntry {
  return {
    id,
    title: (m.get('title') as string) ?? '',
    createdAt: (m.get('createdAt') as string) ?? '',
    openedAt: (m.get('openedAt') as string) ?? '',
    trashedAt: (m.get('trashedAt') as string | null) ?? null,
  }
}

/** Live projects, most recently opened first. */
export function listProjects(doc: Y.Doc): ProjectEntry[] {
  const out: ProjectEntry[] = []
  projectsMap(doc).forEach((m, id) => {
    if (!m.get('trashedAt')) out.push(readEntry(id, m))
  })
  return out.sort((a, b) => b.openedAt.localeCompare(a.openedAt) || a.title.localeCompare(b.title))
}

export function addProject(doc: Y.Doc, title: string, now = new Date(), id = newId()): string {
  const m = new Y.Map<unknown>()
  const ts = now.toISOString()
  doc.transact(() => {
    m.set('title', title)
    m.set('createdAt', ts)
    m.set('openedAt', ts)
    m.set('trashedAt', null)
    projectsMap(doc).set(id, m)
  })
  return id
}

export function updateProjectEntry(
  doc: Y.Doc,
  id: string,
  patch: Partial<Pick<ProjectEntry, 'title' | 'openedAt' | 'trashedAt'>>,
): void {
  const m = projectsMap(doc).get(id)
  if (!m) return
  doc.transact(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && m.get(key) !== value) m.set(key, value)
    }
  })
}

// ---------------------------------------------------------------- Writing goal and word log

const settingsMap = (doc: Y.Doc) => doc.getMap<unknown>('settings')
/** Key `${YYYY-MM-DD}|${deviceId}` → words written that day on that device. */
const wordLogMap = (doc: Y.Doc) => doc.getMap<number>('wordLog')

/** Words per day to aim for; 0 means no goal. Syncs to all devices. */
export function getDailyGoal(doc: Y.Doc): number {
  const v = settingsMap(doc).get('dailyGoal')
  return typeof v === 'number' && v > 0 ? Math.round(v) : 0
}

export function setDailyGoal(doc: Y.Doc, words: number): void {
  settingsMap(doc).set('dailyGoal', Math.max(0, Math.round(words)))
}

/** Local calendar date, YYYY-MM-DD. */
export function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Adds words written on this device today (negative after deleting; a day never
 * goes below zero). Each device only ever writes its own key, so devices writing
 * on the same day can't overwrite each other's counts.
 */
export function addWordsToday(doc: Y.Doc, deviceId: string, delta: number, now = new Date()): void {
  if (!delta) return
  const key = `${dayKey(now)}|${deviceId}`
  const log = wordLogMap(doc)
  log.set(key, Math.max(0, (log.get(key) ?? 0) + delta))
}

/** Words per day across all devices. */
export function dailyTotals(doc: Y.Doc): Map<string, number> {
  const totals = new Map<string, number>()
  wordLogMap(doc).forEach((words, key) => {
    const day = key.split('|')[0]!
    totals.set(day, (totals.get(day) ?? 0) + (typeof words === 'number' ? words : 0))
  })
  return totals
}

/**
 * Consecutive days, ending today, on which the goal was met (any writing counts
 * when there's no goal). Today not being done yet doesn't break the streak.
 */
export function currentStreak(totals: Map<string, number>, goal: number, now = new Date()): number {
  const met = (date: Date) => {
    const w = totals.get(dayKey(date)) ?? 0
    return goal > 0 ? w >= goal : w > 0
  }
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let streak = 0
  if (met(day)) streak++
  for (;;) {
    day.setDate(day.getDate() - 1)
    if (!met(day)) break
    streak++
  }
  return streak
}
