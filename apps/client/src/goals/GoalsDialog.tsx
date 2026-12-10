import { currentStreak, dayKey, setDailyGoal } from '@spanreed/model'
import { useMemo, useState } from 'react'
import { Dialog } from '../ui/Dialog'
import styles from './GoalsDialog.module.css'
import { useGoal } from './useGoal'

const DAYS = 30
const CHART_H = 140

interface Day {
  key: string
  date: Date
  words: number
}

function lastDays(totals: Map<string, number>, n: number, now = new Date()): Day[] {
  const out: Day[] = []
  for (let i = n - 1; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = dayKey(date)
    out.push({ key, date, words: totals.get(key) ?? 0 })
  }
  return out
}

const fmtDay = (d: Date) =>
  d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const fmtShort = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function GoalsDialog({ onClose }: { onClose: () => void }) {
  const { doc, goal, totals, today } = useGoal()
  const [draft, setDraft] = useState<string | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)

  const days = useMemo(() => lastDays(totals, DAYS), [totals])
  const streak = currentStreak(totals, goal)
  const week = days.slice(-7).reduce((s, d) => s + d.words, 0)
  // Headroom above the tallest bar or the goal line, whichever is higher.
  const max = Math.max(goal, ...days.map((d) => d.words), 100) * 1.1

  const saveGoal = (value: string) => {
    setDraft(null)
    const n = Number(value.replace(/[^\d]/g, ''))
    if (doc && Number.isFinite(n)) setDailyGoal(doc, n)
  }

  return (
    <Dialog title="Writing goal" onClose={onClose}>
      <label className={styles.goalRow}>
        <span>Daily goal</span>
        <input
          className={styles.goalInput}
          inputMode="numeric"
          value={draft ?? (goal ? String(goal) : '')}
          placeholder="None"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => saveGoal(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && saveGoal(e.currentTarget.value)}
          aria-label="Daily goal, in words"
          aria-describedby="goal-hint"
        />
        <span className={styles.unit}>words</span>
      </label>
      <p id="goal-hint" className={styles.hint}>
        Counts words you type on any of your devices. Leave empty to just track.
      </p>

      <div className={styles.tiles}>
        <Tile
          label="Today"
          value={today}
          suffix={goal ? `of ${goal.toLocaleString()}` : undefined}
        />
        <Tile label="Streak" value={streak} suffix={streak === 1 ? 'day' : 'days'} />
        <Tile label="Last 7 days" value={week} />
      </div>

      <div className={styles.chartHeader}>
        <h3 className={styles.chartTitle}>Words per day, last {DAYS} days</h3>
        <button className={styles.link} onClick={() => setAsTable((t) => !t)}>
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {asTable ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Words</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.key}>
                  <td>{fmtDay(d.date)}</td>
                  <td>{d.words.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={styles.chart} onPointerLeave={() => setHover(null)}>
          <div className={styles.plot} style={{ height: CHART_H }}>
            {goal > 0 && (
              <div className={styles.goalLine} style={{ bottom: (goal / max) * CHART_H }}>
                <span>Goal {goal.toLocaleString()}</span>
              </div>
            )}
            {days.map((d, i) => (
              <div
                key={d.key}
                className={styles.column}
                onPointerEnter={() => setHover(i)}
                aria-label={`${fmtDay(d.date)}: ${d.words.toLocaleString()} words`}
                role="img"
              >
                <div
                  className={styles.bar}
                  data-today={i === days.length - 1}
                  data-dim={hover !== null && hover !== i}
                  style={{ height: d.words ? Math.max(2, (d.words / max) * CHART_H) : 0 }}
                />
              </div>
            ))}
            {hover !== null && days[hover] && (
              <div
                className={styles.tooltip}
                style={{ left: `${((hover + 0.5) / days.length) * 100}%` }}
                role="status"
              >
                <strong>{days[hover].words.toLocaleString()} words</strong>
                <span>{fmtDay(days[hover].date)}</span>
              </div>
            )}
          </div>
          <div className={styles.axis}>
            <span>{fmtShort(days[0]!.date)}</span>
            <span>Today</span>
          </div>
        </div>
      )}
    </Dialog>
  )
}

function Tile({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>{label}</span>
      <span className={styles.tileValue}>
        {value.toLocaleString()}
        {suffix && <span className={styles.tileSuffix}> {suffix}</span>}
      </span>
    </div>
  )
}
