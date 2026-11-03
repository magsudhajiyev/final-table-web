import { useAppT } from '../strings'
import ProgressBar from './ProgressBar'

// Hands-loader progress: bar + "x / y sessions". Hidden when finished.
export default function LoadProgress({ progress }) {
  const t = useAppT()
  if (!progress || progress.done) return null
  const frac = progress.totalSessions ? progress.loadedSessions / progress.totalSessions : 0
  return (
    <div className="fa-loadprog" role="status">
      <ProgressBar value={frac} label={t('app.loadHands.label')} />
      <p className="fa-note">{t('app.loadHands.progress', { done: progress.loadedSessions, total: progress.totalSessions, hands: progress.hands.length })}</p>
    </div>
  )
}
