export function getWorkbookImportSummary(imported) {
  const rows = imported?.rows ?? []
  const unconvertedRows = rows.filter((row) => row.inr == null)

  return {
    quotationCount: rows.length,
    repeatedItemRows: imported?.repeatedItemRows ?? 0,
    invalidDateRows: imported?.invalidDateRows ?? 0,
    unconvertedQuotationCount: unconvertedRows.length,
    unconvertedCurrencies: [...new Set(
      unconvertedRows.map((row) => String(row.currency || 'Unspecified')),
    )].sort(),
  }
}
