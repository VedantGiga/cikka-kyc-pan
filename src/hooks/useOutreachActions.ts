import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { NICHES, NICHE_LABEL, outreachApi } from '../api/outreach'
import { errMsg } from '../api/errors'
import { useToast } from '../components/ui/Toast'

/** Scrape / find-contacts / research-founders actions shared by the Dashboard and Brands pages. */
export function useOutreachActions() {
  const qc = useQueryClient()
  const toast = useToast()
  const [progress, setProgress] = useState('')
  const refresh = () => qc.invalidateQueries()
  const fail = (e: unknown) => { setProgress(''); toast.error(errMsg(e)) }

  // One request per niche (each call has a serverless time limit), run one after another.
  const scrape = useMutation({
    mutationFn: async (niche?: string) => {
      const list = niche ? [niche] : [...NICHES]
      const results = []
      for (const n of list) {
        setProgress(`Scraping ${NICHE_LABEL[n]}…`)
        results.push(...(await outreachApi.scrape(n)).results)
        refresh()
        // new brands get their contacts and founder details automatically
        try {
          setProgress(`Finding contacts for ${NICHE_LABEL[n]}…`)
          await outreachApi.enrich()
          refresh()
          setProgress(`Researching founders for ${NICHE_LABEL[n]}…`)
          await outreachApi.research(12)
          refresh()
        } catch { /* the scheduler will pick up whatever is left */ }
      }
      return { results }
    },
    onSuccess: (r) => { setProgress(''); toast.success(`Found ${r.results.reduce((a, x) => a + x.newBrands, 0)} new brands`); refresh() },
    onError: fail,
  })
  const enrich = useMutation({
    mutationFn: (brandId?: string) => outreachApi.enrich(brandId),
    onSuccess: (r: any) => {
      if (r?.reason) toast.info(`No contact found: ${r.reason}`)
      else if (r?.total != null) toast.success(`Found ${r.total} contact(s) for this brand`)
      else toast.success('Contact search finished')
      refresh()
    },
    onError: fail,
  })
  const research = useMutation({
    mutationFn: (brandId?: string) => outreachApi.research(12, brandId),
    onSuccess: (r) => { toast.success(`Researched ${r.results.length} brand(s), found ${r.results.reduce((a, x) => a + x.founders.length, 0)} founder(s)`); refresh() },
    onError: fail,
  })
  return { scrape, enrich, research, progress }
}
