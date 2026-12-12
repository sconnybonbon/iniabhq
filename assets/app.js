/* INIAB report terminal — loads per-report JSON, renders a sortable table + report + framework. */
let REPORTS=[];

const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const bandColor=(v,max)=>{const r=v/max;return r>=.75?'var(--good)':r>=.6?'#7fd36a':r>=.5?'var(--mid)':'var(--bad)';};
const tierDot={hi:'var(--gold)',high:'var(--good)',watch:'var(--mid)',out:'var(--bad)',pending:'var(--dim)'};
const tierRank={hi:4,high:3,watch:2,out:1,pending:0};
const entryMeta={build:{t:'Build',c:'good',note:'Dips are opportunities — accumulate into weakness'},patient:{t:'Patient',c:'mid',note:'Quality, but wait for a better entry'},caution:{t:'Caution',c:'bad',note:'A fall is a warning — do not average down'},watch:{t:'Watch',c:'dim',note:'No entry read yet'}};
const entryRank={build:3,patient:2,caution:1,watch:0};

const LS={get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v);}catch(e){return d;}},
          set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};

let stars=new Set(LS.get('iniab_stars',[]));
let state={f:'all',q:'',sector:'all',exch:'all',minCore:0,
  sort:LS.get('iniab_sort',{key:'core',dir:-1}),
  density:LS.get('iniab_density','comfortable')};

function wmaChip(r){
  if(r.wma===null||r.wma===undefined) return '<span class="chip dimchip mono">—</span>';
  const below=r.wma<=0, big=r.wma>15;
  const col=below?'var(--good)':(big?'var(--bad)':'var(--mid)');
  const tri=below?'▼':'▲';
  const sign=r.wma>0?'+':'';
  return `<span class="chip mono" style="color:${col};border-color:color-mix(in srgb,${col} 40%,transparent)">${tri} ${sign}${r.wma}%</span>`;
}

/* ---------- table cells ---------- */
function scoreCell(v,max){
  if(v===null||v===undefined)return '<span class="dash mono">—</span>';
  return `<div class="scorecell"><span class="scorenum mono">${v}<i>/${max}</i></span><span class="scorebar"><b style="width:${v/max*100}%;background:${bandColor(v,max)}"></b></span></div>`;
}
function refCell(r){
  if(r.ref===null||r.ref===undefined)return '<span class="dash mono">—</span>';
  const sym=r.cur==='USD'?'$':r.cur==='GBP'?'£':'A$';
  const val=typeof r.ref==='number'?r.ref.toFixed(2):r.ref;
  return `<span class="refp mono">${sym}${val}</span>`;
}
function fvCell(r){
  if(r.ref===null||r.ref===undefined||!r.fvspine||r.fvspine.base===undefined)return '<span class="dash mono">—</span>';
  const base=r.fvspine.base, ref=r.ref;
  const up=(base-ref)/ref*100;
  const pct=(up>=0?'+':'')+Math.round(up)+'%';
  let label,cls;
  if(up>=10){label='Discount';cls='good';} else if(up<=-10){label='Stretched';cls='bad';} else {label='Fair';cls='mid';}
  let pos;
  if(r.fvspine.bear!==undefined&&r.fvspine.bull!==undefined){
    pos=Math.max(4,Math.min(96,(ref-r.fvspine.bear)/(r.fvspine.bull-r.fvspine.bear)*100));
  }else{ pos=up>=10?28:up<=-10?74:50; }
  return `<div class="fvwrap"><div class="fvbar"><span class="fvmark" style="left:${pos}%"></span></div><span class="fvlab mono ${cls}">${label} ${pct}</span></div>`;
}
function shortDate(r){return r.date?r.date.replace(' · DRAFT',''):'—';}
function entryCell(r){const e=entryMeta[r.entry];if(!e)return '<span class="dash mono">—</span>';const wait=r.entryPrice?`<div class="entrywait mono">${esc(r.entryPrice)}</div>`:'';return `<div class="entrywrap"><span class="entrypill ${e.c}" title="${esc(e.note)}">${e.t}</span>${wait}</div>`;}

/* ---------- filters / sort ---------- */
const FILTERS={all:r=>true,hi:r=>r.tc==='hi'||r.tc==='high',below:r=>r.wma!==null&&r.wma<0,
  asym:r=>r.asym!==null&&r.asym>=18,core60:r=>r.core!==null&&r.core>=60,stars:r=>stars.has(r.id)};

const COLS=[{k:'name',label:'Company',a:'l'},{k:'tier',label:'Verdict',a:'l'},
  {k:'core',label:'CORE',a:'r'},{k:'apex',label:'APEX',a:'r'},{k:'asym',label:'ASYM',a:'r'},
  {k:'ref',label:'Ref',a:'r'},{k:'fv',label:'FV position',a:'l'},{k:'wma',label:'vs 200WMA',a:'r'},{k:'entry',label:'Entry',a:'l'},{k:'ts',label:'Date',a:'r'}];

function sortVal(r,k){
  if(k==='name')return r.name.toLowerCase();
  if(k==='tier')return tierRank[r.tc];
  if(k==='fv')return (r.fvspine&&r.fvspine.base!=null&&r.ref!=null)?(r.fvspine.base-r.ref)/r.ref:null;
  if(k==='entry')return r.entry?entryRank[r.entry]:null;
  if(k==='ref')return r.ref; if(k==='wma')return r.wma; if(k==='ts')return r.ts;
  return r[k];
}
function sortRows(list){
  const {key,dir}=state.sort;
  return list.slice().sort((a,b)=>{
    let va=sortVal(a,key),vb=sortVal(b,key);
    const na=(va===null||va===undefined),nb=(vb===null||vb===undefined);
    if(na&&nb)return 0; if(na)return 1; if(nb)return -1;
    if(typeof va==='string')return va<vb?-dir:va>vb?dir:0;
    return (va-vb)*dir;
  });
}

/* ---------- library ---------- */
function statTiles(){
  const scored=REPORTS.filter(r=>r.core!==null);
  const hi=scored.filter(r=>r.tc==='hi'||r.tc==='high').length;
  const below=scored.filter(r=>r.wma!==null&&r.wma<0).length;
  const avg=scored.length?Math.round(scored.reduce((a,r)=>a+r.core,0)/scored.length):0;
  return [['Coverage',scored.length],['High+ conviction',hi],['Below 200WMA',below],['Avg CORE',avg+'<i> /100</i>']]
   .map(([l,v])=>`<div class="tile"><div class="tlab">${l}</div><div class="tval mono">${v}</div></div>`).join('');
}
function companyCell(r){
  const starred=stars.has(r.id);
  const thesis=state.density==='comfortable'?`<div class="co-thesis">${esc(r.thesis)}</div>`:'';
  return `<td class="co">
    <button class="star ${starred?'on':''}" data-star="${r.id}" aria-label="Star">${starred?'★':'☆'}</button>
    <div class="co-main">
      <div class="co-top"><span class="tkbadge mono">${esc(r.tk)}</span>${r.status==='draft'?'<span class="drafttag mono">DRAFT</span>':''}</div>
      <div class="co-name">${esc(r.name)}</div>
      <div class="co-meta mono">${esc(r.sector)}</div>
      ${thesis}
    </div></td>`;
}
function row(r){
  return `<tr class="rrow" data-id="${r.id}">
    ${companyCell(r)}
    <td class="vcell"><span class="tierpill mono" style="--c:${tierDot[r.tc]}">${esc(r.tier)}</span></td>
    <td class="num">${scoreCell(r.core,100)}</td>
    <td class="num">${scoreCell(r.apex,40)}</td>
    <td class="num">${scoreCell(r.asym,25)}</td>
    <td class="num">${refCell(r)}</td>
    <td class="fvtd">${fvCell(r)}</td>
    <td class="num">${wmaChip(r)}</td>
    <td class="entrytd">${entryCell(r)}</td>
    <td class="num datecell"><span class="dt mono">${esc(shortDate(r))}</span><span class="rowarrow">→</span></td>
  </tr>`;
}
function headerRow(){
  return '<tr>'+COLS.map(c=>{
    const active=state.sort.key===c.k;
    const ind=active?(state.sort.dir===-1?'▾':'▴'):'';
    return `<th class="th-${c.a}${active?' th-active':''}" data-sort="${c.k}">${c.label}<span class="sortind">${ind}</span></th>`;
  }).join('')+'</tr>';
}
function renderLibrary(){
  const sectors=[...new Set(REPORTS.map(r=>r.sector))].sort();
  const exchanges=[...new Set(REPORTS.map(r=>r.tk.split(':')[0]))].sort();
  let list=REPORTS.filter(FILTERS[state.f])
    .filter(r=>state.sector==='all'||r.sector===state.sector)
    .filter(r=>state.exch==='all'||r.tk.split(':')[0]===state.exch)
    .filter(r=>r.core===null?state.minCore===0:r.core>=state.minCore)
    .filter(r=>{if(!state.q)return true;const h=(r.tk+' '+r.name+' '+r.sector+' '+r.thesis).toLowerCase();return h.includes(state.q.toLowerCase());});
  list=sortRows(list);
  const chips=[['all','All reports'],['hi','High+ conviction'],['below','Below 200WMA'],['asym','High asymmetry ≥18'],['core60','CORE ≥ 60'],['stars','Watchlist ★']]
    .map(([k,l])=>`<button class="chip fchip ${state.f===k?'on':''}" data-f="${k}">${l}</button>`).join('');
  $('#app').innerHTML=`
   <section class="lib wrap">
     <div class="libhead">
       <div><div class="eyebrow">INIAB × Munger · Member library</div><h1 class="h1">Stock reports</h1></div>
       <div class="libhead-r">
         <span class="showing mono">${list.length} / ${REPORTS.length}</span>
         <div class="density">
           <button class="dbtn ${state.density==='compact'?'on':''}" data-d="compact">Compact</button>
           <button class="dbtn ${state.density==='comfortable'?'on':''}" data-d="comfortable">Comfortable</button>
         </div>
       </div>
     </div>
     <div class="tiles">${statTiles()}</div>
     <div class="controls">
       <div class="chips">${chips}</div>
       <div class="row2">
         <div class="searchwrap"><span class="searchico">⌕</span><input id="q" class="search" placeholder="Search ticker, company, sector or thesis" value="${esc(state.q)}"><span class="slashhint mono">/</span></div>
         <select id="exch" class="sel mono"><option value="all">All exchanges</option>${exchanges.map(x=>`<option ${state.exch===x?'selected':''}>${esc(x)}</option>`).join('')}</select>
         <select id="sector" class="sel mono"><option value="all">All sectors</option>${sectors.map(s=>`<option ${state.sector===s?'selected':''}>${esc(s)}</option>`).join('')}</select>
         <label class="slider mono">CORE ≥ <input type="range" id="minc" min="0" max="100" value="${state.minCore}"><b id="mincv">${state.minCore}</b></label>
       </div>
     </div>
     <div class="tablewrap ${state.density}">
       <table class="rtable"><thead>${headerRow()}</thead><tbody>${list.map(row).join('')||'<tr><td colspan="10" class="empty">No reports match these filters.</td></tr>'}</tbody></table>
     </div>
   </section>`;
  bindLibrary();
}
function bindLibrary(){
  const app=$('#app');
  app.querySelectorAll('.fchip').forEach(b=>b.onclick=()=>{state.f=b.dataset.f;renderLibrary();});
  app.querySelectorAll('.dbtn').forEach(b=>b.onclick=()=>{state.density=b.dataset.d;LS.set('iniab_density',state.density);renderLibrary();});
  app.querySelectorAll('th[data-sort]').forEach(th=>th.onclick=()=>{
    const k=th.dataset.sort;
    if(state.sort.key===k)state.sort.dir*=-1; else state.sort={key:k,dir:(k==='name')?1:-1};
    LS.set('iniab_sort',state.sort);renderLibrary();});
  const q=$('#q');if(q)q.oninput=()=>{state.q=q.value;const p=q.selectionStart;renderLibrary();const n=$('#q');n.focus();n.setSelectionRange(p,p);};
  const ex=$('#exch');if(ex)ex.onchange=e=>{state.exch=e.target.value;renderLibrary();};
  const sc=$('#sector');if(sc)sc.onchange=e=>{state.sector=e.target.value;renderLibrary();};
  const mc=$('#minc');if(mc){mc.oninput=()=>{state.minCore=+mc.value;$('#mincv').textContent=mc.value;};mc.onchange=()=>renderLibrary();}
  app.querySelectorAll('.star').forEach(b=>b.onclick=e=>{e.stopPropagation();const id=b.dataset.star;stars.has(id)?stars.delete(id):stars.add(id);LS.set('iniab_stars',[...stars]);renderLibrary();});
  app.querySelectorAll('.rrow').forEach(tr=>tr.onclick=()=>{location.hash='r-'+tr.dataset.id;});
}

/* ---------- report ---------- */
function gauge(v,max,color){
  if(v===null){return `<div class="gauge"><svg viewBox="0 0 120 120"><circle class="gtrack" cx="60" cy="60" r="50"/></svg><div class="gnum"><span class="mono" style="color:var(--dim)">—</span></div></div>`;}
  const C=2*Math.PI*50, pct=Math.max(0,Math.min(1,v/max)), rot=135;
  return `<div class="gauge"><svg viewBox="0 0 120 120">
    <circle class="gtrack" cx="60" cy="60" r="50" transform="rotate(${rot} 60 60)" stroke-dasharray="${C*0.75} ${C}"/>
    <circle cx="60" cy="60" r="50" transform="rotate(${rot} 60 60)" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C*0.75} ${C}" stroke-dashoffset="${C-C*0.75*pct}"/>
    </svg><div class="gnum"><b>${v}</b><span class="mono">/ ${max}</span></div></div>`;
}
function whyPanel(title,score,max,bullets,color){
  if(!bullets||!bullets.length)return '';
  return `<div class="why"><div class="whytop"><span class="eyebrow">Why ${title}</span><span class="mono whyscore" style="color:${color}">${score}<i>/${max}</i></span></div>
    <ul>${bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul></div>`;
}
function renderReport(id){
  const r=REPORTS.find(x=>x.id===id);if(!r){location.hash='library';return;}
  const scored=r.core!==null;
  const priceStr=(!r.price||r.price==='—')?'—':(/[0-9]/.test(r.price)?(r.cur==='USD'?'$':r.cur==='GBP'?'':'A$')+r.price:r.price);
  $('#app').innerHTML=`
   <article class="rep wrap">
     <a class="back mono" href="#library">← All reports</a>
     <div class="metarow">
       <span class="tkbadge mono big">${esc(r.tk)}</span>
       <span class="mono metadim">${esc(r.sector)}</span>
       <span class="mono metadim">${esc(r.date)}</span>
       ${r.status==='draft'?'<span class="drafttag mono">DRAFT PASS</span>':''}
       <span class="sp"></span><span class="nfa">NOT FINANCIAL ADVICE</span>
     </div>
     <span class="tierpill mono big" style="--c:${tierDot[r.tc]}">● ${esc(r.tier)}</span>
     <h1 class="repname">${esc(r.name)}</h1>
     <div class="price mono">LAST PRICE <b>${priceStr}</b> ${(!r.price||r.price==='—')?'':'<span>'+esc(r.cur)+'</span>'}</div>
     <div class="eyebrow" style="margin-top:22px">Executive thesis</div>
     <p class="exec">${esc(r.thesis)}</p>
     ${scored?`<div class="gauges">
        <div class="gw">${gauge(r.core,100,'var(--good)')}<div class="gcap"><b>CORE</b><span>Business quality &amp; durability</span></div></div>
        <div class="gw">${gauge(r.apex,40,'var(--mid)')}<div class="gcap"><b>APEX</b><span>Growth runway &amp; capital allocation</span></div></div>
        <div class="gw">${gauge(r.asym,25,'var(--cyan)')}<div class="gcap"><b>ASYMMETRY</b><span>Risk/reward skew &amp; mispricing</span></div></div>
      </div>
      <div class="whys">
        ${whyPanel('CORE',r.core,100,r.whyCore,'var(--good)')}
        ${whyPanel('APEX',r.apex,40,r.whyApex,'var(--mid)')}
        ${whyPanel('ASYMMETRY',r.asym,25,r.whyAsym,'var(--cyan)')}
      </div>
      <div class="telem">
        <div class="eyebrow">Price telemetry</div>
        <div class="telemrow">
          <div class="telemlabel">Share price vs 200-week moving average</div>
          ${wmaChip(r)}
          <span class="mono conf">slope ${r.slope||'—'} · ${r.conf}</span>
        </div>
      </div>
      <div class="headline">
        <div class="hitem"><span class="eyebrow">Q1 · Can it rise 30%?</span><p>${esc(r.q1)}</p></div>
        <div class="hitem"><span class="eyebrow">Q2 · −20% = crazy value?</span><p>${esc(r.q2)}</p></div>
        <div class="hitem knock"><span class="eyebrow">The knockout risk</span><p>${esc(r.knockout)}</p></div>
        <div class="hitem"><span class="eyebrow">Payoff (bull:bear)</span><p>${esc(r.payoff)}</p></div>
        <div class="hitem"><span class="eyebrow">Base fair value</span><p>${esc(r.fv||'—')}</p></div>
        <div class="hitem one"><span class="eyebrow">One-line thesis</span><p>${esc(r.one)}</p></div>
      </div>`
     :`<div class="pending mono">Not yet run through the committee — on the watchlist.<br>${esc(r.one)}</div>`}
   </article>`;
}

/* ---------- framework ---------- */
function renderFramework(){
  $('#app').innerHTML=`<section class="wrap fw">
    <div class="eyebrow">The method</div>
    <h1 class="h1">One committee, scored the same way every time</h1>
    <p class="fwp">Every report runs through a 9-member committee and three engines. Nothing is scored twice. The chart never adds points — it only frames entry.</p>
    <div class="fwgrid">
      <div class="fwcard"><span class="mono" style="color:var(--good)">CORE / 100</span><h3>The business &amp; the price</h3><p>Moat, returns on capital, cash quality, balance sheet, valuation vs expectations. Gates cap the tier.</p></div>
      <div class="fwcard"><span class="mono" style="color:var(--mid)">APEX / 40</span><h3>Conviction overlay</h3><p>Quadrant &amp; entry, management &amp; board, bull/base/bear. Only a CORE ≥ 65 can be promoted.</p></div>
      <div class="fwcard"><span class="mono" style="color:var(--cyan)">ASYMMETRY / 25</span><h3>Payoff &amp; margin of safety</h3><p>Can it rise 30%? If it drops 20%, is that a gift or a warning? Re-expresses CORE/APEX as a forward payoff.</p></div>
      <div class="fwcard"><span class="mono" style="color:var(--muted)">200WMA · 0 pts</span><h3>The patience gauge</h3><p>Price vs the 200-week line and its slope — context and entry timing only. A cheap chart never rescues a bad business.</p></div>
    </div>
    <a class="back mono" href="#library" style="margin-top:28px;display:inline-block">← Back to the library</a>
  </section>`;
}

/* ---------- router + boot ---------- */
function route(){
  const h=location.hash.replace('#','')||'library';
  $('#nav-lib').classList.toggle('active',h==='library'||h.startsWith('r-'));
  $('#nav-fw').classList.toggle('active',h==='framework');
  if(h.startsWith('r-'))renderReport(h.slice(2));
  else if(h==='framework')renderFramework();
  else renderLibrary();
  window.scrollTo(0,0);
}
async function boot(){
  try{
    const idx=await (await fetch('./data/index.json',{cache:'no-cache'})).json();
    REPORTS=await Promise.all(idx.map(id=>fetch(`./data/reports/${id}.json`,{cache:'no-cache'}).then(res=>{if(!res.ok)throw new Error(id);return res.json();})));
  }catch(e){
    $('#app').innerHTML='<div class="wrap" style="padding-top:48px;color:var(--bad)">Could not load reports. Check <span class="mono">data/index.json</span> and the files in <span class="mono">data/reports/</span>.</div>';
    return;
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='/'&&!/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName||'')){const q=$('#q');if(q){e.preventDefault();q.focus();}}
  });
  window.addEventListener('hashchange',route);
  route();
}
boot();
