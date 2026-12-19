// Capy's AI worker (QVAC) lives in the capy-worker package beside the room worker, the same file the
// desktop runs. `npm run bundle:qvac` packs this file into src/ai/qvac.bundle.js, which src/ai/client.ts
// starts as a second worklet ('/qvac.bundle'); behind isBareKit it runs Whisper alone.
require('capy-worker/qvac')
