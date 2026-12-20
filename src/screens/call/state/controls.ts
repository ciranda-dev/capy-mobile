import * as calls from './calls'
import { t } from '../../../i18n'
import { toast } from './toast'

const ASK_FOR = 30 * 1000

const asked = new Map<
  string,
  { roomId: string; key: string; action: 'lower' | 'remove'; at: number }
>()

export function expectControl(roomId: string, key: string, action: 'lower' | 'remove') {
  asked.set(key + ':' + action, { roomId, key, action, at: performance.now() })
}

export function controlsDone(roomId: string, list: calls.InCall[]) {
  for (const [id, ask] of asked) {
    if (ask.roomId !== roomId || performance.now() - ask.at > ASK_FOR) {
      asked.delete(id)
      continue
    }
    const person = list.find((one) => one.key === ask.key)
    const name = calls.nameOf(roomId, ask.key)
    if (ask.action === 'lower' && (!person || person.handAt === null)) {
      asked.delete(id)
      toast(t('Lowered {name}’s hand', { name }))
    } else if (ask.action === 'remove' && !person) {
      asked.delete(id)
      toast(t('{name} is out of the call. They can join again', { name }))
    }
  }
}
