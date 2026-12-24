import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const file = path.join(
  import.meta.dirname,
  '..',
  'modules/capy-media/android/src/main/java/dev/ciranda/capy/media/CapyCallService.kt'
)
const source = fs.readFileSync(file, 'utf8')
const lines = source.split('\n')

// the module has no Gradle test setup for a JVM test, so this reads the source; the emulator proves it
test('the call service takes each type only when its permission is granted', () => {
  assert.match(
    source,
    /Build\.VERSION\.SDK_INT < 34 \|\|\s*ContextCompat\.checkSelfPermission\(context, permission\) == PackageManager\.PERMISSION_GRANTED/
  )
  assert.match(
    source,
    /typesFor\(\s*granted\(context, Manifest\.permission\.RECORD_AUDIO\),\s*camera && granted\(context, Manifest\.permission\.CAMERA\),\s*sharing\s*\)/
  )
  const chosen = source.match(
    /private fun typesFor\(mic: Boolean, camera: Boolean, screen: Boolean\): Int \{[^}]*\}/
  )
  assert.ok(chosen, 'one pure function picks the types')
  assert.match(chosen[0], /if \(mic\) [^\n]*FOREGROUND_SERVICE_TYPE_MICROPHONE/)
  assert.match(chosen[0], /if \(camera\) [^\n]*FOREGROUND_SERVICE_TYPE_CAMERA/)
  assert.match(chosen[0], /if \(screen\) [^\n]*FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION/)
  const outside = source.replace(chosen[0], '')
  assert.doesNotMatch(outside, /FOREGROUND_SERVICE_TYPE_/, 'no type is added anywhere else')
})

test('the call service starts only with a type left, through ServiceCompat', () => {
  const starts = lines.filter((line) => line.includes('startForegroundService('))
  assert.equal(starts.length, 1, 'one place starts the service')
  const launch = source.match(/private fun launch\([^)]*\) \{[\s\S]*?\n {4}\}/)
  assert.ok(launch, 'one function launches it')
  assert.match(launch[0], /val type = types\(context\)/)
  assert.match(
    launch[0],
    /if \(type != 0\) \{[\s\S]*startForegroundService\(intent\.putExtra\(TYPES, type\)\)/
  )
  assert.match(launch[0], /\} else \{\s*halt\(context\)/, 'with no type left it stops')
  const stops = lines.filter((line) => line.includes('stopService('))
  assert.equal(stops.length, 1, 'one place stops the service')
  assert.match(
    stops[0],
    /if \(starting\.get\(\) == 0\) context\.stopService\(/,
    'never while a start is on its way'
  )
  assert.match(
    source,
    /ServiceCompat\.startForeground\(this, ID, notification, intent\?\.getIntExtra\(TYPES, 0\) \?: 0\)/,
    'the types it was launched with'
  )
  assert.match(
    source,
    /if \(starting\.decrementAndGet\(\) == 0 && unwanted\(this\)\) stopSelfResult\(startId\)/
  )
  assert.doesNotMatch(source, /[^.]startForeground\(ID/, 'no direct startForeground left')
  assert.doesNotMatch(source, /stopSelf\(\)/, 'a stop never takes a newer start with it')
})
