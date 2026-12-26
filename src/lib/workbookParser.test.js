import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { readQuotationWorkbook } from './workbookParser.js'

test('custom quotation parsing preserves the frequency leader when counts tie', async () => {
  const workbook = XLSX.utils.book_new()
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['QUOTATIONNUMBER', 'CREATEDBY', 'SALESORGANIZATION', 'CURRENCY', 'HEADERNETVALUE', 'CREATEDON', 'DOCUMENTDATE', 'PRODUCTGROUP'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', '2026-01-30', 'Group A'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', '2026-01-30', 'Group B'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', '2026-01-30', 'Group B'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', '2026-01-30', 'Group A'],
  ])
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Quotations')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const file = new File([bytes], 'quotations.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const parsed = await readQuotationWorkbook(file)
  assert.equal(parsed.datasetType, 'custom-quotation')
  assert.equal(parsed.rows[0].productGroup, 'Group B')
  assert.equal(parsed.rows[0].createdOn, '2026-02-01')
  assert.equal(parsed.rows[0].documentDate, '2026-01-30')
})

test('custom quotation parsing includes employee and source codes on quotation rows', async () => {
  const workbook = XLSX.utils.book_new()
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['QUOTATIONNUMBER', 'CREATEDBY', 'SALESORGANIZATION', 'CURRENCY', 'HEADERNETVALUE', 'CREATEDON', 'EMPCODE', 'SOURCE CODE'],
    ['Q-2', 'user', '1000', 'INR', 10, '2026-02-01', '', ''],
    ['Q-2', 'user', '1000', 'INR', 10, '2026-02-01', 'E-123', 'sap portal'],
    ['Q-3', 'user', '1000', 'INR', 10, '2026-02-01', 'E-456', 'Entered source'],
    ['Q-4', 'user', '1000', 'INR', 10, '2026-02-01', 'E-789', ''],
  ])
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Quotations')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const file = new File([bytes], 'quotations.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const parsed = await readQuotationWorkbook(file)
  assert.equal(parsed.rows[0].empCode, 'E-123')
  assert.equal(parsed.rows[0].sourceCode, 'X')
  assert.equal(parsed.rows[1].sourceCode, 'Entered source')
  assert.equal(parsed.rows[2].sourceCode, '')
  assert.deepEqual(parsed.summaryTables.options.empCodes, ['E-123', 'E-456', 'E-789'])
  assert.deepEqual(parsed.summaryTables.options.sourceCodes, ['', 'Entered source', 'X'])
  assert.equal(parsed.sourceColumns.find((column) => column.label === 'EMPCODE').key, 'empCode')
  assert.equal(parsed.sourceColumns.find((column) => column.label === 'SOURCE CODE').key, 'sourceCode')
})
