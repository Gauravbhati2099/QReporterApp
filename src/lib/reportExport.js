import { getChartColor } from './chartColors.js'

export async function exportRowsToExcel(rows, columns, fileName) {
  const XLSX = await import('xlsx')
  const worksheet = XLSX.utils.aoa_to_sheet([
    columns.map(([label]) => label),
    ...rows.map((row) => columns.map(([, getValue]) => {
      const value = getValue(row)
      return typeof value === 'string' && /^[\s]*[=+\-@]/.test(value)
        ? `'${value}`
        : value ?? ''
    })),
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Report')
  XLSX.writeFile(workbook, `${fileName}.xlsx`)
}

export function createTablesWorkbook(tables, XLSX) {
  const workbook = XLSX.utils.book_new()
  const usedSheetNames = new Set()
  const safeCell = (value) => typeof value === 'string' && /^[\s]*[=+\-@]/.test(value)
    ? `'${value}`
    : value ?? ''

  for (const [index, table] of tables.entries()) {
    if (!Array.isArray(table.columns) || !Array.isArray(table.rows)) {
      throw new Error(`The "${table.title || 'report'}" table is incomplete and cannot be exported.`)
    }

    const baseName = String(table.sheetName || `Sheet ${index + 1}`)
      .replace(/[\\/?*:[\]]/g, ' ')
      .trim()
      .slice(0, 31) || `Sheet ${index + 1}`
    let sheetName = baseName
    let suffix = 2
    while (usedSheetNames.has(sheetName.toLowerCase())) {
      const ending = ` ${suffix}`
      sheetName = `${baseName.slice(0, 31 - ending.length)}${ending}`
      suffix += 1
    }
    usedSheetNames.add(sheetName.toLowerCase())

    const rows = table.footerRow ? [...table.rows, table.footerRow] : table.rows
    const worksheet = XLSX.utils.aoa_to_sheet([
      table.columns.map((column) => column.label),
      ...rows.map((row) => table.columns.map((column) => safeCell(column.getValue(row)))),
    ])
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)
  }

  if (!tables.length) {
    throw new Error('There are no report tables to export.')
  }
  return workbook
}

export async function exportTablesToExcel(tables, fileName) {
  const XLSX = await import('xlsx')
  const workbook = createTablesWorkbook(tables, XLSX)
  XLSX.writeFile(workbook, `${fileName}.xlsx`)
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function buildLiveSnapshotScript() {
  return `<script>(()=>{
    const data=JSON.parse(document.getElementById('snapshot-model').textContent);
    const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    const fmt=value=>Number(value||0).toLocaleString('en-IN');
    const money=(value,currency='')=>Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})+(currency?' '+currency:'');
    const el=id=>document.getElementById(id),controls=el('snapshot-controls'),source=data.rows||[];
    let page=0,sort={column:-1,direction:1},metric=data.chartMetric?.key||'recordCount',dimension=data.chartDimension||'vendorName',groupBy=data.groupBy,trendMetricMode=data.trendMetricMode||'count';
    const pageSize=25;
    function field(label,key,values,selected,multiple=false){const options=values.map(value=>'<option value="'+esc(value)+'" '+((multiple?(selected||[]).includes(value):selected===value)?'selected':'')+'>'+esc(value)+'</option>').join('');return '<label class="snapshot-filter"><span>'+esc(label)+'</span><select data-live-filter="'+esc(key)+'" '+(multiple?'multiple':'')+'>'+(multiple?'':'<option value="">All</option>')+options+'</select></label>'}
    function chosen(input){return input.multiple?[...input.selectedOptions].map(option=>option.value):input.value}
    function trendBucket(value,interval){if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(value||'')))return null;const date=new Date(value+'T00:00:00Z'),year=date.getUTCFullYear(),month=date.getUTCMonth()+1;if(interval==='week'){date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));const key=date.toISOString().slice(0,10);return[key,'Week of '+key]}if(interval==='quarter')return[year+'-Q'+Math.ceil(month/3),'Q'+Math.ceil(month/3)+' '+year];if(interval==='year')return[String(year),String(year)];return[year+'-'+String(month).padStart(2,'0'),new Date(Date.UTC(year,month-1,1)).toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'UTC'})]}
    function quotationRows(){const state=Object.fromEntries([...controls.querySelectorAll('[data-live-filter]')].map(input=>[input.dataset.liveFilter,chosen(input)])),from=el('live-from').value,to=el('live-to').value;let rows=source.filter(row=>(!state.organizations.length||state.organizations.includes(row.salesOrganization))&&(!state.usages.length||state.usages.includes(row.usage))&&(!state.currencies.length||state.currencies.includes(row.currency))&&(!from||row.date>=from)&&(!to||row.date<=to));const method=state.outlier[0],tail=Math.min(49,Number(el('live-tail').value)||0),groups=new Map();rows.forEach(row=>{const values=groups.get(row.currency)||[];values.push(row);groups.set(row.currency,values)});const quantile=(values,p)=>{const pos=(values.length-1)*p,low=Math.floor(pos),high=Math.ceil(pos);return values[low]+(values[high]-values[low])*(pos-low)};if(method==='zero')return rows.filter(row=>row.amount!==0);if(['iqr','mad','percentile'].includes(method)){const excluded=new Set();for(const currencyRows of groups.values()){const values=currencyRows.map(row=>row.amount).filter(Number.isFinite).sort((a,b)=>a-b);if(!values.length)continue;if(method==='percentile'){currencyRows.forEach(row=>{if(row.amount<quantile(values,tail/100)||row.amount>quantile(values,1-tail/100))excluded.add(row)});continue}if(method==='iqr'){const q1=quantile(values,.25),q3=quantile(values,.75),spread=1.5*(q3-q1);currencyRows.forEach(row=>{if(row.amount<q1-spread||row.amount>q3+spread)excluded.add(row)});continue}const median=quantile(values,.5),deviations=values.map(value=>Math.abs(value-median)).sort((a,b)=>a-b),mad=quantile(deviations,.5);if(mad)currencyRows.forEach(row=>{if(.6745*Math.abs(row.amount-median)/mad>3.5)excluded.add(row)})}rows=rows.filter(row=>!excluded.has(row))}return rows}
    function metricValue(row,key){if(key==='gst')return ['miroCgst','miroSgst','miroUgst','miroIgst'].reduce((sum,field)=>sum+(Number(row[field])||0),0);if(key==='recordCount')return Number(row.duplicateCount??row.recordCount)||1;if(key==='pendingQuantity')return row.pendingQuantity!=null?Number(row.pendingQuantity):Math.max(0,(Number(row.poQuantity)||0)-(Number(row.grnQuantity)||0));if(key==='receivedQuantity')return Number(row.receivedQuantity)||0;if(key==='excessQuantity')return Math.max(0,-(Number(row.pendingQuantity)||0));if(key==='quantityMismatch')return Math.abs(Number(row.pendingQuantity)||0);if(key==='deliveryRate'){const quantity=Number(row.poQuantity)||0;return quantity?(Number(row.receivedQuantity)||0)/quantity*100:0}if(key==='tatDays')return Number(row.tatDays);if(key==='clearingDays'){const start=Date.parse((row.miroPostingDate||'')+'T00:00:00Z'),end=Date.parse((row.clearingDate||'')+'T00:00:00Z');return Number.isFinite(start)&&end>=start?(end-start)/86400000:NaN}const fields={poTotal:'poTotal',grnValue:'grnValue',miroValue:'miroValue',quantity:'poQuantity',poQuantity:'poQuantity',grnQuantity:'grnQuantity',grnCount:'grnCount',miroCount:'miroCount',poItemCount:'poItemCount',creditGstAmount:'creditGstAmount',freight:'miroFreight',insurance:'miroInsurance',otherCharges:'miroOtherCharges',unitPrice:'poTotal',exchangeRate:'exchangeRate'};const value=Number(row[fields[key]||key])||0;return key==='unitPrice'&&Number(row.poQuantity)>0?value/Number(row.poQuantity):value}
    function filteredRows(){if(data.type==='quotations')return quotationRows();const selected=Object.fromEntries([...controls.querySelectorAll('[data-live-filter^="p:"]')].map(input=>[input.dataset.liveFilter.slice(2),chosen(input)])),from=el('live-from').value,to=el('live-to').value,stage=el('live-stage')?.value||'';return source.filter(row=>Object.entries(selected).every(([key,values])=>!values.length||values.includes(String(row[key]??'')))&&(!stage||row.tatStage===stage)&&(!data.dateField||((!from||String(row[data.dateField]||'')>=(String(row[data.dateField]||'').length===7?from.slice(0,7):from))&&(!to||String(row[data.dateField]||'')<=(String(row[data.dateField]||'').length===7?to.slice(0,7):to)))))}
    function syncTrendInterval(rows){const select=controls.querySelector('[data-live-filter="interval"]');if(!select)return;const dates=rows.map(row=>row.date).filter(value=>/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(value||''))).sort();const span=dates.length?Math.floor((Date.parse(dates[dates.length-1]+'T00:00:00Z')-Date.parse(dates[0]+'T00:00:00Z'))/86400000)+1:0;const minimum={week:1,month:32,quarter:93,year:366};for(const option of select.options){option.disabled=span<minimum[option.value];option.title=option.disabled?'Requires '+minimum[option.value]+' days of dated data':''}if(select.selectedOptions[0]?.disabled)select.value=span<=90?'week':span<=730?'month':span<=1825?'quarter':'year'}    function total(rows,kpi){const spec=kpi.metric||{};if(spec.kind==='distinct'){const fields=(spec.fields||[]).filter(key=>data.metricFields.includes(key)||rows.some(row=>key in row));return new Set(rows.map(row=>fields.map(key=>row[key]??'').join('|')).filter(Boolean)).size}const values=rows.map(row=>metricValue(row,spec.key)).filter(Number.isFinite);if(spec.kind==='average'){const valid=values.filter(value=>spec.key==='clearingDays'||value>=0);return valid.length?valid.reduce((sum,value)=>sum+value,0)/valid.length:null}return values.reduce((sum,value)=>sum+value,0)}
    function kpis(rows){if(data.type==='quotations'){const converted=rows.filter(row=>row.inr!=null);return [['Quotations',fmt(rows.length),'Unique SAP sales documents'],['Total value · INR','₹'+money(converted.reduce((sum,row)=>sum+row.inr,0)),fmt(converted.length)+' converted'],['Sales organizations',fmt(new Set(rows.map(row=>row.salesOrganization)).size),'Distinct organizations in selection']]}return data.kpis.map(kpi=>{let value;if(kpi.key==='po-count')value=new Set(rows.map(row=>row.poNumber).filter(Boolean)).size;else if(kpi.key==='pr-count')value=new Set(rows.map(row=>row.prNumber).filter(Boolean)).size;else if(kpi.key==='vendor-count')value=new Set(rows.map(row=>row.vendorId||row.vendorName).filter(Boolean)).size;else if(kpi.key==='material-count')value=new Set(rows.map(row=>row.materialGroup||row.material).filter(Boolean)).size;else if(kpi.key==='grn-count')value=new Set(rows.flatMap(row=>String(row.grnNumbers||row.grnNumber||'').split(',').map(item=>item.trim()).filter(Boolean))).size;else value=total(rows,kpi);if(kpi.currency)value=rows.filter(row=>(row.currency||row.conversionCurrency||'INR')===kpi.currency).reduce((sum,row)=>sum+metricValue(row,kpi.metric.key),0);const formatted=kpi.currency?money(value,kpi.currency):kpi.metric.kind==='currency'?money(value):kpi.metric.kind==='average'?(value==null?'—':Number(value).toFixed(1)+' days'):fmt(value);return[kpi.label+(kpi.currency?' · '+kpi.currency:''),formatted,kpi.description||'Recalculated from filtered source rows']})}
    function tableValue(row,column){if(column.key==='pendingQuantity'&&data.reportId==='pending-grn-report')return Math.max(0,(Number(row.poQuantity)||0)-(Number(row.grnQuantity)||0));return row[column.key]??row.sourceValues?.[column.sourceIndex]??''}
    function renderTable(rows){const query=el('snapshot-search').value.trim().toLowerCase(),filters=[...document.querySelectorAll('[data-column-filter]')];let matching=rows.filter(row=>{const values=data.columns.map(column=>String(tableValue(row,column)));return(!query||values.some(value=>value.toLowerCase().includes(query)))&&filters.every(filter=>!filter.value||String(tableValue(row,data.columns[Number(filter.dataset.columnFilter)]))===filter.value)});if(sort.column>=0)matching.sort((left,right)=>String(tableValue(left,data.columns[sort.column])).localeCompare(String(tableValue(right,data.columns[sort.column])),undefined,{numeric:true,sensitivity:'base'})*sort.direction);const pages=Math.max(1,Math.ceil(matching.length/pageSize));page=Math.min(page,pages-1);const body=el('snapshot-table').tBodies[0];body.replaceChildren();matching.slice(page*pageSize,(page+1)*pageSize).forEach(row=>{const tr=document.createElement('tr');data.columns.forEach(column=>{const td=document.createElement('td');td.textContent=String(tableValue(row,column));tr.append(td)});body.append(tr)});el('snapshot-result-count').textContent='Showing '+fmt(matching.length)+' matching rows';el('snapshot-page').textContent='Page '+(page+1)+' of '+pages;el('snapshot-previous').disabled=page===0;el('snapshot-next').disabled=page+1>=pages}
      function chartColor(index){return 'hsl('+((222+index*137.50776405003785)%360).toFixed(5)+' 58% 44%)'}function renderChart(rows){const groups=new Map();let heading;if(data.type==='quotations'){heading=groupBy==='trend'?(trendMetricMode==='percent'?'Config vs Manual share by time':'Quotation activity by time'):'Quotation breakdown by '+groupBy;rows.forEach(row=>{const bucket=groupBy==='trend'?trendBucket(row.date,controls.querySelector('[data-live-filter="interval"]')?.value||data.trendInterval):[String(row[groupBy]??'Unspecified'),String(row[groupBy]??'Unspecified')];if(!bucket)return;const item=groups.get(bucket[0])||{label:bucket[1],count:0,value:0,config:0,manual:0};item.count++;if(row.usage==='CONFIGURATOR')item.config++;else item.manual++;if(row.inr!=null)item.value+=row.inr;groups.set(bucket[0],item)})}else{const spec=data.chartMetrics.find(item=>item.key===metric)||data.chartMetric;heading=spec.label+' by '+dimension;rows.forEach(row=>{const value=metricValue(row,spec.key);if(!Number.isFinite(value)||spec.kind==='average'&&value<0)return;const label=String(row[dimension]??'Unspecified'),currency=spec.kind==='currency'?(row.currency||row.conversionCurrency||'INR'):'',key=label+'|'+currency,item=groups.get(key)||{label,currency,value:0,count:0};item.value+=value;item.count++;groups.set(key,item)})}let entries=[...groups.values()].sort((a,b)=>data.type==='quotations'?b.count-a.count:Math.abs(b.value)-Math.abs(a.value));if(data.type==='procurement'&&data.chartMetric.kind!=='currency')entries=entries.slice(0,8);if(data.type==='quotations'&&groupBy==='trend'&&trendMetricMode==='percent'){entries=entries.flatMap(item=>{const total=item.config+item.manual;return[{label:item.label+' · Config',count:total?item.config/total*100:0,value:0},{label:item.label+' · Manual',count:total?item.manual/total*100:0,value:0}]})}const max=data.type==='quotations'&&groupBy==='trend'&&trendMetricMode==='percent'?100:Math.max(0,...entries.map(item=>Math.abs(data.type==='quotations'?item.count:item.value))),denominator=entries.reduce((sum,item)=>sum+Math.abs(data.type==='quotations'?item.count:item.value),0);el('snapshot-chart-data').innerHTML='<h2>'+esc(heading)+'</h2><p>'+fmt(rows.length)+' filtered records · '+fmt(entries.length)+' groups · '+(data.type==='quotations'?(groupBy==='trend'&&trendMetricMode==='percent'?'Share of quotations in each time bracket':'Converted INR '+money(rows.reduce((sum,row)=>sum+(row.inr||0),0))):'Current chart measure: '+esc(metric))+'</p>'+(data.type==='quotations'&&groupBy==='trend'&&trendMetricMode==='count'?'<p>Config: '+fmt(entries.reduce((sum,item)=>sum+item.config,0))+' · Manual: '+fmt(entries.reduce((sum,item)=>sum+item.manual,0))+'</p>':'')+'<div class="bar-list">'+(entries.map((item,index)=>{const number=data.type==='quotations'?item.count:item.value;return '<div class="bar-entry"><div class="bar-meta"><span>'+esc(item.label)+(item.currency?' · '+esc(item.currency):'')+'</span><b>'+(data.type==='quotations'?(groupBy==='trend'&&trendMetricMode==='percent'?number.toFixed(1)+'%':fmt(item.count)+' quotations · ₹'+money(item.value)):money(item.value,item.currency))+(data.type==='quotations'&&groupBy==='trend'&&trendMetricMode==='percent'?'':' · '+(denominator?(Math.abs(number)/denominator*100).toFixed(1):'0.0')+'%')</b></div><div class="bar-track"><span class="bar-fill" style="width:'+(max?Math.abs(number)/max*100:0)+'%;background-color:'+chartColor(index)+'"></span></div></div>'}).join('')||'<p>No data for this selection.</p>')+'</div>'}
    function renderInsights(rows){const items=[fmt(rows.length)+' records match the current report filters.'];if(data.type==='quotations'){const converted=rows.filter(row=>row.inr!=null).length;items.push(fmt(converted)+' of '+fmt(rows.length)+' quotations have INR conversion ('+(rows.length?(converted/rows.length*100).toFixed(1):'0.0')+'%).')}else if(data.reportId==='order-fulfillment'){const pending=rows.reduce((sum,row)=>sum+metricValue(row,'pendingQuantity'),0),affected=rows.filter(row=>metricValue(row,'pendingQuantity')>0).length;items.push(fmt(affected)+' rows have pending receipt quantity; total pending is '+fmt(pending)+' units.')}else if(data.reportId==='invoice-tax'){const open=rows.filter(row=>!row.clearingDate).length;items.push(fmt(open)+' invoice rows lack a clearing date; verify payment status before escalation.')}else if(data.reportId==='data-quality'){const severe=rows.filter(row=>/high|critical/i.test(row.severity||'')).length;items.push(fmt(severe)+' rows have high or critical severity; prioritize source correction.')}else if(data.reportId==='tat-analysis'){const valid=rows.map(row=>Number(row.tatDays)).filter(value=>Number.isFinite(value)&&value>=0).sort((a,b)=>a-b);items.push(fmt(valid.length)+' completed intervals; median '+(valid.length?fmt(valid[Math.floor(valid.length/2)]):'—')+' days.')}const list=el('snapshot-insights').querySelector('[data-insights-list]');list.replaceChildren(...items.map(text=>{const li=document.createElement('li');li.textContent=text;return li}))}
    function update(){const rows=filteredRows();if(data.type==='quotations')syncTrendInterval(rows);const cards=kpis(rows),host=el('snapshot-kpis');host.replaceChildren(...cards.map(([label,value,description])=>{const card=document.createElement('article');card.className='panel kpi';card.innerHTML='<span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(description)+'</small>';return card}));renderChart(rows);renderInsights(rows);renderTable(rows)}
    function init(){if(data.type==='quotations'){controls.innerHTML=field('Sales organization','organizations',data.options.organizations,data.selections.organizations,true)+field('Usage group','usages',data.options.usages,data.selections.usages,true)+field('Currency','currencies',data.options.currencies,data.selections.currencies,true)+field('Group charts by','grouping',['salesOrganization','usage','currency','trend'],groupBy)+'<label class="snapshot-filter"><span>From</span><input id="live-from" type="date" value="'+esc(data.dateFrom||'')+'"></label><label class="snapshot-filter"><span>To</span><input id="live-to" type="date" value="'+esc(data.dateTo||'')+'"></label>'+field('Outlier rule','outlier',['all','zero','iqr','mad','percentile'],data.outlierFilter)+'<label class="snapshot-filter"><span>Percentile tail</span><input id="live-tail" type="number" min="0" max="49" value="'+(Number(data.percentileTail)||0)+'"></label>'+field('Trend interval','interval',['week','month','quarter','year'],data.trendInterval)+field('Trend measure','trendMeasure',['count','percent'],data.trendMetricMode||'count')}else{controls.innerHTML=data.filters.map(filter=>field(filter.label,'p:'+filter.key,filter.values,filter.selected,true)).join('')+'<label class="snapshot-filter"><span>TAT stage</span><select id="live-stage"><option value="">All stages</option>'+(data.tatStageOptions||[]).map(stage=>'<option value="'+esc(stage)+'" '+(stage===data.tatStageFilter?'selected':'')+'>'+esc(stage)+'</option>').join('')+'</select></label><label class="snapshot-filter"><span>From</span><input id="live-from" type="date" value="'+esc(data.dateFrom||'')+'"></label><label class="snapshot-filter"><span>To</span><input id="live-to" type="date" value="'+esc(data.dateTo||'')+'"></label>'+field('Chart measure','metric',data.chartMetrics.map(item=>item.key),metric)+field('Chart grouping','dimension',data.chartDimensions.map(item=>item.key),dimension)}controls.querySelectorAll('select,input').forEach(input=>{input.addEventListener('change',()=>{if(input.dataset.liveFilter==='grouping')groupBy=input.value;if(input.dataset.liveFilter==='metric')metric=input.value;if(input.dataset.liveFilter==='dimension')dimension=input.value;if(input.dataset.liveFilter==='trendMeasure')trendMetricMode=input.value;page=0;update()});input.addEventListener('input',()=>{page=0;update()})});controls.querySelectorAll('[multiple]').forEach(input=>[...input.options].forEach(option=>option.selected=true));document.querySelectorAll('[data-sort-column]').forEach(button=>button.addEventListener('click',()=>{const column=Number(button.dataset.sortColumn);sort={column,direction:sort.column===column?-sort.direction:1};update()}));el('snapshot-search').addEventListener('input',()=>{page=0;update()});el('snapshot-previous').addEventListener('click',()=>{page--;update()});el('snapshot-next').addEventListener('click',()=>{page++;update()});el('snapshot-reset').addEventListener('click',()=>{location.reload()});update()}
    init()
  })()</script>`
}

function buildQuotationSnapshotScript() {
  return `<script>(() => {
    const data = JSON.parse(document.getElementById('snapshot-model').textContent);
    const controls = document.getElementById('snapshot-controls');
    const source = data.rows || [];
    const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
    const count = value => Number(value || 0).toLocaleString('en-IN');
    const money = value => '₹' + Number(value || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    });
    const optionField = (label, key, values, selected, multiple = false, labels = {}) => {
      const options = values.map(value => '<option value="' + escape(value) + '" ' +
        ((multiple ? (selected || []).includes(value) : selected === value) ? 'selected' : '') +
        '>' + escape(labels[value] ?? (value || 'Unspecified')) + '</option>').join('');
      return '<label class="snapshot-filter"><span>' + escape(label) +
        '</span><select data-live-filter="' + escape(key) + '" ' +
        (multiple ? 'multiple' : '') + '>' +
        (multiple ? '' : '<option value="">All</option>') + options + '</select></label>';
    };
    const chosen = input => input.multiple
      ? [...input.selectedOptions].map(option => option.value)
      : input.value;
    const dateField = (label, id, value) =>
      '<label class="snapshot-filter"><span>' + label +
      '</span><input id="' + id + '" type="date" value="' + escape(value || '') + '"></label>';
    const tableDimensions = data.tableDimensions || [];
    const tableLabels = Object.fromEntries(tableDimensions.map(item => [item.key, item.label]));
    const groupByOptions = data.groupByOptions || [{ key: 'trend', label: 'Trend analysis' }];
    const heatmapDimensions = data.heatmapDimensions || [];
    let reportGroup = data.groupBy || 'trend';
    let tableDimension = data.trendTableDimension || 'time';
    let heatmapDimension = data.heatmapDimension || heatmapDimensions[0]?.key || '';
    let interval = data.trendInterval || 'week';
    let metricMode = data.trendMetricMode || 'count';
    let selectedSeries = data.trendUsageSelection || ['CONFIGURATOR', 'MANUAL'];
    let page = 0;
    let visibleHeatmapRows = 100;
    let sort = { column: 0, direction: 1 };
    const pageSize = 25;

    function bucket(value, period) {
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(value || ''))) return null;
      const date = new Date(value + 'T00:00:00Z');
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth() + 1;
      if (period === 'week') {
        date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
        const key = date.toISOString().slice(0, 10);
        return { key, label: 'Week of ' + key };
      }
      if (period === 'quarter') {
        const quarter = Math.ceil(month / 3);
        return { key: year + '-Q' + quarter, label: 'Q' + quarter + ' ' + year };
      }
      if (period === 'year') return { key: String(year), label: String(year) };
      const key = year + '-' + String(month).padStart(2, '0');
      return {
        key,
        label: date.toLocaleDateString('en-IN', {
          month: 'short', year: 'numeric', timeZone: 'UTC',
        }),
      };
    }

    function filterRows() {
      const values = Object.fromEntries(
        [...controls.querySelectorAll('[data-live-filter]')]
          .map(input => [input.dataset.liveFilter, chosen(input)]),
      );
      const from = document.getElementById('live-from').value;
      const to = document.getElementById('live-to').value;
      let rows = source.filter(row =>
        Object.entries(data.filterFields || {}).every(([key, field]) => {
          if (!data.options?.[key]?.length) return true;
          return (values[key] || []).includes(String(row[field] ?? '').trim());
        }) &&
        (!from || row.date >= from) &&
        (!to || row.date <= to));

      const method = values.outlier?.[0] || 'all';
      const tail = Math.min(49, Math.max(0, Number(document.getElementById('live-tail').value) || 0));
      if (method === 'zero') return rows.filter(row => row.amount !== 0);
      if (!['iqr', 'mad', 'percentile'].includes(method)) return rows;

      const byCurrency = new Map();
      rows.forEach(row => {
        const current = byCurrency.get(row.currency) || [];
        current.push(row);
        byCurrency.set(row.currency, current);
      });
      const quantile = (values, probability) => {
        const position = (values.length - 1) * probability;
        const low = Math.floor(position);
        const high = Math.ceil(position);
        return values[low] + (values[high] - values[low]) * (position - low);
      };
      const excluded = new Set();
      for (const currencyRows of byCurrency.values()) {
        const amounts = currencyRows.map(row => row.amount).filter(Number.isFinite).sort((a, b) => a - b);
        if (!amounts.length) continue;
        if (method === 'percentile') {
          currencyRows.forEach(row => {
            if (row.amount < quantile(amounts, tail / 100) ||
              row.amount > quantile(amounts, 1 - tail / 100)) excluded.add(row);
          });
        } else if (method === 'iqr') {
          const first = quantile(amounts, 0.25);
          const third = quantile(amounts, 0.75);
          const spread = 1.5 * (third - first);
          currencyRows.forEach(row => {
            if (row.amount < first - spread || row.amount > third + spread) excluded.add(row);
          });
        } else {
          const median = quantile(amounts, 0.5);
          const deviations = amounts.map(value => Math.abs(value - median)).sort((a, b) => a - b);
          const mad = quantile(deviations, 0.5);
          if (mad) currencyRows.forEach(row => {
            if (0.6745 * Math.abs(row.amount - median) / mad > 3.5) excluded.add(row);
          });
        }
      }
      return rows.filter(row => !excluded.has(row));
    }

    function groupedRows(rows, dimension = tableDimension) {
      const groups = new Map();
      rows.forEach(row => {
        const time = dimension === 'time' ? bucket(row.date, interval) : null;
        if (dimension === 'time' && !time) return;
        const field = tableDimensions.find(item => item.key === dimension);
        const value = time?.key ?? String(row[field?.key] || (field?.codeKey ? row[field.codeKey] : '') || '').trim();
        const label = time?.label ?? (value || 'Unspecified');
        const key = time?.key ?? (value || 'Unspecified');
        const point = groups.get(key) || {
          key, label, configCount: 0, manualCount: 0,
          configValue: 0, manualValue: 0, configConverted: 0, manualConverted: 0,
        };
        if (row.usage === 'CONFIGURATOR') {
          point.configCount += 1;
          if (row.inr != null) {
            point.configValue += row.inr;
            point.configConverted += 1;
          }
        } else {
          point.manualCount += 1;
          if (row.inr != null) {
            point.manualValue += row.inr;
            point.manualConverted += 1;
          }
        }
        groups.set(key, point);
      });
      return [...groups.values()];
    }

    function renderLineChart(points, field, title, isCurrency) {
      const width = 760;
      const height = 300;
      const left = 64;
      const right = 18;
      const top = 18;
      const bottom = 38;
      const plotWidth = width - left - right;
      const plotHeight = height - top - bottom;
      const series = [
        { key: 'CONFIGURATOR', label: 'Config', color: '#914a2d', valueKey: field === 'count' ? 'configCount' : 'configValue' },
        { key: 'MANUAL', label: 'Manual', color: '#3455a6', valueKey: field === 'count' ? 'manualCount' : 'manualValue' },
      ].filter(item => selectedSeries.includes(item.key));
      const valueFor = (point, item) => {
        const raw = point[item.valueKey];
        if (metricMode !== 'percent') return raw;
        const total = field === 'count'
          ? point.configCount + point.manualCount
          : point.configValue + point.manualValue;
        return total ? raw / total * 100 : 0;
      };
      const maximum = metricMode === 'percent'
        ? 100
        : Math.max(0, ...points.flatMap(point => series.map(item => valueFor(point, item))));
      const axisMaximum = maximum || 1;
      const x = index => left + (points.length < 2 ? plotWidth / 2 : index / (points.length - 1) * plotWidth);
      const y = value => top + plotHeight - value / axisMaximum * plotHeight;
      const grid = Array.from({ length: 5 }, (_, index) => {
        const value = axisMaximum * (4 - index) / 4;
        const axisLabel = metricMode === 'percent'
          ? value.toFixed(0) + '%'
          : isCurrency ? money(value) : count(value);
        const lineY = top + plotHeight * index / 4;
        return '<g><line x1="' + left + '" x2="' + (width - right) +
          '" y1="' + lineY + '" y2="' + lineY +
          '" class="trend-grid-line"></line><text x="' + (left - 8) +
          '" y="' + (lineY + 4) + '" text-anchor="end" class="trend-axis">' +
          escape(axisLabel) + '</text></g>';
      }).join('');
      const lines = series.map(item => {
        const values = points.map(point => valueFor(point, item));
        const path = values.map((value, index) =>
          (index ? 'L' : 'M') + ' ' + x(index).toFixed(1) + ' ' + y(value).toFixed(1),
        ).join(' ');
        const markers = values.map((value, index) => '<circle cx="' + x(index) +
          '" cy="' + y(value) + '" r="4" fill="' + item.color +
          '" stroke="#fff" stroke-width="2"><title>' + escape(item.label + ' · ' +
          points[index].label + ': ' + (metricMode === 'percent' ? value.toFixed(1) + '%' :
            isCurrency ? money(value) : count(value))) + '</title></circle>').join('');
        return '<g><path d="' + path + '" fill="none" stroke="' + item.color +
          '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>' +
          markers + '</g>';
      }).join('');
      const labelCount = Math.min(points.length, Math.max(2, Math.floor(plotWidth / 100)));
      const labelIndexes = labelCount <= 1
        ? points.length ? [0] : []
        : [...new Set(Array.from({ length: labelCount }, (_, index) =>
          Math.round(index * (points.length - 1) / (labelCount - 1))))];
      const labels = labelIndexes.map(index => '<text x="' + x(index) + '" y="' +
        (height - 8) + '" text-anchor="' + (index === 0 ? 'start' :
          index === points.length - 1 ? 'end' : 'middle') + '" class="trend-axis">' +
        escape(points[index].label) + '</text>').join('');
      const legend = series.map(item => '<span class="trend-legend-item"><i style="background:' +
        item.color + '"></i>' + item.label + '</span>').join('');
      return '<article class="panel trend-panel"><h3>' + escape(title) +
        '</h3><div class="trend-legend">' + legend + '</div><div class="export-line-chart">' +
        '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' +
        escape(title) + '">' + grid + lines + labels + '</svg></div></article>';
    }

    function renderChart(rows) {
      const host = document.getElementById('snapshot-chart-data');
      if (reportGroup === 'trend') {
        const points = groupedRows(rows, 'time').sort((a, b) => a.key.localeCompare(b.key));
        const countTitle = metricMode === 'percent' ? 'Config vs Manual quotation share' : 'Quotation volume';
        const valueTitle = metricMode === 'percent' ? 'Config vs Manual value share' : 'Converted quotation value';
        host.innerHTML = '<h2>Quotation activity over time</h2><p>' + count(rows.length) +
          ' filtered quotations · ' + count(points.length) + ' time brackets</p>' +
          '<div class="trend-export-grid">' +
          renderLineChart(points, 'count', countTitle, false) +
          renderLineChart(points, 'value', valueTitle, true) + '</div>';
        return;
      }

      const dimension = tableDimensions.find(item => item.key === reportGroup);
      const label = dimension?.label || reportGroup;
      const points = groupedRows(rows, reportGroup)
        .sort((a, b) => b.configCount + b.manualCount - a.configCount - a.manualCount);
      const makeBars = (kind, title) => {
        const valueFor = point => kind === 'count'
          ? point.configCount + point.manualCount
          : point.configValue + point.manualValue;
        const entries = points.slice(0, 10);
        const maximum = Math.max(0, ...entries.map(valueFor));
        const bars = entries.map((point, index) => {
          const value = valueFor(point);
          const shareTotal = points.reduce((sum, item) => sum + valueFor(item), 0);
          return '<div class="bar-entry"><div class="bar-meta"><span class="bar-label">' +
            escape(point.label) + '</span><b>' + escape(kind === 'count' ? count(value) : money(value)) +
            ' · ' + (shareTotal ? (value / shareTotal * 100).toFixed(1) : '0.0') +
            '%</b></div><div class="bar-track"><span class="bar-fill" style="width:' +
            (maximum ? value / maximum * 100 : 0) + '%;background-color:' +
            ['#914a2d', '#3455a6', '#159777', '#7759cc', '#df8b36'][index % 5] +
            '"></span></div></div>';
        }).join('');
        return '<article class="panel chart-panel"><h3>' + escape(title) +
          '</h3><div class="bar-list">' + (bars || '<p>No data for this selection.</p>') +
          '</div></article>';
      };
      host.innerHTML = '<h2>Performance breakdown</h2><p>Filtered quotations grouped by ' +
        escape(label) + ' · top 10 groups shown</p><div class="chart-grid quotation-charts">' +
        makeBars('count', 'Quotation volume') +
        makeBars('value', 'Converted INR value') + '</div>';
    }

    function renderTable(rows) {
      const dimension = reportGroup === 'trend' ? tableDimension : reportGroup;
      const points = groupedRows(rows, dimension);
      const columns = [
        { label: dimension === 'time' ? 'Time bracket' : tableLabels[dimension] || 'Group', key: 'label' },
        { label: 'Config quotations', key: 'configCount' },
        { label: 'Manual quotations', key: 'manualCount' },
        { label: 'Config value (INR)', key: 'configValue' },
        { label: 'Manual value (INR)', key: 'manualValue' },
      ];
      const query = document.getElementById('snapshot-search').value.trim().toLowerCase();
      let matching = points.filter(point =>
        !query || columns.some(column => String(point[column.key]).toLowerCase().includes(query)));
      matching.sort((left, right) => {
        const a = left[columns[sort.column].key];
        const b = right[columns[sort.column].key];
        const result = typeof a === 'number' && typeof b === 'number'
          ? a - b
          : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
        return result * sort.direction;
      });
      const pages = Math.max(1, Math.ceil(matching.length / pageSize));
      page = Math.min(page, pages - 1);
      const table = document.getElementById('snapshot-table');
      const tableSection = table.closest('.table-section');
      tableSection.querySelector('.snapshot-toolbar h2').textContent =
        reportGroup === 'trend'
          ? 'Quotation trend'
          : (tableLabels[dimension] || 'Quotation') + ' comparison';
      tableSection.querySelector('.snapshot-toolbar p').textContent =
        count(points.length) + ' groups · Config and Manual counts and converted INR';
      table.tHead.innerHTML = '<tr>' + columns.map((column, index) =>
        '<th><button class="sort-column" data-sort-column="' + index +
        '" type="button">' + escape(column.label) + ' <span aria-hidden="true">↕</span></button></th>',
      ).join('') + '</tr>';
      table.tBodies[0].innerHTML = matching.slice(page * pageSize, (page + 1) * pageSize)
        .map(point => '<tr>' + columns.map(column => {
          const value = point[column.key];
          const formatted = column.key === 'configValue' || column.key === 'manualValue'
            ? money(value)
            : typeof value === 'number' ? count(value) : value;
          return '<td>' + escape(formatted) + '</td>';
        }).join('') + '</tr>').join('') ||
        '<tr><td class="empty-table" colspan="5">No quotations match these filters.</td></tr>';
      document.getElementById('snapshot-result-count').textContent =
        'Showing ' + count(matching.length) + ' matching groups';
      document.getElementById('snapshot-page').textContent = 'Page ' + (page + 1) + ' of ' + pages;
      document.getElementById('snapshot-previous').disabled = page === 0;
      document.getElementById('snapshot-next').disabled = page + 1 >= pages;
      table.querySelectorAll('[data-sort-column]').forEach(button =>
        button.addEventListener('click', () => {
          const column = Number(button.dataset.sortColumn);
          sort = { column, direction: sort.column === column ? -sort.direction : 1 };
          update();
        }));
    }

    function parseAmount(value) {
      if (typeof value === 'number') return Number.isFinite(value) ? value : null;
      const text = String(value ?? '').trim();
      if (!text) return null;
      const negative = text.startsWith('(') && text.endsWith(')');
      const amount = Number(text.replace(/[(),₹$€£]/g, '').replace(/\\s/g, '').replace(/,/g, ''));
      return Number.isFinite(amount) ? (negative ? -amount : amount) : null;
    }

    function renderHeatmap(rows) {
      const section = document.getElementById('snapshot-heatmap');
      if (!section) return;
      const dimension = heatmapDimensions.find(item => item.key === heatmapDimension);
      section.hidden = reportGroup !== 'trend' || !dimension;
      if (section.hidden) return;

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
          const exchangeRate = quotation.currency === 'INR'
            ? 1
            : Number.isFinite(quotation.inr) && Number.isFinite(quotation.amount) &&
              quotation.amount !== 0
              ? quotation.inr / quotation.amount
              : null;
          const value = parseAmount(itemValue);
          if (value != null && exchangeRate != null) {
            group[usage].inr += value * exchangeRate;
            group[usage].convertedItems += 1;
          }
        } else if (quotation.inr != null) {
          group[usage].inr += quotation.inr;
          group[usage].convertedItems += 1;
        }
        groups.set(key, group);
      };

      if (dimension.key === 'material') {
        const selected = new Map(rows.map(row => [String(row.document), row]));
        for (const sourceRow of data.materialRows || []) {
          const quotation = selected.get(String(sourceRow.document));
          if (!quotation) continue;
          const code = String(sourceRow.code ?? '').trim();
          const description = String(sourceRow.description ?? '').trim();
          const fallback = String(sourceRow.fallback ?? '').trim();
          const key = code || description || fallback || 'Unspecified';
          const label = code && description ? description + ' (' + code + ')' :
            code || description || fallback || 'Unspecified';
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

      const query = document.getElementById('snapshot-heatmap-search').value.trim().toLowerCase();
      const matching = entries.filter(row => row.label.toLowerCase().includes(query));
      const visible = matching.slice(0, visibleHeatmapRows);
      const maxCount = Math.max(0, ...entries.map(row => row.total.count));
      const maxValue = Math.max(0, ...entries.map(row => Math.abs(row.total.inr)));
      const makeCell = (value, rowTotal, seriesTotal, color, isMoney, convertedItems) => {
        const maximum = isMoney ? maxValue : maxCount;
        const intensity = maximum ? Math.min(1, Math.abs(value) / maximum) : 0;
        const rowShare = rowTotal ? Math.abs(value) / Math.abs(rowTotal) * 100 : 0;
        const seriesShare = seriesTotal ? Math.abs(value) / Math.abs(seriesTotal) * 100 : 0;
        const display = isMoney
          ? convertedItems ? money(value) : '—'
          : count(value);
        return '<td style="background-color:rgba(' + color + ',' +
          (0.06 + intensity * 0.24).toFixed(3) + ')"><strong>' + escape(display) +
          '</strong><small>' + rowShare.toFixed(1) + '% of group · ' +
          seriesShare.toFixed(1) + '% of total</small></td>';
      };
      const colorByUsage = { CONFIGURATOR: '52,85,166', MANUAL: '186,96,55' };
      const body = visible.map(row => '<tr><th>' + escape(row.label) + '</th>' +
        ['CONFIGURATOR', 'MANUAL'].map(usage => makeCell(
          row[usage].count, row.total.count, totals[usage].count,
          colorByUsage[usage], false, row[usage].convertedItems,
        )).join('') +
        makeCell(row.total.count, row.total.count, totals.total.count,
          '110,117,129', false, row.total.convertedItems) +
        ['CONFIGURATOR', 'MANUAL'].map(usage => makeCell(
          row[usage].inr, row.total.inr, totals[usage].inr,
          colorByUsage[usage], true, row[usage].convertedItems,
        )).join('') +
        makeCell(row.total.inr, row.total.inr, totals.total.inr,
          '110,117,129', true, row.total.convertedItems) + '</tr>').join('');

      document.getElementById('snapshot-heatmap-title').textContent =
        dimension.label + ' usage heatmap';
      document.getElementById('snapshot-heatmap-dimension').textContent = dimension.label;
      document.getElementById('snapshot-heatmap-summary').textContent =
        count(matching.length) + ' groups · ' + count(rows.length) + ' filtered quotations';
      document.getElementById('snapshot-heatmap-body').innerHTML = body ||
        '<tr><td colspan="7">No heatmap groups match the active filters.</td></tr>';
      document.getElementById('snapshot-heatmap-footer').innerHTML =
        '<tr><th>All ' + escape(dimension.label.toLowerCase()) + ' groups</th>' +
        ['CONFIGURATOR', 'MANUAL'].map(usage => '<td><strong>' +
          count(totals[usage].count) + '</strong></td>').join('') +
        '<td><strong>' + count(totals.total.count) + '</strong></td>' +
        ['CONFIGURATOR', 'MANUAL'].map(usage => '<td><strong>' +
          (totals[usage].convertedItems ? escape(money(totals[usage].inr)) : '—') +
          '</strong></td>').join('') +
        '<td><strong>' + (totals.total.convertedItems ?
          escape(money(totals.total.inr)) : '—') + '</strong></td></tr>';
      const more = document.getElementById('snapshot-heatmap-more');
      more.hidden = visible.length >= matching.length;
      more.textContent = 'Show more groups (' + count(matching.length - visible.length) + ' remaining)';
    }

    function update() {
      const rows = filterRows();
      const tableGrouping = controls.querySelector('[data-live-filter="tableGrouping"]');
      tableGrouping.disabled = reportGroup !== 'trend';
      if (reportGroup === 'trend') tableGrouping.value = tableDimension;
      for (const key of ['tableGrouping', 'interval', 'trendMeasure', 'series', 'heatmapDimension']) {
        const field = controls.querySelector('[data-live-filter="' + key + '"]');
        if (field) field.closest('label').hidden = reportGroup !== 'trend';
      }
      const converted = rows.filter(row => row.inr != null);
      const total = converted.reduce((sum, row) => sum + row.inr, 0);
      const kpis = [
        ['Quotations', count(rows.length), 'Unique SAP sales documents'],
        ['Total value · INR', money(total), count(converted.length) + ' converted'],
        ['Sales organizations', count(new Set(rows.map(row => row.salesOrganization)).size), 'Distinct organizations in selection'],
      ];
      document.getElementById('snapshot-kpis').innerHTML = kpis.map(card =>
        '<article class="panel kpi"><span>' + escape(card[0]) + '</span><strong>' +
        escape(card[1]) + '</strong><small>' + escape(card[2]) + '</small></article>',
      ).join('');
      const insights = document.querySelector('[data-insights-list]');
      insights.innerHTML = '<li>' + count(rows.length) + ' quotations match the active trend filters.</li>' +
        '<li>' + count(converted.length) + ' quotations contribute to converted INR values.</li>';
      renderChart(rows);
      renderTable(rows);
      renderHeatmap(rows);
    }

    function initStandaloneChrome() {
      const style = document.createElement('style');
      style.textContent = [
        ':root{color-scheme:light;--export-page:#f7f4ee;--export-surface:#fdfbf7;--export-soft:#efe9df;--export-border:#e7e1d7;--export-text:#39342d;--export-strong:#1f1b16;--export-muted:#716a60;--export-accent:#914a2d}',
        'html[data-theme="dark"]{color-scheme:dark;--export-page:#161513;--export-surface:#1c1a18;--export-soft:#262421;--export-border:#38352f;--export-text:#d6d0c5;--export-strong:#f0e9dd;--export-muted:#aaa398;--export-accent:#d28a65}',
        'body{background:var(--export-page);color:var(--export-text)}',
        '.report-header h1,.section-title h2,.filters-section h2,.table-section h2,.insights h2{color:var(--export-strong)}',
        '.panel,.live-chart,.filters span,.active-filter-list li{border-color:var(--export-border);background:var(--export-surface);color:var(--export-text)}',
        '.kpi>span,.report-header p,.section-title p,.filters-section p,.table-section p,.insights p,.note,.footer{color:var(--export-muted)}',
        '.snapshot-controls{margin-top:16px}.snapshot-filter{color:var(--export-muted)}',
        '.snapshot-filter input,.snapshot-filter select,.snapshot-toolbar button,.sort-column{border-color:var(--export-border);background:var(--export-surface);color:var(--export-text)}',
        'th{border-color:var(--export-border);background:var(--export-soft);color:var(--export-text)}',
        'td{border-color:var(--export-border)}',
        '.trend-grid-line{stroke:var(--export-border)}.trend-axis{fill:var(--export-muted)}',
        '.snapshot-app-toolbar{position:sticky;z-index:5;top:0;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px max(24px,calc((100vw - 1600px)/2));border-bottom:1px solid var(--export-border);background:var(--export-surface)}',
        '.snapshot-app-brand{display:flex;align-items:center;gap:10px;color:var(--export-strong);font-weight:700;text-decoration:none}',
        '.snapshot-app-brand-mark{display:grid;width:34px;height:34px;place-items:center;border-radius:10px;background:var(--export-accent);color:#fff}',
        '.snapshot-app-actions{display:flex;gap:8px}.snapshot-app-actions button,.snapshot-heatmap-more{min-height:36px;padding:7px 12px;border:1px solid var(--export-border);border-radius:8px;background:var(--export-surface);color:var(--export-text);font:inherit;cursor:pointer}',
        '.snapshot-app-actions button:hover,.snapshot-heatmap-more:hover{border-color:var(--export-accent)}',
        '.snapshot-heatmap-section td small{display:block;margin-top:3px;color:var(--export-muted);font-size:10px}',
        '.snapshot-heatmap-section[hidden]{display:none}',
        '@media(max-width:600px){.snapshot-app-toolbar{align-items:flex-start;flex-direction:column;padding:12px 16px}.snapshot-app-actions{flex-wrap:wrap}main{width:calc(100% - 24px)}}',
        '@media print{.snapshot-app-toolbar{position:static;padding:8px 0;border:0;background:#fff}.snapshot-app-actions button:not(#snapshot-print-button),.snapshot-controls,.snapshot-toolbar button,.snapshot-heatmap-more{display:none!important}body,html[data-theme="dark"] body{background:#fff!important;color:#111!important}.panel,.live-chart{background:#fff!important;color:#111!important;box-shadow:none!important}main{width:100%;padding:0}.table-section,.trend-panel,.chart-panel{break-inside:avoid}th{position:static}}',
      ].join('');
      document.head.append(style);

      const toolbar = document.createElement('header');
      toolbar.className = 'snapshot-app-toolbar';
      toolbar.innerHTML = '<a class="snapshot-app-brand" href="#report-top">' +
        '<span class="snapshot-app-brand-mark" aria-hidden="true">Q</span>' +
        '<span>Quotation Trend Analysis</span></a><div class="snapshot-app-actions">' +
        '<button id="snapshot-reset-report" type="button">Reset filters</button>' +
        '<button id="snapshot-theme-toggle" type="button" aria-pressed="false">Dark mode</button>' +
        '<button id="snapshot-print-button" type="button">Print / Save PDF</button></div>';
      document.body.prepend(toolbar);
      document.querySelector('main')?.setAttribute('id', 'report-top');
      document.getElementById('snapshot-theme-toggle').addEventListener('click', event => {
        const isDark = document.documentElement.dataset.theme !== 'dark';
        document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
        event.currentTarget.setAttribute('aria-pressed', String(isDark));
        event.currentTarget.textContent = isDark ? 'Light mode' : 'Dark mode';
      });
      document.getElementById('snapshot-print-button').addEventListener('click', () => window.print());
      document.getElementById('snapshot-reset-report').addEventListener('click', () => location.reload());
    }

    function init() {
      initStandaloneChrome();
      const filters = Object.entries(data.options || {})
        .filter(([, values]) => Array.isArray(values) && values.length)
        .map(([key, values]) => optionField(
          (data.filterLabels || {})[key] || key,
          key,
          values,
          (data.selections || {})[key] || [],
          true,
        )).join('');
      const tableOptions = [
        { key: 'time', label: 'Time bracket' },
        ...tableDimensions,
      ];
      controls.innerHTML = filters +
        optionField('Report view', 'grouping', groupByOptions.map(item => item.key),
          reportGroup, false, Object.fromEntries(groupByOptions.map(item => [item.key, item.label]))) +
        optionField('Group trend table by', 'tableGrouping', tableOptions.map(item => item.key),
          tableDimension, false, Object.fromEntries(tableOptions.map(item => [item.key, item.label]))) +
        optionField('Time bracket', 'interval', ['week', 'month', 'quarter', 'year'], interval) +
        optionField('Trend measure', 'trendMeasure', ['count', 'percent'], metricMode) +
        optionField('Trend chart series', 'series', ['CONFIGURATOR', 'MANUAL'], selectedSeries, true,
          { CONFIGURATOR: 'Config', MANUAL: 'Manual' }) +
        (heatmapDimensions.length
          ? optionField('Heatmap group by', 'heatmapDimension',
            heatmapDimensions.map(item => item.key), heatmapDimension,
            false, Object.fromEntries(heatmapDimensions.map(item => [item.key, item.label])))
          : '') +
        dateField('From', 'live-from', data.dateFrom) + dateField('To', 'live-to', data.dateTo) +
        optionField('Outlier rule', 'outlier', ['all', 'zero', 'iqr', 'mad', 'percentile'], data.outlierFilter) +
        '<label class="snapshot-filter"><span>Percentile tail</span><input id="live-tail" type="number" min="0" max="49" value="' +
        Number(data.percentileTail || 0) + '"></label>';
      controls.querySelectorAll('select,input').forEach(input => {
        input.addEventListener('change', () => {
          if (input.dataset.liveFilter === 'grouping') {
            reportGroup = input.value;
            tableDimension = reportGroup === 'trend'
              ? data.trendTableDimension || 'time'
              : reportGroup;
          }
          if (input.dataset.liveFilter === 'tableGrouping') tableDimension = input.value;
          if (input.dataset.liveFilter === 'interval') interval = input.value;
          if (input.dataset.liveFilter === 'trendMeasure') metricMode = input.value;
          if (input.dataset.liveFilter === 'series') selectedSeries = chosen(input);
          if (input.dataset.liveFilter === 'heatmapDimension') {
            heatmapDimension = input.value;
            visibleHeatmapRows = 100;
          }
          page = 0;
          update();
        });
        input.addEventListener('input', () => {
          page = 0;
          update();
        });
      });
      document.getElementById('snapshot-search').addEventListener('input', () => {
        page = 0;
        update();
      });
      document.getElementById('snapshot-previous').addEventListener('click', () => {
        page -= 1;
        update();
      });
      document.getElementById('snapshot-next').addEventListener('click', () => {
        page += 1;
        update();
      });
      document.getElementById('snapshot-heatmap-search')?.addEventListener('input', () => {
        visibleHeatmapRows = 100;
        update();
      });
      document.getElementById('snapshot-heatmap-more')?.addEventListener('click', () => {
        visibleHeatmapRows += 100;
        update();
      });
      update();
    }

    init();
  })()</script>`;
}
export function exportReportsToHtml({ title, subtitle, sections, fileName, dashboard }) {
  if (dashboard) {
    if (!Array.isArray(dashboard.rows) || !Array.isArray(dashboard.columns)) {
      throw new Error('The report data is incomplete. Refresh the report and try exporting again.')
    }
    if (!dashboard.chart && !dashboard.quotationCharts && !dashboard.trendCharts) {
      throw new Error('The report charts are unavailable. Refresh the report and try exporting again.')
    }
    const esc = escapeHtml
    const kpis = (dashboard.kpis ?? []).map((kpi) => `<article class="panel kpi"><span>${esc(kpi.label)}</span><strong>${esc(kpi.value)}</strong><small>${esc(kpi.description)}</small></article>`).join('')
    const procurementChart = dashboard.chart
    const quotationCharts = dashboard.quotationCharts
    const chartEntries = procurementChart?.entries ?? []
    const maxBar = Math.max(...chartEntries.map((entry) => Math.abs(entry.value)), 0)
    const barRows = chartEntries.map((entry, index) => {
      const sameSeries = procurementChart?.metricKind === 'currency'
        ? chartEntries.filter((item) => item.currency === entry.currency)
        : chartEntries
      const total = sameSeries.reduce((sum, item) => sum + Math.abs(item.value), 0)
      const share = total ? Math.abs(entry.value) / total * 100 : 0
      return `<div class="bar-entry"><div class="bar-meta"><span class="bar-label"><i class="tone" style="background-color:${getChartColor(index)}"></i>${esc(entry.label)}</span><span class="bar-number">${esc(entry.formatted)} <small>${share.toFixed(1)}%</small></span></div><div class="bar-track"><span class="bar-fill" style="width:${maxBar ? Math.max(2, Math.abs(entry.value) / maxBar * 100) : 0}%;background-color:${getChartColor(index)}"></span></div></div>`
    }).join('')
    const currencies = procurementChart?.metricKind === 'currency'
      ? [...new Set(chartEntries.map((entry) => entry.currency))]
      : ['']
    const pieHtml = procurementChart ? currencies.map((currency) => {
      const entriesForCurrency = chartEntries.filter((entry) => !currency || entry.currency === currency)
      const total = entriesForCurrency.reduce((sum, entry) => sum + Math.abs(entry.value), 0)
      let angle = -90
      const slices = entriesForCurrency.filter((entry) => Math.abs(entry.value) > 0).map((entry, index, all) => {
        const share = total ? Math.abs(entry.value) / total : 0
        const nextAngle = angle + share * 360
        const startX = 110 + 94 * Math.cos(angle * Math.PI / 180)
        const startY = 110 + 94 * Math.sin(angle * Math.PI / 180)
        const endX = 110 + 94 * Math.cos(nextAngle * Math.PI / 180)
        const endY = 110 + 94 * Math.sin(nextAngle * Math.PI / 180)
        const path = all.length === 1
          ? 'M 110 16 A 94 94 0 1 1 110 204 A 94 94 0 1 1 110 16 Z'
          : `M 110 110 L ${startX} ${startY} A 94 94 0 ${share > .5 ? 1 : 0} 1 ${endX} ${endY} Z`
        angle = nextAngle
        return { entry, share, path, color: getChartColor(index) }
      })
      const legend = slices.map(({ entry, share, color }) => `<div class="legend-row"><i style="background:${color}"></i><span>${esc(entry.label)}</span><b>${esc(entry.formatted)} <small>${(share * 100).toFixed(1)}%</small></b></div>`).join('')
      return `<div class="pie-series">${currency ? `<h3>${esc(currency)}</h3>` : ''}<div class="pie-layout"><svg class="pie-visual" viewBox="0 0 220 220" role="img" aria-label="Distribution by ${esc(procurementChart?.dimensionLabel ?? '')}">${slices.map(({ entry, share, path, color }) => `<path d="${path}" fill="${color}"><title>${esc(entry.label)}: ${(share * 100).toFixed(1)}%</title></path>`).join('')}</svg><div class="legend">${legend || '<p>No positive values to display.</p>'}</div></div></div>`
    }).join('') : ''
    const stageSequence = procurementChart?.stages?.length
      ? `<article class="panel chart-panel stage-panel"><h2>Stage sequence</h2><p>Median duration and completed intervals</p><ol>${procurementChart.stages.map((stage, index) => `<li><span class="stage-marker">${String(index + 1).padStart(2, '0')}</span><span><strong>${esc(stage.stage)}</strong><small>${Number(stage.count).toLocaleString('en-IN')} intervals · median ${esc(stage.medianLabel)}</small></span><b><small>Average</small>${esc(stage.averageLabel)}</b></li>`).join('')}</ol></article>`
      : ''
    const chart = dashboard.trendCharts
      ? (() => {
        const trend = dashboard.trendCharts
        const makeTrend = (title, subtitle, series, money = false, percentage = false) => {
          const width = 760
          const height = 300
          const left = 54
          const right = 14
          const top = 16
          const bottom = 36
          const plotWidth = width - left - right
          const plotHeight = height - top - bottom
          const points = series[0]?.points ?? []
          const numeric = series.flatMap((item) => item.points.map((point) => point.value).filter(Number.isFinite))
          const max = Math.max(...numeric, 0)
          const labelCount = Math.min(points.length, Math.max(2, Math.floor(plotWidth / 92)))
          const labelIndexes = labelCount === 0 ? [] : labelCount === 1 ? [0] : [...new Set(Array.from({ length: labelCount }, (_, index) => Math.round(index * (points.length - 1) / (labelCount - 1))))]
          const grid = Array.from({ length: 5 }, (_, index) => {
            const y = top + plotHeight * index / 4
            const value = max * (4 - index) / 4
            const axisValue = money ? ('₹' + Number(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })) : percentage ? `${value.toFixed(0)}%` : Math.round(value).toLocaleString('en-IN')
            return `<g><line x1="${left}" x2="${width - right}" y1="${y}" y2="${y}" class="trend-grid-line"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" class="trend-axis">${esc(axisValue)}</text></g>`
          }).join('')
          const visibleSeries = series.filter((item) => item.visible !== false)
          const seriesHtml = visibleSeries.map((item) => {
            const linePoints = item.points.flatMap((point, index) => Number.isFinite(point.value) ? [{
              ...point,
              x: left + (points.length < 2 ? plotWidth / 2 : index / (points.length - 1) * plotWidth),
              y: top + plotHeight - (max ? point.value / max : 0) * plotHeight,
            }] : [])
            const path = linePoints.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
            return `<g><path d="${path}" fill="none" stroke="${esc(item.color)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${linePoints.map((point) => `<circle cx="${point.x}" cy="${point.y}" r="6" fill="${esc(item.color)}" stroke="white" stroke-width="2"><title>${esc(item.label)} · ${esc(point.label)}: ${esc(point.valueLabel)}</title></circle>`).join('')}</g>`
          }).join('')
          const labels = labelIndexes.map((index) => {
            const point = points[index]
            const x = left + (points.length < 2 ? plotWidth / 2 : index / (points.length - 1) * plotWidth)
            return `<text x="${x}" y="${height - 7}" text-anchor="${index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}" class="trend-axis">${esc(point.axisLabel ?? point.label)}</text>`
          }).join('')
          const legend = visibleSeries.map((item) => `<span class="trend-legend-item"><i style="background:${esc(item.color)}"></i>${esc(item.label)}</span>`).join('')
          return `<article class="panel trend-panel"><h2>${esc(title)}</h2><p>${esc(subtitle)}</p><div class="trend-legend">${legend}</div><div class="export-line-chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">${grid}${seriesHtml}${labels}</svg></div></article>`
        }

        const summaryCards = (dashboard.insights ?? []).map((insight) => `<article class="panel kpi"><small>${esc(insight.label)}</small><strong>${esc(insight.value)}</strong><span>${esc(insight.description)}</span></article>`).join('')
        const volumeTitle = trend.percentage ? 'Config vs Manual share' : 'Quotation volume'
        const volumeSubtitle = trend.percentage
          ? `Percentage of quotations in each ${String(trend.interval).toLowerCase()} bracket`
          : 'Compare Config and Manual quotation counts in each time bracket'
        const valueTitle = trend.percentage ? 'Config vs Manual value share' : 'Converted quotation value'
        const valueSubtitle = trend.percentage
          ? `Percentage of converted INR value in each ${String(trend.interval).toLowerCase()} bracket`
          : 'Converted INR value by Config and Manual usage'
        return `<section><div class="section-title"><div><h2>Quotation activity over time</h2><p>${esc(trend.interval)} totals for the active report filters</p></div></div><div class="trend-export-grid">${makeTrend(volumeTitle, volumeSubtitle, trend.series, false, trend.percentage)}${makeTrend(valueTitle, valueSubtitle, trend.valueSeries, !trend.percentage, trend.percentage)}</div></section><section class="trend-insights">${summaryCards}</section>`
      })()
      : quotationCharts
      ? (() => {
        const data = quotationCharts
        const makePie = (metric) => {
          const values = data.entries.map((entry) => ({ ...entry, pieValue: metric === 'count' ? entry.count : Math.abs(entry.value) })).filter((entry) => entry.pieValue > 0)
          const total = values.reduce((sum, entry) => sum + entry.pieValue, 0)
          if (values.length > 10) {
            const ranked = [...values].sort((a, b) => b.pieValue - a.pieValue)
            const tiles = ranked.slice(0, 10)
            const remainder = ranked.slice(10)
            if (remainder.length) tiles.push({
              label: 'Other',
              count: remainder.reduce((sum, entry) => sum + entry.count, 0),
              value: remainder.reduce((sum, entry) => sum + entry.value, 0),
              pieValue: remainder.reduce((sum, entry) => sum + entry.pieValue, 0),
            })
            const treemap = tiles.map((entry, index) => {
              const share = total ? entry.pieValue / total : 0
              const label = metric === 'count' ? entry.countLabel || entry.count.toLocaleString('en-IN') : entry.valueLabel || entry.value.toLocaleString('en-IN')
              return `<div class="treemap-tile" style="flex-grow:${Math.max(share * 100, 8)};--pie-color:${getChartColor(index)}" title="${esc(entry.label)}: ${esc(label)} (${(share * 100).toFixed(1)}%)"><strong>${esc(entry.label)}</strong><span>${esc(label)}</span><small>${(share * 100).toFixed(1)}%</small></div>`
            }).join('')
            return `<div class="treemap" role="img" aria-label="Treemap of ${metric === 'count' ? 'quotation count' : 'converted INR value'} by ${esc(data.dimension)}">${treemap}</div>`
          }
          let angle = -90
          const slices = values.map((entry, index) => {
            const share = entry.pieValue / total
            const nextAngle = angle + share * 360
            const sx = 110 + 94 * Math.cos(angle * Math.PI / 180)
            const sy = 110 + 94 * Math.sin(angle * Math.PI / 180)
            const ex = 110 + 94 * Math.cos(nextAngle * Math.PI / 180)
            const ey = 110 + 94 * Math.sin(nextAngle * Math.PI / 180)
            const path = values.length === 1 ? 'M 110 16 A 94 94 0 1 1 110 204 A 94 94 0 1 1 110 16 Z' : `M 110 110 L ${sx} ${sy} A 94 94 0 ${share > .5 ? 1 : 0} 1 ${ex} ${ey} Z`
            angle = nextAngle
            return { entry, share, path, color: getChartColor(index) }
          })
          const list = slices.map(({ entry, share, color }) => `<div class="legend-row"><i style="background:${color}"></i><span>${esc(entry.label)}</span><b>${metric === 'count' ? esc(entry.countLabel) : esc(entry.valueLabel)} <small>${(share * 100).toFixed(1)}%</small></b></div>`).join('')
          return `<div class="pie-layout"><svg class="pie-visual" viewBox="0 0 220 220" role="img" aria-label="${metric === 'count' ? 'Quotation count' : 'Converted INR value'} by ${esc(data.dimension)}">${slices.map(({ entry, share, path, color }) => `<path d="${path}" fill="${color}"><title>${esc(entry.label)}: ${(share * 100).toFixed(1)}%</title></path>`).join('')}</svg><div class="legend">${list || '<p>No values to display.</p>'}</div></div>`
        }
        const rankedBars = (metric) => {
          const values = [...data.entries].sort((a, b) => Math.abs(metric === 'count' ? b.count - a.count : b.value - a.value)).slice(0, 7)
          const max = Math.max(...values.map((entry) => Math.abs(metric === 'count' ? entry.count : entry.value)), 0)
          return values.map((entry, index) => {
            const value = metric === 'count' ? entry.count : entry.value
            const shareTotal = data.entries.reduce((sum, item) => sum + Math.abs(metric === 'count' ? item.count : item.value), 0)
            const share = shareTotal ? Math.abs(value) / shareTotal * 100 : 0
            return `<div class="bar-entry"><div class="bar-meta"><span class="bar-label"><i class="tone" style="background-color:${getChartColor(index)}"></i>${esc(entry.label)}</span><span class="bar-number">${metric === 'count' ? esc(entry.countLabel) : esc(entry.valueLabel)} <small>${share.toFixed(1)}%</small></span></div><div class="bar-track"><span class="bar-fill" style="width:${max ? Math.abs(value) / max * 100 : 0}%;background-color:${getChartColor(index)}"></span></div></div>`
          }).join('')
        }
        return `<section><div class="section-title"><div><h2>Performance breakdown</h2><p>Quotation volume and converted value across your selection · grouped by ${esc(data.dimension)}</p></div></div><div class="chart-grid quotation-charts"><article class="panel chart-panel"><h2>Quotation count</h2><p>Unique sales documents by ${esc(data.dimension)}</p><div class="chart-total"><strong>${esc(data.countTotal)}</strong><small>unique sales documents</small></div>${makePie('count')}</article><article class="panel chart-panel"><h2>Converted INR value</h2><p>Absolute converted value by ${esc(data.dimension)}</p><div class="chart-total"><strong>${esc(data.valueTotal)}</strong><small>converted value</small></div>${makePie('value')}</article><article class="panel chart-panel"><h2>Quotation volume</h2><p>Share of quotations by ${esc(data.dimension)}</p><div class="chart-total"><strong>${esc(data.countTotal)}</strong><small>unique sales documents</small></div><div class="bar-list">${rankedBars('count')}</div><small class="note">Share of selected quotations</small></article><article class="panel chart-panel"><h2>Quotation value</h2><p>INR converted value by ${esc(data.dimension)}</p><div class="chart-total"><strong>${esc(data.valueTotal)}</strong><small>converted value</small></div><div class="bar-list">${rankedBars('value')}</div><small class="note">Share of absolute INR value · unconfigured currencies excluded</small></article></div></section>`
      })()
      : procurementChart
        ? `<section><div class="section-title"><div><h2>${esc(procurementChart.heading)}</h2><p>${esc(procurementChart.description)}</p></div></div><div class="chart-grid ${stageSequence ? 'is-tat' : ''}"><article class="panel chart-panel"><h2>${esc(procurementChart.title)}</h2><p>${esc(procurementChart.subtitle)}</p><div class="bar-list">${barRows || '<p>No data for this selection.</p>'}</div>${procurementChart.metricKind === 'currency' ? '<small class="note">Each currency has its own scale; values are not converted or compared across currencies.</small>' : ''}</article><article class="panel chart-panel"><h2>Distribution by ${esc(procurementChart.dimensionLabel)}</h2><p>Share of the selected measure for each group</p>${pieHtml}</article>${stageSequence}</div></section>`
        : ''
    const tableRows = dashboard.rows.map((row) => `<tr>${dashboard.columns.map((column) => {
      const value = esc(column.getValue ? column.getValue(row) : row[column.key])
      const href = dashboard.rowLink?.(row)
      return `<td>${href ? `<a href="${esc(href)}">${value}</a>` : value}</td>`
    }).join('')}</tr>`).join('')
    const tableFilters = dashboard.columns.map((column, columnIndex) => {
      const values = [...new Set(dashboard.rows.map((row) => String(column.getValue ? column.getValue(row) ?? '' : row[column.key] ?? '')).filter(Boolean))]
        .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
      return `<label class="snapshot-filter"><span>${esc(column.label)}</span><select data-column-filter="${columnIndex}"><option value="">All</option>${values.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join('')}</select></label>`
    }).join('')
    const tableHeadings = dashboard.columns.map((column, columnIndex) => `<th><button class="sort-column" data-sort-column="${columnIndex}" type="button">${esc(column.label)} <span aria-hidden="true">↕</span></button></th>`).join('')
    const snapshotJson = dashboard.snapshot
      ? JSON.stringify(dashboard.snapshot).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')
      : ''
    const liveSnapshotScript = dashboard.snapshot
      ? dashboard.snapshot.type === 'quotations'
        ? buildQuotationSnapshotScript()
        : buildLiveSnapshotScript()
      : ''
    const dashboardMetrics = dashboard.metrics ?? []
    const analytics = dashboardMetrics.length ? `<div class="analytics">${dashboardMetrics.map(([label, value]) => `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div>` : ''
    const heatmap = dashboard.heatmap
    const heatmapGroups = [
      { key: 'CONFIGURATOR', label: 'Config', color: '52, 85, 166' },
      { key: 'MANUAL', label: 'Manual', color: '186, 96, 55' },
    ]
    const heatmapMaxCount = heatmap?.rows.reduce(
      (max, row) => Math.max(max, row.total.count),
      0,
    ) ?? 0
    const heatmapMaxValue = heatmap?.rows.reduce(
      (max, row) => Math.max(max, Math.abs(row.total.inr)),
      0,
    ) ?? 0
    const formatHeatmapMoney = (value) => `₹${Number(value || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`
    const heatmapCell = (value, rowTotal, seriesTotal, color, isMoney, convertedItems) => {
      const max = isMoney ? heatmapMaxValue : heatmapMaxCount
      const intensity = max ? Math.min(1, Math.abs(value) / max) : 0
      const rowShare = rowTotal ? Math.abs(value) / Math.abs(rowTotal) * 100 : 0
      const seriesShare = seriesTotal ? Math.abs(value) / Math.abs(seriesTotal) * 100 : 0
      const displayValue = isMoney
        ? convertedItems ? formatHeatmapMoney(value) : '—'
        : Number(value || 0).toLocaleString('en-IN')
      return `<td style="background-color:rgba(${color},${(0.06 + intensity * 0.24).toFixed(3)})"><strong>${esc(displayValue)}</strong><small>${rowShare.toFixed(1)}% of group · ${seriesShare.toFixed(1)}% of total</small></td>`
    }
    const heatmapRows = heatmap?.hasDimension
      ? heatmap.rows.map((row) => `<tr><th>${esc(row.label)}</th>${heatmapGroups.map(({ key, color }) => heatmapCell(
        row[key].count,
        row.total.count,
        heatmap.totals[key].count,
        color,
        false,
        row[key].convertedItems,
      )).join('')}${heatmapCell(row.total.count, row.total.count, heatmap.totals.total.count, '110, 117, 129', false, row.total.convertedItems)}${heatmapGroups.map(({ key, color }) => heatmapCell(
        row[key].inr,
        row.total.inr,
        heatmap.totals[key].inr,
        color,
        true,
        row[key].convertedItems,
      )).join('')}${heatmapCell(row.total.inr, row.total.inr, heatmap.totals.total.inr, '110, 117, 129', true, row.total.convertedItems)}</tr>`).join('')
      : ''
    const heatmapTotals = heatmap?.hasDimension
      ? `<tr><th>All ${esc(heatmap.dimensionLabel.toLowerCase())} groups</th>${heatmapGroups.map(({ key }) => `<td><strong>${Number(heatmap.totals[key].count).toLocaleString('en-IN')}</strong></td>`).join('')}<td><strong>${Number(heatmap.totals.total.count).toLocaleString('en-IN')}</strong></td>${heatmapGroups.map(({ key }) => `<td><strong>${heatmap.totals[key].convertedItems ? esc(formatHeatmapMoney(heatmap.totals[key].inr)) : '—'}</strong></td>`).join('')}<td><strong>${heatmap.totals.total.convertedItems ? esc(formatHeatmapMoney(heatmap.totals.total.inr)) : '—'}</strong></td></tr>`
      : ''
    const hasInteractiveHeatmap = dashboard.snapshot?.type === 'quotations' &&
      dashboard.snapshot.heatmapDimensions?.length
    const heatmapSection = hasInteractiveHeatmap
      ? `<section class="panel table-section snapshot-heatmap-section" id="snapshot-heatmap" hidden><div class="snapshot-toolbar"><div><h2 id="snapshot-heatmap-title">Usage heatmap</h2><p id="snapshot-heatmap-summary"></p></div><label class="snapshot-filter"><span>Search heatmap groups</span><input id="snapshot-heatmap-search" type="search" placeholder="Search groups"></label></div><div class="data-table"><table><thead><tr><th rowspan="2" id="snapshot-heatmap-dimension">Group</th><th colspan="3">Quotation count</th><th colspan="3">Converted value (INR)</th></tr><tr><th>Config</th><th>Manual</th><th>Total</th><th>Config</th><th>Manual</th><th>Total</th></tr></thead><tbody id="snapshot-heatmap-body"></tbody><tfoot id="snapshot-heatmap-footer"></tfoot></table></div><button class="snapshot-heatmap-more" id="snapshot-heatmap-more" type="button" hidden>Show more groups</button><p class="footnote">Material groups can include multiple item rows per quotation; non-material groups assign each quotation once.</p></section>`
      : heatmap?.hasDimension
        ? `<section class="panel table-section"><h2>${esc(heatmap.dimensionLabel)} usage heatmap</h2><p>Quotation counts and converted INR, split between Config and Manual. This heatmap reflects the filters active when exported.</p><div class="data-table"><table><thead><tr><th rowspan="2">${esc(heatmap.dimensionLabel)}</th><th colspan="3">Quotation count</th><th colspan="3">Converted value (INR)</th></tr><tr>${heatmapGroups.map(({ label }) => `<th>${label}</th>`).join('')}<th>Total</th>${heatmapGroups.map(({ label }) => `<th>${label}</th>`).join('')}<th>Total</th></tr></thead><tbody>${heatmapRows || `<tr><td colspan="7">No heatmap data is available for this selection.</td></tr>`}</tbody><tfoot>${heatmapTotals}</tfoot></table></div><p class="footnote">${heatmap.dimensionLabel === 'Material' ? 'Quotations with multiple materials count once for each material.' : 'Each quotation is assigned to one selected field group; values use converted header totals.'}</p></section>`
        : ''
    const decisionHelpers = (dashboard.decisionHelpers ?? []).map((helper) => `<li>${esc(helper)}</li>`).join('')
    const decisionSection = `${heatmapSection}${decisionHelpers
      ? `<section class="panel insights"><h2>Decision support</h2><p>Use these quantitative prompts to prioritize review; confirm policy and source records before taking action.</p><ul>${decisionHelpers}</ul></section>`
      : ''}`
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
      :root{font:15px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#202738;background:#f4f6fa}*{box-sizing:border-box}body{margin:0;background:#f4f6fa;color:#202738}main{width:min(1600px,calc(100% - 64px));margin:auto;padding:36px 0 48px}.report-header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;margin-bottom:26px}.eyebrow{display:flex;align-items:center;gap:9px;color:#687386;font-size:12px;letter-spacing:.09em;text-transform:uppercase}.eyebrow i{width:18px;height:2px;background:#4169e1}.report-header h1{margin:10px 0 6px;font-size:34px;letter-spacing:-.04em;line-height:1.12}.report-header p{margin:0;color:#687386}.source{display:block;margin-top:7px}.filters{display:flex;flex-wrap:wrap;gap:8px;margin-top:15px}.filters span{padding:6px 10px;border:1px solid #dce2eb;border-radius:8px;background:#fff;color:#46536a;font-size:12px}.filters b{margin-right:4px;color:#202738}.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin:22px 0 34px}.panel{border:1px solid #dce2eb;border-radius:14px;background:#fff;box-shadow:0 5px 20px #1825410a}.kpi{min-height:130px;padding:18px 20px}.kpi>span{display:block;color:#687386;font-size:12px;font-weight:650}.kpi strong{display:block;margin:10px 0;font-size:26px;letter-spacing:-.025em}.kpi small{display:block;color:#7a8494;font-size:11px}.section-title{display:flex;justify-content:space-between;align-items:end;margin-bottom:14px}.section-title h2{margin:0;font-size:22px}.section-title p{margin:3px 0 0;color:#687386}.chart-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(330px,.9fr);gap:16px}.chart-grid.is-tat{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.chart-grid.quotation-charts{grid-template-columns:repeat(2,minmax(0,1fr))}.trend-export-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.trend-panel{min-width:0;padding:20px}.trend-panel h2{margin:0 0 4px;font-size:17px}.trend-panel>p{margin:0 0 16px;color:#687386;font-size:12px}.export-line-chart{width:100%;overflow-x:auto}.export-line-chart svg{display:block;width:100%;min-width:560px}.trend-grid-line{stroke:#e4e8ef;stroke-width:1}.trend-axis{fill:#687386;font:11px ui-sans-serif,system-ui,sans-serif}.chart-panel{padding:20px;min-width:0}.chart-panel h2{margin:0 0 4px;font-size:17px}.chart-panel>p{margin:0 0 20px;color:#687386;font-size:12px}.bar-list{display:grid;gap:15px}.bar-entry{min-width:0}.bar-meta{display:flex;justify-content:space-between;gap:12px;margin-bottom:6px;font-size:12px}.bar-label{display:flex;align-items:center;gap:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bar-number{font-weight:650;white-space:nowrap}.tone{width:8px;height:8px;flex:none;border-radius:50%;background:#4169e1}.tone-1{background:#159777}.tone-2{background:#7759cc}.tone-3{background:#df8b36}.tone-4{background:#d65773}.tone-5{background:#398da8}.tone-6{background:#78869c}.bar-track{height:8px;overflow:hidden;border-radius:99px;background:#edf0f5}.bar-fill{display:block;height:100%;border-radius:inherit;background:#4169e1}.bar-fill.tone-1{background:#159777}.bar-fill.tone-2{background:#7759cc}.bar-fill.tone-3{background:#df8b36}.bar-fill.tone-4{background:#d65773}.bar-fill.tone-5{background:#398da8}.bar-fill.tone-6{background:#78869c}.note{display:block;margin-top:16px;color:#7a8494}.pie-series h3{margin:0 0 8px;color:#687386;font-size:12px}.pie-layout{display:grid;grid-template-columns:minmax(150px,.85fr) minmax(140px,1fr);align-items:center;gap:14px}.pie-visual{width:100%;max-width:230px}.legend{display:grid;gap:8px}.legend-row{display:grid;grid-template-columns:9px minmax(0,1fr);gap:2px 8px;align-items:center;font-size:11px}.legend-row>i{grid-row:span 2;width:9px;height:9px;border-radius:50%}.legend-row>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.legend-row>b{font-size:11px}.legend-row small{color:#7a8494;font-weight:500}.pie-series+.pie-series{margin-top:22px;padding-top:18px;border-top:1px solid #e6eaf0}.stage-panel ol{display:grid;gap:12px;margin:0;padding:0;list-style:none}.stage-panel li{display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;gap:10px;padding:11px;border:1px solid #e6eaf0;border-radius:10px}.stage-marker{display:grid;width:30px;height:30px;place-items:center;border-radius:9px;background:#eef2ff;color:#4169e1;font-weight:700}.stage-panel li strong,.stage-panel li small{display:block}.stage-panel li small{color:#687386;font-size:11px}.stage-panel li>b{text-align:right}.chart-total{margin-bottom:12px}.chart-total strong,.chart-total small{display:block}.chart-total strong{font-size:22px}.chart-total small{color:#687386;font-size:11px}.filters-section,.table-section,.insights{margin-top:26px;padding:22px}.filters-section h2,.table-section h2,.insights h2{margin:0;font-size:20px}.filters-section p,.table-section p,.insights p{margin:4px 0 14px;color:#687386;font-size:12px}.data-table{overflow:auto}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:10px 11px;border-bottom:1px solid #e6eaf0;text-align:left;vertical-align:top}th{position:sticky;top:0;background:#f5f7fa;color:#46536a;font-weight:650}td{max-width:360px}tr:last-child td{border-bottom:0}a{color:#155eef;text-decoration:underline;text-underline-offset:2px}.insights ul{display:grid;gap:9px;margin:14px 0;padding-left:20px}.insights li{padding-left:3px}.analytics{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:18px 0}.analytics>div{padding:13px;border:1px solid #e6eaf0;border-radius:9px}.analytics span,.analytics strong{display:block}.analytics span{color:#687386;font-size:11px}.analytics strong{margin-top:5px;font-size:17px}.footnote{margin-top:16px!important;padding-top:12px;border-top:1px solid #e6eaf0}.footer{padding:16px 0;color:#7a8494;font-size:11px}@media(max-width:900px){main{width:calc(100% - 32px);padding-top:22px}.chart-grid,.chart-grid.is-tat,.chart-grid.quotation-charts,.trend-export-grid{grid-template-columns:1fr}.report-header{display:block}.pie-layout{grid-template-columns:minmax(140px,.8fr) minmax(140px,1fr)}}@media print{main{width:100%;padding:0}.report-header,.panel,.filters-section,.table-section,.insights{break-inside:avoid;box-shadow:none}.chart-grid,.trend-export-grid{grid-template-columns:1fr 1fr}th{position:static}a{color:#111}}
      </style><style>.snapshot-controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;align-items:end}.snapshot-filter{display:grid;gap:5px;color:#46536a;font-size:11px;font-weight:600}.snapshot-filter input,.snapshot-filter select{width:100%;min-height:38px;padding:8px 10px;border:1px solid #dce2eb;border-radius:8px;background:#fff;color:#202738;font:inherit}.snapshot-toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}.snapshot-toolbar button,.sort-column{padding:7px 10px;border:1px solid #dce2eb;border-radius:7px;background:#fff;color:#46536a;font:inherit;cursor:pointer}.snapshot-pager{display:flex;align-items:center;gap:10px}.snapshot-pager button:disabled{opacity:.45;cursor:default}.sort-column{padding:2px 4px;border:0;background:transparent;font-weight:650}.data-table tr[hidden]{display:none}.active-filter-list{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0;padding:0;list-style:none}.active-filter-list li{padding:7px 10px;border:1px solid #dce2eb;border-radius:8px;background:#fff;color:#46536a;font-size:12px}.snapshot-controls select[multiple]{min-height:110px}.live-chart{margin:0 0 20px;padding:18px;border:1px solid #e6eaf0;border-radius:12px;background:#fff}.live-chart h2{margin:0;font-size:19px}.live-chart>p{color:#687386;font-size:12px}.live-chart .bar-list{max-width:850px}@media(max-width:900px){.snapshot-toolbar{align-items:flex-start;flex-direction:column}}</style></head><body><main><header class="report-header"><div><div class="eyebrow"><i></i>${esc(dashboard.category)} � REPORT ${esc(dashboard.number)}</div><h1>${esc(dashboard.reportTitle)}</h1><p>${esc(subtitle)}<span class="source">Source: ${esc(subtitle.split(' � ').at(-1))} � Exported ${esc(new Date().toLocaleString())}</span></p></div></header><section class="kpis" id="snapshot-kpis">${kpis}</section>${dashboard.filters?.length ? `<section class="panel filters-section"><h2>Filters applied to this snapshot</h2><p>Filter selections used when the report was exported.</p><ul class="active-filter-list">${dashboard.filters.map((item) => `<li>${esc(item)}</li>`).join('')}</ul></section>` : ''}${dashboard.snapshot ? `<section class="panel filters-section"><h2>Interactive report filters</h2><p>Selections update KPIs, charts, insights, and table together.</p><div class="snapshot-controls" id="snapshot-controls"></div></section><section class="panel filters-section"><h2>Report charts</h2><div class="live-chart" id="snapshot-chart-data"></div></section>` : chart}<section class="panel filters-section" ${dashboard.snapshot ? 'hidden' : ''}><h2>Interactive table filters</h2><p>Search and refine the rows included in this export; KPIs and charts retain the dashboard values captured at export time.</p><div class="snapshot-toolbar"><label class="snapshot-filter"><span>Search rows</span><input id="snapshot-search" type="search" placeholder="Search all columns"></label><button id="snapshot-reset" type="button">Reset table filters</button></div><div class="snapshot-controls">${tableFilters}</div></section><section class="panel table-section"><div class="snapshot-toolbar"><div><h2>${esc(dashboard.tableTitle)}</h2><p>${esc(dashboard.tableDescription)}</p><span id="snapshot-result-count" aria-live="polite"></span></div><div class="snapshot-pager"><button id="snapshot-previous" type="button">Previous</button><span id="snapshot-page">Page 1</span><button id="snapshot-next" type="button">Next</button></div></div><div class="data-table"><table id="snapshot-table"><thead><tr>${tableHeadings}</tr></thead><tbody>${tableRows || `<tr><td colspan="${dashboard.columns.length}">No rows</td></tr>`}</tbody></table></div></section><section class="panel insights" id="snapshot-insights"><h2>Business insights &amp; recommended checks</h2><p>Observations recalculate with the report filters.</p><ul data-insights-list></ul>${analytics}</section>${decisionSection}<footer class="footer">Generated by QReporterApp � This standalone export contains the report data and controls shown at export time.</footer></main>${dashboard.snapshot ? `<script type="application/json" id="snapshot-model">${snapshotJson}</script>${liveSnapshotScript}` : `<script>document.querySelectorAll('[data-sort-column]').forEach(button=>button.addEventListener('click',()=>{const table=document.getElementById('snapshot-table'),body=table.tBodies[0],rows=[...body.rows],column=Number(button.dataset.sortColumn),direction=button.dataset.direction==='asc'?-1:1;button.dataset.direction=direction===1?'asc':'desc';rows.sort((a,b)=>a.cells[column].innerText.localeCompare(b.cells[column].innerText,undefined,{numeric:true,sensitivity:'base'})*direction).forEach(row=>body.append(row))}))</script>`}</body></html>`
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${fileName || 'qreporter-reports'}.html`
    anchor.click()
    URL.revokeObjectURL(url)
    return
  }
  const sectionHtml = sections.map((section) => {
    const headers = section.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('')
    const rows = section.rows.map((row) => `<tr>${section.columns.map((column) => {
      const rawValue = column.getValue ? column.getValue(row) : row[column.key]
      const link = column.getLink?.(row)
      const value = escapeHtml(rawValue)
      return `<td>${link ? `<a href="${escapeHtml(link)}">${value}</a>` : value}</td>`
    }).join('')}</tr>`).join('')
    return `<section><h2>${escapeHtml(section.title)}</h2>${section.description ? `<p>${escapeHtml(section.description)}</p>` : ''}<div class="table-wrap"><table><thead><tr>${headers}</tr></thead><tbody>${rows || `<tr><td colspan="${section.columns.length}">No rows</td></tr>`}</tbody></table></div></section>`
  }).join('')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
    :root{color-scheme:light dark;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}*{box-sizing:border-box}body{margin:0;background:#f4f6fa;color:#172033}main{max-width:1200px;margin:auto;padding:32px 24px}header{padding:24px 28px;background:#fff;border:1px solid #dce2eb;border-radius:14px;margin-bottom:24px}h1{margin:0 0 6px;font-size:28px}h2{margin:0 0 10px;font-size:20px}header p,section>p{color:#58647a;margin:0 0 14px}section{margin:22px 0;padding:22px;background:#fff;border:1px solid #dce2eb;border-radius:14px}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:9px 11px;border-bottom:1px solid #e6eaf0;vertical-align:top}th{background:#f5f7fa;color:#46536a;position:sticky;top:0}tr:last-child td{border-bottom:0}a{color:#155eef;text-decoration:underline;text-underline-offset:2px}footer{padding:14px;color:#657086;font-size:12px}@media(prefers-color-scheme:dark){body{background:#10151e;color:#e7ebf3}header,section{background:#171e29;border-color:#303b4d}header p,section>p,footer{color:#aeb9ca}th{background:#202a38;color:#d0d9e7}th,td{border-color:#303b4d}a{color:#84adff}}@media print{body{background:white;color:#111}main{max-width:none;padding:0}header,section{break-inside:avoid;border-color:#bbb;box-shadow:none;margin:12px 0;padding:14px}th{position:static;background:#eee}a{color:#111}}
    </style></head><body><main><header><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p><p>Exported ${escapeHtml(new Date().toLocaleString())}</p></header>${sectionHtml}<footer>Generated by QReporterApp. Links open the corresponding report in the source site.</footer></main></body></html>`
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${fileName || 'qreporter-reports'}.html`
  anchor.click()
  URL.revokeObjectURL(url)
}
