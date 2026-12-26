function parseAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value ?? '').trim()
  if (!text) return null
  const negative = /^\(.*\)$/.test(text)
  const amount = Number(text.replace(/[(),₹$€£\s]/g, '').replace(/,/g, ''))
  return Number.isFinite(amount) ? (negative ? -amount : amount) : null
}

function createGroup(key, label) {
  return {
    key,
    label,
    CONFIGURATOR: { documents: new Set(), value: 0, itemCount: 0 },
    MANUAL: { documents: new Set(), value: 0, itemCount: 0 },
  }
}

function finalizePareto(groups, dimension) {
  const entries = [...groups.values()].map((group) => {
    const CONFIGURATOR = {
      documentCount: group.CONFIGURATOR.documents.size,
      value: group.CONFIGURATOR.value,
      itemCount: group.CONFIGURATOR.itemCount,
    }
    const MANUAL = {
      documentCount: group.MANUAL.documents.size,
      value: group.MANUAL.value,
      itemCount: group.MANUAL.itemCount,
    }
    return {
      key: group.key,
      label: group.label,
      CONFIGURATOR,
      MANUAL,
      documentCount: new Set([
        ...group.CONFIGURATOR.documents,
        ...group.MANUAL.documents,
      ]).size,
      itemCount: CONFIGURATOR.itemCount + MANUAL.itemCount,
      totalValue: CONFIGURATOR.value + MANUAL.value,
    }
  })
    .filter((entry) => entry.totalValue > 0)
    .sort((left, right) => right.totalValue - left.totalValue ||
      left.label.localeCompare(right.label, undefined, { numeric: true, sensitivity: 'base' }))

  const totalValue = entries.reduce((total, entry) => total + entry.totalValue, 0)
  let cumulativeValue = 0
  for (const entry of entries) {
    cumulativeValue += entry.totalValue
    entry.share = totalValue ? entry.totalValue / totalValue * 100 : 0
    entry.cumulativeShare = totalValue ? cumulativeValue / totalValue * 100 : 0
  }
  const topShare = (limit) => totalValue
    ? entries.slice(0, limit).reduce((total, entry) => total + entry.totalValue, 0) / totalValue * 100
    : 0

  return {
    available: true,
    dimensionKey: dimension.key,
    dimensionLabel: dimension.label,
    entries,
    totalValue,
    entityCount: entries.length,
    top5Share: topShare(5),
    top10Share: topShare(10),
    contributorsTo80: entries.findIndex((entry) => entry.cumulativeShare >= 80) + 1,
  }
}

function customerDimension(row) {
  const code = String(row.customerCode ?? '').trim()
  const name = String(row.soldToPartyName ?? '').trim()
  return {
    key: code || name || 'Unspecified',
    label: code && name && code !== name ? `${name} (${code})` : name || code || 'Unspecified',
  }
}

export function calculateDimensionPareto(rows, sourceRows, sourceColumns, dimension) {
  const groups = new Map()
  const addDocument = (group, row, value) => {
    const usage = row.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
    const document = String(row.document ?? '').trim()
    if (document) group[usage].documents.add(document)
    if (Number.isFinite(value) && value > 0) group[usage].value += value
  }

  if (dimension.key === 'material') {
    const materialCodeColumn = sourceColumns.find((column) => column.key === 'material')
    const materialDescriptionColumn = sourceColumns.find((column) => column.key === 'materialDescription')
    const materialColumn = materialCodeColumn ?? materialDescriptionColumn
    const itemValueColumn = sourceColumns.find((column) => column.key === 'netValueItem')
    if (!materialColumn || !itemValueColumn) {
      return {
        ...finalizePareto(groups, dimension),
        available: false,
        unavailableReason: 'Material and item net-value columns are needed for product contribution analysis.',
      }
    }

    const documents = new Map(rows.map((row) => [String(row.document), row]))
    for (const sourceRow of sourceRows) {
      const document = String(sourceRow.document ?? '').trim()
      const salesDocument = documents.get(document)
      if (!salesDocument) continue

      const code = String(sourceRow.sourceValues?.[materialCodeColumn?.sourceIndex] ?? '').trim()
      const description = String(sourceRow.sourceValues?.[materialDescriptionColumn?.sourceIndex] ?? '').trim()
      const fallback = String(sourceRow.sourceValues?.[materialColumn.sourceIndex] ?? '').trim()
      const key = code || description || fallback || 'Unspecified'
      const label = code && description && code !== description
        ? `${description} (${code})`
        : description || code || fallback || 'Unspecified'
      const group = groups.get(key) ?? createGroup(key, label)
      const usage = salesDocument.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
      if (document) group[usage].documents.add(document)

      const itemValue = parseAmount(sourceRow.sourceValues?.[itemValueColumn.sourceIndex])
      const exchangeRate = salesDocument.currency === 'INR'
        ? 1
        : Number.isFinite(salesDocument.inr) &&
            Number.isFinite(salesDocument.amount) &&
            salesDocument.amount !== 0
          ? salesDocument.inr / salesDocument.amount
          : null
      if (itemValue != null && exchangeRate != null && itemValue * exchangeRate > 0) {
        group[usage].value += itemValue * exchangeRate
        group[usage].itemCount += 1
      }
      groups.set(key, group)
    }
    return finalizePareto(groups, dimension)
  }

  for (const row of rows) {
    const resolved = dimension.key === 'customer'
      ? customerDimension(row)
      : (() => {
          const description = String(row[dimension.key] ?? '').trim()
          const code = dimension.codeKey ? String(row[dimension.codeKey] ?? '').trim() : ''
          return {
            key: code || description || 'Unspecified',
            label: description && code && description !== code
              ? `${description} (${code})`
              : description || code || 'Unspecified',
          }
        })()
    const group = groups.get(resolved.key) ?? createGroup(resolved.key, resolved.label)
    addDocument(group, row, row.inr == null ? null : Number(row.inr))
    groups.set(resolved.key, group)
  }
  return finalizePareto(groups, dimension)
}
