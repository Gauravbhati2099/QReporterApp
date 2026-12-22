import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTablesWorkbook } from './reportExport.js'

test('creates a workbook with safely named report worksheets', async () => {
  const XLSX = await import('xlsx')
  const workbook = createTablesWorkbook([
    {
      sheetName: 'Summary',
      columns: [
        { label: 'Label', getValue: (row) => row.label },
        { label: 'Count', getValue: (row) => row.count },
      ],
      rows: [{ label: '=1+1', count: 42 }],
    },
    {
      sheetName: 'Trend/Data',
      columns: [{ label: 'Period', getValue: (row) => row.period }],
      rows: [],
    },
  ], XLSX)

  assert.deepEqual(workbook.SheetNames, ['Summary', 'Trend Data'])
  assert.equal(workbook.Sheets.Summary.A2.v, "'=1+1")
  assert.equal(workbook.Sheets.Summary.B2.v, 42)
  assert.equal(workbook.Sheets['Trend Data'].A1.v, 'Period')
})
