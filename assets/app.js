/* INIAB report terminal — loads per-report JSON, renders library + report + framework. */
let REPORTS=[];

const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const bandColor=(v,max)=>{const r=v/max;return r>=.75?'var(--good)':r>=.6?'#7fd36a':r>=.5?'var(--mid)':'var(--bad)';};
function wmaChip(r){
  if(r.wma===null||r.wma===undefined) return '<span class="chip dimchip mono">200WMA —</span>';
  const below=r.wma<=0, big=r.wma>15;
  const col=below?'var(--good)':(big?'var(--bad)':'var(--mid)');
  const tri=below?'▼':'▲';
  const sign=r.wma>0?'+':'';
  return `<span class="chip mono" style="color:${col};border-color:${col}40">${tri} ${sign}${r.wma}% vs 200WMA</span>`;
}
const tierDot={hi:'var(--gold)',high:'var(--good)',watch:'var(--mid)',out:'var(--bad)',pending:'var(--dim)'};

function gauge(v,max,color){
  if(v===null){return `<div class="gauge"><svg viewBox="0 0 120 120"><circle class="gtrack" cx="60" cy="60" r="50"/></svg><div class="gnum"><span class="mono" style="color:var(--dim)">—</span></div></div>`;}
  const C=2*Math.PI*50, pct=Math.max(0,Math.min(1,v/max)), rot=135;
  return `<div class="gauge"><svg viewBox="0 0 120 120">
    <circle class="gtrack" cx="60" cy="60" r="50" transform="rotate(${rot} 60 60)" stroke-dasharray="${C*0.75} ${C}"/>
    <circle cx="60" cy="60" r="50" transform="rotate(${rot} 60 60)" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C*0.75} ${C}" stroke-dashoffset="${C-C*0.75*pct}"/>
    </svg><div class="gnum"><b>${v}</b><span class="mono">/ ${max}</span></div></div>`;
}

/* ---------- library ---------- */
function statTiles(){
  const scored=REPORTS.filter(r=>r.core!==null);
  const hi=scored.filter(r=>r.tc==='hi'||r.tc==='high').length;
  const below=scored.filter(r=>r.wma!==null&&r.wma<0).length;
  const avg=scored.length?Math.round(scored.reduce((a,r)=>a+r.core,0)/scored.length):0;
  return [['Total coverage',scored.length],['High+ conviction',hi],['Below 200WMA',below],['Avg CORE',avg+' <span class="mono" style="font-size:13px;color:var(--muted)">/ 100</span>']]
   .map(([l,v])=>`<div class="tile"><div class="eyebrow">${l}</div><div class="tval">${v}</div></div>`).join('');
}
const FILTERS={all:r=>true,hi:r=>r.tc==='hi'||r.tc==='high',below:r=>r.wma!==null&&r.wma<0,asym:r=>r.asym!==null&&r.asym>=18,core60:r=>r.core!==null&&r.core>=60,watch:r=>r.tc==='watch'};
let state={f:'all',q:'',sector:'all',minCore:0};

function card(r){
  const bars=['core','apex','asym'].map(k=>{const max={core:100,apex:40,asym:25}[k];const v=r[k];
    if(v===null)return `<div class="bar"><div class="brow"><span class="mono blab">${k.toUpperCase()}</span><span class="mono">—</span></div><div class="btrack"></div></div>`;
    return `<div class="bar"><div class="brow"><span class="mono blab">${k.toUpperCase()}</span><span class="mono bval">${v}<i>/${max}</i></span></div><div class="btrack"><span style="width:${v/max*100}%;background:${bandColor(v,max)}"></span></div></div>`;}).join('');
  return `<a class="rcard" href="#r-${r.id}">
    <div class="rc-top">
      <span class="tkbadge mono">${esc(r.tk)}</span>
      ${r.status==='draft'?'<span class="drafttag mono">DRAFT</span>':''}
      <span class="sp"></span>
      <span class="tierpill mono" style="--c:${tierDot[r.tc]}">● ${esc(r.tier)}</span>
    </div>
    <h3 class="rc-name">${esc(r.name)}</h3>
    <p class="rc-thesis">${esc(r.thesis)}</p>
    <div class="rc-bars">${bars}</div>
    <div class="rc-foot">${wmaChip(r)}<span class="sp"></span><span class="mono rc-sector">${esc(r.sector)}</span></div>
  </a>`;
}
function renderLibrary(){
  const sectors=[...new Set(REPORTS.map(r=>r.sector))].sort();
  let list=REPORTS.filter(FILTERS[state.f])
    .filter(r=>state.sector==='all'||r.sector===state.sector)
    .filter(r=>r.core===null?state.minCore===0:r.core>=state.minCore)
    .filter(r=>{if(!state.q)return true;const h=(r.tk+' '+r.name+' '+r.sector+' '+r.thesis).toLowerCase();return h.includes(state.q.toLowerCase());});
  const chips=[['all','All'],['hi','High+ conviction'],['below','Below 200WMA'],['asym','High asymmetry ≥18'],['core60','CORE ≥ 60'],['watch','Watchlist']]
    .map(([k,l])=>`<button class="chip fchip mono ${state.f===k?'on':''}" data-f="${k}">${l}</button>`).join('');
  $('#app').innerHTML=`
   <section class="lib wrap">
     <div class="libhead">
       <div><div class="eyebrow">INIAB × Munger · Member library</div><h1 class="h1">Stock reports</h1></div>
       <div class="showing mono">Showing ${list.length} of ${REPORTS.length}</div>
     </div>
     <div class="tiles">${statTiles()}</div>
     <div class="controls">
       <div class="chips">${chips}</div>
       <div class="row2">
         <input id="q" class="search mono" placeholder="Search ticker, company, sector or thesis…" value="${esc(state.q)}">
         <select id="sector" class="sel mono"><option value="all">All sectors</option>${sectors.map(s=>`<option ${state.sector===s?'selected':''}>${esc(s)}</option>`).join('')}</select>
         <label class="slider mono">MIN CORE <input type="range" id="minc" min="0" max="100" value="${state.minCore}"><b id="mincv">${state.minCore}</b></label>
       </div>
     </div>
     <div class="cards">${list.map(card).join('')||'<div class="empty mono">No reports match these filters.</div>'}</div>
   </section>`;
  $('#app').querySelectorAll('.fchip').forEach(b=>b.onclick=()=>{state.f=b.dataset.f;renderLibrary();});
  const q=$('#q');q.oninput=()=>{state.q=q.value;const p=q.selectionStart;renderLibrary();const nq=$('#q');nq.focus();nq.setSelectionRange(p,p);};
  $('#sector').onchange=e=>{state.sector=e.target.value;renderLibrary();};
  const mc=$('#minc');mc.oninput=()=>{state.minCore=+mc.value;$('#mincv').textContent=mc.value;};mc.onchange=()=>renderLibrary();
}

/* ---------- report ---------- */
function whyPanel(title,score,max,bullets,color){
  if(!bullets||!bullets.length)return '';
  return `<div class="why"><div class="whytop"><span class="eyebrow">Why ${title}</span><span class="mono whyscore" style="color:${color}">${score}<i>/${max}</i></span></div>
    <ul>${bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul></div>`;
}
function renderReport(id){
  const r=REPORTS.find(x=>x.id===id);if(!r){location.hash='library';return;}
  const scored=r.core!==null;
  const priceStr=r.price==='—'?'—':(/[0-9]/.test(r.price)?(r.cur==='USD'?'$':'A$')+r.price:r.price);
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
     <div class="price mono">LAST PRICE <b>${priceStr}</b> ${r.price==='—'?'':'<span>'+esc(r.cur)+'</span>'}</div>
     <div class="eyebrow" style="margin-top:22px">Executive thesis</div>
     <p class="exec">${esc(r.thesis)}</p>
     ${scored?`<div class="gauges">
        <div class="gw">${gauge(r.core,100,'var(--good)')}<div class="gcap"><b>CORE</b><span>Business quality & durability</span></div></div>
        <div class="gw">${gauge(r.apex,40,'var(--mid)')}<div class="gcap"><b>APEX</b><span>Growth runway & capital allocation</span></div></div>
        <div class="gw">${gauge(r.asym,25,'var(--cyan)')}<div class="gcap"><b>ASYMMETRY</b><span>Risk/reward skew & mispricing</span></div></div>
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
        <div class="hitem"><span class="eyebrow">Base fair value</span><p>${esc(r.fv)}</p></div>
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
      <div class="fwcard"><span class="mono" style="color:var(--good)">CORE / 100</span><h3>The business & the price</h3><p>Moat, returns on capital, cash quality, balance sheet, valuation vs expectations. Gates cap the tier.</p></div>
      <div class="fwcard"><span class="mono" style="color:var(--mid)">APEX / 40</span><h3>Conviction overlay</h3><p>Quadrant & entry, management & board, bull/base/bear. Only a CORE ≥ 65 can be promoted.</p></div>
      <div class="fwcard"><span class="mono" style="color:var(--cyan)">ASYMMETRY / 25</span><h3>Payoff & margin of safety</h3><p>Can it rise 30%? If it drops 20%, is that a gift or a warning? Re-expresses CORE/APEX as a forward payoff.</p></div>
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
  window.addEventListener('hashchange',route);
  route();
}
boot();
