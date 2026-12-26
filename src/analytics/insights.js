export function calculateTrendInsights(trendRows) {
  const totals = trendRows.reduce((result, point) => {
    for (const usage of ['CONFIGURATOR', 'MANUAL']) {
      result[usage].count += point[usage].count
      result[usage].inr += point[usage].inr
      result[usage].convertedCount += point[usage].convertedCount
    }
    return result
  }, {
    CONFIGURATOR: { count: 0, inr: 0, convertedCount: 0 },
    MANUAL: { count: 0, inr: 0, convertedCount: 0 },
  })
  const total = totals.CONFIGURATOR.count + totals.MANUAL.count
  const totalValue = totals.CONFIGURATOR.inr + totals.MANUAL.inr
  return {
    configShare: total ? totals.CONFIGURATOR.count / total * 100 : 0,
    valueShare: totalValue ? totals.CONFIGURATOR.inr / totalValue * 100 : null,
    countDifference: totals.CONFIGURATOR.count - totals.MANUAL.count,
    config: totals.CONFIGURATOR,
    manual: totals.MANUAL,
  }
}

export function getDominantGroups(entries) {
  return {
    byCount: [...entries].sort((left, right) => right.count - left.count)[0],
    byValue: [...entries].sort((left, right) => Math.abs(right.inr) - Math.abs(left.inr))[0],
  }
}

