import { useGoal } from './useGoal'

/** Status-pill text: words written today, against the goal if there is one. */
export function TodayCount() {
  const { goal, today } = useGoal()
  return (
    <span title="Words written today, on all your devices">
      {goal > 0
        ? `${today.toLocaleString()} / ${goal.toLocaleString()} today`
        : `${today.toLocaleString()} today`}
    </span>
  )
}
