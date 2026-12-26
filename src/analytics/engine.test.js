import assert from 'node:assert/strict'
import test from 'node:test'
import { createAnalyticsEngine, getQuotationAnalyticsBrowserSource } from './engine.js'
import { METRIC_REGISTRY } from './registry.js'

test('central KPI metrics count normalized documents once and only converted values', () => {
  const rows = [
    { document: '1', salesOrganization: '100', usage: 'CONFIGURATOR', currency: 'INR', inr: 100 },
    { document: '2', salesOrganization: '100', usage: 'MANUAL', currency: 'USD', inr: null },
  ]
  const metrics = createAnalyticsEngine(rows).metrics()

  assert.equal(metrics[METRIC_REGISTRY.uniqueDocumentCount.key], 2)
  assert.equal(metrics[METRIC_REGISTRY.organizationCount.key], 1)
  assert.equal(metrics.convertedInrValue, 100)
  assert.equal(metrics.convertedDocumentCount, 1)
  assert.deepEqual(metrics.currencies, ['USD'])
  assert.equal(metrics.averageDocumentValue, 100)
})

test('trend insights aggregate Config and Manual usage consistently', () => {
  const engine = createAnalyticsEngine([])
  const result = engine.trendInsights([
    {
      CONFIGURATOR: { count: 3, inr: 300, convertedCount: 3 },
      MANUAL: { count: 1, inr: 100, convertedCount: 1 },
    },
  ])

  assert.equal(result.configShare, 75)
  assert.equal(result.valueShare, 75)
  assert.equal(result.countDifference, 2)
})

test('quotation HTML analytics exposes the shared browser engine', () => {
  const source = getQuotationAnalyticsBrowserSource()
  assert.match(source, /globalThis\.__QReporterAnalytics/)
  assert.match(source, /function coreMetrics/)
  assert.match(source, /function trendInsights/)
  assert.match(source, /function aggregateTrendRows/)
  assert.match(source, /function aggregateHeatmap/)
})
