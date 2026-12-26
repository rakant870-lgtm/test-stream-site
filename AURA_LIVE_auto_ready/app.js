const LEAGUES={
 saudi:{label:'الدوري السعودي',match:m=>m.league?.id===307||(/saudi pro league|saudi pro|pro league/i.test(m.league?.name||'')&&/saudi/i.test(m.league?.country||''))},
 england:{label:'الدوري الإنجليزي',match:m=>m.league?.id===39||(/premier league/i.test(m.league?.name||'')&&/england/i.test(m.league?.country||''))},
 italy:{label:'الدوري الإيطالي',match:m=>m.league?.id===135||(/^serie a$/i.test(m.league?.name||'')&&/italy/i.test(m.league?.country||''))},
 spain:{label:'الدوري الإسباني',match:m=>m.league?.id===140||(/^la liga$/i.test(m.league?.name||'')&&/spain/i.test(m.league?.country||''))},
 acl:{label:'دوري أبطال آسيا للنخبة',match:m=>[17,988].includes(m.league?.id)||/afc champions league elite|afc champions league/i.test(m.league?.name||'')},
 ucl:{label:'دوري أبطال أوروبا',match:m=>m.league?.id===2||/uefa champions league/i.test(m.league?.name||'')}
};
let allMatches=[],selected='all',activeDate=getRiyadhDate(),pollTimer=null;
const $=id=>document.getElementById(id);
function getRiyadhDate(){return new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Riyadh'});}
const LIVE_CODES=['1H','2H','HT','ET','P','BT','LIVE'];
const END_CODES=['FT','AET','PEN'];
const POSTPONED_CODES=['PST','SUSP','INT','ABD','AWD','WO'];
const CANCELLED_CODES=['CANC'];
const isLive=s=>LIVE_CODES.includes((s?.short||'').toUpperCase());
const isEnded=s=>END_CODES.includes((s?.short||'').toUpperCase());
const statusText=s=>{
  const c=(s?.short||'').toUpperCase();
  if(LIVE_CODES.includes(c))return 'مباشر'+(s.elapsed!=null?' · '+s.elapsed+"'":'');
  if(END_CODES.includes(c))return 'انتهت';
  if(CANCELLED_CODES.includes(c))return 'أُلغيت';
  if(POSTPONED_CODES.includes(c))return 'تأجلت';
  return 'لم تبدأ';
};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cacheKeyFor=d=>'aura_live_matches_'+d;
function saveCache(d,list){try{localStorage.setItem(cacheKeyFor(d),JSON.stringify({ts:Date.now(),data:list}));}catch{}}
function readCache(d){try{const raw=localStorage.getItem(cacheKeyFor(d));if(!raw)return null;const parsed=JSON.parse(raw);return Array.isArray(parsed?.data)?parsed:null;}catch{return null;}}
function render(){
  const list=(selected==='all'?allMatches:allMatches.filter(LEAGUES[selected]?.match||(()=>false)))
    .sort((a,b)=>new Date(a.fixture?.date||0)-new Date(b.fixture?.date||0));
  $('matchCount').textContent=list.length+' مباراة';
  $('listTitle').textContent=selected==='all'?'جميع مباريات اليوم':LEAGUES[selected].label;
  if(!list.length){
    $('matches').innerHTML='<div class="empty">لا توجد مباريات مسجلة لهذه البطولة في التاريخ المحدد.</div>';
    return;
  }
  $('matches').innerHTML=list.map(m=>{
    const h=m.teams?.home||{},a=m.teams?.away||{},s=m.fixture?.status||{},l=isLive(s),ended=isEnded(s);
    const score=(m.goals?.home??'-')+' - '+(m.goals?.away??'-');
    const time=m.fixture?.date?new Intl.DateTimeFormat('ar-SA',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(new Date(m.fixture.date)):'--:--';
    const label=statusText(s);
    const leagueName=m.league?.name||'البطولة';
    const href='watch.html?home='+encodeURIComponent(h.name||'')+'&away='+encodeURIComponent(a.name||'')+'&league='+encodeURIComponent(leagueName)+'&status='+encodeURIComponent(label);
    return `<article class="match-card"><div class="league-line"><span>${esc(leagueName)}</span><span>${esc(m.league?.country||'')}</span></div><div class="teams"><div class="team"><img class="crest" src="${esc(h.logo||'')}" alt="" onerror="this.style.display='none'"><strong>${esc(h.name||'الفريق المستضيف')}</strong></div><div class="match-time">${l||ended?`<b class="score">${score}</b>`:`<b>${time}</b>`}<span class="status ${l?'live':ended?'finished':'upcoming'}">${l?'<i></i> ':''}${esc(label)}</span></div><div class="team away"><img class="crest" src="${esc(a.logo||'')}" alt="" onerror="this.style.display='none'"><strong>${esc(a.name||'الفريق الضيف')}</strong></div></div><div class="match-footer"><span class="small muted">${esc(m.fixture?.venue?.name||'')}</span><a class="watch-link" href="${href}">صفحة المباراة <span>←</span></a></div></article>`;
  }).join('');
}
function schedulePolling(){
  if(pollTimer)clearInterval(pollTimer);
  const hasLive=allMatches.some(m=>isLive(m.fixture?.status));
  const intervalMs=hasLive?60*1000:10*60*1000;
  pollTimer=setInterval(()=>load(true),intervalMs);
}
async function load(silent=false){
  const currentRiyadhDate=getRiyadhDate();
  if(activeDate!==currentRiyadhDate&&!silent){activeDate=currentRiyadhDate;}
  if(!silent)$('errorBox').hidden=true;
  $('lastUpdated').textContent='جاري التحديث...';
  try{
    const r=await fetch('/.netlify/functions/matches?date='+encodeURIComponent(activeDate)+'&league='+encodeURIComponent(selected),{cache:'no-store'});
    const rawText=await r.text();
    const ct=(r.headers.get('content-type')||'').toLowerCase();
    const trimmed=rawText.trim();
    if(!ct.includes('application/json')||trimmed.startsWith('<!doctype')||trimmed.startsWith('<html')){
      throw new Error('استجابة غير صالحة من الخادم (تم استلام HTML بدل JSON). تأكد من نشر Netlify Functions بشكل صحيح.');
    }
    let d;
    try{d=JSON.parse(rawText);}catch{
      throw new Error('تعذر قراءة بيانات JSON القادمة من الخادم.');
    }
    if(!r.ok)throw new Error(d.message||'تعذر جلب المباريات');
    allMatches=Array.isArray(d.response)?d.response:[];
    saveCache(activeDate,allMatches);
    const stamp=new Intl.DateTimeFormat('ar-SA',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(new Date());
    $('lastUpdated').textContent=(d.stale?'آخر بيانات محفوظة · ':'آخر تحديث: ')+stamp;
    render();
    schedulePolling();
  }catch(e){
    const cached=readCache(activeDate);
    if(cached&&cached.data.length){
      allMatches=cached.data;
      const stamp=new Intl.DateTimeFormat('ar-SA',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'}).format(new Date(cached.ts));
      $('lastUpdated').textContent='آخر بيانات محفوظة: '+stamp;
      $('errorBox').hidden=false;
      $('errorBox').textContent=e.message+' — يتم عرض آخر بيانات محفوظة.';
      render();
    }else{
      $('lastUpdated').textContent='تعذر التحديث';
      $('errorBox').hidden=false;
      $('errorBox').textContent=e.message;
      if(!allMatches.length)$('matches').innerHTML='<div class="empty">لم نتمكن من تحميل المباريات حاليًا.</div>';
    }
    schedulePolling();
  }
}
document.querySelectorAll('.league-tab').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.league-tab').forEach(x=>x.classList.remove('selected'));
  b.classList.add('selected');
  selected=b.dataset.league;
  render();
}));
const now=new Date();
$('todayDate').textContent=new Intl.DateTimeFormat('ar-SA',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Riyadh'}).format(now);
$('year').textContent=now.getFullYear();
load();
setInterval(()=>{const d=getRiyadhDate();if(d!==activeDate){activeDate=d;$('todayDate').textContent=new Intl.DateTimeFormat('ar-SA',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Riyadh'}).format(new Date());load();}},60*1000);
