import assert from 'node:assert/strict'
import test from 'node:test'
import { getWorkbookImportSummary } from './workbookSummary.js'

test('workbook import summary reports skipped rows and currencies without INR conversion', () => {
  const summary = getWorkbookImportSummary({
    rows: [
      { currency: 'INR', inr: 100 },
      { currency: 'XYZ', inr: null },
      { currency: 'ABC', inr: null },
      { currency: 'XYZ', inr: null },
    ],
    repeatedItemRows: 2,
    invalidDateRows: 1,
  })

  assert.deepEqual(summary, {
    quotationCount: 4,
    repeatedItemRows: 2,
    invalidDateRows: 1,
    unconvertedQuotationCount: 3,
    unconvertedCurrencies: ['ABC', 'XYZ'],
  })
})
