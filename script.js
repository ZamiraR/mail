// ---------- shared helpers for the MAIL mock test ----------

function saveResult(key, data){
  try{ localStorage.setItem(key, JSON.stringify(data)); }catch(e){}
}
function loadResult(key){
  try{ const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }catch(e){ return null; }
}
function clearAllResults(){
  ['mail_item1_result','mail_item2_result','mail_item3_result'].forEach(k=>localStorage.removeItem(k));
}

function wordCount(text){
  return (text.trim().match(/\S+/g) || []).length;
}

function bindWordCounter(textareaId, counterId, max){
  const ta = document.getElementById(textareaId);
  const cnt = document.getElementById(counterId);
  if(!ta || !cnt) return;
  function update(){
    const n = wordCount(ta.value);
    cnt.textContent = n + ' / ' + max + ' words';
    cnt.classList.toggle('over', n > max);
  }
  ta.addEventListener('input', update);
  update();
}

function toggleWindow(id){
  const el = document.getElementById(id);
  if(!el) return;
  el.classList.toggle('hidden');
  if(!el.classList.contains('hidden')){
    el.parentElement.appendChild(el); // bring to "front" (end of flex flow)
  }
}
function openWindow(id){
  const el = document.getElementById(id);
  if(!el) return;
  el.classList.remove('hidden');
}
function closeWindow(id){
  const el = document.getElementById(id);
  if(!el) return;
  el.classList.add('hidden');
}

function markNavActive(){
  const path = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.topnav nav a').forEach(a=>{
    if(a.getAttribute('data-page') === path) a.classList.add('active');
  });
}
document.addEventListener('DOMContentLoaded', markNavActive);

// ---------- Claude API rubric assessment ----------
// By default this calls a same-origin path, which works when the site and the scoring
// function are deployed together (Cloudflare Pages Functions, or Netlify Functions via
// the /api/assess redirect in netlify.toml).
//
// If you host the HTML/CSS/JS separately (e.g. on GitHub Pages, which cannot run
// serverless functions at all), change ASSESS_ENDPOINT below to the full URL of your
// standalone scoring function instead, e.g.:
//   const ASSESS_ENDPOINT = 'https://mail-mock-assess.YOUR-SUBDOMAIN.workers.dev';
// (see worker/README-worker.md for how to deploy that standalone function).
const ASSESS_ENDPOINT = 'https://mail-mock-assess.kenshilbayevna.workers.dev';

// If the function isn't reachable yet (site not deployed, running from a local file,
// or opened before the backend is set up), this automatically falls back to a clearly
// labelled local placeholder score so the task flow can still be tried end-to-end.
async function assessWithClaude(payload){
  let res;
  try{
    res = await fetch(ASSESS_ENDPOINT, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    });
  }catch(networkErr){
    return localDemoScore(payload);
  }

  if(res.status === 404){
    // Function not deployed at all (e.g. plain static hosting, or opened locally).
    return localDemoScore(payload);
  }

  if(!res.ok){
    let msg = 'Сервер қатесі (' + res.status + ')';
    try{ const j = await res.json(); if(j && j.error) msg = j.error; }catch(e){}
    throw new Error(msg);
  }
  const j = await res.json();
  j._local = false;
  return j;
}

function localDemoScore(payload){
  const text = Object.values(payload.responses || {}).join(' ');
  const words = wordCount(text.replace(/\(бос[^)]*\)|\(жазылмаған\)|\(таңдалмаған\)|\(жоқ\)/g, ''));
  let level = 'Low';
  if(words >= 40) level = 'High';
  else if(words >= 15) level = 'Intermediate';
  return {
    level,
    reasons: [
      'Бұл — ЖЕРГІЛІКТІ ДЕМО баға, Claude API емес (сайт әлі Netlify-ге орналастырылмаған немесе функция қолжетімсіз).',
      'Бағалау тек жауап ұзындығына негізделген қарапайым болжам, мазмұнын нақты талдамайды.',
      'Нақты, рубрикаға негізделген ЖИ бағасын алу үшін README.md нұсқауы бойынша Netlify-ге орналастырып, ANTHROPIC_API_KEY енгізіңіз.'
    ],
    _local: true
  };
}

// ---------- empty-submission short-circuit (saves an API call for zero-effort submits) ----------
function isEffectivelyEmpty(...values){
  return values.every(v => !v || String(v).trim() === '');
}
