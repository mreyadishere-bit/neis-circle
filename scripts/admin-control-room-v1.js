/* NEIS Circle — exact Admin Control Room metrics, daily growth and compact sections. */
(()=>{'use strict';
if(window.__neisAdminControlRoomV1)return;
window.__neisAdminControlRoomV1=true;
const OWNER='25b556a3-ec6f-49e7-ac6c-1b09720e3bfd';
const isAdmin=()=>typeof state!=='undefined'&&state?.isAdmin===true;
const isOwner=()=>typeof authUser!=='undefined'&&authUser?.id===OWNER&&isAdmin();
if(typeof admin!=='function')return;
const previousAdmin=admin;
let requestNo=0,loading=false,queued=false,lastData=null;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=value=>{const x=Number(value);return Number.isFinite(x)&&x>=0?x:0};
const count=value=>Math.round(n(value)).toLocaleString();
const exactCount=value=>value===null||value===undefined||!Number.isFinite(Number(value))?'—':count(value);
const signed=value=>{const x=Math.round(Number(value)||0);return (x>0?'+':'')+x.toLocaleString()};
const time=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString():'—'};
const today=()=>document.getElementById('acrDailyGrowth');
const metricLabels={
 total_users:'Users',total_posts:'Posts',total_circles:'Circles',total_messages:'Messages',
 total_articles:'Articles',total_profiles:'Profiles',pending_gallery:'Pending gallery',pending_reports:'Open reports',
 database_bytes:'Database size',storage_bytes:'Storage size'
};
const metricKeys=['total_users','total_profiles','total_posts','total_circles','total_messages','total_articles','pending_gallery','pending_reports'];
function kpiMarkup(){
 return '<div class="stat-grid acr-kpi-grid">'+metricKeys.map(key=>
  '<div class="stat acr-kpi"><strong data-acr-kpi="'+key+'">—</strong><small>'+metricLabels[key]+'</small></div>'
 ).join('')+'</div>';
}
function panelMarkup(){
 return '<section id="acrDailyGrowth" class="module-card acr-daily-panel" aria-label="Daily growth">'+
  '<header class="acr-panel-head"><div><h2>Daily Growth</h2><p>Exact database totals · UTC snapshots · refreshed on every admin visit</p></div>'+
  '<div class="acr-panel-actions"><span id="acrStatus" role="status">Connecting…</span><button type="button" id="acrRefresh">↻ Refresh Data</button></div></header>'+
  '<div class="acr-delta-grid">'+
  '<article><span>1 day</span><strong id="acrDelta1d">—</strong><small id="acrDelta1dMeta">Waiting for a second snapshot</small></article>'+
  '<article><span>7 days</span><strong id="acrDelta7d">—</strong><small id="acrDelta7dMeta">Building a 7-day baseline</small></article>'+
  '<article><span>30 days</span><strong id="acrDelta30d">—</strong><small id="acrDelta30dMeta">Building a 30-day baseline</small></article>'+
  '</div>'+
  '<div class="acr-chart-head"><div><b>Daily totals</b><small id="acrChartCaption">Chronological · UTC</small></div>'+
  '<label>Metric <select id="acrMetricSelect"><option value="total_users">Users</option><option value="total_posts">Posts</option><option value="total_circles">Circles</option><option value="total_messages">Messages</option>'+ (isOwner()?'<option value="database_bytes">Database bytes</option><option value="storage_bytes">Storage bytes</option>':'') +'</select></label></div>'+
  '<div id="acrChart" class="acr-chart" role="img" aria-label="Daily database totals chart"><p>Loading daily history…</p></div>'+
  '<p id="acrUpdated" class="acr-updated">Last updated: —</p>'+
  (isOwner()?'<div id="acrTechnical" class="acr-technical"><div class="acr-tech-grid">'+
  '<article><span>Database size</span><strong id="acrDatabaseBytes">—</strong></article>'+
  '<article><span>Storage objects</span><strong id="acrStorageBytes">—</strong></article></div>'+
  '<div class="acr-count-head"><b>Exact row counts by table</b><small>PostgreSQL COUNT(*) · partition parents only</small></div>'+
  '<div class="acr-count-scroll"><table><thead><tr><th>Table</th><th>Rows</th></tr></thead><tbody id="acrTableCounts"><tr><td colspan="2">Loading…</td></tr></tbody></table></div>'+
  '</div>':'')+'</section>';
}
function getDate(date){return String(date||'').slice(0,10)}
function dateObj(date){const [y,m,d]=getDate(date).split('-').map(Number);return y&&m&&d?new Date(Date.UTC(y,m-1,d)):null}
function dayDiff(a,b){const x=dateObj(a),y=dateObj(b);return x&&y?Math.round((x-y)/86400000):NaN}
function deltaText(current,base){return metricKeys.slice(0,6).map(key=>
 metricLabels[key]+' '+signed(n(current?.[key])-n(base?.[key]))
).join(' · ')}
function baselineFor(history,days,todayRow){
 const target=dateObj(todayRow?.date);if(!target)return null;
 target.setUTCDate(target.getUTCDate()-days);
 const targetStr=target.toISOString().slice(0,10);
 const exact=history.find(row=>getDate(row.date)===targetStr);
 return exact||(history.length>1?history[0]:null);
}
function updateDelta(id,history,todayRow,days){
 const value=document.getElementById('acrDelta'+id),meta=document.getElementById('acrDelta'+id+'Meta');
 if(!value||!meta)return;
 const base=days===1?history.length>1?history[history.length-2]:null:baselineFor(history,days,todayRow);
 if(!base){
   value.textContent='Baseline';
   meta.textContent=history.length===1?
    'Today is recorded. Day-over-day appears after the next daily snapshot.':
    'Needs a snapshot from '+days+' days earlier; no value is invented.';
   return;
 }
 const elapsed=dayDiff(todayRow.date,base.date);
 value.textContent=signed(n(todayRow.total_users)-n(base.total_users))+' users';
 const userDelta=n(todayRow.total_users)-n(base.total_users),userBase=n(base.total_users);
 const percent=userBase>0?' · '+(userDelta/userBase*100>0?'+':'')+(userDelta/userBase*100).toFixed(1)+'%':' · % baseline unavailable (0 users)';
 meta.textContent=(elapsed===days?'Exact '+days+'-day comparison':'Available baseline · '+elapsed+' days')+percent+
  ' · Posts '+signed(n(todayRow.total_posts)-n(base.total_posts))+
  ' · Circles '+signed(n(todayRow.total_circles)-n(base.total_circles))+
  ' · Messages '+signed(n(todayRow.total_messages)-n(base.total_messages))+
  (isOwner()&&todayRow.technical_ready===true&&base.technical_ready===true?' · DB '+signed(n(todayRow.database_bytes)-n(base.database_bytes))+' B · Storage '+signed(n(todayRow.storage_bytes)-n(base.storage_bytes))+' B':'');
}
function drawChart(history){
 const root=document.getElementById('acrChart');if(!root)return;
 root.replaceChildren();
 const select=document.getElementById('acrMetricSelect');
 const key=select?.value||'total_users';
 const technical=key==='database_bytes'||key==='storage_bytes';
 const source=technical?history.filter(row=>row.technical_ready===true):history;
 const rows=source.slice(-90);
 if(!rows.length){root.textContent=technical?'Waiting for the first Main Admin technical snapshot.':'No daily snapshots yet.';return}
 const values=rows.map(row=>n(row[key]));
 const high=Math.max(1,...values);
 const previous=new Map();
 rows.forEach((row,i)=>previous.set(getDate(row.date),i?values[i-1]:null));
 const fragment=document.createDocumentFragment();
 rows.forEach((row,i)=>{
  const bar=document.createElement('div');bar.className='acr-bar-column';
  const fill=document.createElement('div');fill.className='acr-bar';
  fill.style.height=Math.max(2,values[i]/high*100)+'%';
  const change=i?values[i]-values[i-1]:null;
  const date=getDate(row.date);
  const technical=key==='database_bytes'||key==='storage_bytes';
  const valueText=technical?Math.round(values[i]).toLocaleString()+' bytes':count(values[i]);
  const tooltip=date+' · '+metricLabels[key]+': '+valueText+
    (change===null?' · First available baseline':' · Daily change: '+signed(change)+(technical?' bytes':''));
  fill.title=tooltip;fill.setAttribute('aria-label',tooltip);
  const dateLabel=document.createElement('span');dateLabel.textContent=date.slice(5);
  dateLabel.title=date;
  bar.append(fill,dateLabel);fragment.append(bar);
 });
 root.append(fragment);
 const caption=document.getElementById('acrChartCaption');
 if(caption)caption.textContent=rows.length+' UTC day'+(rows.length===1?'':'s')+' · oldest to newest · '+metricLabels[key];
}
function render(data){
 const root=today();if(!root||!isAdmin())return;
 const current=data?.today||{};
 lastData=data;
 for(const key of metricKeys){
  const node=document.querySelector('[data-acr-kpi="'+key+'"]');
  if(node)node.textContent=exactCount(current[key]);
 }
 const history=(Array.isArray(data?.history)?data.history:[])
  .filter(row=>/^\d{4}-\d{2}-\d{2}$/.test(getDate(row.date)))
  .sort((a,b)=>getDate(a.date).localeCompare(getDate(b.date)));
 // The snapshot table has one row per UTC date. Deduplicate defensively in rendering.
 const unique=[...new Map(history.map(row=>[getDate(row.date),row])).values()];
 updateDelta('1d',unique,current,1);
 updateDelta('7d',unique,current,7);
 updateDelta('30d',unique,current,30);
 drawChart(unique);
 const status=document.getElementById('acrStatus');
 if(status)status.textContent='● Live · '+unique.length+' daily snapshots';
 const updated=document.getElementById('acrUpdated');
 if(updated)updated.textContent='Last updated: '+time(data?.last_updated||current.recorded_at)+' · Timezone: UTC';
 if(isOwner()){
  const tech=document.getElementById('acrTechnical');if(tech)tech.hidden=false;
  const ready=current.technical_ready===true;
  const db=document.getElementById('acrDatabaseBytes');
  const storage=document.getElementById('acrStorageBytes');
  if(db)db.textContent=ready?bytes(current.database_bytes):'Waiting for technical snapshot';
  if(storage)storage.textContent=ready?bytes(current.storage_bytes):'Waiting for technical snapshot';
  const table=document.getElementById('acrTableCounts');
  if(table){
   table.replaceChildren();
   const entries=Object.entries(current.per_table_counts||{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
   if(!entries.length){const tr=table.insertRow(),td=tr.insertCell();td.colSpan=2;td.textContent=ready?'No exact table row counts were returned.':'Expand Database & Storage to collect exact table counts.'}
   for(const [name,value] of entries){const tr=table.insertRow();tr.insertCell().textContent=name;tr.insertCell().textContent=count(value)}
  }
 }
}
function bytes(value){
 const nBytes=n(value);
 if(nBytes>=1073741824)return (nBytes/1073741824).toFixed(2)+' GiB';
 if(nBytes>=1048576)return (nBytes/1048576).toFixed(2)+' MiB';
 if(nBytes>=1024)return (nBytes/1024).toFixed(2)+' KiB';
 return Math.round(nBytes)+' B';
}
function sectionTitle(card){
 const heading=card.querySelector('h2,h3,.page-title h2,[data-section-title]');
 return (heading?.textContent||card.getAttribute('aria-label')||card.id||'Admin section').trim().replace(/\s+/g,' ');
}
function makeCollapsible(card){
 if(card.querySelector(':scope > .acr-disclosure'))return;
 const title=sectionTitle(card),lower=title.toLowerCase();
 const summary=document.createElement('summary');summary.className='acr-disclosure-title';
 const label=document.createElement('span');label.textContent=title;
 const chevron=document.createElement('span');chevron.className='acr-chevron';chevron.setAttribute('aria-hidden','true');
 summary.append(label,chevron);
 const details=document.createElement('details');details.className='acr-disclosure';
 const urgent=/moderation|report|queue|admin controls/.test(lower);
 const countPending=n((state?.gallery||[]).filter(x=>!x.approved).length)+n((state?.reports||[]).filter(x=>!['resolved','dismissed','closed'].includes(String(x.status||'').toLowerCase())).length);
 details.open=urgent&&(countPending>0||/admin controls/.test(lower));
 const body=document.createElement('div');body.className='acr-disclosure-body';
 while(card.firstChild)body.append(card.firstChild);
 const duplicateHeading=body.querySelector('h2,h3');
 if(duplicateHeading&&duplicateHeading.textContent.trim().replace(/\\s+/g,' ')===title)duplicateHeading.hidden=true;
 details.append(summary,body);card.append(details);card.classList.add('acr-organized-card');
}
function enhanceMarkup(html){
 if(!isAdmin())return html;
 const template=document.createElement('template');template.innerHTML=html;
 const grid=template.content.querySelector('.admin-hero .stat-grid');
 if(grid)grid.outerHTML=kpiMarkup();
 const hero=template.content.querySelector('.admin-hero');
 if(hero&&!template.content.querySelector('#acrDailyGrowth'))hero.insertAdjacentHTML('afterend',panelMarkup());
 const direct=[...template.content.children];
 for(const card of direct){
  if(card.matches?.('.module-card')&&!card.matches('.admin-hero'))makeCollapsible(card);
 }
 return template.innerHTML;
}
admin=function(){
 const html=previousAdmin.apply(this,arguments);
 if(!isAdmin())return html;
 queueMicrotask(()=>{if(state?.view==='admin')void load(true)});
 return enhanceMarkup(html);
};
async function load(force=false){
 if(!isAdmin()||state?.view!=='admin'||!today()||typeof sb==='undefined'||!sb)return;
 if(loading){queued=true;return}
 loading=true;const current=++requestNo;
 const status=document.getElementById('acrStatus');if(status)status.textContent='● Updating live database counts…';
 const button=document.getElementById('acrRefresh');if(button)button.disabled=true;
 try{
  const response=await sb.rpc('main_admin_control_room_metrics');
  if(response.error)throw response.error;
  if(current!==requestNo||!isAdmin()||!today()?.isConnected)return;
  render(response.data);
 }catch(error){
  if(current===requestNo&&today()?.isConnected){
   const s=document.getElementById('acrStatus');if(s)s.textContent='● Metrics unavailable';
   const updated=document.getElementById('acrUpdated');if(updated)updated.textContent='Could not refresh exact counts: '+String(error?.message||'Try again.').slice(0,180);
  }
 }finally{
  loading=false;if(button?.isConnected)button.disabled=false;
  if(queued){queued=false;void load(true)}
 }
}
document.addEventListener('click',event=>{
 if(event.target?.closest?.('#acrRefresh')){void refreshEverything();return}
});
async function refreshEverything(){
 if(!isAdmin())return;
 const jobs=[load(true)];
 // Refresh independent owner-only panels in parallel; they call their own protected RPCs.
 if(isOwner()){
  const selectors=['#neisDbRefresh','[data-neis-usage-refresh]','#neisGalleryStorageRefresh'];
  for(const selector of selectors){
   const button=document.querySelector(selector);
   const disclosure=button?.closest('details.acr-disclosure');
   if(button&&(!disclosure||disclosure.open))jobs.push(Promise.resolve().then(()=>button.click()));
  }
 }
 await Promise.allSettled(jobs);
}
document.addEventListener('change',event=>{
 if(event.target?.id==='acrMetricSelect'&&lastData){
  const history=(lastData.history||[]).slice().sort((a,b)=>getDate(a.date).localeCompare(getDate(b.date)));
  drawChart(history);
 }
});
})();