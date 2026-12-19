import { useEffect, useState } from 'react'
import * as bus from '../../worker/bus'
import { reportsOf, type Report } from './lib/reportRules'

export function useReports(roomId: string | undefined, wanted: boolean) {
  const [reports, setReports] = useState<Report[] | null>(null)
  useEffect(() => {
    if (!roomId || !wanted) return
    let live = true
    bus.request({ type: 'get-reports', roomId }, 'reports').then(
      (reply) => live && setReports(reportsOf(reply.reports)),
      () => live && setReports([])
    )
    return () => {
      live = false
    }
  }, [roomId, wanted])
  bus.useWorker('reports', (message) => {
    if (wanted && message.roomId === roomId) setReports(reportsOf(message.reports))
  })
  return wanted ? reports : null
}
