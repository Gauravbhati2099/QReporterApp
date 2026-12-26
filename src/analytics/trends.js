export function aggregateTrend(rows, bucketForRow) {
  const grouped = new Map()
  for (const row of rows) {
    const bucket = bucketForRow(row)
    if (!bucket) continue
    const point = grouped.get(bucket.key) ?? {
      ...bucket,
      CONFIGURATOR: { count: 0, inr: 0, convertedCount: 0 },
      MANUAL: { count: 0, inr: 0, convertedCount: 0 },
    }
    const usage = row.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
    point[usage].count += 1
    if (row.inr != null) {
      point[usage].inr += row.inr
      point[usage].convertedCount += 1
    }
    grouped.set(bucket.key, point)
  }
  return [...grouped.values()].sort((left, right) => left.key.localeCompare(right.key))
}

