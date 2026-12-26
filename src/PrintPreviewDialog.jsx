import { useEffect, useRef, useState } from 'react'

const PREVIEW_STYLES = `
  html, body { margin: 0; min-height: 100%; background: #e7e9ed; }
  body { padding: 24px; box-sizing: border-box; }
  @page { size: A4 landscape; margin: 0; }
  .print-preview-pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 24px;
    min-width: 100%;
  }
  .print-preview-page-chart-grid {
    display: grid !important;
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    align-items: start;
    gap: 8px !important;
    margin-bottom: 8px;
  }
  .print-preview-page {
    position: relative;
    width: 1123px;
    min-height: 794px;
    flex: 0 0 auto;
    box-sizing: border-box;
    padding: 26px;
    overflow: visible;
    background: #fff;
    box-shadow: 0 2px 14px rgb(0 0 0 / 18%);
  }
  .print-preview-page-number {
    position: absolute;
    right: 26px;
    bottom: 14px;
    color: #777;
    font: 12px sans-serif;
  }
  .print-preview-page-content {
    width: 1071px;
    min-height: 742px;
    overflow: visible;
    background: #fff;
    color-scheme: light;
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
  .print-preview-page-content,
  .print-preview-page-content * {
    max-height: none !important;
    overflow: visible !important;
  }
  .print-data-table {
    margin: 0;
    padding: 14px;
    color: #111 !important;
    background: #fff !important;
    box-shadow: none !important;
  }
  .print-data-table h2 {
    margin: 0 0 4px;
    color: #111;
    font: 700 16px/1.3 sans-serif;
  }
  .print-data-table p {
    margin: 0 0 10px;
    color: #555;
    font: 11px/1.4 sans-serif;
  }
  .print-data-table table {
    width: 100%;
    border-collapse: collapse;
    table-layout: auto;
    font: 9px/1.35 sans-serif;
  }
  .print-data-table th,
  .print-data-table td {
    padding: 4px 5px;
    border: 1px solid #d5d8dd;
    color: #111;
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  .print-data-table th {
    background: #f0f2f5;
    font-weight: 700;
  }
  .print-data-table tfoot td {
    background: #f7f8fa;
    font-weight: 700;
  }
  .print-preview-scaled-shell {
    width: 1275px !important;
    zoom: 0.84;
    transform-origin: top left;
  }
  .app-shell, .app-shell.theme-dark {
    color-scheme: light !important;
    --ui-canvas: #f7f4ee !important;
    --ui-card: #fdfbf7 !important;
    --ui-card-soft: #efe9df !important;
    --ui-border: #e7e1d7 !important;
    --ui-accent: #914a2d !important;
    --ui-accent-strong: #743a24 !important;
    --ui-accent-ink: #fdfbf7 !important;
    --ui-accent-text: #743a24 !important;
    --ui-accent-soft: #efe9df !important;
    --chart-accent: #3455a6 !important;
    --chart-secondary: #ba6037 !important;
    --ui-shadow: 0 8px 24px rgba(31, 27, 22, 0.06) !important;
    --page: #fff;
    --surface: #fff;
    --surface-soft: #f3f4f6;
    --text: #222;
    --text-strong: #111;
    --muted: #555;
    --border: #d3d5d8;
    --border-strong: #aeb2b8;
    --blue: #914a2d;
    --blue-dark: #743a24;
    --green: #526b55;
    --purple: #776b5a;
    --red: #b42318;
    --shadow: var(--ui-shadow);
    width: 100% !important;
    min-height: 0 !important;
    padding: 0 !important;
    color: #111 !important;
    background: #fff !important;
  }
  .workspace, .app-shell.is-presenting .workspace {
    width: 100% !important;
    min-height: 0 !important;
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    background: #fff !important;
  }
  .topbar, .app-footer, .heading-actions,
  .filter-panel, .theme-menu,
  .local-badge, .chart-controls {
    display: none !important;
  }
  .app-shell.is-presenting .table-panel {
    display: block !important;
  }
  .app-shell.is-presenting .table-panel .table-tools,
  .app-shell.is-presenting .table-panel .table-more,
  .app-shell.is-presenting .table-panel .table-footer {
    display: none !important;
  }
  .app-shell.is-presenting .material-usage-heatmap {
    margin: 0 0 12px !important;
  }
  .app-shell.is-presenting .material-usage-heatmap table {
    min-width: 0 !important;
    width: 100%;
    table-layout: fixed;
    font-size: 8px;
  }
  .app-shell.is-presenting .material-usage-heatmap th,
  .app-shell.is-presenting .material-usage-heatmap td {
    padding: 4px;
  }
  .app-shell.is-presenting .material-usage-heatmap th:first-child {
    width: 16%;
  }
  .app-shell.is-presenting .material-heatmap-cell {
    min-width: 0 !important;
  }
  .app-shell.is-presenting .material-heatmap-cell small {
    max-width: none;
    font-size: 7px;
  }
  .print-heatmap-table {
    table-layout: fixed !important;
  }
  .print-heatmap-table th,
  .print-heatmap-table td {
    min-width: 0 !important;
    padding: 5px 4px !important;
  }
  .print-heatmap-table .print-heatmap-label {
    width: 18%;
  }
  .print-heatmap-cell strong {
    display: block;
  }
  .print-heatmap-cell small {
    display: block;
    margin-top: 3px;
    color: #555;
    font-size: 7px;
  }
  .app-shell.is-presenting .presentation-filters { display: flex !important; }
  .print-filter-summary { display: flex !important; }
  .page-heading { align-items: center !important; margin: 0 0 14px !important; }
  .page-heading h1 { margin: 4px 0 !important; font-size: 30px !important; }
  .app-shell.is-presenting .workspace {
    width: 100% !important;
    min-height: 0 !important;
    padding: 0 !important;
  }
  .app-shell.is-presenting .kpi-grid {
    gap: 12px !important;
    margin: 12px 0 18px !important;
  }
  .app-shell.is-presenting .kpi-card {
    min-height: 0 !important;
    padding: 14px !important;
  }
  .app-shell.is-presenting .kpi-card > strong {
    margin-top: 10px !important;
    font-size: 30px !important;
  }
  .app-shell.is-presenting .pie-panel {
    min-height: 0 !important;
    padding: 14px !important;
  }
  .app-shell.is-presenting .pie-content {
    gap: 14px !important;
  }
  .app-shell.is-presenting .pie-legend-item {
    padding: 7px 8px !important;
  }
  .app-shell.is-presenting .pie-legend {
    gap: 5px !important;
  }
  .app-shell.is-presenting .chart-panel:not(.pie-panel) {
    padding: 12px !important;
  }
  .app-shell.is-presenting .bar-list {
    gap: 10px !important;
  }
  .app-shell.is-presenting .bar-track {
    height: 7px !important;
  }
  .print-preview-page-chart-grid > * {
    min-height: 0 !important;
    height: auto !important;
  }
  .panel, .chart-panel {
    color: #111 !important;
    background: #fff !important;
    box-shadow: none !important;
  }
  @media print {
    html, body {
      width: 1123px;
      height: auto;
      min-height: 0;
      padding: 0;
      background: #fff;
    }
    .print-preview-pages {
      align-items: flex-start;
      gap: 0;
      min-width: 0;
    }
    .print-preview-page {
      margin: 0;
      box-shadow: none;
      break-after: page;
      page-break-after: always;
    }
    .print-preview-page:last-child {
      break-after: auto;
      page-break-after: auto;
    }
    .print-preview-page-number { display: none; }
    .app-shell.is-presenting .presentation-filters,
    .print-filter-summary { display: none !important; }
  }
`

function getPrintUnits(contentRoot, previewDocument) {
  return [...contentRoot.children]
    .filter((element) => previewDocument.defaultView.getComputedStyle(element).display !== 'none')
    .flatMap((element) => {
      if (!element.matches('.charts-section')) {
        return [{ element, type: 'normal' }]
      }

      const heading = element.querySelector('.section-heading')
      const chartGrid = element.querySelector('.trend-chart-grid, .chart-grid')
      const charts = chartGrid ? [...chartGrid.children] : []
      return [
        ...(heading ? [{ element: heading, type: 'normal' }] : []),
        ...Array.from({ length: Math.ceil(charts.length / 2) }, (_, index) => ({
          elements: charts.slice(index * 2, index * 2 + 2),
          type: 'chart-row',
          gridClassName: chartGrid.className,
        })),
      ]
    })
}

function getLightShellClassName(sourceShell) {
  return [...sourceShell.classList]
    .filter((className) => className !== 'theme-dark')
    .join(' ')
}

function getTablePrintUnits(tables, previewDocument, measureWorkspace, contentHeight) {
  const units = []

  for (const table of tables) {
    const sourceRows = table.rows.length ? table.rows : [null]
    let start = 0
    let rowLimit = table.sheetName === 'Usage Heatmap' ? 8 : 18
    let pageIndex = 0

    while (start < sourceRows.length) {
      const rows = sourceRows.slice(start, start + rowLimit)
      const page = previewDocument.createElement('section')
      page.className = 'panel print-data-table'
      const heading = previewDocument.createElement('h2')
      heading.textContent = `${table.title}${pageIndex ? ' (continued)' : ''}`
      page.appendChild(heading)
      if (table.description && pageIndex === 0) {
        const description = previewDocument.createElement('p')
        description.textContent = table.description
        page.appendChild(description)
      }

      const outputTable = previewDocument.createElement('table')
      const head = outputTable.createTHead()
      const headerRow = head.insertRow()
      for (const column of table.columns) {
        const cell = previewDocument.createElement('th')
        cell.textContent = column.label
        headerRow.appendChild(cell)
      }
      const body = outputTable.createTBody()
      for (const row of rows) {
        const outputRow = body.insertRow()
        if (!row) {
          const cell = outputRow.insertCell()
          cell.colSpan = table.columns.length
          cell.textContent = 'No rows match the active filters.'
          continue
        }
        for (const column of table.columns) {
          const cell = outputRow.insertCell()
          const value = column.getValue(row)
          cell.textContent = String(column.format ? column.format(value, row) : value ?? '')
        }
      }
      if (start + rows.length >= sourceRows.length && table.footerRow) {
        const foot = outputTable.createTFoot()
        const footerRow = foot.insertRow()
        for (const column of table.columns) {
          const cell = footerRow.insertCell()
          const value = column.getValue(table.footerRow)
          cell.textContent = String(column.format ? column.format(value, table.footerRow) : value ?? '')
        }
      }
      page.appendChild(outputTable)
      measureWorkspace.appendChild(page)
      const pageHeight = page.getBoundingClientRect().height
      page.remove()

      if (pageHeight > contentHeight && rowLimit > 1) {
        rowLimit = Math.max(1, Math.floor(rowLimit / 2))
        continue
      }

      units.push({ element: page, type: 'normal' })
      start += rows.length
      pageIndex += 1
    }
  }

  return units
}

function getHeatmapPrintUnits(table, previewDocument, measureWorkspace, contentHeight) {
  if (!table) return []

  const units = []
  const sourceRows = table.rows.length ? table.rows : [null]
  let start = 0
  let rowLimit = 8
  let pageIndex = 0

  while (start < sourceRows.length) {
    const rows = sourceRows.slice(start, start + rowLimit)
    const page = previewDocument.createElement('section')
    page.className = 'panel print-data-table'
    const heading = previewDocument.createElement('h2')
    heading.textContent = `${table.title}${pageIndex ? ' (continued)' : ''}`
    page.appendChild(heading)
    if (table.description && pageIndex === 0) {
      const description = previewDocument.createElement('p')
      description.textContent = table.description
      page.appendChild(description)
    }

    const outputTable = previewDocument.createElement('table')
    outputTable.className = 'print-heatmap-table'
    const head = outputTable.createTHead()
    const metricRow = head.insertRow()
    const labelHead = previewDocument.createElement('th')
    labelHead.className = 'print-heatmap-label'
    labelHead.rowSpan = 2
    labelHead.textContent = table.columns[0].label
    metricRow.appendChild(labelHead)
    const countHead = previewDocument.createElement('th')
    countHead.colSpan = 3
    countHead.textContent = 'Quotation count'
    metricRow.appendChild(countHead)
    const valueHead = previewDocument.createElement('th')
    valueHead.colSpan = 3
    valueHead.textContent = 'Converted value (INR)'
    metricRow.appendChild(valueHead)

    const seriesRow = head.insertRow()
    ;['Config', 'Manual', 'Total', 'Config', 'Manual', 'Total'].forEach((label) => {
      const cell = previewDocument.createElement('th')
      cell.textContent = label
      seriesRow.appendChild(cell)
    })

    const body = outputTable.createTBody()
    for (const row of rows) {
      const outputRow = body.insertRow()
      if (!row) {
        const cell = outputRow.insertCell()
        cell.colSpan = 7
        cell.textContent = 'No rows match the active filters.'
        continue
      }

      const labelCell = outputRow.insertCell()
      labelCell.textContent = table.columns[0].getValue(row)

      const countValues = [
        ['CONFIGURATOR', row.CONFIGURATOR.count],
        ['MANUAL', row.MANUAL.count],
        ['total', row.total.count],
      ]
      const countTotals = table.footerRow?.CONFIGURATOR?.count
        ?? table.footerRow?.total?.count
        ?? countValues.reduce((sum, [, value]) => sum + (Number(value) || 0), 0)

      countValues.forEach(([key, value], index) => {
        const cell = outputRow.insertCell()
        cell.className = 'print-heatmap-cell'
        const shade = index === 2 ? '#eef1f4' : key === 'CONFIGURATOR' ? '#3455a6' : '#ba6037'
        const share = countTotals ? Math.min(1, Math.abs(value / countTotals)) : 0
        cell.style.backgroundColor = index === 2
          ? shade
          : `rgba(${key === 'CONFIGURATOR' ? '52,85,166' : '186,96,55'}, ${0.06 + share * 0.25})`
        const strong = previewDocument.createElement('strong')
        strong.textContent = table.columns[index + 1].format(value, row)
        const small = previewDocument.createElement('small')
        small.textContent = row.total.count ? `${((value / row.total.count) * 100).toFixed(1)}% of group` : '—'
        cell.append(strong, small)
      })

      const valueValues = [
        ['CONFIGURATOR', row.CONFIGURATOR.inr, row.CONFIGURATOR.convertedItems],
        ['MANUAL', row.MANUAL.inr, row.MANUAL.convertedItems],
        ['total', row.total.inr, row.total.convertedItems],
      ]
      valueValues.forEach(([key, value, converted], index) => {
        const cell = outputRow.insertCell()
        cell.className = 'print-heatmap-cell'
        const totalValue = key === 'total'
          ? table.footerRow?.total?.inr
          : table.footerRow?.[key]?.inr
        const share = totalValue ? Math.min(1, Math.abs(value / totalValue)) : 0
        cell.style.backgroundColor = index === 2
          ? '#eef1f4'
          : `rgba(${key === 'CONFIGURATOR' ? '52,85,166' : '186,96,55'}, ${0.06 + share * 0.25})`
        const strong = previewDocument.createElement('strong')
        strong.textContent = converted ? table.columns[index + 4].format(value, row) : '—'
        const small = previewDocument.createElement('small')
        small.textContent = row.total.inr ? `${((value / row.total.inr) * 100).toFixed(1)}% of group` : '—'
        cell.append(strong, small)
      })
    }

    if (start + rows.length >= sourceRows.length && table.footerRow) {
      const foot = outputTable.createTFoot()
      const footerRow = foot.insertRow()
      const labelCell = previewDocument.createElement('td')
      labelCell.textContent = table.footerRow.label
      footerRow.appendChild(labelCell)
      ;[
        table.columns[1].format(table.footerRow.CONFIGURATOR.count, table.footerRow),
        table.columns[2].format(table.footerRow.MANUAL.count, table.footerRow),
        table.columns[3].format(table.footerRow.total.count, table.footerRow),
      ].forEach((value) => {
        const cell = footerRow.insertCell()
        cell.textContent = value
      })
      ;[
        table.footerRow.CONFIGURATOR.convertedItems ? table.columns[4].format(table.footerRow.CONFIGURATOR.inr, table.footerRow) : '—',
        table.footerRow.MANUAL.convertedItems ? table.columns[5].format(table.footerRow.MANUAL.inr, table.footerRow) : '—',
        table.footerRow.total.convertedItems ? table.columns[6].format(table.footerRow.total.inr, table.footerRow) : '—',
      ].forEach((value) => {
        const cell = footerRow.insertCell()
        cell.textContent = value
      })
    }

    page.appendChild(outputTable)
    measureWorkspace.appendChild(page)
    const pageHeight = page.getBoundingClientRect().height
    page.remove()

    if (pageHeight > contentHeight && rowLimit > 1) {
      rowLimit = Math.max(1, Math.floor(rowLimit / 2))
      continue
    }

    units.push({ element: page, type: 'normal' })
    start += rows.length
    pageIndex += 1
  }

  return units
}

export default function PrintPreviewDialog({ open, onClose, tables = [] }) {
  const frameRef = useRef(null)
  const closeButtonRef = useRef(null)
  const previousFocusRef = useRef(null)
  const [pageCount, setPageCount] = useState(0)
  const [previewError, setPreviewError] = useState('')

  function printPreview() {
    const previewWindow = frameRef.current?.contentWindow
    if (!previewWindow || !pageCount) {
      setPreviewError('The print pages are still being prepared. Please wait and try again.')
      return
    }
    previewWindow.focus()
    previewWindow.print()
  }

  useEffect(() => {
    if (!open) return undefined

    let cancelled = false
    previousFocusRef.current = document.activeElement
    const resetFrame = window.requestAnimationFrame(() => {
      if (!cancelled) {
        setPageCount(0)
        setPreviewError('')
      }
    })
    const sourceShell = document.querySelector('.app-shell')
    const sourceWorkspace = document.querySelector('.workspace')
    const previewDocument = frameRef.current?.contentDocument
    if (!sourceShell || !sourceWorkspace || !previewDocument) {
      window.requestAnimationFrame(() => {
        if (!cancelled) setPreviewError('Unable to prepare the report preview. Close this window and try again.')
      })
    } else {
      previewDocument.open()
      previewDocument.write('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>')
      previewDocument.close()

      const stylesheetLoads = [...document.querySelectorAll('link[rel="stylesheet"]')].map((stylesheet) => new Promise((resolve, reject) => {
        const copy = previewDocument.createElement('link')
        copy.rel = 'stylesheet'
        copy.href = stylesheet.href
        copy.onload = resolve
        copy.onerror = () => reject(new Error('Report styles could not be loaded for the preview.'))
        previewDocument.head.appendChild(copy)
      }))
      document.querySelectorAll('style').forEach((stylesheet) => {
        const copy = previewDocument.createElement('style')
        copy.textContent = stylesheet.textContent
        previewDocument.head.appendChild(copy)
      })
      const previewStyles = previewDocument.createElement('style')
      previewStyles.textContent = PREVIEW_STYLES
      previewDocument.head.appendChild(previewStyles)

      async function renderPages() {
        try {
          await Promise.all(stylesheetLoads)
          if (cancelled) return

          const measurement = previewDocument.createElement('div')
          measurement.className = 'print-preview-measure'
          measurement.style.cssText = 'position:absolute;left:-100000px;top:0;width:1071px;visibility:hidden;'
          const measureShell = previewDocument.createElement('div')
          const lightShellClassName = getLightShellClassName(sourceShell)
          measureShell.className = lightShellClassName
          measureShell.classList.add('is-presenting')
          measureShell.classList.add('print-preview-scaled-shell')
          const measureWorkspace = sourceWorkspace.cloneNode(true)
          measureShell.appendChild(measureWorkspace)
          measurement.appendChild(measureShell)
          previewDocument.body.appendChild(measurement)

          await new Promise((resolve) => previewDocument.defaultView.requestAnimationFrame(resolve))
          if (cancelled) return

          const contentHeight = 742
          const domUnits = getPrintUnits(measureWorkspace, previewDocument)
          const headingUnit = domUnits.find(({ element }) => element?.matches?.('.page-heading'))
          const kpiUnit = domUnits.find(({ element }) => element?.matches?.('.kpi-grid'))
          const heatmapUnit = domUnits.find(({ element }) => element?.matches?.('.material-usage-heatmap'))
          const remainingDomUnits = domUnits.filter((unit) =>
            unit !== headingUnit &&
            unit !== kpiUnit &&
            unit !== heatmapUnit &&
            !unit.elements?.some((element) => element.matches('.material-usage-heatmap')) &&
            !unit.element?.matches?.('.trend-table-panel')
          )
          const summaryUnits = getTablePrintUnits(
            tables.filter((table) => table.sheetName !== 'Usage Heatmap'),
            previewDocument,
            measureWorkspace,
            contentHeight,
          )
          const heatmapTable = tables.find((table) =>
            table.sheetName?.toLowerCase().includes('heatmap') ||
            table.title?.toLowerCase().includes('heatmap')
          )
          const generatedHeatmapUnits = getHeatmapPrintUnits(
            heatmapTable,
            previewDocument,
            measureWorkspace,
            contentHeight,
          )
          const heatmapUnits = generatedHeatmapUnits.length
            ? generatedHeatmapUnits.map((unit, index) => ({ ...unit, startsPage: index === 0 }))
            : heatmapUnit
              ? [{ ...heatmapUnit, startsPage: true }]
              : []
          const printUnits = [
            ...(headingUnit ? [headingUnit] : []),
            ...(kpiUnit ? [kpiUnit] : []),
            ...summaryUnits,
            ...heatmapUnits,
            ...remainingDomUnits,
          ]
          const pages = [[]]
          let currentHeight = 0

          for (const unit of printUnits) {
            if (unit.startsPage && pages.at(-1).length) {
              pages.push([])
              currentHeight = 0
            }
            const blockHeight = unit.type === 'chart-row'
              ? Math.max(...unit.elements.map((element) => element.getBoundingClientRect().height)) + 12
              : (() => {
                const style = previewDocument.defaultView.getComputedStyle(unit.element)
                return unit.element.getBoundingClientRect().height +
                  (Number.parseFloat(style.marginTop) || 0) +
                  (Number.parseFloat(style.marginBottom) || 0)
              })()
            if (pages.at(-1).length && currentHeight + blockHeight > contentHeight) {
              pages.push([])
              currentHeight = 0
            }
            pages.at(-1).push(unit)
            currentHeight += blockHeight
          }

          const pageList = previewDocument.createElement('div')
          pageList.className = 'print-preview-pages'
          pages.forEach((blocks, index) => {
            const page = previewDocument.createElement('article')
            page.className = 'print-preview-page'
            page.setAttribute('aria-label', `Print page ${index + 1} of ${pages.length}`)
            const pageContent = previewDocument.createElement('div')
            pageContent.className = 'print-preview-page-content'
            const pageShell = previewDocument.createElement('div')
            pageShell.className = lightShellClassName
            pageShell.classList.add('is-presenting')
            pageShell.classList.add('print-preview-scaled-shell')
            const pageWorkspace = sourceWorkspace.cloneNode(false)
            pageShell.appendChild(pageWorkspace)
            const pageRoot = pageWorkspace

            blocks.forEach((unit) => {
              if (unit.type !== 'chart-row') {
                pageRoot.appendChild(unit.element.cloneNode(true))
                return
              }
              const chartGrid = previewDocument.createElement('div')
              chartGrid.className = `${unit.gridClassName} print-preview-page-chart-grid`
              unit.elements.forEach((element) => chartGrid.appendChild(element.cloneNode(true)))
              pageRoot.appendChild(chartGrid)
            })

            if (printUnits.length === 0) {
              pageRoot.textContent = 'No printable report content is available.'
            }
            pageContent.appendChild(pageShell)
            page.appendChild(pageContent)
            const pageNumber = previewDocument.createElement('span')
            pageNumber.className = 'print-preview-page-number'
            pageNumber.textContent = `Page ${index + 1} of ${pages.length}`
            page.appendChild(pageNumber)
            pageList.appendChild(page)
          })

          measurement.remove()
          previewDocument.body.appendChild(pageList)
          if (!cancelled) setPageCount(Math.max(1, pages.length))
        } catch (error) {
          if (!cancelled) {
            const message = error instanceof Error ? error.message : 'The report preview could not be rendered.'
            previewDocument.body.textContent = message
            setPreviewError(message)
          }
        }
      }

      void renderPages()
    }

    closeButtonRef.current?.focus()

    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      cancelled = true
      window.cancelAnimationFrame(resetFrame)
      window.removeEventListener('keydown', closeOnEscape)
      previousFocusRef.current?.focus?.()
    }
  }, [open, onClose, tables])

  if (!open) return null

  return (
    <div aria-labelledby="print-preview-title" aria-modal="true" className="print-preview-overlay" role="dialog">
      <section className="print-preview-dialog">
        <header className="print-preview-toolbar">
          <div>
            <h2 id="print-preview-title">PDF preview</h2>
            <p role={previewError ? 'alert' : undefined}>
              {previewError || (pageCount
                ? `Review all ${pageCount} landscape A4 page${pageCount === 1 ? '' : 's'} before printing or saving as PDF.`
                : 'Preparing the print pages…')}
            </p>
          </div>
          <div className="print-preview-actions">
            <button className="button button-outline" onClick={onClose} ref={closeButtonRef} type="button">
              Close
            </button>
            <button className="button button-primary" disabled={!pageCount || Boolean(previewError)} onClick={printPreview} type="button">
              Print / Save PDF
            </button>
          </div>
        </header>
        <iframe className="print-preview-frame" ref={frameRef} title="Filtered report PDF preview" />
      </section>
    </div>
  )
}
