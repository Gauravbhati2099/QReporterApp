export const METRIC_REGISTRY = Object.freeze({
  documentCount: Object.freeze({
    key: 'documentCount',
    label: 'Sales documents',
    aggregation: 'count',
    level: 'header',
  }),
  uniqueDocumentCount: Object.freeze({
    key: 'uniqueDocumentCount',
    label: 'Unique sales documents',
    aggregation: 'distinct',
    fields: ['document'],
    level: 'header',
  }),
  convertedInrValue: Object.freeze({
    key: 'convertedInrValue',
    label: 'Converted value (INR)',
    aggregation: 'sum',
    sourceField: 'inr',
    level: 'header',
  }),
  convertedDocumentCount: Object.freeze({
    key: 'convertedDocumentCount',
    label: 'Converted sales documents',
    aggregation: 'countWhere',
    sourceField: 'inr',
    predicate: 'notNull',
    level: 'header',
  }),
  organizationCount: Object.freeze({
    key: 'organizationCount',
    label: 'Sales organizations',
    aggregation: 'distinct',
    fields: ['salesOrganization'],
    level: 'header',
  }),
  averageDocumentValue: Object.freeze({
    key: 'averageDocumentValue',
    label: 'Average document value (INR)',
    aggregation: 'average',
    sourceField: 'inr',
    level: 'header',
  }),
})

