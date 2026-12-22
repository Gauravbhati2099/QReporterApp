import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { readQuotationWorkbook } from './workbookParser.js'

test('custom quotation parsing preserves the frequency leader when counts tie', async () => {
  const workbook = XLSX.utils.book_new()
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['QUOTATIONNUMBER', 'CREATEDBY', 'SALESORGANIZATION', 'CURRENCY', 'HEADERNETVALUE', 'CREATEDON', 'PRODUCTGROUP'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', 'Group A'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', 'Group B'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', 'Group B'],
    ['Q-1', 'user', '1000', 'INR', 10, '2026-02-01', 'Group A'],
  ])
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Quotations')
  const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
  const file = new File([bytes], 'quotations.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const parsed = await readQuotationWorkbook(file)
  assert.equal(parsed.datasetType, 'custom-quotation')
  assert.equal(parsed.rows[0].productGroup, 'Group B')
})
