import {
  ARCHIVE_WARNINGS,
  EMPTY_DETAILS,
  RATINGS,
  readDetails,
  updateDetails,
  type Rating,
  type StoryDetails,
} from '@spanreed/model'
import type * as Y from 'yjs'
import { useDocValue } from '../data/hooks'
import { Dialog } from '../ui/Dialog'
import { TagInput } from '../ui/TagInput'
import { toast } from '../ui/toast'
import styles from './StoryDetailsDialog.module.css'

const RATING_LABEL: Record<Rating, string> = {
  'not-rated': 'Not Rated',
  general: 'General Audiences',
  teen: 'Teen And Up Audiences',
  mature: 'Mature',
  explicit: 'Explicit',
}

interface Props {
  projectDoc: Y.Doc
  onClose: () => void
}

/** The posting details AO3 and other archives ask for. Saves as you type, and syncs. */
export function StoryDetailsDialog({ projectDoc, onClose }: Props) {
  const details = useDocValue(projectDoc, readDetails, EMPTY_DETAILS)
  const set = (patch: Partial<StoryDetails>) => updateDetails(projectDoc, patch)

  const copyTags = async () => {
    const lines = [
      details.fandoms.length && `Fandoms: ${details.fandoms.join(', ')}`,
      `Rating: ${RATING_LABEL[details.rating]}`,
      details.warnings.length && `Archive warnings: ${details.warnings.join(', ')}`,
      details.relationships.length && `Relationships: ${details.relationships.join(', ')}`,
      details.characters.length && `Characters: ${details.characters.join(', ')}`,
      details.tags.length && `Additional tags: ${details.tags.join(', ')}`,
      details.summary && `\nSummary:\n${details.summary}`,
    ].filter(Boolean)
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('Story details copied.')
    } catch {
      toast('Couldn’t reach the clipboard.')
    }
  }

  return (
    <Dialog title="Story details" onClose={onClose}>
      <p className={styles.lede}>
        What archives like AO3 ask for when you post. Also used on the title page of exports.
      </p>

      <label className={styles.field}>
        <span className={styles.label}>Pen name</span>
        <input
          className={styles.input}
          value={details.author}
          placeholder="Shown as the author in exports"
          onChange={(e) => set({ author: e.target.value })}
        />
      </label>

      <label className={styles.field}>
        <span className={styles.label}>Summary</span>
        <textarea
          className={styles.input}
          rows={4}
          value={details.summary}
          onChange={(e) => set({ summary: e.target.value })}
        />
      </label>

      <TagInput
        label="Fandoms"
        values={details.fandoms}
        placeholder="Leave empty for original fiction"
        onChange={(fandoms) => set({ fandoms })}
      />

      <label className={styles.field}>
        <span className={styles.label}>Rating</span>
        <select
          className={styles.input}
          value={details.rating}
          onChange={(e) => set({ rating: e.target.value as Rating })}
        >
          {RATINGS.map((r) => (
            <option key={r} value={r}>
              {RATING_LABEL[r]}
            </option>
          ))}
        </select>
      </label>

      <fieldset className={styles.fieldset}>
        <legend className={styles.label}>Archive warnings</legend>
        {ARCHIVE_WARNINGS.map((w) => (
          <label key={w} className={styles.check}>
            <input
              type="checkbox"
              checked={details.warnings.includes(w)}
              onChange={(e) =>
                set({
                  warnings: e.target.checked
                    ? [...details.warnings, w]
                    : details.warnings.filter((x) => x !== w),
                })
              }
            />
            {w}
          </label>
        ))}
      </fieldset>

      <TagInput
        label="Relationships"
        values={details.relationships}
        placeholder="e.g. Wren/Aster"
        onChange={(relationships) => set({ relationships })}
      />
      <TagInput
        label="Characters"
        values={details.characters}
        onChange={(characters) => set({ characters })}
      />
      <TagInput
        label="Additional tags"
        values={details.tags}
        placeholder="e.g. Slow Burn, Hurt/Comfort"
        onChange={(tags) => set({ tags })}
      />

      <button className={styles.secondary} onClick={() => void copyTags()}>
        Copy details as text
      </button>
    </Dialog>
  )
}
