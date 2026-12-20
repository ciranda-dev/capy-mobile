import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lensOf, pinchZoom, stepZoom, zoomPercent, ZOOM_STEP } from '../src/lib/cameraZoom.ts'

const ios = lensOf('ios')
const android = lensOf('android')

test('the buttons step the zoom and stop at both ends', () => {
  assert.equal(stepZoom(0, ZOOM_STEP, ios), 0.1)
  assert.equal(stepZoom(0.2, ZOOM_STEP, ios), 0.3, 'no float noise after a step')
  assert.equal(stepZoom(0, -ZOOM_STEP, ios), 0)
  assert.equal(stepZoom(0.45, ZOOM_STEP, ios), 0.5)
  assert.equal(stepZoom(0.95, ZOOM_STEP, android), 1)
})

test('on Android the first step already zooms, and the last one back goes to 1x', () => {
  assert.equal(stepZoom(0, ZOOM_STEP, android), 0.2)
  assert.equal(stepZoom(0.2, ZOOM_STEP, android), 0.3)
  assert.equal(stepZoom(0.3, -ZOOM_STEP, android), 0.2)
  assert.equal(stepZoom(0.2, -ZOOM_STEP, android), 0)
})

test('a pinch zooms by how far the fingers spread from where they started', () => {
  assert.equal(pinchZoom(0.3, 1, android), 0.3, 'fingers still, zoom still')
  assert.equal(pinchZoom(0, 2, android), 0.2)
  assert.equal(pinchZoom(0.4, 0.5, android), 0.2)
  assert.equal(pinchZoom(0, 0.5, android), 0)
  assert.equal(pinchZoom(0.9, 4, android), 1)
  assert.equal(pinchZoom(0.4, 4, ios), 0.5)
})

test('a pinch with no spread to measure leaves the zoom as it is', () => {
  for (const ratio of [0, -1, NaN, Infinity]) assert.equal(pinchZoom(0.3, ratio, ios), 0.3)
})

test('the zoom as a share of the lens, for screen readers', () => {
  assert.equal(zoomPercent(0, ios), 0)
  assert.equal(zoomPercent(0.25, ios), 50)
  assert.equal(zoomPercent(1, android), 100)
})
