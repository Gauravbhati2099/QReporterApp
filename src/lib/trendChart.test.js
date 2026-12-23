import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getLargestTrendCountGap,
  getTrendPointMarkerOffset,
  getTrendTooltipPosition,
  hasOverlappingTrendPoint,
  isTrendPointActivationKey,
  toggleSelectedTrendPoint,
} from './trendChart.js'

test('trend points can be selected independently for Config and Manual', () => {
  const configPoint = { key: 'week-1', label: 'Week 1' }
  const manualPoint = { key: 'week-2', label: 'Week 2' }
  const selectedPoints = toggleSelectedTrendPoint(
    toggleSelectedTrendPoint({}, 'CONFIGURATOR', configPoint),
    'MANUAL',
    manualPoint,
  )

  assert.deepEqual(selectedPoints, {
    CONFIGURATOR: configPoint,
    MANUAL: manualPoint,
  })
})

test('selecting another point on a line replaces only that line selection', () => {
  const manualPoint = { key: 'week-2', label: 'Week 2' }
  const configPoint = { key: 'week-1', label: 'Week 1' }
  const selectedPoints = toggleSelectedTrendPoint({
    CONFIGURATOR: { key: 'week-3', label: 'Week 3' },
    MANUAL: manualPoint,
  }, 'CONFIGURATOR', configPoint)

  assert.deepEqual(selectedPoints, {
    CONFIGURATOR: configPoint,
    MANUAL: manualPoint,
  })
})

test('selecting the same point again clears only its line selection', () => {
  const configPoint = { key: 'week-1', label: 'Week 1' }
  const manualPoint = { key: 'week-2', label: 'Week 2' }
  const selectedPoints = toggleSelectedTrendPoint({
    CONFIGURATOR: configPoint,
    MANUAL: manualPoint,
  }, 'CONFIGURATOR', configPoint)

  assert.deepEqual(selectedPoints, { MANUAL: manualPoint })
})

test('overlapping line markers are separated without shifting distinct points', () => {
  assert.equal(hasOverlappingTrendPoint(100, [99], 100, 250), true)
  assert.equal(hasOverlappingTrendPoint(100, [50], 100, 250), false)
  assert.equal(getTrendPointMarkerOffset(0, 2, true), -6)
  assert.equal(getTrendPointMarkerOffset(1, 2, true), 6)
  assert.equal(getTrendPointMarkerOffset(0, 2, false), 0)
})

test('trend points can be activated by Enter and Space', () => {
  assert.equal(isTrendPointActivationKey('Enter'), true)
  assert.equal(isTrendPointActivationKey(' '), true)
  assert.equal(isTrendPointActivationKey('Tab'), false)
})

test('selected point tooltips stay in bounds and avoid existing tooltip boxes', () => {
  const first = getTrendTooltipPosition({ x: 750, y: 100 }, 160, [], 760, 300)
  const second = getTrendTooltipPosition({ x: 750, y: 100 }, 160, [first], 760, 300)

  assert.equal(first.x + first.width <= 752, true)
  assert.equal(first.y >= 8, true)
  assert.equal(second.x + second.width <= 752, true)
  assert.equal(second.y >= 8, true)
  assert.equal(first.y + first.height <= second.y || second.y + second.height <= first.y, true)
})

test('largest trend gap reports the strongest Config or Manual bracket difference', () => {
  const largest = getLargestTrendCountGap([
    { key: 'week-1', label: 'Week 1', CONFIGURATOR: { count: 8 }, MANUAL: { count: 3 } },
    { key: 'week-2', label: 'Week 2', CONFIGURATOR: { count: 2 }, MANUAL: { count: 11 } },
  ])

  assert.deepEqual(largest, { key: 'week-2', label: 'Week 2', difference: -9 })
  assert.equal(getLargestTrendCountGap([]), null)
})
