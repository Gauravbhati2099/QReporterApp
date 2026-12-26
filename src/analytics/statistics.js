export function percentageChange(current, baseline) {
  if (!Number.isFinite(current) || !Number.isFinite(baseline) || baseline === 0) return null
  return (current - baseline) / Math.abs(baseline) * 100
}

