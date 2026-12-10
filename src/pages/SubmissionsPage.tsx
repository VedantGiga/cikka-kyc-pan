import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/primitives'
import { SubmissionsTable } from '../components/SubmissionsTable'

export function SubmissionsPage() {
  const [sp] = useSearchParams()
  return (
    <>
      <PageHeader title="Submissions" subtitle="Every PAN submission from the Cikka app. PANs are masked by default." />
      <Card><SubmissionsTable initialQ={sp.get('q') ?? ''} initialFlagged={sp.get('flagged') === '1'} /></Card>
    </>
  )
}
