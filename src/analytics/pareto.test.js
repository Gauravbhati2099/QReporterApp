import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateDimensionPareto } from './pareto.js'

test('dimension Pareto splits converted document value by usage and calculates cumulative shares', () => {
  const result = calculateDimensionPareto([
    { document: '1', usage: 'CONFIGURATOR', customerCode: 'A', soldToPartyName: 'Alpha', inr: 80 },
    { document: '2', usage: 'MANUAL', customerCode: 'A', soldToPartyName: 'Alpha', inr: 10 },
    { document: '3', usage: 'MANUAL', customerCode: 'B', soldToPartyName: 'Beta', inr: 10 },
    { document: '4', usage: 'CONFIGURATOR', customerCode: 'C', soldToPartyName: 'Gamma', inr: null },
  ], [], [], { key: 'customer', label: 'Customer' })

  assert.equal(result.totalValue, 100)
  assert.equal(result.entityCount, 2)
  assert.equal(result.entries[0].label, 'Alpha (A)')
  assert.equal(result.entries[0].documentCount, 2)
  assert.equal(result.entries[0].CONFIGURATOR.value, 80)
  assert.equal(result.entries[0].MANUAL.value, 10)
  assert.equal(result.entries[0].cumulativeShare, 90)
  assert.equal(result.contributorsTo80, 1)
})

test('dimension Pareto groups other selected dimensions with document header values', () => {
  const result = calculateDimensionPareto([
    { document: '1', usage: 'CONFIGURATOR', region: 'North', inr: 100 },
    { document: '2', usage: 'MANUAL', region: 'North', inr: 50 },
    { document: '3', usage: 'MANUAL', region: 'South', inr: 50 },
  ], [], [], { key: 'region', label: 'Region' })

  assert.deepEqual(result.entries.map(({ label }) => label), ['North', 'South'])
  assert.equal(result.entries[0].CONFIGURATOR.value, 100)
  assert.equal(result.entries[0].MANUAL.value, 50)
  assert.equal(result.entries[0].totalValue, 150)
  assert.equal(result.entries[0].documentCount, 2)
})

test('material Pareto uses item values converted by each document rate', () => {
  const rows = [
    { document: '1', usage: 'CONFIGURATOR', currency: 'USD', amount: 100, inr: 8000 },
    { document: '2', usage: 'MANUAL', currency: 'INR', amount: 50, inr: 50 },
  ]
  const sourceRows = [
    { document: '1', sourceValues: ['M1', 'Sensor', '100'] },
    { document: '2', sourceValues: ['M1', 'Sensor', '25'] },
    { document: '2', sourceValues: ['M2', 'Cable', '25'] },
  ]
  const sourceColumns = [
    { key: 'material', sourceIndex: 0 },
    { key: 'materialDescription', sourceIndex: 1 },
    { key: 'netValueItem', sourceIndex: 2 },
  ]

  const result = calculateDimensionPareto(rows, sourceRows, sourceColumns, {
    key: 'material',
    label: 'Material',
  })

  assert.equal(result.totalValue, 8050)
  assert.equal(result.entries[0].key, 'M1')
  assert.equal(result.entries[0].CONFIGURATOR.value, 8000)
  assert.equal(result.entries[0].MANUAL.value, 25)
  assert.equal(result.entries[0].documentCount, 2)
  assert.equal(result.entries[0].itemCount, 2)
})

test('material Pareto reports unavailable when item value or product columns are missing', () => {
  const result = calculateDimensionPareto(
    [{ document: '1' }],
    [],
    [{ key: 'material', sourceIndex: 0 }],
    { key: 'material', label: 'Material' },
  )

  assert.equal(result.available, false)
  assert.deepEqual(result.entries, [])
})
