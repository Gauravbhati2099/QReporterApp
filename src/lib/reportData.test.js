import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildQuotationSummaryTables,
  formatDateFilterValue,
  getDateBounds,
  getDateSpanDays,
  parseDateFilterValue,
} from './reportData.js'

test('date filters accept compact and separated DDMMYYYY values', () => {
  assert.equal(parseDateFilterValue('22092026'), '2026-09-22')
  assert.equal(parseDateFilterValue('29/02/2024'), '2024-02-29')
  assert.equal(parseDateFilterValue('29-02-2024'), '2024-02-29')
  assert.equal(formatDateFilterValue('2024-02-29'), '29/02/2024')
})

test('date filters reject invalid or out-of-range dates', () => {
  assert.equal(parseDateFilterValue('29/02/2025'), null)
  assert.equal(parseDateFilterValue('31/04/2025'), null)
  assert.equal(parseDateFilterValue('01011899'), null)
  assert.equal(parseDateFilterValue('2024-02-29'), null)
})

test('date span finds bounds in one pass and ignores invalid date shapes', () => {
  assert.equal(getDateSpanDays([
    { date: '2024-03-03' },
    { date: '2024-02-29' },
    { date: 'not-a-date' },
  ]), 4)
  assert.equal(getDateSpanDays([{ date: 'not-a-date' }]), 0)
})

test('date bounds can be calculated from the selected date field', () => {
  const rows = [
    { documentDate: '2024-02-29', createdOn: '2024-03-01' },
    { documentDate: '2024-02-01', createdOn: '2024-03-12' },
    { documentDate: '', createdOn: '2024-03-05' },
  ]

  assert.deepEqual(getDateBounds(rows, 'documentDate'), {
    min: '2024-02-01',
    max: '2024-02-29',
  })
  assert.deepEqual(getDateBounds(rows, 'createdOn'), {
    min: '2024-03-01',
    max: '2024-03-12',
  })
})

test('quotation summaries precompute the dashboard filter values', () => {
  const rows = [{
    salesOrganization: '100',
    usage: 'CONFIGURATOR',
    currency: 'INR',
    salesDocumentType: 'QT',
    salesGroup: 'A',
    salesDistrict: '',
    priceListType: 'Manual',
    customerGroup: 'Retail',
    usageType: 'Standard',
    region: 'West',
    productGroup: 'Tools',
    document: '1',
    amount: 10,
    date: '2024-02-29',
  }]

  const { options } = buildQuotationSummaryTables(rows)
  assert.deepEqual(options.salesDocumentType, ['QT'])
  assert.deepEqual(options.salesDistrict, [])
  assert.deepEqual(options.currencies, ['INR'])
})
