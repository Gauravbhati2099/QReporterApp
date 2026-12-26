import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import {
  buildQuotationSummaryTables,
  formatCount,
  formatDateFilterValue,
  formatDateLabel,
  formatMoney,
  getDateBounds,
  getDateSpanDays,
  getMostFrequentValue,
  getModifiedZScoreOutlierRows,
  getOutlierRows,
  getPercentileBounds,
  isValidCustomDate,
  parseDateFilterValue,
} from './lib/reportData'
import { getInquiryMasterDescription, getInquiryMasterLabel } from './lib/inquiryMaster'
import { readWorkbookInWorker } from './lib/workbookClient'
import {
  clearWorkbookData,
  createWorkbookFile,
  getCachedWorkbook,
  loadWorkbook,
  saveWorkbook,
} from './lib/workbookStorage'
import { getChartColor } from './lib/chartColors'
import {
  getLargestTrendCountGap,
  getTrendPointMarkerOffset,
  getTrendTooltipPosition,
  hasOverlappingTrendPoint,
  isTrendPointActivationKey,
  toggleSelectedTrendPoint,
} from './lib/trendChart.js'
import { getWorkbookImportSummary } from './lib/workbookSummary.js'
import { useAppStore } from './store/useAppStore'
import PrintPreviewDialog from './PrintPreviewDialog'
import ReportErrorBoundary from './ReportErrorBoundary'
import ReportExportMenu from './ReportExportMenu'
import ReportInsightsSummary from './ReportInsightsSummary'
import { createAnalyticsEngine } from './analytics/engine'
import './App.css'

const MASTER_FILTERS = [
  { key: 'organizations', label: 'Sales Organization', rowKey: 'salesOrganization', masterField: 'salesOrganization' },
  { key: 'salesDocumentType', label: 'Sales document type', rowKey: 'salesDocumentType', masterField: 'salesDocumentType' },
  { key: 'salesGroup', label: 'Sales group', rowKey: 'salesGroup', masterField: 'salesGroup' },
  { key: 'salesDistrict', label: 'Sales district', rowKey: 'salesDistrict', masterField: 'salesDistrict' },
  { key: 'priceListType', label: 'Source', rowKey: 'priceListType', masterField: 'priceListType' },
  { key: 'customerGroup', label: 'Product', rowKey: 'customerGroup', masterField: 'customerGroup' },
  { key: 'usageType', label: 'Usage type', rowKey: 'usageType', masterField: 'usageType' },
  { key: 'region', label: 'Region', rowKey: 'region' },
  { key: 'productGroup', label: 'Product group', rowKey: 'productGroup' },
  { key: 'empCodes', label: 'Employee code', rowKey: 'empCode' },
  { key: 'sourceCodes', label: 'Source code', rowKey: 'sourceCode' },
]

const CUSTOM_QUOTATION_HEADER_FIELDS = [
  'empCode',
  'sourceCode',
  'customerCode',
  'soldToPartyName',
  'documentCategory',
  'usageType',
  'quotationStatus',
  'overallStatusDescription',
  'priceListType',
  'region',
  'customerGroup',
  'deliveryBlock',
  'billingBlock',
]

const FILTERS = [
  MASTER_FILTERS[0],
  { key: 'usages', label: 'Usage group', rowKey: 'usage' },
  ...MASTER_FILTERS.slice(1),
]

const WORKBOOK_FILTERS = [
  ...FILTERS,
  { key: 'currencies', rowKey: 'currency' },
]

const CHART_GROUPS = [
  { key: 'salesOrganizationName', codeKey: 'salesOrganization', label: 'Sales organization' },
  { key: 'salesDocumentTypeDescription', codeKey: 'salesDocumentType', label: 'Sales document type' },
  { key: 'soldToPartyName', label: 'Customer' },
  { key: 'salesOffice', label: 'Sales office' },
  { key: 'salesGroup', label: 'Sales group' },
  { key: 'salesDistrictName', codeKey: 'salesDistrict', label: 'Sales district' },
  { key: 'distributionChannelName', codeKey: 'distributionChannel', label: 'Distribution channel' },
  { key: 'divisionName', codeKey: 'division', label: 'Division' },
  { key: 'materialDescription', codeKey: 'material', label: 'Material' },
  { key: 'plant', label: 'Plant' },
  { key: 'overallStatusDescription', codeKey: 'overallStatus', label: 'Quotation / overall status' },
  { key: 'referenceStatusDescription', codeKey: 'referenceStatus', label: 'Reference status' },
  { key: 'orderReasonDescription', codeKey: 'orderReason', label: 'Order reason' },
  { key: 'rejectionReasonDescription', codeKey: 'rejectionReason', label: 'Rejection reason' },
  { key: 'createdBy', label: 'Created by' },
  { key: 'usage', label: 'Usage group' },
  { key: 'currency', label: 'Currency' },
  { key: 'empCode', label: 'Employee code' },
  { key: 'sourceCode', label: 'Source code' },
  { key: 'customerCode', label: 'Customer code' },
  { key: 'documentCategory', label: 'Document category' },
  { key: 'usageType', label: 'Usage type' },
  { key: 'quotationStatus', label: 'Quotation status' },
  { key: 'region', label: 'Region' },
  { key: 'customerGroup', label: 'Product' },
  { key: 'priceListType', label: 'Source' },
  { key: 'productGroup', label: 'Product group' },
  { key: 'deliveryBlock', label: 'Delivery block' },
  { key: 'billingBlock', label: 'Billing block' },
  { key: 'salesUnit', label: 'Sales unit' },
  { key: 'storageLocation', label: 'Storage location' },
  { key: 'createdOn', label: 'Created on' },
  { key: 'quotationDate', label: 'Quotation date' },
  { key: 'validToDate', label: 'Valid until' },
]

const TREND_REPORT = {
  id: 'trend',
  title: 'Trend analysis',
  description: 'Track Config and Manual quotation volume and converted INR value over time.',
  groupBy: 'trend',
}

const formatMoneyInr = (value) => formatMoney(value, 'INR')

const TREND_INTERVALS = [
  { key: 'week', label: 'Weekly', minimumDays: 1 },
  { key: 'month', label: 'Monthly', minimumDays: 32 },
  { key: 'quarter', label: 'Quarterly', minimumDays: 93 },
  { key: 'year', label: 'Yearly', minimumDays: 366 },
]

function getRecommendedTrendInterval(spanDays) {
  if (spanDays <= 90) return 'week'
  if (spanDays <= 730) return 'month'
  if (spanDays <= 1825) return 'quarter'
  return 'year'
}

function getTrendBucket(dateValue, interval, spanDays) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateValue ?? ''))) return null
  const [year, month, day] = dateValue.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (interval === 'week') {
    const mondayOffset = (date.getUTCDay() + 6) % 7
    date.setUTCDate(date.getUTCDate() - mondayOffset)
    const key = date.toISOString().slice(0, 10)
    const axisLabel = date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(spanDays > 365 ? { year: '2-digit' } : {}), timeZone: 'UTC' })
    return { key, label: `Week of ${formatDateLabel(key)}`, axisLabel }
  }
  if (interval === 'quarter') {
    const quarter = Math.floor((month - 1) / 3) + 1
    const key = `${year}-Q${quarter}`
    return { key, label: `Q${quarter} ${year}`, axisLabel: `Q${quarter} '${String(year).slice(-2)}` }
  }
  if (interval === 'year') {
    const key = String(year)
    return { key, label: key, axisLabel: key }
  }
  const key = `${year}-${String(month).padStart(2, '0')}`
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const axisLabel = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' })
  return { key, label, axisLabel }
}

function getTrendSortValue(point, key) {
  if (key === 'configCount') return point.CONFIGURATOR.count
  if (key === 'manualCount') return point.MANUAL.count
  if (key === 'configValue') return point.CONFIGURATOR.inr
  if (key === 'manualValue') return point.MANUAL.inr
  return point.key
}

function getComparisonSortValue(entry, key) {
  if (key === 'configCount') return entry.CONFIGURATOR.count
  if (key === 'manualCount') return entry.MANUAL.count
  if (key === 'configValue') return entry.CONFIGURATOR.inr
  if (key === 'manualValue') return entry.MANUAL.inr
  return entry.label
}

function UsageTrendChart({ title, subtitle, series, formatValue, transitionName, currencyScale = false, wholeNumberScale = false }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [activePointState, setActivePointState] = useState(() => ({ series, point: null }))
  const [selectionState, setSelectionState] = useState(() => ({ series, points: {} }))
  const activePoint = activePointState.series === series ? activePointState.point : null
  const selectedPoints = selectionState.series === series ? selectionState.points : {}
  const setActivePoint = (point) => setActivePointState({ series, point })
  const updateSelectedPoints = (update) => setSelectionState((current) => ({
    series,
    points: update(current.series === series ? current.points : {}),
  }))
  const width = 760
  const height = 300
  // Currency ticks can be much wider than count/percentage labels. Reserve
  // enough SVG space so the leading digits and currency symbol aren't clipped.
  const inset = { top: 18, right: 18, bottom: 34, left: currencyScale ? 112 : 54 }
  const plotWidth = width - inset.left - inset.right
  const plotHeight = height - inset.top - inset.bottom
  const visibleSeries = series.filter((item) => item.visible !== false)
  const pointCount = Math.max(0, ...visibleSeries.map((item) => item.points.length))
  const maximum = Math.max(0, ...visibleSeries.flatMap((item) => item.points.map((point) => Number.isFinite(point.value) ? point.value : 0)))
  const wholeNumberIntervals = wholeNumberScale ? Math.max(1, Math.min(4, Math.ceil(maximum))) : 4
  const wholeNumberStep = wholeNumberScale ? Math.max(1, Math.ceil(maximum / wholeNumberIntervals)) : 0
  const axisMaximum = wholeNumberScale ? wholeNumberStep * wholeNumberIntervals : maximum
  const axisTicks = wholeNumberScale
    ? Array.from({ length: wholeNumberIntervals + 1 }, (_, index) => wholeNumberStep * (wholeNumberIntervals - index))
    : Array.from({ length: 5 }, (_, index) => maximum * (4 - index) / 4)
  // Keep currency ticks in a single unit. formatMoney chooses lakh/crore for
  // each value separately, which can make a rising axis appear to go backwards.
  const currencyAxisUnit = maximum >= 10_000_000 ? 10_000_000 : maximum >= 100_000 ? 100_000 : 1
  const axisFormatter = currencyScale
    ? (value) => {
        if (currencyAxisUnit === 10_000_000) return `₹${(value / currencyAxisUnit).toFixed(2)} Cr`
        if (currencyAxisUnit === 100_000) return `₹${(value / currencyAxisUnit).toFixed(2)} L`
        return formatValue(value)
      }
    : formatValue
  const maximumAxisLabels = Math.max(2, Math.floor(plotWidth / 92))
  const axisLabelCount = Math.min(pointCount, maximumAxisLabels)
  const labelIndexes = axisLabelCount === 0
    ? []
    : axisLabelCount === 1
      ? [0]
    : [...new Set(Array.from({ length: axisLabelCount }, (_, index) => Math.round(index * (pointCount - 1) / (axisLabelCount - 1))))]
  const toggleExpanded = () => {
    const nextExpanded = !isExpanded
    setIsExpanded(nextExpanded)
    setActivePoint(null)
  }

  useEffect(() => {
    if (!isExpanded) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function closeOnEscape(event) {
    if (event.key === 'Escape') setIsExpanded(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => {
    document.body.style.overflow = previousOverflow
    window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isExpanded])

  return (
    <>
    <article
    aria-labelledby={`${transitionName}-title`}
    aria-modal={isExpanded || undefined}
    className={`panel trend-chart-panel${isExpanded ? ' is-expanded' : ''}`}
    onDoubleClick={(event) => {
      if (!event.target.closest('button, [role="button"]')) toggleExpanded()
    }}
    role={isExpanded ? 'dialog' : undefined}
    >
    <div className="panel-heading">
      <div><h2 id={`${transitionName}-title`}>{title}</h2><p>{subtitle}</p></div>
      <button
        aria-label={isExpanded ? 'Close expanded chart' : 'Expand chart'}
        className="chart-expand-button"
        onClick={toggleExpanded}
        type="button"
      >
        {isExpanded ? 'Close' : 'Expand'}
      </button>
    </div>
      <div className="trend-legend" aria-label="Usage series">
        {visibleSeries.map((item) => (
          <span key={item.key} style={{ color: item.color }}>
            <i style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
      {pointCount ? (
        <div className="trend-chart-scroll">
          <svg aria-label={title} className="trend-line-chart" role="img" viewBox={`0 0 ${width} ${height}`}>
            {axisTicks.map((value, index) => {
              const y = inset.top + plotHeight * index / (axisTicks.length - 1)
              return <g key={index}><line className="trend-grid-line" x1={inset.left} x2={width - inset.right} y1={y} y2={y} /><text className="trend-axis-label" textAnchor="end" x={inset.left - 8} y={y + 4}>{axisFormatter(value)}</text></g>
            })}
            {visibleSeries.map((item, seriesIndex) => {
              const validPoints = item.points.flatMap((point, index) => Number.isFinite(point.value) ? [{
                ...point,
                pointIndex: index,
                seriesKey: item.key,
                seriesLabel: item.label,
                color: item.color,
                x: inset.left + (pointCount < 2 ? plotWidth / 2 : index / (pointCount - 1) * plotWidth),
                y: inset.top + plotHeight - (axisMaximum ? point.value / axisMaximum : 0) * plotHeight,
              }] : [])
              const path = validPoints.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
              return <g key={item.key}><path d={path} fill="none" stroke={item.color} strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />{validPoints.map((point) => {
                const otherValues = visibleSeries.flatMap((otherSeries) => {
                  if (otherSeries.key === item.key) return []
                  return [otherSeries.points[point.pointIndex]?.value]
                })
                const hasOverlappingPoint = hasOverlappingTrendPoint(
                  point.value,
                  otherValues,
                  axisMaximum,
                  plotHeight,
                )
                const markerX = point.x + getTrendPointMarkerOffset(
                  seriesIndex,
                  visibleSeries.length,
                  hasOverlappingPoint,
                )
                const isSelected = selectedPoints[item.key]?.key === point.key
                const selectablePoint = { ...point, x: markerX }
                const selectPoint = () => {
                  if (isSelected) {
                    setActivePoint(null)
                  }
                  updateSelectedPoints((current) => toggleSelectedTrendPoint(
                    current,
                    item.key,
                    selectablePoint,
                  ))
                }
                return <g key={point.key}>
                  {isSelected && <circle cx={markerX} cy={point.y} fill="none" pointerEvents="none" r="10" stroke="var(--ui-accent)" strokeWidth="2" />}
                  <circle
                    aria-label={`${item.label}, ${point.label}: ${formatValue(point.value)}`}
                    aria-pressed={isSelected}
                    cx={markerX}
                    cy={point.y}
                    fill={item.color}
                    onBlur={() => setActivePoint(null)}
                    onClick={selectPoint}
                    onFocus={() => setActivePoint(selectablePoint)}
                    onKeyDown={(event) => {
                      if (isTrendPointActivationKey(event.key)) {
                        event.preventDefault()
                        selectPoint()
                      }
                    }}
                    onPointerEnter={() => setActivePoint(selectablePoint)}
                    onPointerLeave={() => setActivePoint(null)}
                    r="6"
                    role="button"
                    stroke="var(--surface)"
                    strokeWidth="2"
                    tabIndex="0"
                  ><title>{`${item.label} · ${point.label} — ${formatValue(point.value)}`}</title></circle>
                </g>
              })}</g>
            })}
            {(activePoint || Object.keys(selectedPoints).length > 0) && (() => {
              const points = activePoint
                ? [activePoint]
                : Object.values(selectedPoints).filter((point) => visibleSeries.some((item) => item.key === point.seriesKey))
              const placedTooltips = []
              return points.map((point) => {
                const label = `${point.seriesLabel} · ${point.label}: ${formatValue(point.value)}`
                const requestedWidth = Math.max(120, label.length * 6.5 + 20)
                const position = getTrendTooltipPosition(point, requestedWidth, placedTooltips, width, height)
                placedTooltips.push(position)
                return <g aria-label={label} className="trend-point-tooltip" key={point.seriesKey} pointerEvents="none">
                  <rect height={position.height} rx="8" style={{ fill: 'var(--surface)', stroke: point.color }} width={position.width} x={position.x} y={position.y} />
                  <text className="trend-point-tooltip-label" x={position.x + 10} y={position.y + 21}>{label}</text>
                </g>
              })
            })()}
            {labelIndexes.map((index) => {
              const item = series.find((entry) => entry.points[index])
              const point = item?.points[index]
              if (!point) return null
              const x = inset.left + (pointCount < 2 ? plotWidth / 2 : index / (pointCount - 1) * plotWidth)
              return <text className="trend-axis-label" key={`${point.key}-${index}`} textAnchor={index === 0 ? 'start' : index === pointCount - 1 ? 'end' : 'middle'} x={x} y={height - 7}>{point.axisLabel ?? point.label}</text>
            })}
          </svg>
        </div>
      ) : <div className="chart-empty">No dated quotations match these filters.</div>}
      <p className="chart-expand-hint">Double-click the chart to expand · hover or focus a point to preview it, or select one point on each line to compare them</p>
    </article>
    {isExpanded && <button
      aria-label="Close expanded chart"
      className="trend-chart-backdrop"
      onClick={() => setIsExpanded(false)}
      type="button"
    />}
    </>
  )
}

function parseReportAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = String(value ?? '').trim()
  if (!text) return null
  const negative = /^\(.*\)$/.test(text)
  const amount = Number(text.replace(/[(),₹$€£\s]/g, '').replace(/,/g, ''))
  return Number.isFinite(amount) ? (negative ? -amount : amount) : null
}

function finalizeUsageHeatmap(groups, dimensionLabel, hasConvertedValues) {
  const entries = [...groups.values()].map((group) => {
    const CONFIGURATOR = {
      count: group.CONFIGURATOR.documents.size,
      inr: group.CONFIGURATOR.inr,
      convertedItems: group.CONFIGURATOR.convertedItems,
    }
    const MANUAL = {
      count: group.MANUAL.documents.size,
      inr: group.MANUAL.inr,
      convertedItems: group.MANUAL.convertedItems,
    }
    return {
      key: group.key,
      label: group.label,
      CONFIGURATOR,
      MANUAL,
      total: {
        count: CONFIGURATOR.count + MANUAL.count,
        inr: CONFIGURATOR.inr + MANUAL.inr,
        convertedItems: CONFIGURATOR.convertedItems + MANUAL.convertedItems,
      },
    }
  }).sort((left, right) => right.total.count - left.total.count || left.label.localeCompare(right.label))

  const totals = ['CONFIGURATOR', 'MANUAL'].reduce((result, group) => {
    result[group] = entries.reduce((total, entry) => ({
      count: total.count + entry[group].count,
      inr: total.inr + entry[group].inr,
      convertedItems: total.convertedItems + entry[group].convertedItems,
    }), { count: 0, inr: 0, convertedItems: 0 })
    return result
  }, {})
  totals.total = ['CONFIGURATOR', 'MANUAL'].reduce((total, group) => ({
    count: total.count + totals[group].count,
    inr: total.inr + totals[group].inr,
    convertedItems: total.convertedItems + totals[group].convertedItems,
  }), { count: 0, inr: 0, convertedItems: 0 })

  return { hasDimension: true, dimensionLabel, hasConvertedValues, rows: entries, totals }
}

function buildMaterialUsageHeatmap(quotationRows, sourceRows, sourceColumns, dimensionKey) {
  const materialCodeColumn = sourceColumns.find((column) => column.key === 'material')
  const materialDescriptionColumn = sourceColumns.find((column) => column.key === 'materialDescription')
  const materialColumn = materialCodeColumn ?? materialDescriptionColumn
  const itemValueColumn = sourceColumns.find((column) => column.key === 'netValueItem')

  if (dimensionKey !== 'material') {
    const dimension = CHART_GROUPS.find((item) => item.key === dimensionKey)
    if (!dimension) {
      return { hasDimension: false, dimensionLabel: 'Selected field', hasConvertedValues: false, rows: [], totals: null }
    }

    const groups = new Map()
    for (const quotation of quotationRows) {
      const rawDescription = String(quotation[dimension.key] ?? '').trim()
      const rawCode = dimension.codeKey ? String(quotation[dimension.codeKey] ?? '').trim() : ''
      const label = dimension.key === 'sourceCode'
        ? getSourceCodeLabel(rawDescription)
        : getInquiryMasterLabel(dimension.codeKey ?? dimension.key, rawDescription, rawCode)
      const key = rawCode || rawDescription || label
      const group = groups.get(key) ?? {
        key,
        label,
        CONFIGURATOR: { documents: new Set(), inr: 0, convertedItems: 0 },
        MANUAL: { documents: new Set(), inr: 0, convertedItems: 0 },
      }
      const usage = quotation.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
      group[usage].documents.add(String(quotation.document))
      if (quotation.inr != null) {
        group[usage].inr += quotation.inr
        group[usage].convertedItems += 1
      }
      groups.set(key, group)
    }

    return finalizeUsageHeatmap(
      groups,
      dimension.label,
      quotationRows.some((row) => row.inr != null),
    )
  }

  if (!materialColumn) {
    return { hasDimension: false, dimensionLabel: 'Material', hasConvertedValues: Boolean(itemValueColumn), rows: [], totals: null }
  }

  const selectedDocuments = new Map(quotationRows.map((row) => [String(row.document), row]))
  const materials = new Map()
  for (const sourceRow of sourceRows) {
    const quotation = selectedDocuments.get(String(sourceRow.document))
    if (!quotation) continue

    const materialCode = String(sourceRow.sourceValues?.[materialCodeColumn?.sourceIndex] ?? '').trim()
    const materialFallback = String(sourceRow.sourceValues?.[materialColumn.sourceIndex] ?? '').trim()
    const materialDescription = String(sourceRow.sourceValues?.[materialDescriptionColumn?.sourceIndex] ?? '').trim()
    const key = materialCode || materialDescription || materialFallback || 'Unspecified'
    const label = materialCode && materialDescription
      ? `${materialDescription} (${materialCode})`
      : materialCode || materialDescription || materialFallback || 'Unspecified'
    const material = materials.get(key) ?? {
      key,
      label,
      CONFIGURATOR: { documents: new Set(), inr: 0, convertedItems: 0 },
      MANUAL: { documents: new Set(), inr: 0, convertedItems: 0 },
    }
    const usage = quotation.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
    material[usage].documents.add(String(sourceRow.document))

    const itemValue = itemValueColumn
      ? parseReportAmount(sourceRow.sourceValues?.[itemValueColumn.sourceIndex])
      : null
    const exchangeRate = quotation.currency === 'INR'
      ? 1
      : Number.isFinite(quotation.inr) && Number.isFinite(quotation.amount) && quotation.amount !== 0
        ? quotation.inr / quotation.amount
        : null
    if (itemValue != null && exchangeRate != null) {
      material[usage].inr += itemValue * exchangeRate
      material[usage].convertedItems += 1
    }
    materials.set(key, material)
  }

  return finalizeUsageHeatmap(materials, 'Material', Boolean(itemValueColumn))
}

function formatHeatmapShare(value, total) {
  return total ? `${(value / total * 100).toFixed(1)}%` : '—'
}

function heatmapCellStyle(value, total, color) {
  const share = total ? Math.min(1, Math.abs(value / total)) : 0
  return { backgroundColor: `rgba(${color}, ${0.06 + share * 0.25})` }
}

const MaterialUsageHeatmap = memo(function MaterialUsageHeatmap({ data, dimensions, dimensionKey, onDimensionChange }) {
  const [search, setSearch] = useState('')
  const [visibleCount, setVisibleCount] = useState(100)
  const matchingRows = useMemo(() => {
    const query = search.trim().toLowerCase()
    return query
      ? data.rows.filter((row) => row.label.toLowerCase().includes(query))
      : data.rows
  }, [data.rows, search])
  const visibleRows = matchingRows.slice(0, visibleCount)
  const usageGroups = [
    { key: 'CONFIGURATOR', label: 'Config', color: '52, 85, 166' },
    { key: 'MANUAL', label: 'Manual', color: '186, 96, 55' },
  ]

  return (
    <section aria-label={`${data.dimensionLabel} usage heatmap`} className="panel table-panel trend-table-panel material-usage-heatmap">
      <div className="table-heading">
        <div>
          <h2>{data.dimensionLabel} usage heatmap</h2>
          <p>Quotation counts and converted INR by {data.dimensionLabel.toLowerCase()}; totals add Config and Manual</p>
        </div>
        <div className="table-tools">
          <label className="trend-table-dimension">
            <span>Heatmap field</span>
            <select
              aria-label="Heatmap field"
              onChange={(event) => {
                setSearch('')
                setVisibleCount(100)
                onDimensionChange(event.target.value)
              }}
              value={dimensionKey}
            >
              {dimensions.map((dimension) => (
                <option key={dimension.key} value={dimension.key}>{dimension.label}</option>
              ))}
              {!dimensions.length && <option value="material">No fields available</option>}
            </select>
          </label>
          <label className="summary-key-search">
            <span className="sr-only">Search heatmap groups</span>
            <input
              aria-label="Search heatmap groups"
              onChange={(event) => {
                setSearch(event.target.value)
                setVisibleCount(100)
              }}
              placeholder="Search groups"
              type="search"
              value={search}
            />
          </label>
          <span className="result-pill">{formatCount(matchingRows.length)} groups</span>
        </div>
      </div>
      {data.hasDimension && matchingRows.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th rowSpan="2">{data.dimensionLabel}</th><th colSpan="3">Quotation count</th><th colSpan="3">Converted value (INR)</th></tr>
              <tr>
                <th className="heatmap-series-config">Config</th>
                <th className="heatmap-series-manual">Manual</th>
                <th>Total</th>
                <th className="heatmap-series-config">Config</th>
                <th className="heatmap-series-manual">Manual</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((entry) => (
                <tr key={entry.key}>
                  <th scope="row">{entry.label}</th>
                  {usageGroups.map((usageGroup) => (
                    <td
                      className="material-heatmap-cell"
                      key={`${usageGroup.key}-count`}
                      style={heatmapCellStyle(entry[usageGroup.key].count, data.totals[usageGroup.key].count, usageGroup.color)}
                    >
                      <strong>{formatCount(entry[usageGroup.key].count)}</strong>
                      <small>{formatHeatmapShare(entry[usageGroup.key].count, entry.total.count)} of group · {formatHeatmapShare(entry[usageGroup.key].count, data.totals[usageGroup.key].count)} of {usageGroup.label}</small>
                    </td>
                  ))}
                  <td className="material-heatmap-total"><strong>{formatCount(entry.total.count)}</strong></td>
                  {usageGroups.map((usageGroup) => (
                    <td
                      className="material-heatmap-cell"
                      key={`${usageGroup.key}-value`}
                      style={heatmapCellStyle(entry[usageGroup.key].inr, data.totals[usageGroup.key].inr, usageGroup.color)}
                    >
                      <strong>{data.hasConvertedValues && entry[usageGroup.key].convertedItems ? formatMoney(entry[usageGroup.key].inr, 'INR') : '—'}</strong>
                      <small>{formatHeatmapShare(entry[usageGroup.key].inr, entry.total.inr)} of group · {formatHeatmapShare(entry[usageGroup.key].inr, data.totals[usageGroup.key].inr)} of {usageGroup.label}</small>
                    </td>
                  ))}
                  <td className="material-heatmap-total"><strong>{data.hasConvertedValues && entry.total.convertedItems ? formatMoney(entry.total.inr, 'INR') : '—'}</strong></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">All {data.dimensionLabel.toLowerCase()} groups</th>
                {usageGroups.map((group) => <td key={`${group.key}-count-total`}><strong>{formatCount(data.totals[group.key].count)}</strong></td>)}
                <td><strong>{formatCount(data.totals.total.count)}</strong></td>
                {usageGroups.map((group) => <td key={`${group.key}-value-total`}><strong>{data.hasConvertedValues && data.totals[group.key].convertedItems ? formatMoney(data.totals[group.key].inr, 'INR') : '—'}</strong></td>)}
                <td><strong>{data.hasConvertedValues && data.totals.total.convertedItems ? formatMoney(data.totals.total.inr, 'INR') : '—'}</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : <div className="chart-empty">
        {data.hasDimension
          ? `No ${data.dimensionLabel.toLowerCase()} rows match the active filters${search ? ' and search' : ''}.`
          : `${data.dimensionLabel} fields are not available in this workbook.`}
      </div>}
      {visibleRows.length < matchingRows.length && (
        <div className="table-more">
          <span>Showing {formatCount(visibleRows.length)} of {formatCount(matchingRows.length)} groups</span>
          <button className="button button-outline" onClick={() => setVisibleCount((count) => count + 100)} type="button">Show 100 more</button>
        </div>
      )}
      <div className="table-footer">
        <span>Each cell shows its share of the group total and the Config or Manual total.</span>
        <span>{data.dimensionLabel === 'Material'
          ? 'Quotes with multiple materials count once for each material.'
          : 'Each quotation is assigned to one selected field group; values use converted header totals.'}</span>
      </div>
    </section>
  )
})

function ParetoDashboard({ analysis, dimensions, dimensionKey, onDimensionChange }) {
  const entries = analysis.entries.slice(0, 10)
  const width = 820
  const height = 340
  const inset = { top: 26, right: 62, bottom: 74, left: 94 }
  const plotWidth = width - inset.left - inset.right
  const plotHeight = height - inset.top - inset.bottom
  const maximumValue = Math.max(0, ...entries.map((entry) => entry.totalValue))
  const axisMaximum = maximumValue || 1
  const groupWidth = entries.length ? plotWidth / entries.length : plotWidth
  const barWidth = Math.min(19, groupWidth * 0.24)
  const yForValue = (value) => inset.top + plotHeight - value / axisMaximum * plotHeight
  const yForShare = (share) => inset.top + plotHeight - share / 100 * plotHeight

  return (
    <section aria-label="Config and Manual Pareto analysis" className="panel pareto-panel">
      <div className="pareto-heading">
        <div>
          <h2>{analysis.dimensionLabel} Pareto analysis</h2>
          <p>Positive converted INR value by group, with Config and Manual contributions shown separately.</p>
        </div>
        <div className="pareto-tools">
          <label>
            <span>Analyze by</span>
            <select
              aria-label="Pareto analysis dimension"
              onChange={(event) => onDimensionChange(event.target.value)}
              value={dimensionKey}
            >
              {dimensions.map((dimension) => (
                <option key={dimension.key} value={dimension.key}>{dimension.label}</option>
              ))}
            </select>
          </label>
          <span className="result-pill">{formatCount(analysis.entityCount)} groups</span>
        </div>
      </div>
      {analysis.available === false ? (
        <div className="chart-empty">{analysis.unavailableReason}</div>
      ) : entries.length ? (
        <>
          <div className="pareto-summary">
            <article><span>Top 5 share</span><strong>{analysis.top5Share.toFixed(1)}%</strong></article>
            <article><span>Top 10 share</span><strong>{analysis.top10Share.toFixed(1)}%</strong></article>
            <article>
              <span>Entities for 80%</span>
              <strong>{analysis.contributorsTo80 ? formatCount(analysis.contributorsTo80) : '—'}</strong>
            </article>
          </div>
          <div className="pareto-chart-scroll">
            <svg
              aria-label={`Pareto chart for ${analysis.dimensionLabel}, Config and Manual value with cumulative share`}
              className="pareto-chart"
              role="img"
              viewBox={`0 0 ${width} ${height}`}
            >
              {Array.from({ length: 5 }, (_, index) => {
                const share = 100 - index * 25
                const y = inset.top + plotHeight * index / 4
                const value = axisMaximum * share / 100
                return (
                  <g key={share}>
                    <line className="pareto-grid-line" x1={inset.left} x2={width - inset.right} y1={y} y2={y} />
                    <text className="pareto-axis-label" textAnchor="end" x={inset.left - 9} y={y + 4}>{formatMoney(value, 'INR')}</text>
                    <text className="pareto-axis-label" textAnchor="start" x={width - inset.right + 8} y={y + 4}>{share}%</text>
                  </g>
                )
              })}
              {entries.map((entry, index) => {
                const centerX = inset.left + groupWidth * (index + 0.5)
                const configX = centerX - barWidth - 1
                const manualX = centerX + 1
                const configY = yForValue(entry.CONFIGURATOR.value)
                const manualY = yForValue(entry.MANUAL.value)
                const configHeight = inset.top + plotHeight - configY
                const manualHeight = inset.top + plotHeight - manualY
                const axisLabel = entry.label.length > 15 ? `${entry.label.slice(0, 14)}…` : entry.label
                return (
                  <g key={entry.key}>
                    <rect className="pareto-config-bar" height={configHeight} width={barWidth} x={configX} y={configY}>
                      <title>{`${entry.label} · Config: ${formatMoney(entry.CONFIGURATOR.value, 'INR')}`}</title>
                    </rect>
                    <rect className="pareto-manual-bar" height={manualHeight} width={barWidth} x={manualX} y={manualY}>
                      <title>{`${entry.label} · Manual: ${formatMoney(entry.MANUAL.value, 'INR')}`}</title>
                    </rect>
                    <text className="pareto-axis-label" textAnchor="middle" x={centerX} y={height - inset.bottom + 20}>
                      <title>{entry.label}</title>
                      {axisLabel}
                    </text>
                  </g>
                )
              })}
              {entries.length > 1 && (
                <path
                  className="pareto-cumulative-line"
                  d={entries.map((entry, index) => {
                    const x = inset.left + groupWidth * (index + 0.5)
                    const y = yForShare(entry.cumulativeShare)
                    return `${index ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`
                  }).join(' ')}
                />
              )}
              {entries.map((entry, index) => {
                const x = inset.left + groupWidth * (index + 0.5)
                const y = yForShare(entry.cumulativeShare)
                return <circle className="pareto-cumulative-point" cx={x} cy={y} key={`share-${entry.key}`} r="3.5"><title>{`${entry.label} · cumulative ${entry.cumulativeShare.toFixed(1)}%`}</title></circle>
              })}
            </svg>
          </div>
          <div aria-label="Pareto chart legend" className="pareto-legend">
            <span><i className="pareto-config-key" />Config value</span>
            <span><i className="pareto-manual-key" />Manual value</span>
            <span><i className="pareto-cumulative-key" />Cumulative share</span>
          </div>
          <div className="pareto-table-scroll">
            <table className="pareto-table">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">{analysis.dimensionLabel}</th>
                  <th className="align-right" scope="col">Documents</th>
                  <th className="align-right" scope="col">Config (INR)</th>
                  <th className="align-right" scope="col">Manual (INR)</th>
                  <th className="align-right" scope="col">Total (INR)</th>
                  <th className="align-right" scope="col">Share</th>
                  <th className="align-right" scope="col">Cumulative</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => (
                  <tr key={entry.key}>
                    <td>{index + 1}</td>
                    <th scope="row">
                      <span className="pareto-entity-name">{entry.label}</span>
                      <span aria-hidden="true" className="pareto-share-track">
                        <span style={{ width: `${Math.min(100, entry.share)}%` }} />
                      </span>
                    </th>
                    <td className="align-right">{formatCount(entry.documentCount)}</td>
                    <td className="align-right">{formatMoney(entry.CONFIGURATOR.value, 'INR')}</td>
                    <td className="align-right">{formatMoney(entry.MANUAL.value, 'INR')}</td>
                    <td className="align-right">{formatMoney(entry.totalValue, 'INR')}</td>
                    <td className="align-right">{entry.share.toFixed(1)}%</td>
                    <td className="align-right">{entry.cumulativeShare.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="chart-empty">No positive converted INR value is available for this dimension and selection.</div>
      )}
      <div className="table-footer">
        Pareto shares use positive converted INR values only. Zero, negative, and unconverted values are excluded.
        {dimensionKey === 'material' && ' Material value uses item-level net value; other dimensions use document header value.'}
      </div>
    </section>
  )
}

function Icon({ name, size = 18 }) {
  const paths = {
    chart: <><rect x="3" y="12" width="4" height="9" rx="1" /><rect x="10" y="7" width="4" height="14" rx="1" /><rect x="17" y="3" width="4" height="18" rx="1" /></>,
    upload: <><path d="M12 16V4m0 0L7 9m5-5 5 5" /><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
    calendar: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4 4" /></>,
    download: <><path d="M12 3v12m0 0 5-5m-5 5-5-5" /><path d="M5 20h14" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    moon: <><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" /></>,
    present: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3" /><path d="M8 12h8m-4-4v8" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    arrow: <><path d="M5 12h14m-7-7 7 7-7 7" /></>,
  }

  return (
    <svg
      aria-hidden="true"
      className="icon"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      width={size}
    >
      {paths[name]}
    </svg>
  )
}

function MultiSelect({ label, options, selected, onChange, formatOption = (value) => value || 'Unspecified' }) {
  const menuRef = useRef(null)
  const selectedCount = selected.length
  const summary =
    selectedCount === options.length
      ? 'All'
      : selectedCount === 0
        ? 'None'
        : `${selectedCount} selected`

  useEffect(() => {
    function closeOnOutsidePointer(event) {
      if (!menuRef.current?.contains(event.target)) {
        menuRef.current.open = false
      }
    }

    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [])

  function toggle(value) {
    onChange(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    )
  }

  return (
    <div className="filter-menu-field">
      <span className="filter-control-label">{label}</span>
      <details className="filter-menu" ref={menuRef}>
        <summary aria-label={`${label}: ${summary}`}>
          <span className="visually-hidden">{label}</span>
          <span className="filter-summary">{summary}</span>
          <span className="chevron" aria-hidden="true" />
        </summary>
        <div className="filter-popover">
          <div className="filter-popover-head">
            <strong>{label}</strong>
            <div className="filter-actions">
              <button type="button" onClick={() => onChange(options)}>Select all</button>
              <button type="button" onClick={() => onChange([])}>Clear</button>
            </div>
          </div>
          <div className="filter-options">
            {options.map((option) => (
              <label key={option} className="check-option">
                <input
                  checked={selected.includes(option)}
                  onChange={() => toggle(option)}
                  type="checkbox"
                  value={option}
                />
                <span>{formatOption(option)}</span>
                <span className="check-mark"><Icon name="check" size={13} /></span>
              </label>
            ))}
            {options.length === 0 && <span className="empty-options">No values available</span>}
          </div>
        </div>
      </details>
    </div>
  )
}

const PIE_LABEL_LIMIT = 10

function getTreemapTiles(entries, metric) {
  const ranked = [...entries]
    .map((entry) => ({
      ...entry,
      pieValue: metric === 'count' ? entry.count : Math.abs(entry.inr),
    }))
    .filter((entry) => entry.pieValue > 0)
    .sort((a, b) => b.pieValue - a.pieValue)
  const visible = ranked.slice(0, PIE_LABEL_LIMIT)
  const remainder = ranked.slice(PIE_LABEL_LIMIT)
  if (remainder.length) {
    visible.push({
      label: 'Other',
      count: remainder.reduce((sum, entry) => sum + entry.count, 0),
      inr: remainder.reduce((sum, entry) => sum + entry.inr, 0),
      pieValue: remainder.reduce((sum, entry) => sum + entry.pieValue, 0),
    })
  }
  return visible
}

function TreemapChart({ entries, metric, groupLabel }) {
  const tiles = getTreemapTiles(entries, metric)
  const total = tiles.reduce((sum, entry) => sum + entry.pieValue, 0)
  return (
    <div className="treemap" role="list" aria-label={`Treemap of ${metric === 'count' ? 'quotation count' : 'absolute converted INR value'} by ${groupLabel}`}>
      {tiles.map((tile, index) => {
        const share = total ? tile.pieValue / total : 0
        return (
          <div
            className="treemap-tile"
            key={tile.label}
            role="listitem"
            style={{ flexGrow: Math.max(share * 100, 8), '--pie-color': getChartColor(index) }}
            title={`${tile.label}: ${metric === 'count' ? formatCount(tile.count) : formatMoney(Math.abs(tile.inr), 'INR')} (${(share * 100).toFixed(1)}%)`}
          >
            <strong>{tile.label}</strong>
            <span>{metric === 'count' ? formatCount(tile.count) : formatMoney(Math.abs(tile.inr), 'INR')}</span>
            <small>{(share * 100).toFixed(1)}%</small>
          </div>
        )
      })}
    </div>
  )
}

function getPieSlices(entries, total, metric) {
  let angle = -90

  return entries.map((entry, index) => {
    const share = entry.pieValue / total
    const nextAngle = angle + share * 360
    const start = {
      x: 110 + 94 * Math.cos((angle * Math.PI) / 180),
      y: 110 + 94 * Math.sin((angle * Math.PI) / 180),
    }
    const end = {
      x: 110 + 94 * Math.cos((nextAngle * Math.PI) / 180),
      y: 110 + 94 * Math.sin((nextAngle * Math.PI) / 180),
    }
    const path = entries.length === 1
      ? null
      : `M 110 110 L ${start.x} ${start.y} A 94 94 0 ${share > 0.5 ? 1 : 0} 1 ${end.x} ${end.y} Z`

    angle = nextAngle

    return {
      ...entry,
      index,
      path,
      share,
      valueLabel:
        metric === 'count'
          ? formatCount(entry.count)
          : formatMoney(Math.abs(entry.inr), 'INR'),
    }
  })
}

const PieChart = memo(function PieChart({ entries, metric, groupLabel }) {
  const pieEntries = entries
    .map((entry) => ({
      ...entry,
      pieValue: metric === 'count' ? entry.count : Math.abs(entry.inr),
    }))
    .filter((entry) => entry.pieValue > 0)
  const total = pieEntries.reduce((sum, entry) => sum + entry.pieValue, 0)
  const useTreemap = pieEntries.length > PIE_LABEL_LIMIT
  const slices = getPieSlices(pieEntries, total, metric)

  return (
    <section className={`panel chart-panel pie-panel pie-panel-${metric}`}>
      <div className="panel-heading">
        <div>
          <h2>{metric === 'count' ? 'Quotation count' : 'Converted INR value'}</h2>
          <p>
            {metric === 'count' ? 'Unique sales documents' : 'Absolute converted value'} by {groupLabel}
          </p>
        </div>
        <span className="unit-tag">
          {metric === 'count' ? 'Quotations' : 'Absolute INR · Lacs / Cr'}
        </span>
      </div>
      <div className="chart-total pie-total">
        <span>
          {metric === 'count' ? formatCount(total) : formatMoney(total, 'INR')}
        </span>
        <small>
          {metric === 'count' ? 'unique sales documents' : 'absolute converted value'}
        </small>
      </div>
      {useTreemap ? (
        <TreemapChart entries={entries} metric={metric} groupLabel={groupLabel} />
      ) : slices.length ? (
        <div className="pie-content">
          <svg
            aria-label={`Pie chart of ${metric === 'count' ? 'quotation count' : 'absolute converted INR value'} by ${groupLabel}`}
            className="pie-visual"
            role="img"
            viewBox="0 0 220 220"
          >
            {slices.map((slice) => (
              <path
                aria-label={`${slice.label}: ${slice.valueLabel}, ${(slice.share * 100).toFixed(1)}%`}
                className="pie-slice"
                d={
                  slice.path ??
                  'M 110 16 A 94 94 0 1 1 110 204 A 94 94 0 1 1 110 16 Z'
                }
                key={slice.label}
                style={{ '--pie-color': getChartColor(slice.index) }}
              >
                <title>
                  {slice.label}: {slice.valueLabel} ({(slice.share * 100).toFixed(1)}%)
                </title>
              </path>
            ))}
          </svg>
          <div
            aria-label={`Legend and data labels by ${groupLabel}`}
            className="pie-legend"
            role="list"
          >
            {slices.map((slice) => (
              <div
                className="pie-legend-item"
                key={slice.label}
                role="listitem"
              >
                <i
                  aria-hidden="true"
                  className="pie-legend-dot"
                  style={{ '--pie-color': getChartColor(slice.index) }}
                />
                <span className="pie-legend-label" title={slice.label}>{slice.label}</span>
                <span className="pie-legend-value">
                  {slice.valueLabel}
                  <small>{(slice.share * 100).toFixed(1)}%</small>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="chart-empty">No data for this selection.</div>
      )}
      {metric === 'value' && (
        <div className="chart-footnote">
          Pie size and shares use absolute converted INR value; unknown currencies are excluded.
        </div>
      )}
    </section>
  )
})

const QUOTATION_BREAKDOWN_COLUMNS = [
  ['Report group', (row) => row.label],
  ['Config quotations', (row) => row.CONFIGURATOR.count],
  ['Manual quotations', (row) => row.MANUAL.count],
  ['Total quotations', (row) => row.count],
  ['Config value (INR)', (row) => row.CONFIGURATOR.inr],
  ['Manual value (INR)', (row) => row.MANUAL.inr],
  ['Total value (INR)', (row) => row.inr],
]

function makeCsv(rows, columns) {
  const escapeCell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
  return [
    columns.map(([label]) => escapeCell(label)).join(','),
    ...rows.map((row) => columns.map(([, getValue]) => escapeCell(getValue(row))).join(',')),
  ].join('\r\n')
}

function normalizeCachedCustomQuotation(imported) {
  if (!imported?.rows) return imported
  if (imported.datasetType !== 'custom-quotation') {
    return {
      ...imported,
      rows: imported.rows.map((row) => ({
        ...row,
        documentDate: row.documentDate || row.date || '',
      })),
    }
  }

  const rows = imported.rows
    .filter((row) =>
      isValidCustomDate(row.createdOn) &&
      isValidCustomDate(row.date) &&
      ['quotationDate', 'validToDate'].every(
        (field) => !row[field] || isValidCustomDate(row[field]),
      ),
    )
    .map((row) => ({
      ...row,
      createdOn: row.createdOn || row.date,
      documentDate: row.documentDate || '',
      date: row.createdOn || row.date,
    }))
  const datesByDocument = new Map(rows.map((row) => [String(row.document), row.createdOn]))
  const originalSourceRows = imported.sourceRows ?? imported.rows
  const sourceRows = originalSourceRows
    .filter((row) => !row.document || datesByDocument.has(String(row.document)))
    .map((row) => {
      const date = datesByDocument.get(String(row.document))
      return date ? { ...row, date } : row
    })
  const customColumns = (imported.sourceColumns ?? [])
    .filter((column) => [...CUSTOM_QUOTATION_HEADER_FIELDS, 'productGroup'].includes(column.key))
  const hasProductGroupColumn = customColumns.some((column) => column.key === 'productGroup')
  const customValuesByDocument = new Map()
  for (const sourceRow of sourceRows) {
    if (!sourceRow.document) continue
    const values = customValuesByDocument.get(String(sourceRow.document)) ?? { productGroups: [] }
    for (const column of customColumns) {
      const value = String(sourceRow.sourceValues?.[column.sourceIndex] ?? '').trim()
      if (!value) continue
      if (column.key === 'productGroup') {
        values.productGroups.push(value)
      } else if (!values[column.key]) {
        values[column.key] = value
      }
    }
    customValuesByDocument.set(String(sourceRow.document), values)
  }
  const normalizedRows = rows.map((row) => {
    const customValues = customValuesByDocument.get(String(row.document))
    if (!customValues) return row
    const { productGroups, ...headerValues } = customValues
    return {
      ...row,
      ...headerValues,
      ...(hasProductGroupColumn
        ? { productGroup: getMostFrequentValue(productGroups) }
        : {}),
    }
  })
  const invalidDateRows = Math.max(
    imported.invalidDateRows ?? 0,
    originalSourceRows.filter(
      (row) => row.document && !datesByDocument.has(String(row.document)),
    ).length,
  )

  return {
    ...imported,
    rows: normalizedRows,
    sourceRows,
    validSourceRows: sourceRows.filter((row) => row.document).length,
    repeatedItemRows: Math.max(0, sourceRows.filter((row) => row.document).length - rows.length),
    invalidDateRows,
    summaryTables: buildQuotationSummaryTables(normalizedRows),
  }
}

function summarizeSelectedValues(selected, options) {
  if (selected.length === options.length) return 'All'
  return selected.length ? selected.join(', ') : 'None'
}

function getRowFilterValues(rows, rowKey) {
  const values = [...new Set(rows.map((row) => String(row[rowKey] ?? '').trim()))]
  return values.some(Boolean)
    ? values.sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
    : []
}

function getMasterFilterLabel(masterField, value) {
  if (!value) return 'Unspecified'
  const description = getInquiryMasterDescription(masterField, value)
  return description ? `${description} (${value})` : value
}

function getSourceCodeLabel(value) {
  const code = String(value ?? '').trim()
  if (!code) return 'Unspecified'
  return code === 'X' ? 'SAP PORTAL (X)' : code
}

function getWorkbookSelections(imported) {
  const cachedOptions = imported.summaryTables?.options ?? {}
  return Object.fromEntries(WORKBOOK_FILTERS.map((filter) => [
    filter.key,
    cachedOptions[filter.key] ?? getRowFilterValues(imported.rows, filter.rowKey),
  ]))
}

function DateFilterInput({ label, value, min, max, onChange }) {
  const inputId = `date-${label.toLowerCase()}`
  const hintId = `${inputId}-hint`
  const [draftState, setDraftState] = useState(() => ({
    sourceValue: value,
    value: formatDateFilterValue(value),
  }))
  const draft = draftState.sourceValue === value
    ? draftState.value
    : formatDateFilterValue(value)
  const parsedDate = parseDateFilterValue(draft)
  const isInvalid = draft.trim().length >= 8 && !parsedDate

  function handleTextChange(event) {
    const nextValue = event.target.value
    const parsed = parseDateFilterValue(nextValue)
    setDraftState({
      sourceValue: value,
      value: parsed ? formatDateFilterValue(parsed) : nextValue,
    })
    if (!nextValue.trim()) {
      onChange('')
      return
    }

    if (parsed) {
      onChange(parsed)
    }
  }

  return (
    <label className="date-filter">
      <span>{label}</span>
      <span className="date-filter-fields">
        <span className={`date-input${isInvalid ? ' is-invalid' : ''}`}>
          <input
            aria-describedby={isInvalid ? hintId : undefined}
            aria-invalid={isInvalid || undefined}
            aria-label={`${label} date, enter DD-MM-YYYY or DD/MM/YYYY`}
            autoComplete="off"
            className="date-text-input"
            inputMode="numeric"
            maxLength={10}
            onChange={handleTextChange}
            placeholder="DD/MM/YYYY"
            title="Enter DD-MM-YYYY or DD/MM/YYYY, or use the calendar picker."
            type="text"
            value={draft}
          />
          <span className="date-picker-control">
            <Icon name="calendar" size={15} />
            <input
              aria-label={`Choose ${label.toLowerCase()} date from calendar`}
              max={max || undefined}
              min={min || undefined}
              onChange={(event) => onChange(event.target.value)}
              type="date"
              value={value}
            />
          </span>
        </span>
        {isInvalid && (
          <small className="date-input-error" id={hintId}>
            Enter a valid date as DD-MM-YYYY or DD/MM/YYYY, or choose one from the calendar.
          </small>
        )}
      </span>
    </label>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

function AppShell() {
  const inputRef = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()
  const activeChartPage = location.pathname.split('/')[2] || ''
  const validChartPages = ['trend', 'pareto', 'heatmap']
  const isValidChartPage = validChartPages.includes(activeChartPage)
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [trendInterval, setTrendInterval] = useState(null)
  const [trendMetricMode, setTrendMetricMode] = useState('count')
  const [trendUsageSelection, setTrendUsageSelection] = useState(['CONFIGURATOR', 'MANUAL'])
  const [rawDataRows, setRawDataRows] = useState([])
  const [rawDataColumns, setRawDataColumns] = useState([])
  const [comparisonSearch, setComparisonSearch] = useState('')
  const [comparisonSort, setComparisonSort] = useState({ key: 'label', direction: 'asc' })
  const [trendSort, setTrendSort] = useState({ key: 'key', direction: 'asc' })
  const [trendTableDimension, setTrendTableDimension] = useState('time')
  const [trendTableSearch, setTrendTableSearch] = useState('')
  const [visibleTrendCount, setVisibleTrendCount] = useState(100)
  const [heatmapDimension, setHeatmapDimension] = useState('productGroup')
  const [paretoDimension, setParetoDimension] = useState('customer')
  const [visibleComparisonCount, setVisibleComparisonCount] = useState(50)
  const isRestoring = useAppStore((state) => state.isRestoring)
  const rows = useAppStore((state) => state.rows)
  const datasetType = useAppStore((state) => state.datasetType)
  const summaryTables = useAppStore((state) => state.summaryTables)
  const selections = useAppStore((state) => state.selections)
  const dateField = useAppStore((state) => state.dateField)
  const dateFrom = useAppStore((state) => state.dateFrom)
  const dateTo = useAppStore((state) => state.dateTo)
  const groupBy = useAppStore((state) => state.groupBy)
  const outlierFilter = useAppStore((state) => state.outlierFilter)
  const percentileTail = useAppStore((state) => state.percentileTail)
  const theme = useAppStore((state) => state.theme)
  const fileInfo = useAppStore((state) => state.fileInfo)
  const status = useAppStore((state) => state.status)
  const error = useAppStore((state) => state.error)
  const isReading = useAppStore((state) => state.isReading)
  const dragging = useAppStore((state) => state.dragging)
  const isPresenting = useAppStore((state) => state.isPresenting)
  const setIsRestoring = useAppStore((state) => state.setIsRestoring)
  const setRows = useAppStore((state) => state.setRows)
  const setDatasetType = useAppStore((state) => state.setDatasetType)
  const setSummaryTables = useAppStore((state) => state.setSummaryTables)
  const setSelections = useAppStore((state) => state.setSelections)
  const setDateField = useAppStore((state) => state.setDateField)
  const setDateFrom = useAppStore((state) => state.setDateFrom)
  const setDateTo = useAppStore((state) => state.setDateTo)
  const setGroupBy = useAppStore((state) => state.setGroupBy)
  const setQuery = useAppStore((state) => state.setQuery)
  const setOutlierFilter = useAppStore((state) => state.setOutlierFilter)
  const setPercentileTail = useAppStore((state) => state.setPercentileTail)
  const setTheme = useAppStore((state) => state.setTheme)
  const setFileInfo = useAppStore((state) => state.setFileInfo)
  const setStatus = useAppStore((state) => state.setStatus)
  const setError = useAppStore((state) => state.setError)
  const setIsReading = useAppStore((state) => state.setIsReading)
  const setDragging = useAppStore((state) => state.setDragging)
  const setIsPresenting = useAppStore((state) => state.setIsPresenting)

  useEffect(() => {
    if (!status && !error) return undefined
    const notificationTimer = window.setTimeout(() => {
      setStatus('')
      setError('')
    }, 10_000)
    return () => window.clearTimeout(notificationTimer)
  }, [error, setError, setStatus, status])

  useEffect(() => {
    const updateBackToTopVisibility = () => {
      const shouldShow = window.scrollY > 420
      setShowBackToTop((current) => current === shouldShow ? current : shouldShow)
    }
    updateBackToTopVisibility()
    window.addEventListener('scroll', updateBackToTopVisibility, { passive: true })
    return () => window.removeEventListener('scroll', updateBackToTopVisibility)
  }, [])

  useEffect(() => {
    let active = true

    async function restoreSavedWorkbook() {
      try {
        const savedWorkbook = await loadWorkbook()
        if (!savedWorkbook) return

        let imported = getCachedWorkbook(savedWorkbook)
        const hasLegacyParsedCache = Boolean(imported && !savedWorkbook.blob)
        if (imported?.datasetType === 'procurement' || savedWorkbook.datasetType === 'procurement') {
          throw new Error('The saved workbook is a procurement file. Trend Analysis now supports quotation workbooks only; upload a quotation workbook to continue.')
        }
        if (!imported) {
          const file = createWorkbookFile(savedWorkbook)
          imported = await readWorkbookInWorker(file)
        }
        imported = normalizeCachedCustomQuotation(imported)
        if (!active) return

        const importedBounds = getDateBounds(imported.rows, 'documentDate')
        setRows(imported.rows)
        setDatasetType(imported.datasetType ?? savedWorkbook.datasetType ?? 'quotation')
        setSummaryTables(imported.summaryTables ?? null)
        setRawDataRows(imported.sourceRows ?? imported.rows)
        setRawDataColumns(imported.sourceColumns ?? [])
        setSelections(getWorkbookSelections(imported))
        setDateField('documentDate')
        setDateFrom(importedBounds.min)
        setDateTo(importedBounds.min === importedBounds.max ? '' : importedBounds.max)
        setFileInfo({
          name: savedWorkbook.name,
          size: savedWorkbook.size,
          sheet: savedWorkbook.sheetName,
        })
        const importSummary = getWorkbookImportSummary(imported)
        setStatus(
          `Saved workbook restored from this browser.${
            hasLegacyParsedCache
              ? ' Replace the workbook once to improve load performance on future visits.'
              : ''
          }${
            importSummary.repeatedItemRows
              ? ` ${formatCount(importSummary.repeatedItemRows)} repeated item row(s) were excluded.`
              : ''
          }${
            importSummary.invalidDateRows
              ? ` ${formatCount(importSummary.invalidDateRows)} row(s) with invalid dates were excluded.`
              : ''
          }${
            importSummary.unconvertedQuotationCount
              ? ` ${formatCount(importSummary.unconvertedQuotationCount)} quotation(s) in ${importSummary.unconvertedCurrencies.join(', ')} have no configured INR conversion and are excluded from value totals.`
              : ''
          }`,
        )
      } catch (caught) {
        if (active) {
          setError(
            caught instanceof Error
              ? `Could not restore the saved workbook: ${caught.message}`
              : 'Could not restore the saved workbook from this browser.',
          )
        }
      } finally {
        if (active) setIsRestoring(false)
      }
    }

    void restoreSavedWorkbook()
    return () => {
      active = false
    }
  }, [
    setDateFrom,
    setDateTo,
    setDateField,
    setError,
    setFileInfo,
    setIsRestoring,
    setRows,
    setSelections,
    setStatus,
    setDatasetType,
    setSummaryTables,
  ])

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === 'Escape') setIsPresenting(false)
    }

    function handleFullscreenChange() {
      if (!document.fullscreenElement) setIsPresenting(false)
    }

    window.addEventListener('keydown', handleEscape)
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => {
      window.removeEventListener('keydown', handleEscape)
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [setIsPresenting])

  useEffect(() => {
    if (rows.length > 0 && location.pathname === '/') {
      navigate('/dashboard/trend', { replace: true })
    }
  }, [location.pathname, navigate, rows.length])

  const needsQuotationAnalysis = location.pathname.startsWith('/dashboard')
  const bounds = getDateBounds(rows, dateField)
  const outlierRows = useMemo(
    () => needsQuotationAnalysis && outlierFilter === 'iqr'
      ? new Set(summaryTables?.outliers?.iqr ?? [...getOutlierRows(rows)].map((row) => row.document))
      : new Set(),
    [needsQuotationAnalysis, outlierFilter, rows, summaryTables],
  )
  const modifiedZScoreOutlierRows = useMemo(
    () => needsQuotationAnalysis && outlierFilter === 'mad'
      ? new Set(summaryTables?.outliers?.mad ?? [...getModifiedZScoreOutlierRows(rows)].map((row) => row.document))
      : new Set(),
    [needsQuotationAnalysis, outlierFilter, rows, summaryTables],
  )
  const percentileBounds = useMemo(
    () => needsQuotationAnalysis && outlierFilter === 'percentile' ? getPercentileBounds(rows, percentileTail) : new Map(),
    [needsQuotationAnalysis, outlierFilter, percentileTail, rows],
  )
  const options = useMemo(() => {
    const cachedOptions = summaryTables?.options ?? {}
    return Object.fromEntries(WORKBOOK_FILTERS.map((filter) => [
      filter.key,
      cachedOptions[filter.key] ?? getRowFilterValues(rows, filter.rowKey),
    ]))
  }, [rows, summaryTables])

  const dateError = useMemo(() => {
    if (!rows.length) return ''
    if (dateFrom && (dateFrom < bounds.min || dateFrom > bounds.max)) {
      return `Choose a start date between ${formatDateLabel(bounds.min)} and ${formatDateLabel(bounds.max)}.`
    }
    if (dateTo && (dateTo < bounds.min || dateTo > bounds.max)) {
      return `Choose an end date between ${formatDateLabel(bounds.min)} and ${formatDateLabel(bounds.max)}.`
    }
    if (dateFrom && dateTo && dateTo < dateFrom) {
      return 'The end date must be on or after the start date.'
    }
    return ''
  }, [bounds.max, bounds.min, dateFrom, dateTo, rows.length])

  const selectedFilterValues = useMemo(
    () => Object.fromEntries(FILTERS.map((filter) => [
      filter.key,
      new Set(selections[filter.key] ?? options[filter.key] ?? []),
    ])),
    [options, selections],
  )
  const selectedRows = useMemo(() => {
    if (!needsQuotationAnalysis || dateError) return []
    const effectiveTo = dateTo || dateFrom
    return rows.filter(
      (row) => {
        const matchesSelections = FILTERS.every((filter) => {
          const filterOptions = options[filter.key] ?? []
          if (!filterOptions.length) return true
          return selectedFilterValues[filter.key].has(String(row[filter.rowKey] ?? '').trim())
        })
        const date = String(row[dateField] ?? '')
        return matchesSelections &&
          /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          (!dateFrom || date >= dateFrom) &&
          (!effectiveTo || date <= effectiveTo)
      },
    ).map((row) => ({ ...row, date: row[dateField] ?? '' }))
  }, [dateError, dateField, dateFrom, dateTo, needsQuotationAnalysis, options, rows, selectedFilterValues])

  const filteredRows = useMemo(() => {
    if (outlierFilter === 'zero') return selectedRows.filter((row) => row.amount !== 0)
    if (outlierFilter === 'iqr') return selectedRows.filter((row) => !outlierRows.has(row.document))
    if (outlierFilter === 'mad') {
      return selectedRows.filter((row) => !modifiedZScoreOutlierRows.has(row.document))
    }
    if (outlierFilter === 'percentile') {
      return selectedRows.filter((row) => {
        const range = percentileBounds.get(row.currency)
        return !range || (row.amount >= range.lower && row.amount <= range.upper)
      })
    }
    return selectedRows
  }, [modifiedZScoreOutlierRows, outlierFilter, outlierRows, percentileBounds, selectedRows])
  const percentileRangeSummary = useMemo(() => {
    if (outlierFilter !== 'percentile') return ''
    const retainedRanges = new Map()
    for (const row of filteredRows) {
      const current = retainedRanges.get(row.currency) ?? { lower: row.amount, upper: row.amount }
      current.lower = Math.min(current.lower, row.amount)
      current.upper = Math.max(current.upper, row.amount)
      retainedRanges.set(row.currency, current)
    }

    return [...new Set(selectedRows.map((row) => row.currency))]
      .sort()
      .map((currency) => {
        const range = percentileBounds.get(currency)
        if (!range) return ''
        const keptRange = retainedRanges.has(currency)
          ? `${formatMoney(retainedRanges.get(currency).lower, currency)}–${formatMoney(retainedRanges.get(currency).upper, currency)}`
          : 'no quotations retained'
        return `${currency} kept ${keptRange} (limits ${formatMoney(range.lower, currency)}–${formatMoney(range.upper, currency)})`
      })
      .filter(Boolean)
      .join(' · ')
  }, [filteredRows, outlierFilter, percentileBounds, selectedRows])

  const kpis = useMemo(() => {
    const metrics = createAnalyticsEngine(filteredRows).metrics()
    return {
      quotations: metrics.uniqueDocumentCount,
      organizations: metrics.organizationCount,
      totalInr: metrics.convertedInrValue,
      convertedCount: metrics.convertedDocumentCount,
      currencies: metrics.currencies,
      averageDocumentValue: metrics.averageDocumentValue,
      documentCount: metrics.documentCount,
    }
  }, [filteredRows])

  const reportSummary = useMemo(() => {
    const report = CHART_GROUPS.find((item) => item.key === groupBy)
    if (!report) return []
    const field = report.key
    const isCustomDateDimension = datasetType === 'custom-quotation' &&
      ['createdOn', 'quotationDate', 'validToDate'].includes(field)
    return createAnalyticsEngine(filteredRows).aggregateByDimension(report, {
      datasetType,
      resolveGroup: (row) => {
      const rawDescription = String(row[field] ?? '').trim()
      const rawCode = report.codeKey ? String(row[report.codeKey] ?? '').trim() : ''
      const masterCode = rawCode || rawDescription
      const masterDescription = getInquiryMasterDescription(report.codeKey ?? field, masterCode)
      const code = rawCode || (masterDescription ? rawDescription : '')
      const sourceDescription = rawDescription && rawCode && rawDescription !== rawCode
        ? rawDescription
        : masterDescription || rawDescription
      const description = isCustomDateDimension && /^\d{4}-\d{2}-\d{2}$/.test(sourceDescription)
        ? formatDateLabel(sourceDescription)
        : sourceDescription
      const label = description && code && description !== code ? `${description} (${code})` : description || code || 'Unspecified'
      const identity = code || label
      return { label, code, identity }
      },
    })
  }, [datasetType, filteredRows, groupBy])
  const chartEntries = reportSummary
  const filteredComparisonRows = useMemo(() => {
    const query = comparisonSearch.trim().toLowerCase()
    const matches = query ? chartEntries.filter((entry) => entry.label.toLowerCase().includes(query)) : chartEntries
    return [...matches].sort((left, right) => {
      const a = getComparisonSortValue(left, comparisonSort.key)
      const b = getComparisonSortValue(right, comparisonSort.key)
      const result = typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' })
      return result * (comparisonSort.direction === 'asc' ? 1 : -1)
    })
  }, [chartEntries, comparisonSearch, comparisonSort])
  const visibleComparisonRows = filteredComparisonRows.slice(0, visibleComparisonCount)

  const trendSpanDays = useMemo(() => getDateSpanDays(filteredRows), [filteredRows])
  const recommendedTrendInterval = getRecommendedTrendInterval(trendSpanDays)
  const availableTrendIntervals = useMemo(() => TREND_INTERVALS.map((interval) => ({
    ...interval,
    disabled: interval.key !== 'week' && trendSpanDays < interval.minimumDays,
  })), [trendSpanDays])
  const activeTrendInterval = availableTrendIntervals.find((interval) => interval.key === trendInterval && !interval.disabled)?.key
    ?? recommendedTrendInterval

  const trendRows = useMemo(() => {
    if (groupBy !== 'trend') return []
    return createAnalyticsEngine(filteredRows).aggregateTrend((row) =>
      getTrendBucket(row.date, activeTrendInterval, trendSpanDays),
    )
  }, [activeTrendInterval, filteredRows, groupBy, trendSpanDays])
  const availableTrendTableDimensions = useMemo(
    () => CHART_GROUPS.filter((dimension) =>
      rows.some((row) => String(row[dimension.key] ?? (dimension.codeKey ? row[dimension.codeKey] : '') ?? '').trim()),
    ),
    [rows],
  )
  const activeTrendTableDimension = availableTrendTableDimensions.some(
    (dimension) => dimension.key === trendTableDimension,
  ) ? trendTableDimension : 'time'
  const trendTableRows = useMemo(() => {
    if (activeTrendTableDimension === 'time') return trendRows

    const dimension = CHART_GROUPS.find((item) => item.key === activeTrendTableDimension)
    if (!dimension) return trendRows

    const grouped = new Map()
    for (const row of filteredRows) {
      const rawDescription = String(row[dimension.key] ?? '').trim()
      const rawCode = dimension.codeKey ? String(row[dimension.codeKey] ?? '').trim() : ''
      const masterCode = rawCode || rawDescription
      const masterDescription = getInquiryMasterDescription(dimension.codeKey ?? dimension.key, masterCode)
      const code = rawCode || (masterDescription ? rawDescription : '')
      const sourceDescription = rawDescription && rawCode && rawDescription !== rawCode
        ? rawDescription
        : masterDescription || rawDescription
      const description = datasetType === 'custom-quotation' &&
        ['createdOn', 'quotationDate', 'validToDate'].includes(dimension.key) &&
        /^\d{4}-\d{2}-\d{2}$/.test(sourceDescription)
        ? formatDateLabel(sourceDescription)
        : sourceDescription
      const label = description && code && description !== code
        ? `${description} (${code})`
        : description || code || 'Unspecified'
      const key = code || label
      const point = grouped.get(key) ?? {
        key,
        label,
        axisLabel: label,
        CONFIGURATOR: { count: 0, inr: 0, convertedCount: 0 },
        MANUAL: { count: 0, inr: 0, convertedCount: 0 },
      }
      const usage = row.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL'
      point[usage].count += 1
      if (row.inr != null) {
        point[usage].inr += row.inr
        point[usage].convertedCount += 1
      }
      grouped.set(key, point)
    }

    return [...grouped.values()].sort((left, right) =>
      left.label.localeCompare(right.label, undefined, { numeric: true, sensitivity: 'base' }),
    )
  }, [activeTrendTableDimension, datasetType, filteredRows, trendRows])
  const sortedTrendRows = useMemo(() => [...trendTableRows].sort((left, right) => {
    const a = getTrendSortValue(left, trendSort.key)
    const b = getTrendSortValue(right, trendSort.key)
    const result = typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' })
    return result * (trendSort.direction === 'asc' ? 1 : -1)
  }), [trendTableRows, trendSort])
  const matchingTrendRows = useMemo(() => {
    const query = trendTableSearch.trim().toLowerCase()
    return query
      ? sortedTrendRows.filter((point) => point.label.toLowerCase().includes(query))
      : sortedTrendRows
  }, [sortedTrendRows, trendTableSearch])
  const visibleTrendRows = matchingTrendRows.slice(0, visibleTrendCount)
  const trendSeries = useMemo(() => groupBy !== 'trend' ? [] : [
    {
      key: 'CONFIGURATOR',
      label: 'Config',
      color: 'var(--chart-accent)',
      visible: trendUsageSelection.includes('CONFIGURATOR'),
      points: trendRows.map((point) => ({
        key: point.key,
        label: point.label,
        axisLabel: point.axisLabel,
        value: trendMetricMode === 'percent'
          ? (point.CONFIGURATOR.count + point.MANUAL.count ? point.CONFIGURATOR.count / (point.CONFIGURATOR.count + point.MANUAL.count) * 100 : 0)
          : point.CONFIGURATOR.count,
      })),
    },
    {
      key: 'MANUAL',
      label: 'Manual',
      color: 'var(--chart-secondary)',
      visible: trendUsageSelection.includes('MANUAL'),
      points: trendRows.map((point) => ({
        key: point.key,
        label: point.label,
        axisLabel: point.axisLabel,
        value: trendMetricMode === 'percent'
          ? (point.CONFIGURATOR.count + point.MANUAL.count ? point.MANUAL.count / (point.CONFIGURATOR.count + point.MANUAL.count) * 100 : 0)
          : point.MANUAL.count,
      })),
    },
  ], [groupBy, trendMetricMode, trendRows, trendUsageSelection])
  const trendValueSeries = useMemo(() => groupBy !== 'trend' ? [] : [
    {
      key: 'CONFIGURATOR',
      label: 'Config',
      color: 'var(--chart-accent)',
      visible: trendUsageSelection.includes('CONFIGURATOR'),
      points: trendRows.map((point) => {
        const totalValue = point.CONFIGURATOR.inr + point.MANUAL.inr
        return {
          key: point.key,
          label: point.label,
          axisLabel: point.axisLabel,
          value: trendMetricMode === 'percent'
            ? (totalValue ? point.CONFIGURATOR.inr / totalValue * 100 : Number.NaN)
            : point.CONFIGURATOR.convertedCount ? point.CONFIGURATOR.inr : Number.NaN,
        }
      }),
    },
    {
      key: 'MANUAL',
      label: 'Manual',
      color: 'var(--chart-secondary)',
      visible: trendUsageSelection.includes('MANUAL'),
      points: trendRows.map((point) => {
        const totalValue = point.CONFIGURATOR.inr + point.MANUAL.inr
        return {
          key: point.key,
          label: point.label,
          axisLabel: point.axisLabel,
          value: trendMetricMode === 'percent'
            ? (totalValue ? point.MANUAL.inr / totalValue * 100 : Number.NaN)
            : point.MANUAL.convertedCount ? point.MANUAL.inr : Number.NaN,
        }
      }),
    },
  ], [groupBy, trendMetricMode, trendRows, trendUsageSelection])
  const availableHeatmapDimensions = useMemo(() => {
    const hasMaterial = rawDataColumns.some((column) =>
      ['material', 'materialDescription'].includes(column.key),
    )
    return [
      ...(hasMaterial ? [{ key: 'material', label: 'Material' }] : []),
      ...CHART_GROUPS.filter((dimension) =>
        !['material', 'materialDescription', 'usage'].includes(dimension.key) &&
        rows.some((row) => String(row[dimension.key] ?? (dimension.codeKey ? row[dimension.codeKey] : '') ?? '').trim()),
      ),
    ]
  }, [rawDataColumns, rows])
  const activeHeatmapDimension = availableHeatmapDimensions.some(
    (dimension) => dimension.key === heatmapDimension,
  ) ? heatmapDimension : availableHeatmapDimensions[0]?.key ?? 'material'
  const availableParetoDimensions = useMemo(() => [
    ...(rows.some((row) => String(row.customerCode ?? row.soldToPartyName ?? '').trim())
      ? [{ key: 'customer', label: 'Customer' }]
      : []),
    ...availableHeatmapDimensions.filter((dimension) =>
      !['customerCode', 'soldToPartyName'].includes(dimension.key),
    ),
  ], [availableHeatmapDimensions, rows])
  const activeParetoDimension = availableParetoDimensions.some(
    (dimension) => dimension.key === paretoDimension,
  ) ? paretoDimension : availableParetoDimensions[0]?.key ?? 'customer'
  const materialUsageHeatmap = useMemo(
    () => buildMaterialUsageHeatmap(filteredRows, rawDataRows, rawDataColumns, activeHeatmapDimension),
    [activeHeatmapDimension, filteredRows, rawDataColumns, rawDataRows],
  )
  const paretoAnalysis = useMemo(
    () => createAnalyticsEngine(filteredRows).pareto(
      rawDataRows,
      rawDataColumns,
      availableParetoDimensions.find((dimension) => dimension.key === activeParetoDimension) ?? {
        key: activeParetoDimension,
        label: activeParetoDimension,
      },
    ),
    [activeParetoDimension, availableParetoDimensions, filteredRows, rawDataColumns, rawDataRows],
  )
  const trendInsights = useMemo(() => {
    if (groupBy !== 'trend') return {
      configShare: 0,
      valueShare: null,
      countDifference: 0,
      largestCountGap: null,
      config: { count: 0, inr: 0, convertedCount: 0 },
      manual: { count: 0, inr: 0, convertedCount: 0 },
    }
    const trendInsight = createAnalyticsEngine(filteredRows).trendInsights(trendRows)
    return {
      ...trendInsight,
      largestCountGap: getLargestTrendCountGap(trendRows),
    }
  }, [filteredRows, groupBy, trendRows])
  const trendIntervalLabel = TREND_INTERVALS.find((item) => item.key === activeTrendInterval)?.label ?? 'Weekly'
  const countTotal = chartEntries.reduce((sum, entry) => sum + entry.count, 0)
  const inrTotal = chartEntries.reduce((sum, entry) => sum + entry.inr, 0)
  const dominantGroups = createAnalyticsEngine(filteredRows).dominantGroups(chartEntries)
  const dominantCountGroup = dominantGroups.byCount
  const dominantValueGroup = dominantGroups.byValue
  const conversionCoverage = kpis.quotations ? kpis.convertedCount / kpis.quotations * 100 : 0
  const quotationDecisionHelpers = groupBy === 'trend'
    ? [
      `Config is ${trendInsights.configShare.toFixed(1)}% of dated filtered quotation volume (${formatCount(trendInsights.config.count)} of ${formatCount(trendInsights.config.count + trendInsights.manual.count)}). Review whether the mix matches the team’s adoption target.`,
      `${formatCount(kpis.convertedCount)} of ${formatCount(kpis.quotations)} quotations (${conversionCoverage.toFixed(1)}%) contribute to converted INR trends; investigate unconverted currencies before comparing value trends.`,
    ]
    : [
      ...(dominantCountGroup
        ? [`${dominantCountGroup.label} has the highest volume: ${formatCount(dominantCountGroup.count)} quotations (${countTotal ? (dominantCountGroup.count / countTotal * 100).toFixed(1) : '0.0'}%). Use it as the first segment to review.`]
        : []),
      ...(dominantValueGroup
        ? [`${dominantValueGroup.label} has the highest converted INR value (${formatMoney(dominantValueGroup.inr, 'INR')}); verify the conversion rate and underlying documents before acting.`]
        : []),
      `${formatCount(kpis.convertedCount)} of ${formatCount(kpis.quotations)} quotations (${conversionCoverage.toFixed(1)}%) contribute to the INR total. Resolve unconverted currencies before using value rankings for decisions.`,
    ]

  async function handleFiles(fileList) {
    const file = fileList?.[0]
    if (!file || isRestoring) return

    setError('')
    setStatus('')
    setIsReading(true)
    try {
      const imported = await readWorkbookInWorker(file)
      const importSummary = getWorkbookImportSummary(imported)
      try {
        await saveWorkbook(file, imported.sheetName, imported.datasetType)
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === 'QuotaExceededError') {
          throw new Error(
            'Browser storage is full. The previous saved workbook was kept; clear site storage or upload a smaller workbook.',
            { cause: caught },
          )
        }
        throw new Error(
          `The workbook was read but could not be saved in this browser: ${
            caught instanceof Error ? caught.message : 'unknown storage error'
          }`,
          { cause: caught },
        )
      }

      const importedBounds = getDateBounds(imported.rows, 'documentDate')
      setRows(imported.rows)
      setDatasetType(imported.datasetType ?? 'quotation')
      setSummaryTables(imported.summaryTables ?? null)
      setRawDataRows(imported.sourceRows ?? imported.rows)
      setRawDataColumns(imported.sourceColumns ?? [])
      setSelections(getWorkbookSelections(imported))
      setTrendUsageSelection(['CONFIGURATOR', 'MANUAL'])
      setDateField('documentDate')
      setDateFrom(importedBounds.min)
      setDateTo(importedBounds.min === importedBounds.max ? '' : importedBounds.max)
      setFileInfo({
        name: file.name,
        size: file.size,
        sheet: imported.sheetName,
      })
      setOutlierFilter('all')
      setQuery('')
      setStatus(
        `${formatCount(importSummary.quotationCount)} quotation(s) loaded and saved in this browser${
          importSummary.repeatedItemRows
            ? ` · ${formatCount(importSummary.repeatedItemRows)} repeated item row(s) excluded`
            : ''
        }${
          importSummary.invalidDateRows
            ? ` · ${formatCount(importSummary.invalidDateRows)} row(s) with invalid dates excluded`
            : ''
        }${
          importSummary.unconvertedQuotationCount
            ? ` · ${formatCount(importSummary.unconvertedQuotationCount)} quotation(s) in ${importSummary.unconvertedCurrencies.join(', ')} have no configured INR conversion`
            : ''
        }. Previous workbook replaced.`,
      )
      setGroupBy('trend')
      navigate('/dashboard/trend')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The workbook could not be loaded.')
    } finally {
      setIsReading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function resetFilters() {
    setSelections(getWorkbookSelections({ datasetType, rows, summaryTables }))
    const defaultDateBounds = getDateBounds(rows, 'documentDate')
    setDateField('documentDate')
    setDateFrom(defaultDateBounds.min)
    setDateTo(defaultDateBounds.max === defaultDateBounds.min ? '' : defaultDateBounds.max)
    setQuery('')
    setOutlierFilter('all')
    setTrendUsageSelection(['CONFIGURATOR', 'MANUAL'])
  }

  function changeDateField(nextDateField) {
    if (nextDateField === dateField) return
    const nextBounds = getDateBounds(rows, nextDateField)
    setDateField(nextDateField)
    setDateFrom(nextBounds.min)
    setDateTo(nextBounds.min === nextBounds.max ? '' : nextBounds.max)
  }

  const reportTables = useMemo(() => {
    const tables = [{
      sheetName: 'Summary',
      title: 'Dashboard Summary',
      description: 'Metrics for the active filters.',
      columns: [
        { label: 'Metric', getValue: (row) => row.metric },
        {
          label: 'Value',
          getValue: (row) => row.value,
          format: (value, row) => row.displayValue ?? value,
        },
        { label: 'Details', getValue: (row) => row.details },
      ],
      rows: [
        { metric: 'Quotations', value: kpis.quotations, displayValue: formatCount(kpis.quotations), details: 'Unique sales documents in the selection' },
        { metric: 'Total value (INR)', value: kpis.totalInr, displayValue: formatMoney(kpis.totalInr, 'INR'), details: `${formatCount(kpis.convertedCount)} converted quotations` },
        { metric: 'Sales organizations', value: kpis.organizations, displayValue: formatCount(kpis.organizations), details: 'Distinct organizations in the selection' },
      ],
    }]

    if (groupBy === 'trend') {
      tables.push({
        sheetName: 'Trend Data',
        title: 'Quotation Trend',
        description: `${trendIntervalLabel} brackets · active report filters`,
        columns: [
          { label: activeTrendTableDimension === 'time' ? 'Time bracket' : (availableTrendTableDimensions.find(({ key }) => key === activeTrendTableDimension)?.label ?? 'Group'), getValue: (row) => row.label },
          { label: 'Config quotations', getValue: (row) => row.CONFIGURATOR.count, format: formatCount },
          { label: 'Manual quotations', getValue: (row) => row.MANUAL.count, format: formatCount },
          { label: 'Config value (INR)', getValue: (row) => row.CONFIGURATOR.inr, format: formatMoneyInr },
          { label: 'Manual value (INR)', getValue: (row) => row.MANUAL.inr, format: formatMoneyInr },
        ],
        rows: matchingTrendRows,
      })
    } else {
      tables.push({
        sheetName: 'Comparison',
        title: 'Config vs Manual Comparison',
        description: `${CHART_GROUPS.find((group) => group.key === groupBy)?.label ?? groupBy} · active report filters`,
        columns: [
          { label: CHART_GROUPS.find((group) => group.key === groupBy)?.label ?? 'Report group', getValue: (row) => row.label },
          { label: 'Config quotations', getValue: (row) => row.CONFIGURATOR.count, format: formatCount },
          { label: 'Manual quotations', getValue: (row) => row.MANUAL.count, format: formatCount },
          { label: 'Config value (INR)', getValue: (row) => row.CONFIGURATOR.inr, format: formatMoneyInr },
          { label: 'Manual value (INR)', getValue: (row) => row.MANUAL.inr, format: formatMoneyInr },
        ],
        rows: filteredComparisonRows,
      })
    }

    if (paretoAnalysis.entries.length) {
      tables.push({
        sheetName: 'Pareto Analysis',
        title: `${paretoAnalysis.dimensionLabel} Pareto Analysis`,
        description: `Positive converted INR value by ${paretoAnalysis.dimensionLabel.toLowerCase()}, split by Config and Manual; excludes zero, negative and unconverted values.`,
        columns: [
          { label: 'Rank', getValue: (row) => row.rank },
          { label: paretoAnalysis.dimensionLabel, getValue: (row) => row.label },
          { label: 'Documents', getValue: (row) => row.documentCount },
          { label: 'Config (INR)', getValue: (row) => row.CONFIGURATOR.value },
          { label: 'Manual (INR)', getValue: (row) => row.MANUAL.value },
          { label: 'Total (INR)', getValue: (row) => row.totalValue },
          { label: 'Value share (%)', getValue: (row) => row.share },
          { label: 'Cumulative share (%)', getValue: (row) => row.cumulativeShare },
        ],
        rows: paretoAnalysis.entries.map((entry, index) => ({ ...entry, rank: index + 1 })),
      })
    }

    if (materialUsageHeatmap.hasDimension) {
      tables.push({
        sheetName: 'Usage Heatmap',
        title: `${materialUsageHeatmap.dimensionLabel} Usage Heatmap`,
        description: 'Quotation counts and converted INR by group.',
        columns: [
          { label: materialUsageHeatmap.dimensionLabel, getValue: (row) => row.label },
          { label: 'Config quotations', getValue: (row) => row.CONFIGURATOR.count, format: formatCount },
          { label: 'Manual quotations', getValue: (row) => row.MANUAL.count, format: formatCount },
          { label: 'Total quotations', getValue: (row) => row.total.count, format: formatCount },
          { label: 'Config value (INR)', getValue: (row) => row.CONFIGURATOR.inr, format: (value, row) => row.CONFIGURATOR.convertedItems ? formatMoney(value, 'INR') : '—' },
          { label: 'Manual value (INR)', getValue: (row) => row.MANUAL.inr, format: (value, row) => row.MANUAL.convertedItems ? formatMoney(value, 'INR') : '—' },
          { label: 'Total value (INR)', getValue: (row) => row.total.inr, format: (value, row) => row.total.convertedItems ? formatMoney(value, 'INR') : '—' },
        ],
        rows: materialUsageHeatmap.rows,
        footerRow: {
          label: `All ${materialUsageHeatmap.dimensionLabel.toLowerCase()} groups`,
          ...materialUsageHeatmap.totals,
        },
      })
    }

    return tables
  }, [
    activeTrendTableDimension,
    availableTrendTableDimensions,
    filteredComparisonRows,
    groupBy,
    kpis,
    matchingTrendRows,
    materialUsageHeatmap,
    paretoAnalysis,
    trendIntervalLabel,
  ])

  function downloadCsv() {
    const rowsToExport = groupBy === 'trend' ? trendTableRows : reportSummary
    const columns = groupBy === 'trend' ? [
      [activeTrendTableDimension === 'time' ? 'Time bracket' : (availableTrendTableDimensions.find(({ key }) => key === activeTrendTableDimension)?.label ?? 'Group'), (row) => row.label],
      ['Config quotations', (row) => row.CONFIGURATOR.count],
      ['Manual quotations', (row) => row.MANUAL.count],
      ['Config value (INR)', (row) => row.CONFIGURATOR.inr],
      ['Manual value (INR)', (row) => row.MANUAL.inr],
    ] : QUOTATION_BREAKDOWN_COLUMNS
    const blob = new Blob(['\ufeff', makeCsv(rowsToExport, columns)], {
      type: 'text/csv;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${groupBy}-quotation-report.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  async function downloadExcel() {
    const { exportTablesToExcel } = await import('./lib/reportExport')
    await exportTablesToExcel(reportTables, 'quotation-report')
  }

  async function clearLocalData() {
    const confirmed = window.confirm(
      'Clear the saved workbook and all local report data from this browser? This cannot be undone.',
    )
    if (!confirmed) return

    try {
      await clearWorkbookData()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The local data could not be cleared.')
      return
    }

    setRows([])
    setRawDataRows([])
    setRawDataColumns([])
    setSelections({ organizations: [], usages: [], currencies: [] })
    setDatasetType('quotation')
    setSummaryTables(null)
    setDateFrom('')
    setDateTo('')
    setGroupBy('trend')
    setQuery('')
    setOutlierFilter('all')
    setPercentileTail(5)
    setFileInfo(null)
    setStatus('Local workbook data cleared from this browser.')
    setError('')
    setIsReading(false)
    navigate('/')
  }

  function handleDrop(event) {
    event.preventDefault()
    setDragging(false)
    void handleFiles(event.dataTransfer.files)
  }

  async function togglePresentationMode() {
    if (isPresenting) {
      setIsPresenting(false)
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen()
        } catch (caught) {
          setError(
            caught instanceof Error
              ? `Presentation layout ended, but full screen could not close: ${caught.message}`
              : 'Presentation layout ended, but full screen could not close.',
          )
        }
      }
      return
    }

    setIsPresenting(true)
    if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
      try {
        await document.documentElement.requestFullscreen()
      } catch {
        setStatus('Presentation layout is on. Press F11 to fill the screen.')
      }
    } else {
      setStatus('Presentation layout is on. Press F11 to fill the screen.')
    }
  }

  return (
    <div className={`app-shell theme-${theme}${isPresenting ? ' is-presenting' : ''}`}>
      <header className="topbar">
        <div className="brand" aria-label="Quotation Trend Analysis">
          <span className="brand-mark"><Icon name="chart" size={20} /></span>
          <span className="brand-name">Quotation Trend Analysis</span>
        </div>
        <div className="topbar-actions">
          {rows.length > 0 && (
            <>
              <button
                className="button button-outline"
                disabled={isReading || isRestoring}
                onClick={() => inputRef.current?.click()}
                type="button"
              >
                <Icon name="upload" size={16} />
                <span>Replace workbook</span>
              </button>
              <button
                className="button button-danger button-outline"
                disabled={isReading || isRestoring}
                onClick={clearLocalData}
                type="button"
              >
                Clear saved data
              </button>
            </>
          )}
          <button
            aria-checked={theme === 'dark'}
            aria-label={`Dark mode ${theme === 'dark' ? 'on' : 'off'}`}
            className={`theme-switch${theme === 'dark' ? ' is-dark' : ''}`}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            role="switch"
            type="button"
          >
            <Icon name="sun" size={15} />
            <span aria-hidden="true" className="theme-switch-track"><span /></span>
            <Icon name="moon" size={15} />
          </button>
          <div aria-label="Workbook saved locally" className="local-badge" title="Workbook saved locally"><span /> Saved locally</div>
        </div>
      </header>

      <main className={`workspace${location.pathname === '/' ? ' welcome-workspace' : ' compact-workspace'}`}>
        {isRestoring ? (
          <section aria-live="polite" className="panel restore-card">
            Restoring the saved workbook from this browser…
          </section>
        ) : (
          <ReportErrorBoundary key={location.pathname} onBack={() => navigate('/dashboard')}>
          <Routes>
            <Route
              path="/"
              element={
                rows.length ? <Navigate to="/dashboard" replace /> :
                <section
                  className={`welcome-screen ${dragging ? 'is-dragging' : ''}`}
                  onDragEnter={(event) => {
                    event.preventDefault()
                    setDragging(true)
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false)
                  }}
                  onDrop={handleDrop}
                >
                  <div className="welcome-copy">
                    <div className="eyebrow"><span className="eyebrow-line" /> Quotation trend analysis</div>
                    <h1>Explore quotation<br /><span>trends.</span></h1>
                    <p>
                      Upload an SAP quotation workbook to compare Config and Manual trends over time.
                      Your workbook stays in this browser — nothing is sent to a server.
                    </p>
                    <div className="welcome-actions">
                      <button
                        className="button button-primary button-large"
                        disabled={isReading || isRestoring}
                        onClick={() => inputRef.current?.click()}
                        type="button"
                      >
                        <Icon name="upload" size={18} />
                        {isReading ? 'Reading workbook…' : 'Upload workbook'}
                        {!isReading && <Icon name="arrow" size={16} />}
                      </button>
                      <span className="file-note">XLSX format · quotation workbook · saved on this device</span>
                    </div>
                  </div>
                  <div className="upload-card">
                    <div className="upload-illustration">
                      <div className="illustration-sheet">
                        <span className="sheet-fold" />
                        <div className="sheet-grid">
                          <i /><i /><i /><i /><i /><i /><i /><i /><i />
                        </div>
                      </div>
                      <div className="floating-stat stat-one"><span className="stat-dot blue" /> Workbook <strong>SAP</strong></div>
                      <div className="floating-stat stat-two"><span className="stat-dot green" /> Report <strong>Trend analysis</strong></div>
                    </div>
                    <div className="drop-target">
                      <span className="drop-icon"><Icon name="file" size={20} /></span>
                      <span><strong>Drop your workbook here</strong><small>Use the Upload workbook button above to browse</small></span>
                    </div>
                    <div className="requirements">
                      <span>Supported workbook types · detected automatically</span>
                      <div className="workbook-requirement-list">
                        <p>
                          <b>Quotation reports</b>
                          <span>Sales document · Sales Organization · Document Date · Document Currency · Net Value (Header) · Created By, or QUOTATIONNUMBER · SALESORGANIZATION · CREATEDON · CURRENCY · HEADERNETVALUE · CREATEDBY</span>
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              }
            />
            <Route
              path="/dashboard/:chartPage?"
              element={
                rows.length ? (
                  location.pathname === '/dashboard' || !isValidChartPage ? (
                    <Navigate to="/dashboard/trend" replace />
                  ) : (
                  <>
                    <section className="page-heading">
              <div>
                <div className="eyebrow">
                  <span className="eyebrow-line" />
                  {activeChartPage === 'trend' ? 'Time series' : activeChartPage === 'pareto' ? 'Contribution analysis' : 'Usage heatmap'}
                </div>
                <h1>
                  {activeChartPage === 'trend' ? 'Quotation trend analysis' : activeChartPage === 'pareto' ? 'Quotation Pareto analysis' : 'Quotation usage heatmap'}
                </h1>
                <p className="page-subtitle">
                  {dateField === 'documentDate' ? 'Document date' : 'Created on'} · {dateFrom
                    ? dateTo
                      ? `${formatDateLabel(dateFrom)} — ${formatDateLabel(dateTo)}`
                      : `${formatDateLabel(dateFrom)} · single day`
                    : 'All available dates'}
                  {fileInfo && <span className="source-name"><Icon name="file" size={14} />{fileInfo.name}</span>}
                </p>
                <div className="print-filter-summary">
                  <strong>Applied filters:</strong>
                  <span>
                    Date field: {dateField === 'documentDate' ? 'Document date' : 'Created on'}
                  </span>
                  <span>
                    Date range: {dateFrom
                      ? `${formatDateLabel(dateFrom)}${dateTo ? ` — ${formatDateLabel(dateTo)}` : ' (single day)'}`
                      : dateTo
                        ? `Through ${formatDateLabel(dateTo)}`
                        : 'All available dates'}
                  </span>
                  {FILTERS.filter((filter) => options[filter.key]?.length > 0).map((filter) => (
                    <span key={filter.key}>
                      {filter.label}: {summarizeSelectedValues(selections[filter.key] ?? options[filter.key], options[filter.key])}
                    </span>
                  ))}
                  <span>Trend chart series: {trendUsageSelection.map((usage) => usage === 'CONFIGURATOR' ? 'Config' : 'Manual').join(', ') || 'None'}</span>
                  <span>
                    Outlier filter: {({
                      all: 'Include all values',
                      zero: 'Exclude zero-value quotations',
                      iqr: 'Exclude 1.5 IQR outliers',
                      mad: 'Exclude Modified Z-Score (MAD) outliers',
                      percentile: `Percentile range (${percentileTail}%–${100 - percentileTail}%)`,
                    })[outlierFilter]}
                  </span>
                </div>
              </div>
              <div className="heading-actions">
                <button
                  aria-pressed={isPresenting}
                  className={`button ${isPresenting ? 'button-outline' : 'button-primary'} presentation-button`}
                  onClick={() => void togglePresentationMode()}
                  type="button"
                >
                  <Icon name="present" size={16} />
                  {isPresenting ? 'Exit presentation' : 'Present'}
                </button>
                <ReportExportMenu
                  onExportCsv={downloadCsv}
                  onExportExcel={downloadExcel}
                  onExportHtml={async () => {
                    const { exportReportsToHtml } = await import('./lib/reportExport')
                    const materialCodeColumn = rawDataColumns.find((column) => column.key === 'material')
                    const materialDescriptionColumn = rawDataColumns.find((column) => column.key === 'materialDescription')
                    const materialColumn = materialCodeColumn ?? materialDescriptionColumn
                    const itemValueColumn = rawDataColumns.find((column) => column.key === 'netValueItem')
                    return exportReportsToHtml({
                    title: 'Quotation trend analysis',
                    subtitle: `${fileInfo?.name || 'Quotation workbook'} · ${filteredRows.length.toLocaleString('en-IN')} quotations matching the current filters.`,
                    fileName: 'quotation-report',
                    dashboard: {
                      reportTitle: 'Quotation trend analysis',
                      category: 'Quotation analysis',
                      number: 1,
                      kpis: [
                        { label: 'Quotations', value: formatCount(kpis.quotations), description: 'Unique SAP sales documents' },
                        { label: 'Total value · INR', value: formatMoney(kpis.totalInr, 'INR'), description: `${formatCount(kpis.convertedCount)} converted${kpis.currencies.length ? ` · not converted: ${kpis.currencies.join(', ')}` : ''}` },
                        { label: 'Sales organizations', value: formatCount(kpis.organizations), description: 'Distinct organizations in selection' },
                      ],
                      quotationCharts: groupBy === 'trend' ? null : {
                        dimension: CHART_GROUPS.find((group) => group.key === groupBy)?.label,
                        countTotal: formatCount(countTotal),
                        valueTotal: formatMoney(inrTotal, 'INR'),
                        entries: chartEntries.map((entry) => ({
                          label: entry.label,
                          count: entry.count,
                          value: entry.inr,
                          countLabel: formatCount(entry.count),
                          valueLabel: formatMoney(entry.inr, 'INR'),
                        })),
                      },
                      trendCharts: groupBy === 'trend' ? {
                        interval: trendIntervalLabel,
                        percentage: trendMetricMode === 'percent',
                        series: trendSeries.map((item) => ({ ...item, points: item.points.map((point) => ({ ...point, valueLabel: trendMetricMode === 'percent' ? `${point.value.toFixed(1)}%` : formatCount(point.value) })) })),
                        valueSeries: trendValueSeries.map((item) => ({ ...item, points: item.points.map((point) => ({ ...point, valueLabel: Number.isFinite(point.value) ? trendMetricMode === 'percent' ? `${point.value.toFixed(1)}%` : formatMoney(point.value, 'INR') : 'No converted data' })) })),
                        insights: [
                          `Config share of quotations: ${trendInsights.configShare.toFixed(1)}% (${formatCount(trendInsights.config.count)} Config and ${formatCount(trendInsights.manual.count)} Manual).`,
                          `Config share of converted INR value: ${trendInsights.valueShare == null ? 'unavailable' : `${trendInsights.valueShare.toFixed(1)}%`}.`,
                          `Volume difference: ${trendInsights.countDifference > 0 ? '+' : ''}${formatCount(trendInsights.countDifference)} Config minus Manual.`,
                          ...(trendInsights.largestCountGap ? [
                            `Largest ${trendIntervalLabel.toLowerCase()} volume gap: ${trendInsights.largestCountGap.difference > 0 ? 'Config' : 'Manual'} led by ${formatCount(Math.abs(trendInsights.largestCountGap.difference))} in ${trendInsights.largestCountGap.label}.`,
                          ] : []),
                        ],
                      } : null,
                      insights: groupBy === 'trend'
                        ? []
                        : [
                          `${formatCount(kpis.quotations)} unique quotations match the active filters for ${CHART_GROUPS.find((group) => group.key === groupBy)?.label.toLowerCase() ?? 'this report'}.`,
                          `${formatCount(kpis.convertedCount)} quotations (${conversionCoverage.toFixed(1)}%) contribute to converted INR value; the remainder have currencies without a configured rate.`,
                          ...(dominantCountGroup ? [`Highest quotation volume: ${dominantCountGroup.label} with ${formatCount(dominantCountGroup.count)} quotations (${countTotal ? (dominantCountGroup.count / countTotal * 100).toFixed(1) : '0.0'}% of the visible total).`] : []),
                          ...(dominantValueGroup ? [`Highest converted value: ${dominantValueGroup.label} at ${formatMoney(dominantValueGroup.inr, 'INR')}.`] : []),
                        ],
                      decisionHelpers: quotationDecisionHelpers,
                      tableTitle: 'Quotation trend',
                      tableDescription: groupBy === 'trend'
                        ? `${trendTableRows.length.toLocaleString('en-IN')} ${activeTrendTableDimension === 'time' ? trendIntervalLabel.toLowerCase() + ' brackets' : 'groups'} · Config and Manual compared side by side`
                        : `${reportSummary.length.toLocaleString('en-IN')} ${CHART_GROUPS.find((group) => group.key === groupBy)?.label.toLowerCase() ?? 'report'} groups · values include converted INR only.`,
                      rows: groupBy === 'trend' ? trendTableRows : reportSummary,
                      heatmap: materialUsageHeatmap,
                      pareto: { analysis: paretoAnalysis, dimensionKey: activeParetoDimension },
                      snapshot: {
                        type: 'quotations',
                        rows: rows.map((row) => ({ ...row, date: row[dateField] ?? '' })),
                        selections,
                        filterFields: Object.fromEntries([
                          ...FILTERS.map((filter) => [filter.key, filter.rowKey]),
                          ['currencies', 'currency'],
                        ]),
                        filterLabels: Object.fromEntries([
                          ...FILTERS.map((filter) => [filter.key, filter.label]),
                          ['currencies', 'Currency'],
                        ]),
                        dateFrom,
                        dateTo,
                        groupBy,
                        groupByOptions: [
                          { key: 'trend', label: 'Trend analysis' },
                          ...availableTrendTableDimensions.map(({ key, label, codeKey }) => ({
                            key,
                            label,
                            ...(codeKey ? { codeKey } : {}),
                          })),
                        ],
                        trendTableDimension: activeTrendTableDimension,
                        tableDimensions: availableTrendTableDimensions.map(({ key, label, codeKey }) => ({
                          key,
                          label,
                          ...(codeKey ? { codeKey } : {}),
                        })),
                        heatmapDimension: activeHeatmapDimension,
                        heatmapDimensions: availableHeatmapDimensions.map(({ key, label, codeKey }) => ({
                          key,
                          label,
                          ...(codeKey ? { codeKey } : {}),
                        })),
                        materialRows: materialColumn
                          ? rawDataRows.map((row) => ({
                            document: row.document,
                            code: materialCodeColumn ? row.sourceValues?.[materialCodeColumn.sourceIndex] ?? '' : '',
                            description: materialDescriptionColumn ? row.sourceValues?.[materialDescriptionColumn.sourceIndex] ?? '' : '',
                            fallback: row.sourceValues?.[materialColumn.sourceIndex] ?? '',
                            itemValue: itemValueColumn ? row.sourceValues?.[itemValueColumn.sourceIndex] ?? null : null,
                          })).filter((row) => row.document)
                          : [],
                        outlierFilter,
                        percentileTail,
                        trendInterval: activeTrendInterval,
                        trendMetricMode,
                        trendUsageSelection,
                        options,
                      },
                      columns: groupBy === 'trend' ? [
                        { label: activeTrendTableDimension === 'time' ? 'Time bracket' : CHART_GROUPS.find((item) => item.key === activeTrendTableDimension)?.label ?? 'Group', getValue: (row) => row.label },
                        { label: 'Config quotations', getValue: (row) => formatCount(row.CONFIGURATOR.count) },
                        { label: 'Manual quotations', getValue: (row) => formatCount(row.MANUAL.count) },
                        { label: 'Config value (INR)', getValue: (row) => row.CONFIGURATOR.convertedCount ? formatMoney(row.CONFIGURATOR.inr, 'INR') : '—' },
                        { label: 'Manual value (INR)', getValue: (row) => row.MANUAL.convertedCount ? formatMoney(row.MANUAL.inr, 'INR') : '—' },
                      ] : QUOTATION_BREAKDOWN_COLUMNS.map(([label, getValue]) => ({
                        label,
                        getValue,
                      })),
                      rowLink: groupBy === 'trend' ? null : (row) => `${window.location.origin}/dashboard?groupBy=${encodeURIComponent(groupBy)}#${encodeURIComponent(row.label || '')}`,
                      metrics: [],
                    },
                    })
                  }}
                  onPreview={() => setIsPrintPreviewOpen(true)}
                />
              </div>
            </section>

            <nav aria-label="Analytics pages" className="analytics-page-nav">
              {[
                { key: 'trend', label: 'Trend' },
                { key: 'pareto', label: 'Pareto' },
                { key: 'heatmap', label: 'Heatmap' },
              ].map((page) => (
                <button
                  aria-current={activeChartPage === page.key ? 'page' : undefined}
                  className={activeChartPage === page.key ? 'is-active' : ''}
                  key={page.key}
                  onClick={() => {
                    if (page.key === 'trend') setGroupBy('trend')
                    navigate(`/dashboard/${page.key}`)
                  }}
                  type="button"
                >
                  {page.label}
                </button>
              ))}
            </nav>

            <section aria-label="Presentation filters" className="presentation-filters">
              {MASTER_FILTERS.filter((filter) => options[filter.key]?.length).map((filter) => (
                <MultiSelect
                  key={filter.key}
                  label={filter.label}
                  onChange={(values) =>
                    setSelections((current) => ({ ...current, [filter.key]: values }))
                  }
                  options={options[filter.key]}
                  selected={selections[filter.key] ?? options[filter.key]}
                  formatOption={(value) => filter.rowKey === 'sourceCode'
                    ? getSourceCodeLabel(value)
                    : getMasterFilterLabel(filter.masterField, value)}
                />
              ))}
              <label className="outlier-filter">
                <span>Outlier filter</span>
                <select
                  aria-label="Presentation outlier filter"
                  onChange={(event) => setOutlierFilter(event.target.value)}
                  value={outlierFilter}
                >
                  <option value="all">With outlier (include all)</option>
                  <option value="zero">Without 0 value quotations</option>
                  <option value="iqr">Without 1.5 IQR outliers</option>
                  <option value="mad">Without Modified Z-Score (MAD) outliers</option>
                  <option value="percentile">Percentile range</option>
                </select>
                {outlierFilter === 'percentile' && (
                  <span className="percentile-control">
                    <input
                      aria-label="Percent excluded from each percentile tail"
                      max="49"
                      min="0"
                      onChange={(event) => {
                        const value = Number(event.target.value)
                        if (event.target.value !== '' && Number.isFinite(value) && value >= 0 && value <= 49) {
                          setPercentileTail(value)
                        }
                      }}
                      step="0.5"
                      type="number"
                      value={percentileTail}
                    />
                    <span>%</span>
                  </span>
                )}
              </label>
            </section>

            <section aria-label="Dashboard filters" className="panel filter-panel">
              <button
                aria-controls="dashboard-filter-controls"
                aria-expanded={filtersExpanded}
                className="filter-panel-toggle"
                onClick={() => setFiltersExpanded((expanded) => !expanded)}
                type="button"
              >
                <span className="filter-panel-title" role="heading" aria-level="2">
                  <span className="filter-title-mark"><span /><span /><span /></span>
                  <span className="filter-panel-title-copy">
                    <span className="filter-panel-title-text">Filters</span>
                    <span className="filter-panel-title-description">Refine your report</span>
                  </span>
                </span>
                <span className="filter-panel-toggle-action">
                  {filtersExpanded ? 'Hide filters' : 'Show filters'}
                  <span className={`chevron${filtersExpanded ? ' is-open' : ''}`} aria-hidden="true" />
                </span>
              </button>
              <div
                className="filter-controls"
                hidden={!filtersExpanded}
                id="dashboard-filter-controls"
              >
                <div className="date-source-toggle">
                  <span className="date-source-label">Filter charts by</span>
                  <span className={dateField === 'documentDate' ? 'is-active' : ''}>Document date</span>
                  <button
                    aria-checked={dateField === 'createdOn'}
                    aria-label={`Use ${dateField === 'documentDate' ? 'created on' : 'document'} date for filtering and charts`}
                    className="date-source-switch"
                    onClick={() => changeDateField(dateField === 'documentDate' ? 'createdOn' : 'documentDate')}
                    role="switch"
                    type="button"
                  >
                    <span />
                  </button>
                  <span className={dateField === 'createdOn' ? 'is-active' : ''}>Created on</span>
                </div>
                <DateFilterInput
                  label="From"
                  max={bounds.max}
                  min={bounds.min}
                  onChange={setDateFrom}
                  value={dateFrom}
                />
                <DateFilterInput
                  label="To"
                  max={bounds.max}
                  min={bounds.min}
                  onChange={setDateTo}
                  value={dateTo}
                />
                {FILTERS.filter((filter) => options[filter.key]?.length).map((filter) => (
                  <MultiSelect
                    key={filter.key}
                    label={filter.label}
                    onChange={(values) =>
                      setSelections((current) => ({ ...current, [filter.key]: values }))
                    }
                    options={options[filter.key]}
                    selected={selections[filter.key] ?? options[filter.key]}
                    formatOption={
                      filter.rowKey === 'sourceCode'
                        ? getSourceCodeLabel
                        : filter.masterField
                          ? (value) => getMasterFilterLabel(filter.masterField, value)
                          : undefined
                    }
                  />
                ))}
                {groupBy === 'trend' && (
                  <MultiSelect
                    label="Trend chart series"
                    onChange={(values) => setTrendUsageSelection(values)}
                    options={['CONFIGURATOR', 'MANUAL'].filter((usage) => options.usages.includes(usage))}
                    selected={trendUsageSelection.filter((usage) => options.usages.includes(usage))}
                  />
                )}
                {groupBy === 'trend' && (
                  <label className="outlier-filter trend-interval-control">
                    <span>Time bracket</span>
                    <select aria-label="Time bracket" onChange={(event) => setTrendInterval(event.target.value)} value={activeTrendInterval}>
                      {availableTrendIntervals.map((interval) => <option disabled={interval.disabled} key={interval.key} value={interval.key}>
                        {interval.label}{interval.disabled ? ` (requires ${interval.minimumDays}+ days)` : ''}
                      </option>)}
                    </select>
                    <small>Suggested: {TREND_INTERVALS.find((interval) => interval.key === recommendedTrendInterval)?.label.toLowerCase()} for {trendSpanDays ? `${formatCount(trendSpanDays)} days of dated data` : 'the available dates'}.</small>
                  </label>
                )}
                <label className="outlier-filter">
                  <span>Outlier filter</span>
                  <select
                    aria-label="Outlier filter"
                    onChange={(event) => setOutlierFilter(event.target.value)}
                    value={outlierFilter}
                  >
                    <option value="all">With outlier (include all)</option>
                    <option value="zero">Without 0 value quotations</option>
                    <option value="iqr">Without 1.5 IQR outliers</option>
                    <option value="mad">Without Modified Z-Score (MAD) outliers</option>
                    <option value="percentile">Percentile range</option>
                  </select>
                  {outlierFilter === 'percentile' && (
                    <span className="percentile-control">
                      <input
                        aria-label="Percent excluded from each percentile tail"
                        max="49"
                        min="0"
                        onChange={(event) => {
                          const value = Number(event.target.value)
                          if (event.target.value !== '' && Number.isFinite(value) && value >= 0 && value <= 49) {
                            setPercentileTail(value)
                          }
                        }}
                        step="0.5"
                        type="number"
                        value={percentileTail}
                      />
                      <span>%</span>
                    </span>
                  )}
                </label>
                <div className="filter-footer">
                  <div aria-live="polite" className="filter-feedback">
                    {dateError ? (
                      <span className="error-inline">{dateError}</span>
                    ) : (
                      <span>{formatCount(filteredRows.length)} quotations in view</span>
                    )}
                    {outlierFilter !== 'all' && !dateError && (
                      <span>
                        {formatCount(selectedRows.length - filteredRows.length)} quotation(s) excluded
                        {outlierFilter === 'iqr'
                          ? ' · 1.5×IQR per currency'
                          : outlierFilter === 'mad'
                            ? ' · Modified Z-Score, 3.5 cutoff per currency'
                            : ' · zero value'}
                      </span>
                    )}
                    {outlierFilter === 'percentile' && !dateError && (
                      <span className="percentile-range">
                        Excluded below {percentileTail}th / above {100 - percentileTail}th percentile
                        {percentileRangeSummary ? ` · value range: ${percentileRangeSummary}` : ''}
                      </span>
                    )}
                    {!dateError && !dateTo && dateFrom && <span className="single-day-hint">Blank To date shows one day</span>}
                  </div>
                  <button className="reset-button" onClick={resetFilters} type="button">
                    <Icon name="close" size={14} /> Reset
                  </button>
                </div>
              </div>
            </section>

            <section aria-label="Quotation totals" className="kpi-grid">
              <article className="panel kpi-card">
                <div className="kpi-topline"><span>Quotations</span><span className="kpi-icon kpi-blue"><Icon name="file" /></span></div>
                <strong>{formatCount(kpis.quotations)}</strong>
                <small>Unique SAP sales documents</small>
                <div className="kpi-accent accent-blue" />
              </article>
              <article className="panel kpi-card">
                <div className="kpi-topline"><span>Total value · INR</span><span className="kpi-icon kpi-green">₹</span></div>
                <strong title={`₹${kpis.totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}>
                  {formatMoney(kpis.totalInr, 'INR')}
                </strong>
                <small>
                  {formatCount(kpis.convertedCount)} converted
                  {kpis.currencies.length > 0 && ` · not converted: ${kpis.currencies.join(', ')}`}
                </small>
                <div className="kpi-accent accent-green" />
              </article>
              <article className="panel kpi-card">
                <div className="kpi-topline"><span>Sales organizations</span><span className="kpi-icon kpi-violet"><Icon name="chart" /></span></div>
                <strong>{formatCount(kpis.organizations)}</strong>
                <small>Distinct organizations in selection</small>
                <div className="kpi-accent accent-violet" />
              </article>
            </section>
            {activeChartPage === 'pareto' && <section aria-label="Pareto analysis" className="pareto-grid">
              <ParetoDashboard
                analysis={paretoAnalysis}
                dimensionKey={activeParetoDimension}
                dimensions={availableParetoDimensions}
                onDimensionChange={setParetoDimension}
              />
            </section>}
            {activeChartPage === 'heatmap' && <MaterialUsageHeatmap
              data={materialUsageHeatmap}
              dimensionKey={activeHeatmapDimension}
              dimensions={availableHeatmapDimensions}
              onDimensionChange={setHeatmapDimension}
            />}
            {activeChartPage === 'trend' && (groupBy === 'trend' ? (
              <>
                <section aria-label="Quotation trends" className="charts-section trend-section">
                  <div className="section-heading">
                    <div><h2>Quotation activity over time</h2><p>{trendIntervalLabel} totals for the active report filters</p></div>
                    <div className="trend-header-actions">
                      <div aria-label="Trend chart measure" className="trend-measure-toggle" role="group">
                        <button aria-pressed={trendMetricMode === 'count'} className={trendMetricMode === 'count' ? 'is-active' : ''} onClick={() => setTrendMetricMode('count')} type="button">Raw numbers</button>
                        <button aria-pressed={trendMetricMode === 'percent'} className={trendMetricMode === 'percent' ? 'is-active' : ''} onClick={() => setTrendMetricMode('percent')} type="button">Percent share</button>
                      </div>
                      <span className="result-pill">{formatCount(trendRows.length)} time brackets</span>
                    </div>
                  </div>
                  <div className="trend-chart-grid">
                    <UsageTrendChart
                      formatValue={trendMetricMode === 'percent' ? (value) => `${value.toFixed(0)}%` : (value) => formatCount(value)}
                      series={trendSeries}
                      transitionName="quotation-volume-chart"
                      wholeNumberScale={trendMetricMode === 'count'}
                      title={trendMetricMode === 'percent' ? 'Config vs Manual share' : 'Quotation volume'}
                      subtitle={trendMetricMode === 'percent'
                        ? `Percentage of quotations in each ${trendIntervalLabel.toLowerCase()} bracket`
                        : 'Compare Config and Manual quotation counts in each time bracket'}
                    />
                    <UsageTrendChart
                      currencyScale={trendMetricMode !== 'percent'}
                      formatValue={trendMetricMode === 'percent' ? (value) => `${value.toFixed(0)}%` : (value) => formatMoney(value, 'INR')}
                      series={trendValueSeries}
                      transitionName="converted-quotation-value-chart"
                      title={trendMetricMode === 'percent' ? 'Config vs Manual value share' : 'Converted quotation value'}
                      subtitle={trendMetricMode === 'percent'
                        ? `Percentage of converted INR value in each ${trendIntervalLabel.toLowerCase()} bracket`
                        : 'Compare converted INR value for Config and Manual quotations'}
                    />
                  </div>
                </section>
                <section className="trend-insights-grid" aria-label="Config and Manual insights">
                  <article className="panel trend-insight-card"><span>Config share of quotations</span><strong>{trendInsights.configShare.toFixed(1)}%</strong><small>{formatCount(trendInsights.config.count)} Config · {formatCount(trendInsights.manual.count)} Manual</small></article>
                  <article className="panel trend-insight-card"><span>Config share of converted value</span><strong>{trendInsights.valueShare == null ? '—' : `${trendInsights.valueShare.toFixed(1)}%`}</strong><small>{trendInsights.config.convertedCount ? formatMoney(trendInsights.config.inr, 'INR') : 'No Config conversions'} · {trendInsights.manual.convertedCount ? formatMoney(trendInsights.manual.inr, 'INR') : 'No Manual conversions'}</small></article>
                  <article className="panel trend-insight-card"><span>Volume difference</span><strong>{trendInsights.countDifference > 0 ? '+' : ''}{formatCount(trendInsights.countDifference)}</strong><small>Config minus Manual across the selected time range</small></article>
                </section>
                <section className="panel table-panel trend-table-panel">
                  <div className="table-heading">
                    <div>
                      <h2>Trend data</h2>
                      <p>{activeTrendTableDimension === 'time'
                        ? `One row per ${trendIntervalLabel.toLowerCase()} bracket`
                        : `One row per ${CHART_GROUPS.find((item) => item.key === activeTrendTableDimension)?.label.toLowerCase() ?? 'selected field'}`}</p>
                    </div>
                    <div className="table-tools">
                      <label className="trend-table-dimension">
                        <span>Group table by</span>
                        <select
                          aria-label="Group trend table by"
                          onChange={(event) => {
                            setTrendTableDimension(event.target.value)
                            setTrendTableSearch('')
                            setVisibleTrendCount(100)
                            setTrendSort({ key: 'key', direction: 'asc' })
                          }}
                          value={activeTrendTableDimension}
                        >
                          <option value="time">Time bracket</option>
                          {availableTrendTableDimensions.map((dimension) => (
                            <option key={dimension.key} value={dimension.key}>{dimension.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="summary-key-search">
                        <span className="sr-only">Search trend table groups</span>
                        <input
                          aria-label="Search trend table groups"
                          onChange={(event) => {
                            setTrendTableSearch(event.target.value)
                            setVisibleTrendCount(100)
                          }}
                          placeholder="Search groups"
                          type="search"
                          value={trendTableSearch}
                        />
                      </label>
                      <span className="result-pill">
                        {formatCount(matchingTrendRows.length)} {activeTrendTableDimension === 'time' ? 'brackets' : 'groups'}
                      </span>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead><tr>{[
                        ['key', activeTrendTableDimension === 'time' ? 'Time bracket' : CHART_GROUPS.find((item) => item.key === activeTrendTableDimension)?.label ?? 'Group', false],
                        ['configCount', 'Config quotations', true],
                        ['manualCount', 'Manual quotations', true],
                        ['configValue', 'Config value (INR)', true],
                        ['manualValue', 'Manual value (INR)', true],
                      ].map(([key, label, numeric]) => <th className={numeric ? 'align-right' : ''} key={key}>
                        <button aria-label={`Sort ${label} ${trendSort.key === key && trendSort.direction === 'asc' ? 'descending' : 'ascending'}`} className="sort-header" onClick={() => setTrendSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }))} type="button">
                          {label}<span className="sort-indicator">{trendSort.key === key ? (trendSort.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                        </button>
                      </th>)}</tr></thead>
                      <tbody>
                        {visibleTrendRows.map((point) => <tr key={point.key}><td>{point.label}</td><td className="align-right">{formatCount(point.CONFIGURATOR.count)}</td><td className="align-right">{formatCount(point.MANUAL.count)}</td><td className="align-right">{point.CONFIGURATOR.convertedCount ? formatMoney(point.CONFIGURATOR.inr, 'INR') : '—'}</td><td className="align-right">{point.MANUAL.convertedCount ? formatMoney(point.MANUAL.inr, 'INR') : '—'}</td></tr>)}
                        {!matchingTrendRows.length && <tr><td className="empty-table" colSpan="5">No quotations match these filters.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  {visibleTrendRows.length < matchingTrendRows.length && (
                    <div className="table-more">
                      <span>Showing {formatCount(visibleTrendRows.length)} of {formatCount(matchingTrendRows.length)} groups</span>
                      <button className="button button-outline" onClick={() => setVisibleTrendCount((count) => count + 100)} type="button">Show 100 more</button>
                    </div>
                  )}
                  <div className="table-footer">
                    <span><i className="footer-dot" />
                      {activeTrendTableDimension === 'time'
                        ? 'Date brackets use the selected calendar interval'
                        : 'Each quotation is counted once in its selected field group'}
                    </span>
                    <span>{formatCount(filteredRows.length)} quotations in view</span>
                  </div>
                </section>
              </>
            ) : <section className="charts-section">
              <div className="section-heading">
                <div><h2>Trend analysis</h2><p>{TREND_REPORT.description}</p></div>
              </div>
              <div className="chart-grid" aria-busy="false" aria-live="polite">
                <PieChart
                  entries={chartEntries}
                  groupLabel={CHART_GROUPS.find((group) => group.key === groupBy)?.label}
                  metric="count"
                />
                <PieChart
                  entries={chartEntries}
                  groupLabel={CHART_GROUPS.find((group) => group.key === groupBy)?.label}
                  metric="value"
                />
              </div>
            </section>)}

            {activeChartPage === 'trend' && groupBy !== 'trend' && <section className="panel table-panel">
              <div className="table-heading">
                <div><h2>Config vs Manual comparison</h2><p>{CHART_GROUPS.find((group) => group.key === groupBy)?.label} · quotation count and header value</p></div>
                <div className="table-tools">
                    <label className="summary-key-search">
                      <span className="sr-only">Search {CHART_GROUPS.find((group) => group.key === groupBy)?.label} summary</span>
                      <input aria-label={`Search ${CHART_GROUPS.find((group) => group.key === groupBy)?.label} summary`} onChange={(event) => {
                        setComparisonSearch(event.target.value)
                        setVisibleComparisonCount(50)
                      }} placeholder={`Search ${CHART_GROUPS.find((group) => group.key === groupBy)?.label.toLowerCase()}`} type="search" value={comparisonSearch} />
                    </label>
                    <span className="result-pill">{formatCount(visibleComparisonRows.length)} shown</span>
                </div>
              </div>
              <div className="table-scroll"><table>
                <thead><tr>{[
                  ['label', CHART_GROUPS.find((group) => group.key === groupBy)?.label ?? 'Report group', false],
                  ['configCount', 'Config quotations', true],
                  ['manualCount', 'Manual quotations', true],
                  ['configValue', 'Config value (INR)', true],
                  ['manualValue', 'Manual value (INR)', true],
                ].map(([key, label, numeric]) => <th className={numeric ? 'align-right' : ''} key={key}>
                  <button aria-label={`Sort ${label} ${comparisonSort.key === key && comparisonSort.direction === 'asc' ? 'descending' : 'ascending'}`} className="sort-header" onClick={() => setComparisonSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }))} type="button">
                    {label}<span className="sort-indicator">{comparisonSort.key === key ? (comparisonSort.direction === 'asc' ? '↑' : '↓') : '↕'}</span>
                  </button>
                </th>)}</tr></thead>
                <tbody>{visibleComparisonRows.map((entry) => (
                  <tr key={entry.label}><td>{entry.label}</td><td className="align-right">{formatCount(entry.CONFIGURATOR.count)}</td><td className="align-right">{formatCount(entry.MANUAL.count)}</td><td className="align-right">{formatMoney(entry.CONFIGURATOR.inr, 'INR')}</td><td className="align-right">{formatMoney(entry.MANUAL.inr, 'INR')}</td></tr>
                ))}{!visibleComparisonRows.length && <tr><td className="empty-table" colSpan="5">No quotations match these filters.</td></tr>}</tbody>
              </table></div>
              {visibleComparisonCount < filteredComparisonRows.length && <div className="table-more"><span>Showing {formatCount(visibleComparisonRows.length)} of {formatCount(filteredComparisonRows.length)} groups</span><button className="button button-outline" onClick={() => setVisibleComparisonCount((count) => count + 50)} type="button">Show 50 more</button></div>}
            </section>}

            {activeChartPage === 'trend' && <ReportInsightsSummary
              reportTitle="Quotation trend analysis"
              chartRules={groupBy === 'trend'
                ? [
                  `The trend charts use ${trendIntervalLabel.toLowerCase()} date buckets and compare Config with Manual quotations.`,
                  'Switch the volume chart between raw counts and Config/Manual percentage share within each time bracket; value charts sum INR conversions.',
                  'Config share and volume difference use the filtered time-series totals; value share uses converted INR totals only.',
                  'Every time bucket remains plotted; date labels are shortened and spaced to fit the chart width. Outlier thresholds are 1.5 × IQR, Modified Z-Score 3.5, or the selected percentile tails, calculated per currency.',
                ]
                : [
                  `Charts group the filtered quotations by ${CHART_GROUPS.find((group) => group.key === groupBy)?.label ?? groupBy}.`,
                  'Count charts show unique sales documents; value charts show converted INR amounts and omit unconverted currencies.',
                  'Pie percentages use the visible chart total as their denominator; value charts show converted INR and exclude currencies without a configured rate.',
                  'Outlier thresholds are 1.5 × IQR, Modified Z-Score 3.5, or the selected percentile tails, calculated per currency.',
                ]}
              insights={groupBy === 'trend'
                ? [
                  `Config represents ${trendInsights.configShare.toFixed(1)}% of filtered quotations (${formatCount(trendInsights.config.count)} Config and ${formatCount(trendInsights.manual.count)} Manual).`,
                  `Config minus Manual volume: ${trendInsights.countDifference > 0 ? '+' : ''}${formatCount(trendInsights.countDifference)} quotations.`,
                  `Config share of converted value: ${trendInsights.valueShare == null ? 'unavailable' : `${trendInsights.valueShare.toFixed(1)}%`}.`,
                  ...(trendInsights.largestCountGap ? [
                    `Largest ${trendIntervalLabel.toLowerCase()} volume gap: ${trendInsights.largestCountGap.difference > 0 ? 'Config' : 'Manual'} led by ${formatCount(Math.abs(trendInsights.largestCountGap.difference))} in ${trendInsights.largestCountGap.label}.`,
                  ] : []),
                ]
                : [
                  `${formatCount(kpis.quotations)} unique quotations match the active filters for ${CHART_GROUPS.find((group) => group.key === groupBy)?.label.toLowerCase() ?? 'this report'}.`,
                  `${formatCount(kpis.convertedCount)} quotations (${conversionCoverage.toFixed(1)}%) contribute to converted INR value; currencies without a configured rate are excluded.`,
                  ...(dominantCountGroup ? [`Highest quotation volume: ${dominantCountGroup.label} with ${formatCount(dominantCountGroup.count)} quotations (${countTotal ? (dominantCountGroup.count / countTotal * 100).toFixed(1) : '0.0'}% of the visible total).`] : ['No report groups are available for the current filters.']),
                  ...(dominantValueGroup ? [`Highest converted value: ${dominantValueGroup.label} at ${formatMoney(dominantValueGroup.inr, 'INR')}.`] : []),
                ]}
              decisionHelpers={quotationDecisionHelpers}
              kpis={[
                { label: 'Quotations', definition: 'Count of unique SAP sales documents after the active date, organization, usage, currency, and outlier filters.' },
                { label: 'Total value · INR', definition: 'Sum of net header values converted to INR using configured rates; unconverted currencies are excluded and listed on the KPI.' },
                { label: 'Sales organizations', definition: 'Distinct sales organizations among the filtered quotations.' },
              ]}
            />}
                  </>
                  )
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route path="*" element={<Navigate to={rows.length ? '/dashboard/trend' : '/'} replace />} />
          </Routes>
          </ReportErrorBoundary>
        )}

        {(status || error) && (
          <div aria-live={error ? 'assertive' : 'polite'} className={`toast ${error ? 'toast-error' : status === 'Saved workbook restored from this browser.' ? 'toast-info' : ''}`} role={error ? 'alert' : 'status'}>
            <span className="toast-icon"><Icon name={error ? 'close' : status === 'Saved workbook restored from this browser.' ? 'info' : 'check'} size={15} /></span>
            <span>{error || status}</span>
            <button aria-label={error ? 'Dismiss error notification' : 'Dismiss notification'} onClick={() => error ? setError('') : setStatus('')} type="button"><Icon name="close" size={14} /></button>
          </div>
        )}

      </main>

      <footer className="app-footer">
        <span>© {new Date().getFullYear()} Quotation Trend Analysis</span>
        <span>Your workbook stays in this browser.</span>
      </footer>

      <input
        aria-label="Upload an XLSX workbook"
        className="visually-hidden"
        onChange={(event) => void handleFiles(event.target.files)}
        ref={inputRef}
        type="file"
      />
      <PrintPreviewDialog
        onClose={() => setIsPrintPreviewOpen(false)}
        open={isPrintPreviewOpen}
        tables={reportTables}
      />
      {showBackToTop && <button
        aria-label="Back to top"
        className="back-to-top"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        title="Back to top"
        type="button"
      >
        <span aria-hidden="true">↑</span>
      </button>}
    </div>
  )
}

export default App
