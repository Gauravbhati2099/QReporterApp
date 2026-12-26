# Quotation Trend Analysis

A browser-based SAP quotation trend report. Upload an XLSX workbook to compare Config and Manual quotation volume and converted INR value over time. The workbook is processed locally and saved in this browser for later restore.

## Supported workbooks

The importer accepts quotation exports with either:

- `Sales document`, `Created By`, `Sales Organization`, `Document Currency`, `Net Value (Header)`, and `Document Date`; or
- `QUOTATIONNUMBER`, `CREATEDBY`, `SALESORGANIZATION`, `CURRENCY`, `HEADERNETVALUE`, and `CREATEDON`.

Custom quotation workbooks may also include the optional `EMPCODE` and `SOURCE CODE` columns. Filter and heatmap choices use values found in the workbook; `SAP PORTAL` in `SOURCE CODE` is represented as `X`, and blank cells stay blank.
Procurement workbooks and the former report library, processing steps, and raw-data pages are no longer supported. Importing validates the file and required columns, normalizes quotation records, and reports invalid dates, repeated item rows, and currencies without a configured INR conversion.

## Trend report

The report is the default page after upload or restore. It includes:

- Config vs Manual quotation volume and converted INR trends
- Weekly, monthly, quarterly, and yearly time brackets
- Date, quotation-dimension, Config/Manual, and outlier filters
- A trend table that can be regrouped by available workbook dimensions
- Dedicated Trend, Pareto, and Heatmap pages with shared report filters and KPIs
- Config-versus-Manual Pareto analysis with a selectable customer, material, or available report dimension; shares use positive converted INR values
- Quotation trend insights, print preview, and CSV, Excel, or HTML export

## Local development

```bash
npm install
npm run dev
```

Run the automated tests and linter:

```bash
npm test
npm run lint
```

Create and preview a production build:

```bash
npm run build
npm run preview
```

Workbook parsing runs in a Web Worker. The app does not upload workbook data to a backend. The most recent workbook is stored in IndexedDB for restore on the next visit.
