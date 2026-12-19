// The call's door to Whisper Base on the phone (src/ai/, its README.md is the API): whether the
// model is here, the "Transcribe my voice" switch (settings' 'transcribe'), and your voice into the
// call's transcript (src/ai sends 'add-segment' itself: words when on and the model is here, else
// timing only, for the insights; never in a secure room).
import * as ai from '../../ai'

export const asr = {
  // whether Whisper Base is on this phone
  useHere(): boolean {
    const model = ai.useModel()
    return model.state === 'here' || model.state === 'loaded'
  },
  transcribing: ai.transcribing,
  useTranscribing: ai.useTranscribing,
  setTranscribing: ai.setTranscribing,
  prepare: ai.prepare,
  start: ai.startCallTranscript
}
