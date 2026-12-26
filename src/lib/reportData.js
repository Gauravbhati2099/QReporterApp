export function getDateBounds(rows, dateField = 'date') {
  let min = ''
  let max = ''
  for (const row of rows) {
    const date = String(row[dateField] ?? '')
    if (!date) continue
    if (!min || date < min) min = date
    if (!max || date > max) max = date
  }
  return { min, max }
}

export function getDateSpanDays(rows) {
  let min = ''
  let max = ''
  for (const row of rows) {
    const date = String(row.date ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    if (!min || date < min) min = date
    if (!max || date > max) max = date
  }
  if (!min) return 0

  const start = Date.parse(`${min}T00:00:00Z`)
  const end = Date.parse(`${max}T00:00:00Z`)
  return Number.isFinite(start) && Number.isFinite(end)
    ? Math.floor((end - start) / 86_400_000) + 1
    : 0
}

export function isValidCustomDate(value) {
  const date = String(value ?? '')
  const year = Number(date.slice(0, 4))
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && year >= 1900 && year <= 2100
}

export function parseDateFilterValue(value) {
  const input = String(value ?? '').trim()
  const compact = input.match(/^(\d{2})(\d{2})(\d{4})$/)
  const separated = input.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/)
  const match = compact ?? separated
  if (!match) return null

  const [, dayText, monthText, yearText] = match
  const day = Number(dayText)
  const month = Number(monthText)
  const year = Number(yearText)
  if (year < 1900 || year > 2100 || month < 1 || month > 12) return null
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (day < 1 || day > daysInMonth) return null

  return `${yearText}-${monthText}-${dayText}`
}

export function formatDateFilterValue(value) {
  const date = String(value ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ''
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
}

export function getMostFrequentValue(values) {
  const counts = new Map()
  let mostFrequent = ''
  let highestCount = 0

  for (const rawValue of values) {
    const value = String(rawValue ?? '').trim()
    if (!value) continue

    const count = (counts.get(value) ?? 0) + 1
    counts.set(value, count)
    if (count > highestCount) {
      mostFrequent = value
      highestCount = count
    }
  }

  return mostFrequent
}

export function getSummary(rows) {
  const groups = new Map()
  for (const row of rows) {
    const key = [row.salesOrganization, row.usage, row.currency].join('\u0000')
    const current = groups.get(key) ?? {
      salesOrganization: row.salesOrganization,
      usage: row.usage,
      currency: row.currency,
      count: 0,
      value: 0,
    }
    current.count += 1
    current.value += row.amount
    groups.set(key, current)
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.salesOrganization.localeCompare(b.salesOrganization, undefined, { numeric: true }) ||
      a.usage.localeCompare(b.usage) ||
      a.currency.localeCompare(b.currency),
  )
}

export function buildQuotationSummaryTables(rows) {
  const summary = getSummary(rows)
  const optionFields = [
    ['organizations', 'salesOrganization', true],
    ['usages', 'usage', false],
    ['currencies', 'currency', false],
    ['salesDocumentType', 'salesDocumentType', true],
    ['salesGroup', 'salesGroup', true],
    ['salesDistrict', 'salesDistrict', true],
    ['priceListType', 'priceListType', true],
    ['customerGroup', 'customerGroup', true],
    ['usageType', 'usageType', true],
    ['region', 'region', true],
    ['productGroup', 'productGroup', true],
    ['empCodes', 'empCode', true],
    ['sourceCodes', 'sourceCode', false],
  ]
  const optionSets = new Map(optionFields.map(([key]) => [key, new Set()]))
  for (const row of rows) {
    for (const [key, field] of optionFields) {
      optionSets.get(key).add(String(row[field] ?? '').trim())
    }
  }

  return {
    quotations: summary,
    dateBounds: getDateBounds(rows),
    options: Object.fromEntries(optionFields.map(([key, , numeric]) => {
      const values = [...optionSets.get(key)]
      const sortedValues = values.some(Boolean)
        ? values.sort(numeric
          ? (left, right) => left.localeCompare(right, undefined, { numeric: true })
          : undefined)
        : []
      return [key, sortedValues]
    })),
    outliers: {
      iqr: [...getOutlierRows(rows)].map((row) => row.document),
      mad: [...getModifiedZScoreOutlierRows(rows)].map((row) => row.document),
    },
  }
}

function getQuantile(sortedValues, probability) {
  const position = (sortedValues.length - 1) * probability
  const lowerIndex = Math.floor(position)
  const upperIndex = Math.ceil(position)
  const fraction = position - lowerIndex
  return sortedValues[lowerIndex] + (sortedValues[upperIndex] - sortedValues[lowerIndex]) * fraction
}

function getMedian(sortedValues) {
  const middleIndex = Math.floor(sortedValues.length / 2)
  return sortedValues.length % 2 === 0
    ? (sortedValues[middleIndex - 1] + sortedValues[middleIndex]) / 2
    : sortedValues[middleIndex]
}

export function getOutlierRows(rows) {
  const rowsByCurrency = new Map()
  for (const row of rows) {
    if (!Number.isFinite(row.amount)) continue
    const currencyRows = rowsByCurrency.get(row.currency) ?? []
    currencyRows.push(row)
    rowsByCurrency.set(row.currency, currencyRows)
  }

  const outliers = new Set()
  for (const currencyRows of rowsByCurrency.values()) {
    const sortedValues = currencyRows.map((row) => row.amount).sort((a, b) => a - b)
    const firstQuartile = getQuantile(sortedValues, 0.25)
    const thirdQuartile = getQuantile(sortedValues, 0.75)
    const interquartileRange = thirdQuartile - firstQuartile
    const lowerFence = firstQuartile - 1.5 * interquartileRange
    const upperFence = thirdQuartile + 1.5 * interquartileRange

    for (const row of currencyRows) {
      if (
        (row.amount < lowerFence || row.amount > upperFence)
      ) {
        outliers.add(row)
      }
    }
  }
  return outliers
}

export function getPercentileBounds(rows, tailPercent) {
  const rowsByCurrency = new Map()
  for (const row of rows) {
    if (!Number.isFinite(row.amount)) continue
    const currencyRows = rowsByCurrency.get(row.currency) ?? []
    currencyRows.push(row)
    rowsByCurrency.set(row.currency, currencyRows)
  }

  const tailProbability = Math.min(Math.max(tailPercent, 0), 49) / 100
  const boundsByCurrency = new Map()
  for (const [currency, currencyRows] of rowsByCurrency) {
    const sortedValues = currencyRows.map((row) => row.amount).sort((a, b) => a - b)
    boundsByCurrency.set(currency, {
      lower: getQuantile(sortedValues, tailProbability),
      upper: getQuantile(sortedValues, 1 - tailProbability),
    })
  }
  return boundsByCurrency
}

export function getModifiedZScoreOutlierRows(rows) {
  const rowsByCurrency = new Map()
  for (const row of rows) {
    if (!Number.isFinite(row.amount)) continue
    const currencyRows = rowsByCurrency.get(row.currency) ?? []
    currencyRows.push(row)
    rowsByCurrency.set(row.currency, currencyRows)
  }

  const outliers = new Set()
  for (const currencyRows of rowsByCurrency.values()) {
    const sortedValues = currencyRows.map((row) => row.amount).sort((a, b) => a - b)
    const median = getMedian(sortedValues)
    const absoluteDeviations = sortedValues
      .map((value) => Math.abs(value - median))
      .sort((a, b) => a - b)
    const medianAbsoluteDeviation = getMedian(absoluteDeviations)
    if (medianAbsoluteDeviation === 0) continue

    for (const row of currencyRows) {
      const modifiedZScore =
        (0.6745 * Math.abs(row.amount - median)) / medianAbsoluteDeviation
      if (modifiedZScore > 3.5) outliers.add(row)
    }
  }
  return outliers
}

export function formatIndianAmount(amount) {
  const value = Number(amount) || 0
  const absolute = Math.abs(value)
  const unit = absolute >= 10_000_000 ? 10_000_000 : absolute >= 100_000 ? 100_000 : 0
  if (!unit) {
    return value.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }
  const suffix = unit === 10_000_000 ? ' Cr' : ' Lacs'
  return `${(value / unit).toLocaleString('en-IN', { maximumFractionDigits: 2 })}${suffix}`
}

export function formatMoney(amount, currency) {
  const value = Number(amount) || 0
  return currency === 'INR'
    ? `₹${formatIndianAmount(value)}`
    : `${value.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} ${currency}`
}

export function formatCount(count) {
  return Number(count).toLocaleString('en-IN')
}

export function formatDateLabel(value) {
  if (!value) {
    return '—'
  }
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
