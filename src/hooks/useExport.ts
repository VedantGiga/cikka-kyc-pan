import { useMutation, useQueryClient } from '@tanstack/react-query'
import { batchesApi } from '../api/endpoints'
import { useToast } from '../components/ui/Toast'
import { errMsg } from '../api/errors'

export function useExportBatch() {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: ({ id, scope }: { id: string; scope: 'pending' | 'all' }) => batchesApi.exportCsv(id, scope),
    onSuccess: (name) => toast.success('Export downloaded', name),
    onError: (e) => toast.error('Export failed', errMsg(e)),
    onSettled: () => {
      for (const k of ['batches', 'batch', 'submissions', 'submission', 'stats', 'exports']) qc.invalidateQueries({ queryKey: [k] })
    },
  })
}
