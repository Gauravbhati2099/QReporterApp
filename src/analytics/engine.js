import { calculateCoreMetrics } from './metrics.js'
import { aggregateByDimension } from './aggregations.js'
import { aggregateTrend } from './trends.js'
import { calculateTrendInsights, getDominantGroups } from './insights.js'
import { calculateDimensionPareto } from './pareto.js'

export function createAnalyticsEngine(rows = []) {
  return {
    rows,
    metrics: () => calculateCoreMetrics(rows),
    aggregateByDimension: (dimension, options = {}) =>
      aggregateByDimension(rows, { ...dimension, ...options }),
    aggregateTrend: (bucketForRow) => aggregateTrend(rows, bucketForRow),
    trendInsights: (trendRows) => calculateTrendInsights(trendRows),
    dominantGroups: (entries) => getDominantGroups(entries),
    pareto: (sourceRows, sourceColumns, dimension) =>
      calculateDimensionPareto(rows, sourceRows, sourceColumns, dimension),
  }
}

export function getQuotationAnalyticsBrowserSource() {
  return `
globalThis.__QReporterAnalytics = (() => {
  function coreMetrics(rows) {
    const organizations = new Set();
    const currencies = new Set();
    let convertedInrValue = 0;
    let convertedDocumentCount = 0;
    for (const row of rows) {
      if (String(row.salesOrganization ?? '').trim()) {
        organizations.add(String(row.salesOrganization).trim());
      }
      if (row.inr != null) {
        convertedInrValue += Number(row.inr) || 0;
        convertedDocumentCount += 1;
      } else if (String(row.currency ?? '').trim()) {
        currencies.add(String(row.currency).trim());
      }
    }
    const documents = new Set(
      rows.map(row => String(row.document ?? '').trim()).filter(Boolean),
    );
    return {
      documentCount: rows.length,
      uniqueDocumentCount: documents.size,
      convertedInrValue,
      convertedDocumentCount,
      organizationCount: organizations.size,
      averageDocumentValue: convertedDocumentCount
        ? convertedInrValue / convertedDocumentCount
        : null,
      currencies: [...currencies],
    };
  }

  function trendInsights(points) {
    const totals = {
      CONFIGURATOR: { count: 0, inr: 0, convertedCount: 0 },
      MANUAL: { count: 0, inr: 0, convertedCount: 0 },
    };
    for (const point of points) {
      for (const usage of ['CONFIGURATOR', 'MANUAL']) {
        totals[usage].count += point[usage]?.count || 0;
        totals[usage].inr += point[usage]?.inr || 0;
        totals[usage].convertedCount += point[usage]?.convertedCount || 0;
      }
    }
    const totalCount = totals.CONFIGURATOR.count + totals.MANUAL.count;
    const totalValue = totals.CONFIGURATOR.inr + totals.MANUAL.inr;
    return {
      configShare: totalCount ? totals.CONFIGURATOR.count / totalCount * 100 : 0,
      valueShare: totalValue ? totals.CONFIGURATOR.inr / totalValue * 100 : null,
      countDifference: totals.CONFIGURATOR.count - totals.MANUAL.count,
      config: totals.CONFIGURATOR,
      manual: totals.MANUAL,
    };
  }

  function dominantGroups(entries) {
    return {
      byCount: [...entries].sort((left, right) => right.count - left.count)[0],
      byValue: [...entries].sort((left, right) => Math.abs(right.inr) - Math.abs(left.inr))[0],
    };
  }

  function aggregateTrendRows(rows, bucketForRow) {
    const grouped = new Map();
    for (const row of rows) {
      const bucket = bucketForRow(row);
      if (!bucket) continue;
      const point = grouped.get(bucket.key) || {
        key: bucket.key,
        label: bucket.label,
        CONFIGURATOR: { count: 0, inr: 0, convertedCount: 0 },
        MANUAL: { count: 0, inr: 0, convertedCount: 0 },
      };
      const usage = row.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL';
      point[usage].count += 1;
      if (row.inr != null) {
        point[usage].inr += Number(row.inr) || 0;
        point[usage].convertedCount += 1;
      }
      grouped.set(bucket.key, point);
    }
    return [...grouped.values()].sort((left, right) => left.key.localeCompare(right.key));
  }

  function aggregateHeatmap(rows, dimension, materialRows = []) {
    const groups = new Map();
    const addQuotation = (key, label, quotation, itemValue = null) => {
      const group = groups.get(key) || {
        key,
        label,
        CONFIGURATOR: { documents: new Set(), inr: 0, convertedItems: 0 },
        MANUAL: { documents: new Set(), inr: 0, convertedItems: 0 },
      };
      const usage = quotation.usage === 'CONFIGURATOR' ? 'CONFIGURATOR' : 'MANUAL';
      group[usage].documents.add(String(quotation.document));
      if (dimension.key === 'material') {
        const text = String(itemValue ?? '').trim();
        const parsed = text ? Number(text.replace(/[(),₹$€£]/g, '').replace(/,/g, '')) : NaN;
        const exchangeRate = quotation.currency === 'INR'
          ? 1
          : Number.isFinite(quotation.inr) && Number.isFinite(quotation.amount) && quotation.amount !== 0
            ? quotation.inr / quotation.amount
            : null;
        if (Number.isFinite(parsed) && exchangeRate != null) {
          group[usage].inr += parsed * exchangeRate;
          group[usage].convertedItems += 1;
        }
      } else if (quotation.inr != null) {
        group[usage].inr += Number(quotation.inr) || 0;
        group[usage].convertedItems += 1;
      }
      groups.set(key, group);
    };

    if (dimension.key === 'material') {
      const selected = new Map(rows.map(row => [String(row.document), row]));
      for (const sourceRow of materialRows) {
        const quotation = selected.get(String(sourceRow.document));
        if (!quotation) continue;
        const code = String(sourceRow.code ?? '').trim();
        const description = String(sourceRow.description ?? '').trim();
        const fallback = String(sourceRow.fallback ?? '').trim();
        const key = code || description || fallback || 'Unspecified';
        const label = code && description
          ? description + ' (' + code + ')'
          : code || description || fallback || 'Unspecified';
        addQuotation(key, label, quotation, sourceRow.itemValue);
      }
    } else {
      for (const quotation of rows) {
        const rawDescription = String(quotation[dimension.key] ?? '').trim();
        const rawCode = dimension.codeKey ? String(quotation[dimension.codeKey] ?? '').trim() : '';
        const key = rawCode || rawDescription || 'Unspecified';
        const label = rawDescription && rawCode && rawDescription !== rawCode
          ? rawDescription + ' (' + rawCode + ')'
          : rawDescription || rawCode || 'Unspecified';
        addQuotation(key, label, quotation);
      }
    }

    const entries = [...groups.values()].map(group => {
      const CONFIGURATOR = {
        count: group.CONFIGURATOR.documents.size,
        inr: group.CONFIGURATOR.inr,
        convertedItems: group.CONFIGURATOR.convertedItems,
      };
      const MANUAL = {
        count: group.MANUAL.documents.size,
        inr: group.MANUAL.inr,
        convertedItems: group.MANUAL.convertedItems,
      };
      return {
        label: group.label,
        CONFIGURATOR,
        MANUAL,
        total: {
          count: CONFIGURATOR.count + MANUAL.count,
          inr: CONFIGURATOR.inr + MANUAL.inr,
          convertedItems: CONFIGURATOR.convertedItems + MANUAL.convertedItems,
        },
      };
    }).sort((left, right) => right.total.count - left.total.count ||
      left.label.localeCompare(right.label, undefined, { numeric: true, sensitivity: 'base' }));

    const totals = ['CONFIGURATOR', 'MANUAL'].reduce((result, usage) => {
      result[usage] = entries.reduce((sum, entry) => ({
        count: sum.count + entry[usage].count,
        inr: sum.inr + entry[usage].inr,
        convertedItems: sum.convertedItems + entry[usage].convertedItems,
      }), { count: 0, inr: 0, convertedItems: 0 });
      return result;
    }, {});
    totals.total = ['CONFIGURATOR', 'MANUAL'].reduce((sum, usage) => ({
      count: sum.count + totals[usage].count,
      inr: sum.inr + totals[usage].inr,
      convertedItems: sum.convertedItems + totals[usage].convertedItems,
    }), { count: 0, inr: 0, convertedItems: 0 });

    return { entries, totals };
  }

  return { coreMetrics, trendInsights, dominantGroups, aggregateTrendRows, aggregateHeatmap };
})();`
}

