// The reports the room's owner and admins read on this phone (0.0.4, D2): the worker's 'reports',
// asked for when a screen that shows them comes ('get-reports') and kept fresh as they change (each
// room refresh sends them again when they did). Nobody else's phone has any to show: only the
// devices of whoever runs the room open a report (capy-worker's reports.js).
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
