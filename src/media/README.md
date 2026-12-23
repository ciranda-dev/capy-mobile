# src/media: calls, voice and video on the phone

What the "call" and "chat" areas use for sound and pictures. Nothing here draws UI of its own
beyond two native views (a remote picture, your own camera); nothing here has strings of its own
(the words a notification shows are passed in by the call area).

## The route, and why

The desktop does media in Chromium: WebCodecs encodes Opus and VP8 in the renderer and the
worker cuts the frames into datagrams (`workers/lib/presence.js`). React Native has no WebCodecs,
and the Pear/Bare stack has no way to open a phone's microphone, speaker or camera (checked on
2026-10-23: the pear-docs MCP, `bare-*` media modules, Holepunch's repos; `bare-ffmpeg`'s
`avfoundation` input is macOS-only for sound and it has no output device on iOS or Android). It
does have the codecs: `bare-ffmpeg` 1.6.1 ships iOS and Android prebuilds built with libopus and
libvpx. So:

- **Codecs run in Bare** (a second Bare worklet, `src/media/worklet/`, its pipe handled off the
  JavaScript thread by `src/worker/worklet.ts`,
  bundled with `bare-pack --linked` as the Bare Kit docs show): Opus at 48 kHz mono 32 kbps for
  calls (the desktop's `voice.js` numbers), VP8 for cameras, and WebM muxing/demuxing for voice
  and video messages (the desktop's MediaRecorder formats).
- **A small local Expo module, `modules/capy-media`** (Swift + Kotlin), does only what the stack
  can't: the microphone with the system's echo cancellation (iOS voice processing, Android
  `VOICE_COMMUNICATION`), playing 20 ms PCM per person through a jitter buffer (the desktop's
  `worklets/playback.js`, ported), the sound route, the camera's frames, drawing frames, a file
  player for voice messages, keeping the call alive with the screen locked (iOS `audio`
  background mode; an Android foreground service of type `microphone|camera`, and
  `mediaProjection` while you share your screen), and your screen (Android's
  MediaProjection; iOS's ReplayKit Broadcast Upload Extension `modules/capy-media/broadcast/`,
  which the app reads through a socket in its app group).
- **The pipe protocol is the desktop's, unchanged**: `audio` { roomId, seq, at, data } and `video`
  { roomId, seq, at, key, data, track? } with base64 frames, `keyframe`, `camera`, `speaking`. The
  shared worker cuts and numbers the datagrams (20-byte header, kinds 1/2/3/6, per-datagram
  numbers to apps whose voice state says `media: 2`, the two frames before each voice frame
  riding along to apps that say `media: 3`), so the bytes on the wire are the desktop's own.
  A frame still lost is played from the one before it, fading (`worklet/levels.js` `concealed`),
  not as silence.

## For the call area: `import * as media from '../../media'`

```ts
media.available(): boolean                       // native module + codec worklet are in this build
media.permissions(): Promise<{ mic, camera }>     // 'granted' | 'denied' | 'undetermined'
media.requestMic(): Promise<boolean>
media.requestCamera(): Promise<boolean>

// The lobby: the mic's level and your camera before joining
const preview = await media.openPreview({ camera: true, facing: 'front' })
preview.onLevel((level) => …)                    // 0–1 (desktop mic.js levelOf), ~20 a second
await preview.setCamera(false)                    // → boolean: is it on
await preview.flip()                              // → 'front' | 'back'
preview.route() / preview.routes() / await preview.setRoute('speaker')
preview.close()                                   // or hand it to startCall: it is taken over

// The call. Send 'join-call' yourself first (as desktop call.js open() does); then:
const call = await media.startCall(roomId, {
  camera: false, muted: false, facing: 'front',
  preview,                                        // optional: the lobby's, taken over
  keepAlive: true,                                // Settings' keepCallInBackground (default true)
  handset: true,                                  // Settings' handsetMode (default true)
  notification: { title: 'Capy', text: t('In a call in {room}', …) } // Android's ongoing notification
})
call.setMuted(true)            // nothing leaves the phone; the detector still hears you
await call.setCamera(true)     // sends 'camera' { roomId, on } and the frames; → boolean
await call.flip()              // front/back without telling anyone the camera went off
call.route(); call.routes()    // 'earpiece' | 'speaker' | 'bluetooth' | 'wired'
await call.setRoute('speaker')
call.onRoute((route, routes) => …)
call.pickedRoute()             // the person's pick (the Sound sheet's check); route() is where
                               // the sound is, the earpiece while the phone is at the ear
call.handset()                 // the sound is on the earpiece because the phone is at the ear
call.setHandsetMode(false)     // Settings' Handset mode changed mid-call (off: the sound goes back now)
call.onHandset((back) => …)    // the earpiece's turn started (null) or ended; back: the route the call
                               // screen says it is back on ('speaker'), null when the sound didn't move
call.onLevel((key, level) => …)        // key: an identity key, or 'me'; 0–1, as the desktop's tile ring
call.onTalking((talking, muted) => …)  // your own detector (vad.js); media sends 'speaking' itself
call.onVideo((key, track, size) => …)  // a remote picture started (size { width, height }) or stopped (null)
call.onProblem((what) => …)            // 'mic-gone' | 'voice-broken' | 'camera-broken'
call.cameraNow()                       // null | 'restarting' | 'stalled' (your camera on, no frames)
call.onCameraState((state) => …)       // the same, as it changes (your tile says it)
call.onSamples((samples) => …, needed) // Float32Array, each 20 ms of your mic at 48 kHz mono, after the
                                       // noise suppression when it is on, only while unmuted (a transcript on this phone);
                                       // needed() false: the piece comes empty (nothing converted)
call.setKeepAlive(false)               // the setting changed mid-call
call.stop()                            // after you send 'leave-call'; stops mic, speaker, camera, service
```

The call's sounds, synthesized as the desktop's `renderer/js/media/tones.js` makes them (no audio
files, the same notes, envelopes and loop times): `const stop = media.tones.ringtone()` (a rising
four-note chime every 2.4 s), `media.tones.ringback()` (440 + 480 Hz every 3 s), `media.tones.chime(
'join' | 'leave')`, `media.tones.handUp()`. Each loop returns its stop; how long they ring (30 s,
45 s) and when to stay silent is the caller's, as in the desktop's ring.js.

A call that rings: `const { stop, does } = media.tones.ring({ sound, vibrate, timeoutMs,
ended })` loops the ringtone with a vibration on each loop through the native ringer
(`CapyRinger`, Swift and Kotlin), as far as the phone allows: Android plays nothing with Do Not
Disturb on, only vibrates in Vibrate mode or at ring volume 0, nothing in Silent mode (the ringtone
usage, so the system's own ring vibration setting applies too); iOS rings in the `.ambient`
session, which Silent mode silences, and can't see a Focus. `does` says what it does (`sound`,
`vibrate`, `why`). It ends by itself after `timeoutMs` (then `ended()`), which matters on Android,
where JavaScript's timers stop with Capy in the background. A build without the ringer plays the
ringtone alone.

Views: `<media.VideoView peer={key} track="camera" | "screen" fit="cover" | "contain" style />`
draws someone's picture as it arrives (nothing until their first keyframe), at the rate it comes up
to 30 a second (`rules.ts` createDrawGate); `<media.SelfView style />` is your own camera, mirrored when it
is the front one. iOS has one preview layer for the camera, shown by the newest self view on screen
(a second preview layer on the session gets no picture); Android likewise points its
one Preview at the newest.

## The call's video

- **Your camera.** The sensor runs at its best rate (iOS: 60 where the format has it, else up to 30;
  Android: the best frame rate range CameraX supports for its three use cases together, up to 60;
  both lower while the phone is hot: 30, then 15), so your own picture moves smoothly. The call
  sends what the desktop does (`rules.ts` CAMERA and shareFor, adapt.js): at most 24 frames a second
  and 600 kbit/s to each of up to 4 people, then fewer and smaller as more take it (2.4 Mbit/s in
  all), never 30 (a worker up to 1.0.18 takes at most 60 frames of one camera in 2 s), and nothing while
  nobody takes it (alone in the call: the camera hands over 2 frames a second, encoded by nobody,
  only so a camera that stops is noticed). The native module takes the frames evenly from the
  sensor (`setFrameRate`: every third frame of 60 for 20, every second of 30 for 15).
- **Keyframes and the bitrate.** libvpx reads its target bitrate only when it opens (FFmpeg 9.0.1,
  which bare-ffmpeg builds, reconfigures an open encoder only for its max quantizer), so a new
  bitrate is set at a keyframe that comes anyway (libvpx's own every 3 s, an asked one, a new size)
  instead of costing one. A lower one goes at once meanwhile: the frames' timestamps are told
  `wanted / set` as far apart, and libvpx, which shares its bitrate by the frame rate it reads from
  them, gives each frame that much less from the next one on.
- **A camera that stops.** On and no frame for 3 s with Capy in front: started again once by itself
  (`restartCamera`), your tile saying so; still none 3 s later: your tile says "Camera not sending".
- **Counts.** Each second the call sends the worker `call-frames` (its camera's frames read, encoded
  and dropped, as the desktop's window does: the call log's `cam=`), and every 5 s a dev build, or a
  release built with `EXPO_PUBLIC_CAPY_PERF=1`, logs a `media call` line: frames a second read,
  encoded and dropped, keyframes, kbit/s out, what it sends each person, frames that came, waited
  for a keyframe and were drawn, the longest wait between two pictures drawn, and what the native
  camera says (`cameraStats`: the sensor's measured pace, frames captured and packed, the first
  frame's time, whether the session runs, why the system interrupted it, the phone's heat). Counts
  and states only, never a picture.

Your screen (`screen.ts`): `media.screenSupport()` ('yes', 'no' for a
phone that can't, 'none' for a build without it), `await media.startScreen(roomId, { secure, words })`
('on' on Android once it captures, 'asked' on iOS once its broadcast sheet is up, 'denied'),
`media.onScreen((state, why) => …)` ('on', or 'off' with 'user', 'system', 'error' or 'left') and
`media.stopScreen(why)`. It sends `screen` { roomId, on } and `video` { …, track: 'screen' } as the
desktop does (VP8, up to 10 frames a second, at most 1280 on the long side, the bitrate the desktop's
SCREEN and shareFor give each person who takes it), answers keyframes asked with track 'screen', and
encodes nothing while nobody takes it. A secure room is refused. A still screen sends its last picture
once a second (natively), so whoever joins sees it, and a turned screen goes upright at its own size
(Android makes the capture again at the new shape; iOS's extension turns each picture). While it lasts
the privacy screen holds on, and a meeting's reminder or a ring names nobody and no room.

What the call area still does itself: `join-call`, `leave-call`, `hand`, `react`, `end-call`,
`call-control` (an owner's mute → `call.setMuted(true)`), `test-connection` for "Your connection",
and reading `call` / `insights` (the worker's measured `quality` per person: loss, round trip).
Media handles the `audio`, `screen-audio`, `video` and `keyframe` messages of the room in the call and nothing else.
A shared screen's sound (`screen-audio`, its own seq) is decoded and played under the key `<identity>:screen`, never
mixed into that person's voice and never their level; the phone never sends it.

## Background effects

Blur or a picture behind you in calls, drawn on this phone by
[`@ciranda/backdrop-react-native`](https://github.com/ciranda-dev/backdrop-react-native)
(Ciranda's own Apache-2.0 package, from npm at an exact version; never `npm link`): Apple's Vision and Core
Image on iOS, LiteRT running MediaPipe's Selfie Segmentation model on Android. The modes are the
desktop's: `off`, `light`, `strong`, `image` (four bundled pictures, or up to three of your own).

- **Where it runs.** In `modules/capy-media`'s camera code, before a frame is packed: `CapyCamera`
  hands every frame to `BackdropEffect.process` while an effect is picked and packs only what it
  drew (header byte 10 = 1). A frame the engine refused is packed nowhere; a raw frame packed just
  before a pick is dropped at `take()` (`rawAllowed`). The self view (`SelfView`) shows the processed
  frames (iOS: `BackdropPreviewLayer` in place of the capture preview; Android: `BackdropFrameView`
  over a clear `PreviewView`, which must stay attached or the session stops).
- **Who it applies to.** Only a lobby's and a call's camera (`holdCamera(…, { effect: true })`):
  `background.ts` tells the engine the pick before that camera opens and turns it off when the last
  one lets go. Photos and video messages go as the camera sees them.
- **Fail closed, twice.** The call (`call-camera.ts` `frame`) also refuses any frame without byte
  10 = 1 from the moment the pick changes in JavaScript (`background-rules.ts` `frameAllowed`), so
  nothing raw is encoded even before the native side heard of the pick. When the engine stops
  (broken, under 12 frames a second for 5 s, the phone hot for 10 s, or its 2 s check too slow),
  `background.ts` runs the call's handler first: your camera goes off for the others, then the
  screens say why (`problem` `'effect-stopped'`), and turning the camera on again sets Background Off.
- **The setting** is this phone's `background` (the desktop's shape: `{ mode: 'off' | 'blur' |
'image', strength, image }`), Off by default. Your own pictures are re-encoded by the package
  (upright, at most 1280 × 720 in their own shape, a JPEG with no metadata) into
  `capy-backgrounds/<identity>/` in the app's documents, never the account, never a report, and
  erased with Log out and erase.
- **Where it can't run**: the iOS simulator (Vision's person segmentation fails there, so the
  package reports no support and Settings says "Not available"). Measured: the Android engine on the
  Pixel 9 emulator, 3–4 ms a frame at 360 × 640 with XNNPACK; Vision + Core Image on an M5 Mac,
  13–14 ms median. No phone measured yet.
- **Counts only**: `background.stats()` (p50/p95 ms, level, frames refused, the thermal state), never
  a frame or a mask.

## Noise suppression

DeepFilterNet3 on the microphone in calls, before Opus: the desktop's engine (libDF at the same
commit and patch, both stages on every frame, 25 dB at most; no pause gate here), built from source by
`scripts/deepfilternet.sh` into `modules/capy-media` (an xcframework and an arm64 `libdf.so`, with a
small JNI shim; `CapyDenoise.swift` / `.kt`, `capydenoise.c`, `CapyDeepFilterNet.h`). `media.noiseSupported()`
is false in a build without it, and Settings says so.
Settings' `noiseSuppression` (on by default) is set by the call (`media.setNoiseSuppression`),
so voice and video messages recorded outside a call go as the microphone hears them. The model loads off the microphone's
thread. A model that fails to load or on a frame, or a phone that spends over half of real time on
it for two 2 s windows in a row, gives the microphone back as it is for that call, and the call says
so (`'noise-off'`). It adds 30 ms.

## Handset mode

What a phone does on a phone call: held to the ear, the sound goes
to the earpiece and the screen turns off; taken away, it goes back to the route the person picked
(or the system had), and the pick itself never changes (the Sound sheet shows it checked).

- **When.** Only while a call runs (not the lobby), Settings' `handsetMode` is on (the default),
  this phone has a proximity sensor (`handset.ts` `hasProximity()`, the native module's answer) and
  the camera is off (video calls are left to the Sound sheet). With Bluetooth or headphones the
  sound is already in the ear: only the screen goes off.
- **The rules** are `handset-rules.ts` (tested in `test/handset.test.ts`): near remembers the route
  once and moves to the earpiece; far goes back to it, or to the call's own rule when it is gone;
  Bluetooth or a headset that comes meanwhile keeps the sound; the switch off, the camera on or a
  sensor error put the sound back at once; the call's end lets go of everything.
- **Native** (`modules/capy-media`, `CapyProximity` in Swift and Kotlin, public APIs only): iOS's
  `UIDevice.isProximityMonitoringEnabled` with `proximityStateDidChangeNotification` (the system
  turns the screen off and on); Android's `PROXIMITY_SCREEN_OFF_WAKE_LOCK` with `SensorManager`'s
  `TYPE_PROXIMITY`. Held only while a call asks and Capy is in front: let go at the call's end, the
  switch off, the camera on, the phone going to sleep, another app in front and a JavaScript
  reload. Android stops Capy's activity while the sensor has the screen off (AppState says
  `background`); the module keeps the sensor through that, and `ear.ts` tells the lock it is no
  time away (`lock/state.ts`). No permission is asked (Android's `WAKE_LOCK` is a normal one); the
  sensor is Capy's own, not CallKit's (below), and Android has no ConnectionService.
- **Nothing is kept**: no reading is stored, logged, put in the call log or sent; the room hears
  nothing of it (a route isn't presence).
- **Checking without a sensor**: `devtest.ts` `handset` feeds near and far to the call in a room.

## Picture in picture

With Capy in the background during a call, the call goes on in the system's small window, showing
one person: the pinned one, else whoever talks, else the first one in (`people.ts` `shownOf`, the
in-app mini window's pick too). The call area says what to show with
`media.setPip({ stream, name, wide })` (`stream` is a `VideoView`'s `key|camera`, or null for the
name alone; `wide` makes the window 16:9 instead of 9:16) and `media.setPip(null)` when it must not
show; `media.usePip()` is true while the small window is up. It is off with Settings'
`keepCallInBackground` off, in a secure room, with the privacy screen or the app lock on, and while
you share your screen.

- **iOS** (`CapyPip.swift`): `AVPictureInPictureController` with a video call content source
  on the app's root view, `canStartPictureInPictureAutomaticallyFromInline`, and an
  `AVPictureInPictureVideoCallViewController` holding a `CapyVideoView` of that stream or the
  person's initial and name. The `audio` background mode keeps the call. With `voip` too (iOS 18,
  CallKit below) the capture session has multitasking camera access, so your own camera keeps
  going in the small window; `call-camera.ts` then tells the others it's off only while iOS
  interrupts it (`onCameraInterrupted` `background`: no small window), and `callMedia.ts`
  `followApp` no longer turns it off. Where `multitaskingCamera()` is false it turns off in the
  background, as before.
- **Android** (`CapyPip.kt`, `plugins/with-picture-in-picture.js` for the activity's
  `supportsPictureInPicture`): `PictureInPictureParams` at 9:16, or 16:9 for a wide picture, with
  `setAutoEnterEnabled` on Android 12+, `enterPictureInPictureMode` on the user's leave hint before
  it. The small window shows the activity, so `PipWindow.tsx` draws only the picture or avatar over
  everything while `usePip()` says so.

## CallKit and VoIP pushes (iOS)

Every call is the system's too (`CapyCallKit.swift`, `callkit.ts`): `reportCall` when you start or
join one (outgoing, or incoming and answered when it rang here, `ring.ts` `rangFor`), `reportEnded`
when you leave, `reportMuted` with each mute; the system's hang up and mute come back through
`followCallKit` (`sessionEvents.ts`). So a call shows in the iPhone's Recents with the room's name
(`Capy` with the privacy screen or Lock Capy on) and Capy's icon, and a cellular call that comes in
is handled as a call. A secure room's call is never reported. The audio session is CallKit's: it
activates and deactivates it (`didActivate`, `didDeactivate`), and `CapyAudio` starts the engine
then; when CallKit refuses a call or never activates (the simulator), the session is Capy's own as
before, so a call never loses its sound to CallKit.

With Capy closed, a call that starts rings like a phone call: the room's `ring` push topic (capy-worker
`push.js`, pushed only when a call starts) is registered with the VoIP gateway (`package.json`
`capy.callGateway`, `src/push/voip.ts`: `POST /v1/push/voip` with the PushKit token) instead of
Firebase, and the worker sends rings through `capy.voipPeers` too. The gateway sends an APNs VoIP
push (`topic` and the sealed proof, nothing more), `CapyVoip.swift` reports it to CallKit at once
with the room's name from the push table (`src/push/rules.ts` `tableOf`, the notification
extension's), and answering joins the call (`session.ts` `answer`). A gateway without VoIP (404)
leaves the rings with Firebase, as before.

## For the chat area: `require('../../../media/chat').media`

The `Media` type in `src/screens/chat/parts/media.ts`: `startVoice()`, `audioPlayer()`, `Camera`
(video message + photo), `ClipVideo`, `posterOf`, `localClip`. Formats are the desktop's: a voice
message is WebM/Opus 48 kbps, a video message WebM VP8+Opus, both cut into one-second pieces
(base64) that chat sends as `clip-start` / `clip-chunk` / `clip-end`. Players take the pieces'
blob-server links in order.

For a voice message's transcript (the asr area): `import { decodeClip } from '../../media'`,
`await decodeClip(links, 16000)` → `{ samples: Float32Array, rate }`, the recording's sound mono at
the rate asked for, decoded by the codec worklet.

## Privacy

The microphone and the camera are open only while something holds them: a lobby, a call, a voice
or video message being recorded (iOS shows its orange / green dot, Android its indicators); the
last one to let go closes them. Nothing is recorded or kept that the desktop doesn't keep: a call's
audio and video go only to the worker's `audio` / `video` messages for that room (the worker sends
them only to the people in the call), and the copies decoded for the phone's players (a voice
message's WAV, a video message's MP4/WebM, a poster) live in the app's cache under `capy-media/`,
are deleted when their player is released, and whatever is left is deleted when the codec worklet
starts. The Android notification's words are the call area's (it leaves out names when the privacy
screen is on). Frames are never logged; the dev log counts them.

## Files

- `index.ts` the call area's API · `chat.ts` the chat's `Media` · `lobby.ts` the lobby · `call.ts` the call, with
  `call-camera.ts`, `call-remote.ts`, `call-route.ts` and `call-counts.ts` ·
  `background.ts` / `background-rules.ts` the background effect's setting, own pictures and engine ·
  `handset.ts` / `handset-rules.ts` / `ear.ts` handset mode's sensor, rules and the lock's side ·
  `devtest.ts` the device check (dev builds) ·
  `native.ts` the module, shared by every user · `worklet.ts` the codec worklet's client ·
  `pip.ts` picture in picture ·
  `views.tsx` VideoView / SelfView / ClipView · `tones.ts` the call's sounds · `rules.ts` the
  desktop's reorder.js, adapt.js and guard.js ported · `wants.ts` the views' sizes
- `worklet/` (Bare): `index.js` the pipe, `codecs.js` Opus / VP8, `levels.js` levelOf and vad.js,
  `webm.js` voice and video messages, `transcode.js` WebM → MP4 for iOS's player
- `modules/capy-media/` the Expo module: `ios/*.swift`, `android/src/main/java/.../*.kt`

## Checking on a device: `devtest.ts` (dev builds only)

A request file in the app's documents runs a measured check with no taps, as `src/ai/devtest.ts`
does (iOS: `xcrun simctl get_app_container <udid> dev.ciranda.capy data` → `Documents/`; Android:
`adb push` then `adb shell run-as dev.ciranda.capy cp … files/`). Write `capy-media-test.txt` with
the words of what to run (`mic` and `noise` for it with the noise suppression on, `tones`, `camera`, `voice`, `wav`, `transcribe`, `clip`,
`play-room`, `call-wav`, `handset`, `transcribe-off`, `cam-flood`, `seconds=N`, `loops=N`, `room="<name or id>"`; the
file's header says each) and read `capy-media-test-result.json`. A simulator's microphone is silent
and an emulator started with `-no-audio` hears nothing, so `wav` and `call-wav` stand a WAV
(`capy-media-test.wav`, 16-bit, 48 kHz, mono; a synthetic voice such as macOS `say`, never a real
person's) in for the microphone through the same path. Nothing of the sound is written, only counts,
lengths and levels. A simulator has no camera either: `cam-flood` (`fps=N`, `inflight=N`, `echo`)
posts a moving test pattern in the camera's own frame format and size to the codec worklet as a
call's camera does (and with `echo` decodes the VP8 back to pictures for the native views, as a
received camera is), so the encode, the pipe both ways and the views run at camera rates with no
camera and nobody's picture.
