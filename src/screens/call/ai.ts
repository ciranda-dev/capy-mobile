import * as ai from '../../ai'
import { setTranscribing, transcribing, useTranscribing } from '../../ai/state'
import { prepare, startCallTranscript } from '../../ai/voice'

export const asr = {
  useHere(): boolean {
    const model = ai.useModel()
    return model.state === 'here' || model.state === 'loaded'
  },
  transcribing,
  useTranscribing,
  setTranscribing,
  prepare,
  start: startCallTranscript
}
