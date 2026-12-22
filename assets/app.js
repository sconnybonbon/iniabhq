/* INIAB report terminal — sortable table + full committee report + framework. */
let REPORTS=[];

const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const bandColor=(v,max)=>{const r=v/max;return r>=.75?'var(--good)':r>=.6?'#7fd36a':r>=.5?'var(--mid)':'var(--bad)';};
const tierDot={hi:'var(--gold)',high:'var(--good)',watch:'var(--mid)',out:'var(--bad)',pending:'var(--dim)'};
const tierRank={hi:4,high:3,watch:2,out:1,pending:0};
const entryMeta={build:{t:'Build',c:'good',note:'Dips are opportunities — accumulate into weakness'},patient:{t:'Patient',c:'mid',note:'Quality, but wait for a better entry'},caution:{t:'Caution',c:'bad',note:'A fall is a warning — do not average down'},watch:{t:'Watch',c:'dim',note:'No entry read yet'}};
const entryRank={build:3,patient:2,caution:1,watch:0};
const sym=cur=>cur==='USD'?'$':cur==='GBP'?'£':'A$';

const LS={get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v);}catch(e){return d;}},
          set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};
let stars=new Set(LS.get('iniab_stars',[]));
let state={f:'all',q:'',sector:'all',exch:'all',minCore:0,verified:false,
  sort:LS.get('iniab_sort2',{key:'tier',dir:-1}),density:LS.get('iniab_density','comfortable')};

function wmaChip(r){
  if(r.wma===null||r.wma===undefined) return '<span class="chip dimchip mono">—</span>';
  const w=r.wma, screened=(r.tc==='out');
  let col;
  if(screened||w<-40) col='#B91C1C';            /* distress — muted crimson */
  else if(w>=-35&&w<=-5) col='var(--good)';      /* sweet spot — emerald */
  else if(w>5) col='#92400E';                    /* extended / above — ochre */
  else col='var(--muted)';                       /* neutral slate */
  const arrow=w<=0?'▼':'▲';
  return `<span class="chip mono wchip" style="color:${col};border-color:color-mix(in srgb,${col} 32%,transparent);background:color-mix(in srgb,${col} 7%,transparent)">${arrow} ${w>0?'+':''}${w}%</span>`;
}

/* ---------- table cells ---------- */
function scoreCell(v,max){
  if(v===null||v===undefined)return '<span class="dash mono">—</span>';
  return `<div class="scorecell"><span class="scorenum mono">${v}<i>/${max}</i></span><span class="scorebar"><b style="width:${v/max*100}%;background:var(--brand-ink)"></b></span></div>`;
}
function refCell(r){
  if(r.ref===null||r.ref===undefined)return '<span class="dash mono">—</span>';
  const val=typeof r.ref==='number'?r.ref.toFixed(2):r.ref;
  return `<span class="refp mono">${sym(r.cur)}${val}</span>`;
}
function fvCell(r){
  if(r.ref===null||r.ref===undefined||!r.fvspine||r.fvspine.base===undefined)return '<span class="dash mono">—</span>';
  const base=r.fvspine.base, ref=r.ref;
  const up=(base-ref)/ref*100, pct=(up>=0?'+':'')+Math.round(up)+'%';
  let label,cls;
  if(up>=10){label='Discount';cls='good';} else if(up<=-10){label='Stretched';cls='bad';} else {label='Fair';cls='mid';}
  let pos;
  if(r.fvspine.bear!==undefined&&r.fvspine.bull!==undefined){
    pos=Math.max(4,Math.min(96,(ref-r.fvspine.bear)/(r.fvspine.bull-r.fvspine.bear)*100));
  }else{ pos=up>=10?28:up<=-10?74:50; }
  return `<div class="fvwrap"><div class="fvbar"><span class="fvmark" style="left:${pos}%"></span></div><span class="fvlab mono ${cls}">${label} ${pct}</span></div>`;
}
function shortDate(r){return r.date?r.date.replace(' · DRAFT',''):'—';}
function entryShort(s){if(!s)return '';let t=String(s).split('(')[0].split(';')[0];t=t.replace(/\s*band\s*$/i,'').replace(/[\s—–-]+$/,'').trim();return t;}
function entryCell(r){const e=entryMeta[r.entry];if(!e)return '<span class="dash mono">—</span>';const full=r.entryPrice||'';const short=entryShort(full);const wait=short?`<div class="entrywait mono" title="${esc(full)}">${esc(short)}</div>`:'';return `<div class="entrywrap"><span class="entrypill ${e.c}" title="${esc(e.note)}">${e.t}</span>${wait}</div>`;}

/* ---------- filters / sort ---------- */
const FILTERS={all:r=>true,hi:r=>r.tc==='hi'||r.tc==='high',below:r=>r.wma!==null&&r.wma<0,
  asym:r=>r.asym!==null&&r.asym>=18,core60:r=>r.core!==null&&r.core>=60,stars:r=>stars.has(r.id)};
const COLS=[{k:'name',label:'Company',a:'l'},{k:'tier',label:'Verdict',a:'l'},
  {k:'core',label:'CORE',a:'r'},{k:'apex',label:'APEX',a:'r'},{k:'asym',label:'ASYM',a:'r'},
  {k:'ref',label:'Ref',a:'r'},{k:'fv',label:'FV position',a:'l'},{k:'wma',label:'vs 200WMA',a:'r'},{k:'entry',label:'Entry',a:'l'},{k:'ts',label:'Date',a:'r'}];
function sortVal(r,k){
  if(k==='name')return r.name.toLowerCase();
  if(k==='tier')return (tierRank[r.tc]||0)*1000+(r.core||0);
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
  const n=scored.length||1;
  const hi=scored.filter(r=>r.tc==='hi'||r.tc==='high').length;
  const below=scored.filter(r=>r.wma!==null&&r.wma<0).length;
  const avg=scored.length?Math.round(scored.reduce((a,r)=>a+r.core,0)/scored.length):0;
  const tiles=[
    {l:'Coverage',v:scored.length,c:'Active universe',f:'all'},
    {l:'High+ conviction',v:hi,c:'of coverage',pill:Math.round(hi/n*100)+'%',f:'hi'},
    {l:'Below 200WMA',v:below,c:'Entry zone',f:'below'},
    {l:'Avg CORE',v:avg+'<i> /100</i>',c:'Across coverage',f:'core60'}
  ];
  return tiles.map(t=>`<button class="tile${state.f===t.f?' on':''}" data-f="${t.f}"><div class="tlab">${t.l}</div><div class="tval mono">${t.v}</div><div class="tctx">${t.pill?`<span class="pctpill mono">${t.pill}</span> `:''}${t.c}</div></button>`).join('');
}
function companyCell(r){
  const starred=stars.has(r.id);
  const thesis=state.density==='comfortable'?`<div class="co-thesis">${esc(r.thesis)}</div>`:'';
  const draft=r.status==='draft'?'<span class="drafttag mono">DRAFT</span>':'';
  return `<td class="co">
    <button class="star ${starred?'on':''}" data-star="${r.id}" aria-label="Star">${starred?'★':'☆'}</button>
    <div class="co-main">
      <div class="co-name">${esc(r.name)}</div>
      <div class="co-meta"><span class="tkbadge mono">${esc(r.tk)}</span>${draft}<span class="co-sector">${esc(r.sector)}</span></div>
      ${thesis}
    </div></td>`;
}
function row(r){
  return `<tr class="rrow${r.tc==='out'?' muted':''}" data-id="${r.id}">
    ${companyCell(r)}
    <td class="vcell"><span class="tierpill mono tp-${r.tc}" style="--c:${tierDot[r.tc]}">${esc(r.tier)}</span></td>
    <td class="num">${scoreCell(r.core,100)}</td>
    <td class="num">${scoreCell(r.apex,40)}</td>
    <td class="num">${scoreCell(r.asym,25)}</td>
    <td class="num">${refCell(r)}</td>
    <td class="fvtd">${fvCell(r)}</td>
    <td class="num">${wmaChip(r)}</td>
    <td class="entrytd">${entryCell(r)}</td>
    <td class="num datecell"><span class="dt mono">${esc(shortDate(r))}</span></td>
    <td class="arrowcell"><span class="rowarrow">›</span></td>
  </tr>`;
}
function headerRow(){
  return '<tr>'+COLS.map(c=>{
    const active=state.sort.key===c.k;
    const ind=active?(state.sort.dir===-1?'▾':'▴'):'';
    return `<th class="th-${c.a}${active?' th-active':''}" data-sort="${c.k}">${c.label}<span class="sortind">${ind}</span></th>`;
  }).join('')+'<th class="th-arrow" aria-hidden="true"></th></tr>';
}
function renderLibrary(){
  const sectors=[...new Set(REPORTS.map(r=>r.sector))].sort();
  const exchanges=[...new Set(REPORTS.map(r=>r.tk.split(':')[0]))].sort();
  let list=REPORTS.filter(FILTERS[state.f])
    .filter(r=>state.sector==='all'||r.sector===state.sector)
    .filter(r=>state.exch==='all'||r.tk.split(':')[0]===state.exch)
    .filter(r=>!state.verified||r.status==='final')
    .filter(r=>{if(!state.q)return true;const h=(r.tk+' '+r.name+' '+r.sector+' '+r.thesis).toLowerCase();return h.includes(state.q.toLowerCase());});
  list=sortRows(list);
  const cnt=k=>REPORTS.filter(FILTERS[k]).length;
  const chips=[['all','All reports'],['hi','High+ conviction'],['below','Below 200WMA'],['asym','High asym ≥18'],['core60','CORE ≥ 60'],['stars','Watchlist ★']]
    .map(([k,l])=>`<button class="chip fchip ${state.f===k?'on':''}" data-f="${k}">${l} <i class="fcount">${cnt(k)}</i></button>`).join('');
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
         <label class="vtoggle mono"><input type="checkbox" id="verif" ${state.verified?'checked':''}><span class="vtrack"><span class="vknob"></span></span>Verified only</label>
       </div>
     </div>
     <div class="tablewrap ${state.density}">
       <table class="rtable"><thead>${headerRow()}</thead><tbody>${list.map(row).join('')||'<tr><td colspan="11" class="empty">No reports match these filters.</td></tr>'}</tbody></table>
     </div>
   </section>`;
  bindLibrary();
}
function bindLibrary(){
  const app=$('#app');
  app.querySelectorAll('.fchip,.tile[data-f]').forEach(b=>b.onclick=()=>{state.f=b.dataset.f;renderLibrary();});
  app.querySelectorAll('.dbtn').forEach(b=>b.onclick=()=>{state.density=b.dataset.d;LS.set('iniab_density',state.density);renderLibrary();});
  app.querySelectorAll('th[data-sort]').forEach(th=>th.onclick=()=>{
    const k=th.dataset.sort;
    if(state.sort.key===k)state.sort.dir*=-1; else state.sort={key:k,dir:(k==='name')?1:-1};
    LS.set('iniab_sort2',state.sort);renderLibrary();});
  const q=$('#q');if(q)q.oninput=()=>{state.q=q.value;const p=q.selectionStart;renderLibrary();const n=$('#q');n.focus();n.setSelectionRange(p,p);};
  const ex=$('#exch');if(ex)ex.onchange=e=>{state.exch=e.target.value;renderLibrary();};
  const sc=$('#sector');if(sc)sc.onchange=e=>{state.sector=e.target.value;renderLibrary();};
  const vf=$('#verif');if(vf)vf.onchange=()=>{state.verified=vf.checked;renderLibrary();};
  app.querySelectorAll('.star').forEach(b=>b.onclick=e=>{e.stopPropagation();const id=b.dataset.star;stars.has(id)?stars.delete(id):stars.add(id);LS.set('iniab_stars',[...stars]);renderLibrary();});
  app.querySelectorAll('.rrow').forEach(tr=>tr.onclick=()=>{location.hash='r-'+tr.dataset.id;});
}

/* ---------- report ---------- */
function gauge(v,max,color){
  const R=46,C=2*Math.PI*R;
  if(v===null){return `<div class="gauge"><svg viewBox="0 0 112 112"><circle class="gtrack" cx="56" cy="56" r="46"/></svg><div class="gnum"><span class="mono" style="color:var(--dim)">—</span></div></div>`;}
  const pct=Math.max(0,Math.min(1,v/max));
  return `<div class="gauge"><svg viewBox="0 0 112 112">
    <circle class="gtrack" cx="56" cy="56" r="46"/>
    <circle cx="56" cy="56" r="46" fill="none" stroke="${color}" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C*(1-pct)).toFixed(2)}" transform="rotate(-90 56 56)"/>
    </svg><div class="gnum"><b>${v}</b><span class="mono">/ ${max}</span></div></div>`;
}
function whyPanel(title,score,max,bullets,color){
  if(!bullets||!bullets.length)return '';
  return `<div class="why"><div class="whytop"><span class="eyebrow">Why ${title}</span><span class="mono whyscore" style="color:${color}">${score}<i>/${max}</i></span></div>
    <ul>${bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul></div>`;
}
const sbClass=(v,max)=>{const r=v/max;return r>=.7?'s-hi':r>=.45?'s-md':'s-lo';};
function scoreBadge(v,max){return `<span class="sb ${sbClass(v,max)} mono">${v}/${max}</span>`;}
const vpill=v=>`<span class="mpill ${v==='PASS'?'pass':v==='PARTIAL'?'partial':'fail'}">${v}</span>`;
const INFO={CORE:'Business quality & the price — moat, returns on capital, cash quality, balance sheet, valuation. Scored out of 100.',APEX:'Conviction overlay — quadrant & entry, management & board, bull/base/bear. Out of 40; only a CORE ≥ 65 can be promoted.',ASYMMETRY:'Forward payoff — can it rise 30%, and is a −20% drop a gift or a warning? Out of 25; never promotes a tier.',MUNGER:'Six Munger quality checks — understandable, durable moat, returns on capital, management, financial fortress, runway.'};
function infoIcon(k){return `<span class="info" tabindex="0"><span class="ii">i</span><span class="tip">${esc(INFO[k]||'')}</span></span>`;}
function subLines(arr,fallback){if(Array.isArray(arr)&&arr.length)return arr.map(l=>`<span>${esc(l)}</span>`).join('');return fallback?`<span>${esc(fallback)}</span>`:'';}
function mungerDonut(boxes){
  const n=boxes.length||6,r=46,C=2*Math.PI*r,seg=C/n,gap=5;
  const col=v=>v==='PASS'?'var(--good)':v==='PARTIAL'?'var(--mid)':'var(--bad)';
  const arcs=boxes.map((b,i)=>`<circle cx="60" cy="60" r="${r}" fill="none" stroke="${col(b.v)}" stroke-width="13" stroke-dasharray="${(seg-gap).toFixed(2)} ${(C-seg+gap).toFixed(2)}" stroke-dashoffset="${(-i*seg).toFixed(2)}" transform="rotate(-90 60 60)"/>`).join('');
  const pass=boxes.filter(b=>b.v==='PASS').length;
  return `<div class="donut"><svg viewBox="0 0 120 120">${arcs}</svg><div class="dcen"><b class="mono">${pass}<i>/${n}</i></b><span>PASS</span></div></div>`;
}
function segRing(segs,total,max,color){
  const R=46,C=2*Math.PI*R,gap=3,tot=segs.reduce((a,s)=>a+s.w,0)||1;
  const col=r=>r>=.7?'var(--good)':r>=.45?'var(--mid)':'var(--bad)';
  let off=0,arcs='';
  segs.forEach(s=>{const len=C*(s.w/tot),dash=Math.max(1,len-gap);arcs+=`<circle cx="60" cy="60" r="${R}" fill="none" stroke="${col(s.r)}" stroke-width="12" stroke-dasharray="${dash.toFixed(2)} ${(C-dash).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"/>`;off+=len;});
  return `<div class="donut"><svg viewBox="0 0 120 120">${arcs}</svg><div class="dcen"><b class="mono" style="color:${color}">${total}<i>/${max}</i></b></div></div>`;
}
function daysSince(ts){const s=String(ts);if(s.length<8)return null;const d=new Date(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8));return Math.max(0,Math.round((Date.now()-d.getTime())/86400000));}

/* ---- tab builders (return '' when no data) ---- */
function techTab(r){
  if(!r.tech)return '';
  const t=r.tech, rows=[['Current price',t.price],['200WMA value',`${t.wma} <span class="mut">(band ${esc(t.band)})</span>`],['Position',t.position],['Slope',t.slope],['Method',t.method],['Confidence',`<b class="conf-hi">${esc(t.conf)}</b>`]];
  return `<div class="rpanel" id="p-tech"><div class="rp-head"><h3>200-Week Patience Gauge</h3><span class="ctxnote">Context only · 0 points · never promotes a tier</span></div>
    <div class="techgrid">
      <table class="kvt">${rows.map(([k,v])=>`<tr><td class="kvk">${k}</td><td class="kvv mono">${v}</td></tr>`).join('')}</table>
      <div class="vbox"><div class="vbox-h">Why the vendors mislead</div><p>${esc(t.vendor)}</p></div>
    </div>
    <div class="tnote"><b>T2 · Position & slope.</b> ${esc(t.t2)}</div>
    <div class="tnote"><b>T3 · Corroboration.</b> ${esc(t.t3)}</div></div>`;
}
function coreTab(r){
  if(!r.coreComponents)return '';
  const rows=r.coreComponents.map(c=>`
    <tr class="ctr" data-ev="ev-${c.n}"><td class="mono cnum">${c.n}</td><td class="cname">${esc(c.name)}</td><td class="num">${scoreBadge(c.score,c.max)}</td><td class="cread">${esc(c.read)}</td></tr>
    <tr class="cev" id="ev-${c.n}"><td></td><td colspan="3">${esc(c.ev)}</td></tr>`).join('');
  return `<div class="rpanel" id="p-core"><div class="rp-head"><h3 class="rh rh-core">CORE · ${r.core}/100</h3><span class="ctxnote">Click a row for the evidence</span></div>
    <table class="ctable"><thead><tr><th>#</th><th>Component</th><th class="num">Score</th><th>One-line read</th></tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><td></td><td class="cname"><b>RAW TOTAL</b></td><td class="num"><span class="voltpill">${r.core}/100</span></td><td class="cread"><b>${esc(r.conviction||r.tier)}</b></td></tr></tfoot></table>
    ${r.coreGates?`<div class="tnote">${esc(r.coreGates)}</div>`:''}</div>`;
}
function mungerTab(r){
  if(!r.mungerBoxes)return '';
  const rows=r.mungerBoxes.map(b=>`<tr><td>${esc(b.box)}</td><td>${vpill(b.v)}</td><td class="mut mono">${esc(b.where)}</td><td class="cread">${esc(b.why)}</td></tr>`).join('');
  const m=r.munger||{};
  return `<div class="rpanel" id="p-munger"><div class="rp-head"><h3>Munger-box crosswalk</h3><span class="ctxnote">${m.pass||0} PASS · ${m.partial||0} PARTIAL · ${m.fail||0} FAIL</span></div>
    <table class="ctable"><thead><tr><th>Box</th><th>Verdict</th><th>Scored in</th><th>Why</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function invertTab(r){
  if(!r.invert)return '';
  return `<div class="rpanel" id="p-invert"><div class="rp-head"><h3>The Invert — top 3 permanent-loss paths</h3><span class="ctxnote">Not "underperform" — permanent capital impairment</span></div>
    <ol class="invertlist">${r.invert.map((p,i)=>`<li>${i===0?'<span class="kobadge">KNOCKOUT</span> ':''}<b>${esc(p.t)}</b> ${esc(p.b)}</li>`).join('')}</ol></div>`;
}
function apexTab(r){
  if(!r.apexPillars)return '';
  const rows=r.apexPillars.map(p=>`<tr><td class="cname"><b>${esc(p.p)}</b>${p.chg?` <span class="chgtag mono">${esc(p.chg)}</span>`:''}</td><td class="num">${scoreBadge(p.score,p.max)}</td><td class="cread">${esc(p.read)}</td></tr>`).join('');
  const c=r.apexCases;
  const cases=c?`<div class="cases">
    <div class="casebox base"><div class="caseh">BASE → FV ${esc(c.base.fv)}</div><p>${esc(c.base.t)}</p></div>
    <div class="casebox bull"><div class="caseh">BULL → FV ${esc(c.bull.fv)}</div><p>${esc(c.bull.t)}</p></div>
    <div class="casebox bear"><div class="caseh">BEAR → FV ${esc(c.bear.fv)}</div><p>${esc(c.bear.t)}</p></div></div>`:'';
  return `<div class="rpanel" id="p-apex"><div class="rp-head"><h3 class="rh rh-apex">APEX · ${r.apex}/40</h3><span class="ctxnote">Conviction overlay — only a CORE ≥ 65 can be promoted</span></div>
    <table class="ctable"><thead><tr><th>Pillar</th><th class="num">Score</th><th>Read</th></tr></thead><tbody>${rows}</tbody></table>
    ${r.apexTotalNote?`<div class="tnote">${esc(r.apexTotalNote)}</div>`:''}${cases}</div>`;
}
function asymTab(r){
  if(!r.asymM)return '';
  const spine=r.asymSpine?`<table class="ctable spine"><thead><tr><th>Case</th><th class="num">FV</th><th class="num">vs spot</th><th>Driver</th></tr></thead><tbody>${r.asymSpine.map(s=>`<tr><td>${esc(s.case)}</td><td class="num mono">${esc(s.fv)}</td><td class="num mono ${s.pct.indexOf('−')>-1?'neg':'pos'}">${esc(s.pct)}</td><td class="cread">${esc(s.driver)}</td></tr>`).join('')}</tbody></table>`:'';
  const ms=r.asymM.map(m=>`<tr><td class="cname">${esc(m.m)}</td><td class="num">${scoreBadge(m.score,m.max)}</td><td class="cread">${esc(m.note)}</td></tr>`).join('');
  const flags=r.asymFlags?`<div class="flags sm">${r.asymFlags.map(f=>`<span class="flag neutral">${esc(f)}</span>`).join('')}</div>`:'';
  return `<div class="rpanel" id="p-asym"><div class="rp-head"><h3 class="rh rh-asym">ASYMMETRY · ${r.asym}/25</h3><span class="ctxnote">Re-expresses CORE/APEX as a forward payoff — never adds to the score</span></div>
    ${spine}<table class="ctable" style="margin-top:12px"><tbody>${ms}</tbody></table>${flags}
    ${r.asymEV?`<div class="tnote"><b>EV note.</b> ${esc(r.asymEV)}</div>`:''}</div>`;
}
function ladderTab(r){
  if(!r.ladder)return '';
  const rows=r.ladder.map(l=>`<tr><td><b>${esc(l.rung)}</b></td><td class="num mono">${esc(l.price)}</td><td class="cread">${esc(l.val)}</td><td class="num mono neg">${esc(l.vs)}</td><td><span class="mpill ${l.tone==='ctx'?'ctx':'hc'}">${esc(l.label)}</span></td><td class="cread">${esc(l.note)}</td></tr>`).join('');
  return `<div class="rpanel" id="p-ladder"><div class="rp-head"><h3>Accumulation ladder</h3><span class="ctxnote">Observations, not instructions</span></div>
    <table class="ctable"><thead><tr><th>Rung</th><th class="num">Price</th><th>Valuation there</th><th class="num">vs 200WMA</th><th>Label</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table>
    ${r.ladderNote?`<div class="tnote">${esc(r.ladderNote)}</div>`:''}
    ${r.synthesis?`<div class="synth"><div class="eyebrow">Chair's synthesis</div><p>${esc(r.synthesis)}</p></div>`:''}</div>`;
}
function verifyTab(r){
  if(!r.verify)return '';
  return `<div class="rpanel" id="p-verify"><div class="rp-head"><h3>Verified &amp; watch-list</h3></div>
    <ul class="verifylist">${r.verify.map(v=>`<li><span class="vtag ${v.s}">${v.s}</span> ${esc(v.t)}</li>`).join('')}</ul></div>`;
}

function renderReport(id){
  const r=REPORTS.find(x=>x.id===id);if(!r){location.hash='library';return;}
  const scored=r.core!==null;
  const priceStr=(!r.price||r.price==='—')?'—':(/[0-9]/.test(r.price)?(r.cur==='USD'?'$':r.cur==='GBP'?'':'A$')+r.price:r.price);
  const flags=r.flags?`<div class="flags">${r.flags.map(f=>`<span class="flag ${f.c}">${esc(f.t)}</span>`).join('')}</div>`:'';
  const qual=r.conviction?((r.conviction.match(/\(([^)]+)\)/)||[])[1]||''):'';
  const rp=parseFloat(String(r.price||'').replace(/[^0-9.]/g,''));
  const cp=(r.currentPrice!=null)?parseFloat(String(r.currentPrice).replace(/[^0-9.]/g,'')):null;
  const chg=(cp!=null&&rp)?((cp-rp)/rp*100):null;
  const days=r.ts?daysSince(r.ts):null;
  const coreRing=gauge(r.core,100,'var(--good)');
  const apexRing=gauge(r.apex,40,'var(--apex)');
  const asymRing=gauge(r.asym,25,'var(--cyan)');
  const scoreCards=scored?`<div class="scorecards">
     <div class="scard"><div class="gw">${coreRing}</div><div class="scap"><b>CORE${infoIcon('CORE')}</b>${subLines(r.coreSub,r.coreNote||'Business quality & durability')}</div></div>
     <div class="scard"><div class="gw">${apexRing}</div><div class="scap"><b>APEX${infoIcon('APEX')}</b>${subLines(r.apexSub,r.apexNote||'Growth runway & capital allocation')}</div></div>
     <div class="scard"><div class="gw">${asymRing}</div><div class="scap"><b>ASYMMETRY${infoIcon('ASYMMETRY')}</b>${subLines(r.asymSub,r.asymNote||'Risk/reward skew & mispricing')}</div></div>
     ${r.mungerBoxes?`<div class="scard"><div class="gw">${mungerDonut(r.mungerBoxes)}</div><div class="scap"><b>MUNGER BOXES${infoIcon('MUNGER')}</b>${subLines(r.mungerSub,(r.munger&&r.munger.note)||'')}</div></div>`:''}
   </div>`:'';
  const telem=scored?`<div class="telemstrip mono">
     ${r.price&&r.price!=='—'?`<span><i>Price</i> ${esc(priceStr)}</span>`:''}
     ${r.mktCap?`<span><i>Mkt cap</i> ${esc(r.mktCap)}</span>`:''}
     ${r.netDebt?`<span><i>Net debt</i> ${esc(r.netDebt)}</span>`:''}
     <span><i>200WMA</i> ${wmaChip(r)} ${r.slope?`<span class="mut">${esc(r.slope)} · ${esc(r.conf||'')}</span>`:''}</span>
     ${r.payoff&&r.payoff!=='—'?`<span><i>Payoff</i> <span class="voltchip">${esc(r.payoff)}</span></span>`:''}
     ${r.fv&&r.fv!=='—'?`<span><i>Base FV</i> ${esc(r.fv)}</span>`:''}
     ${r.circle?`<span><i>Circle</i> ${esc(r.circle)}</span>`:''}
   </div>`:'';

  const tabsDef=[['core','CORE /100',coreTab],['apex','APEX /40',apexTab],['asym','ASYMMETRY /25',asymTab],['munger','Munger',mungerTab],['tech','200WMA',techTab],['ladder','Ladder + verdict',ladderTab],['invert','The Invert',invertTab],['verify','Verified',verifyTab]];
  const built=tabsDef.map(([k,label,fn])=>({k,label,html:fn(r)})).filter(t=>t.html);
  let detail;
  if(built.length){
    const nav=`<button class="rtab on" data-t="full">Full report</button>`+built.map(t=>`<button class="rtab" data-t="p-${t.k}">${t.label}</button>`).join('');
    const panels=built.map(t=>t.html).join('');
    detail=`<div class="rtabs">${nav}</div><div class="rpanels showall">${panels}</div>`;
  }else{
    detail=`<div class="whys">
        ${whyPanel('CORE',r.core,100,r.whyCore,'var(--good)')}
        ${whyPanel('APEX',r.apex,40,r.whyApex,'var(--mid)')}
        ${whyPanel('ASYMMETRY',r.asym,25,r.whyAsym,'var(--cyan)')}
      </div>
      <div class="pendingnote mono">Full committee breakdown pending — this report is on the summary. ALGM is the built-out reference.</div>`;
  }

  $('#app').innerHTML=`
   <article class="rep wrap">
     <a class="back mono" href="#library">← All reports</a>
     <div class="rhead">
       <div class="rhead-main">
         <div class="rmeta mono">
           <span class="tkbadge big">${esc(r.tk)}</span>
           <span class="catchip">${esc(r.category||r.sector)}</span>
           <span class="rdate">Report · ${esc(shortDate(r))}</span>
           ${r.status==='draft'?'<span class="drafttag">DRAFT</span>':''}
         </div>
         <h1 class="repname">${esc(r.name)}</h1>
         <div class="convrow"><span class="tierpill mono big tp-${r.tc}" style="--c:${tierDot[r.tc]}">● ${esc(r.tier)}${qual?` <span class="pillqual">· ${esc(qual)}</span>`:''}</span></div>
         ${flags}
       </div>
       <div class="rhead-side">
         <span class="nfa">NOT FINANCIAL ADVICE</span>
         ${scored?`<div class="pricebox split">
           <div class="phalf"><div class="phlab">At report</div><div class="phval mono">${esc(priceStr)}</div><div class="phsub mono">${esc(shortDate(r))}</div></div>
           <div class="phalf"><div class="phlab">Now${r.currentPrice!=null?' <span class="demo">demo</span>':''}</div><div class="phval mono">${cp!=null?sym(r.cur)+cp.toFixed(2):'<span class="mut">—</span>'}</div><div class="phsub mono ${chg==null?'':chg>=0?'up':'down'}">${chg==null?'feed pending':(chg>=0?'▲ +':'▼ ')+chg.toFixed(1)+'%'}</div></div>
           <div class="pfoot mono">${days!=null?days+' days since report':''}${r.currentPrice!=null?' · live price not yet connected (demo)':' · live feed to wire'}</div>
         </div>`:''}
       </div>
     </div>
     <div class="eyebrow" style="margin-top:20px">Executive thesis</div>
     <p class="exec">${esc(r.thesis)}</p>
     ${scoreCards}
     ${scored?`<div class="headline">
        <div class="hitem"><span class="eyebrow">Q1 · Can it rise 30% in 2 years?</span><p>${esc(r.q1)}</p></div>
        <div class="hitem"><span class="eyebrow">Q2 · If it dropped −20% from here, is it crazy value?</span><p>${esc(r.q2)}</p></div>
        <div class="hitem knock"><span class="eyebrow">The knockout risk</span><span class="knsub">The single way this permanently loses money — not underperforms, but permanently impairs capital.</span><p>${esc(r.knockout)}</p></div>
        <div class="hitem one"><span class="eyebrow">One-line thesis</span><p>${esc(r.one)}</p></div>
      </div>${telem}${detail}`
     :`<div class="pending mono">Not yet run through the committee — on the watchlist.<br>${esc(r.one)}</div>`}
   </article>`;
  // tab wiring
  $('#app').querySelectorAll('.rtab').forEach(b=>b.onclick=()=>{
    $('#app').querySelectorAll('.rtab').forEach(x=>x.classList.toggle('on',x===b));
    const panels=$('#app').querySelector('.rpanels');
    if(b.dataset.t==='full'){panels.classList.add('showall');$('#app').querySelectorAll('.rpanel').forEach(p=>p.classList.remove('on'));}
    else{panels.classList.remove('showall');$('#app').querySelectorAll('.rpanel').forEach(p=>p.classList.toggle('on',p.id===b.dataset.t));}
  });
  $('#app').querySelectorAll('.ctr').forEach(tr=>tr.onclick=()=>{const ev=$('#'+tr.dataset.ev);if(ev)ev.classList.toggle('open');tr.classList.toggle('open');});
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
