export function toggleSelectedTrendPoint(selectedPoints, seriesKey, point) {
  if (selectedPoints[seriesKey]?.key === point.key) {
    const next = { ...selectedPoints }
    delete next[seriesKey]
    return next
  }

  return { ...selectedPoints, [seriesKey]: point }
}

export function hasOverlappingTrendPoint(value, otherValues, axisMaximum, plotHeight) {
  const pointPosition = axisMaximum ? value / axisMaximum * plotHeight : 0
  return otherValues.some((otherValue) => {
    if (!Number.isFinite(otherValue)) return false
    const otherPosition = axisMaximum ? otherValue / axisMaximum * plotHeight : 0
    return Math.abs(pointPosition - otherPosition) < 12
  })
}

export function getTrendPointMarkerOffset(seriesIndex, seriesCount, isOverlapping) {
  return isOverlapping ? (seriesIndex - (seriesCount - 1) / 2) * 12 : 0
}

export function isTrendPointActivationKey(key) {
  return key === 'Enter' || key === ' '
}

export function getTrendTooltipPosition(point, requestedWidth, placedTooltips, chartWidth, chartHeight) {
  const width = Math.min(requestedWidth, chartWidth - 16)
  const height = 32
  const x = Math.min(Math.max(8, point.x - width / 2), chartWidth - width - 8)
  const maximumY = chartHeight - height - 8
  const clampY = (value) => Math.min(maximumY, Math.max(8, value))
  const candidates = [
    point.y - 42,
    point.y + 18,
    ...Array.from({ length: Math.ceil(maximumY / 36) }, (_, index) => 8 + index * 36),
  ].map(clampY)
  const y = candidates.find((candidate) => !placedTooltips.some((placed) => {
    const overlapsHorizontally = x < placed.x + placed.width && x + width > placed.x
    const overlapsVertically = candidate < placed.y + height && candidate + height > placed.y
    return overlapsHorizontally && overlapsVertically
  })) ?? clampY(point.y - 42)

  return { x, y, width, height }
}

export function getLargestTrendCountGap(points) {
  return points.reduce((largest, point) => {
    const difference = point.CONFIGURATOR.count - point.MANUAL.count
    return Math.abs(difference) > Math.abs(largest?.difference ?? 0)
      ? { key: point.key, label: point.label, difference }
      : largest
  }, null)
}
