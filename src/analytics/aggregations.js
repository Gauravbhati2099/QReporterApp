export function aggregateByDimension(rows, { key, codeKey, datasetType, describeRow, resolveGroup }) {
  const field = key
  const isCustomDateDimension = datasetType === 'custom-quotation'
    && ['createdOn', 'quotationDate', 'validToDate'].includes(field)
  const results = new Map()

  for (const row of rows) {
    if (resolveGroup) {
      const resolved = resolveGroup(row)
      const groupLabel = resolved.label
      const code = resolved.code ?? ''
      const identity = resolved.identity ?? (code || groupLabel)
      const entry = results.get(identity) ?? {
        label: groupLabel,
        code,
        count: 0,
        inr: 0,
        CONFIGURATOR: { count: 0, inr: 0 },
        MANUAL: { count: 0, inr: 0 },
      }
      if (!entry.label || entry.label === entry.code) entry.label = groupLabel
      entry.count += 1
      const usage = row.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
      entry[usage].count += 1
      if (row.inr != null) {
        entry.inr += row.inr
        entry[usage].inr += row.inr
      }
      results.set(identity, entry)
      continue
    }
    const rawDescription = String(row[field] ?? '').trim()
    const rawCode = codeKey ? String(row[codeKey] ?? '').trim() : ''
    const description = isCustomDateDimension && /^\d{4}-\d{2}-\d{2}$/.test(rawDescription)
      ? describeRow(rawDescription)
      : rawDescription
    const code = rawCode
    const groupLabel = description && code && description !== code
      ? `${description} (${code})`
      : description || code || 'Unspecified'
    const identity = code || groupLabel

    const entry = results.get(identity) ?? {
      label: groupLabel,
      code,
      count: 0,
      inr: 0,
      CONFIGURATOR: { count: 0, inr: 0 },
      MANUAL: { count: 0, inr: 0 },
    }
    if (!entry.label || entry.label === entry.code) entry.label = groupLabel
    entry.count += 1
    const usage = row.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
    entry[usage].count += 1
    if (row.inr != null) {
      entry.inr += row.inr
      entry[usage].inr += row.inr
    }
    results.set(identity, entry)
  }

  return [...results.values()].sort((left, right) =>
    left.label.localeCompare(right.label, undefined, { numeric: true, sensitivity: 'base' }),
  )
}

