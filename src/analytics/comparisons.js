export function calculatePeriodComparison(selectedRows, comparisonRows) {
  const summarize = (rows) => {
    const documentCount = rows.length
    const converted = rows.filter((row) => row.inr != null)
    const value = converted.reduce((total, row) => total + row.inr, 0)
    const organizations = new Set(rows.map((row) => row.salesOrganization).filter(Boolean)).size
    return {
      documentCount,
      convertedDocumentCount: converted.length,
      value,
      organizations,
      averageDocumentValue: converted.length ? value / converted.length : null,
    }
  }

  const selected = summarize(selectedRows)
  const comparison = summarize(comparisonRows)
  const compare = (current, baseline) => {
    if (!Number.isFinite(baseline) || baseline === 0) return null
    return ((current - baseline) / Math.abs(baseline)) * 100
  }

  return {
    selected,
    comparison,
    changes: {
      documentCount: compare(selected.documentCount, comparison.documentCount),
      convertedDocumentCount: compare(selected.convertedDocumentCount, comparison.convertedDocumentCount),
      value: compare(selected.value, comparison.value),
      organizations: compare(selected.organizations, comparison.organizations),
      averageDocumentValue: selected.averageDocumentValue == null || comparison.averageDocumentValue == null
        ? null
        : compare(selected.averageDocumentValue, comparison.averageDocumentValue),
    },
  }
}

