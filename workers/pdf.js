// Capy's PDF worker (11.18, 0.0.11) lives in the capy-worker package beside the room worker, the
// same file a computer runs as '/workers/pdf.js': it reads a PDF this phone presents, in a worklet of
// its own that holds no key and nothing of the rooms. `npm run bundle:pdf` packs this file into
// src/pdf/pdf.bundle.js (Android only: an iPhone's Bare has no WebAssembly), which
// src/pdf/worklet.ts starts as '/pdf.bundle' and terminates when an answer is late.
require('capy-worker/pdf')
