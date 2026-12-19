import * as bus from '../../../worker/bus'
import * as calls from './calls'
import { fromTest, SHAPE, type Reading } from '../lib/connection'

const NET_EVERY = 10000

let room: string | null = null
let timer: ReturnType<typeof setInterval> | null = null
let ref = 0

function ask(roomId: string, onReading: (reading: Reading | null) => void) {
  if (calls.othersIn(roomId).length > 0) return
  const id = 'call-' + ++ref + '-' + Date.now()
  bus
    .once((message) => message.type === 'connection-test' && message.ref === id, 30000)
    .then((message) => {
      if (room !== roomId) return
      onReading(fromTest(message))
    })
    .catch(() => {})
  bus.send({ type: 'test-connection', roomId, ref: id, fresh: false, shape: SHAPE })
}

export function startNetTest(roomId: string, onReading: (reading: Reading | null) => void) {
  room = roomId
  if (timer) clearInterval(timer)
  timer = setInterval(() => ask(roomId, onReading), NET_EVERY)
  ask(roomId, onReading)
}

export function stopNetTest() {
  room = null
  if (timer) clearInterval(timer)
  timer = null
}
