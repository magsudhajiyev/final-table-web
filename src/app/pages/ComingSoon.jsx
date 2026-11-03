import { useAppT } from '../strings'
import { EmptyState } from '../ui'

export default function ComingSoon({ name }) {
  const t = useAppT()
  return (
    <>
      <h1 className="fa-title">{t(`app.nav.${name}`)}</h1>
      <EmptyState title={t('app.soon.title')} body={t('app.soon.body')} />
    </>
  )
}
