import { METRIC_REGISTRY } from './registry.js'

export function distinctCount(rows, fields) {
  return new Set(
    rows
      .map((row) => fields.map((field) => String(row[field] ?? '').trim()).join('\u0000'))
      .filter((value) => value && value.split('\u0000').some(Boolean)),
  ).size
}

export function sumRows(rows, field) {
  return rows.reduce((total, row) => {
    const value = Number(row[field])
    return Number.isFinite(value) ? total + value : total
  }, 0)
}

export function countRows(rows) {
  return rows.length
}

export function countConvertedRows(rows) {
  return rows.filter((row) => row.inr != null).length
}

export function calculateCoreMetrics(rows) {
  const organizations = new Set(
    rows.map((row) => String(row.salesOrganization ?? '').trim()).filter(Boolean),
  )
  const convertedRows = rows.filter((row) => row.inr != null)
  const totalInr = sumRows(convertedRows, 'inr')
  const currencies = new Set(
    rows.filter((row) => row.inr == null).map((row) => String(row.currency ?? '').trim()).filter(Boolean),
  )

  return {
    [METRIC_REGISTRY.documentCount.key]: countRows(rows),
    [METRIC_REGISTRY.uniqueDocumentCount.key]: distinctCount(rows, METRIC_REGISTRY.uniqueDocumentCount.fields),
    [METRIC_REGISTRY.convertedInrValue.key]: totalInr,
    [METRIC_REGISTRY.convertedDocumentCount.key]: countConvertedRows(rows),
    [METRIC_REGISTRY.organizationCount.key]: organizations.size,
    [METRIC_REGISTRY.averageDocumentValue.key]: convertedRows.length ? totalInr / convertedRows.length : null,
    organizations,
    currencies: [...currencies],
  }
}

