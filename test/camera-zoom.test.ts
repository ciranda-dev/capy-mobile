import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pinchZoom, stepZoom, zoomMax, ZOOM_STEP } from '../src/lib/cameraZoom.ts'

test('the buttons step the zoom and stop at both ends', () => {
  const max = zoomMax('android')
  assert.equal(stepZoom(0, ZOOM_STEP, max), 0.1)
  assert.equal(stepZoom(0.2, ZOOM_STEP, max), 0.3, 'no float noise after a step')
  assert.equal(stepZoom(0, -ZOOM_STEP, max), 0)
  assert.equal(stepZoom(0.95, ZOOM_STEP, max), 1)
  assert.equal(stepZoom(0.45, ZOOM_STEP, zoomMax('ios')), 0.5)
})

test('a pinch zooms by how far the fingers spread from where they started', () => {
  const max = zoomMax('android')
  assert.equal(pinchZoom(0.3, 1, max), 0.3, 'fingers still, zoom still')
  assert.equal(pinchZoom(0, 2, max), 0.2)
  assert.equal(pinchZoom(0.4, 0.5, max), 0.2)
  assert.equal(pinchZoom(0, 0.5, max), 0)
  assert.equal(pinchZoom(0.9, 4, max), 1)
  assert.equal(pinchZoom(0.4, 4, zoomMax('ios')), 0.5)
})

test('a pinch with no spread to measure leaves the zoom as it is', () => {
  for (const ratio of [0, -1, NaN, Infinity]) assert.equal(pinchZoom(0.3, ratio, 1), 0.3)
})
