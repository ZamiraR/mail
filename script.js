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

// The simulated desktop shows exactly one primary window (chat / feed / browser) at a
// time inside a fixed-size frame, like a real single screen — never several stacked
// windows that force the page to grow and scroll. Opening one window always hides the
// others in the same .windows-area.
function showOnlyWindow(id){
  const area = document.querySelector('.windows-area');
  const scope = area ? area.querySelectorAll('.win') : document.querySelectorAll('.win');
  scope.forEach(w=>{
    if(w.id === id) w.classList.remove('hidden');
    else w.classList.add('hidden');
  });
}
function toggleWindow(id){
  const el = document.getElementById(id);
  if(!el) return;
  if(el.classList.contains('hidden')){
    showOnlyWindow(id);
  } else {
    el.classList.add('hidden');
  }
}
function openWindow(id){
  showOnlyWindow(id);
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

// ---------- assess-button state (prevents accidental repeat API calls / token burn) ----------
// The scoring call only ever runs from an explicit click on this button — never from page
// navigation, window switching, or page load. This helper additionally disables the button
// while a request is in flight, and keeps it disabled after a successful score so a student
// can't rack up repeat API calls by clicking it again; on error it re-enables so they can retry.
function setAssessButtonState(btnId, state){
  const btn = document.getElementById(btnId);
  if(!btn) return;
  if(state === 'loading'){
    btn.disabled = true;
    btn.dataset.origText = btn.dataset.origText || btn.textContent;
    btn.textContent = 'БАҒАЛАУДА…';
  } else if(state === 'done'){
    btn.disabled = true;
    btn.textContent = 'БАҒАЛАНДЫ ✓';
  } else { // 'idle' / retry
    btn.disabled = false;
    btn.textContent = btn.dataset.origText || 'БАҒАЛАУ';
  }
}

// ---------- interactive chat-flow helpers (used by items 4-5) ----------
// A "flow" chat renders messages sequentially inside a chat window's .content element.
// Students answer by clicking reply chips (selected response) or typing into an inline
// input (constructed response); their answers appear as sent bubbles, like a real messenger.
function chatEsc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function chatEl(chatId){ return document.getElementById(chatId); }
function chatScroll(chatId){ const el = chatEl(chatId); if(el) el.scrollTop = el.scrollHeight; }
function chatAddMsg(chatId, opts){ // {who, initials, avatar, text(html), me, system, suggest}
  const row = document.createElement('div');
  row.className = 'msg-row' + (opts.me?' me':'') + (opts.system?' system':'') + (opts.suggest?' suggest':'');
  row.innerHTML = '<div class="avatar" style="background:'+(opts.avatar||'var(--avatar-gray)')+'">'+(opts.initials||'')+'</div>'+
    '<div><div class="who">'+(opts.who||'')+'</div><div class="bubble">'+opts.text+'</div></div>';
  chatEl(chatId).appendChild(row);
  chatScroll(chatId);
  return row;
}
function chatTyping(chatId, who, initials, avatar, delay){
  return new Promise(res=>{
    const row = chatAddMsg(chatId, {who:who, initials:initials, avatar:avatar, text:'жазып жатыр…'});
    row.classList.add('typing');
    setTimeout(()=>{ row.remove(); res(); }, delay || 800);
  });
}
function chatChoices(chatId, promptLabel, options){ // options: [{value, label, chatText?, silent?}]
  return new Promise(res=>{
    const area = document.createElement('div');
    area.className = 'choice-area';
    area.innerHTML = '<div class="prompt-lbl">'+chatEsc(promptLabel)+'</div>';
    options.forEach(o=>{
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'choice-chip'; b.textContent = o.label;
      b.onclick = ()=>{
        area.remove();
        if(o.silent){
          chatAddMsg(chatId, {system:true, who:'', initials:'…', text:'<em>'+chatEsc(o.chatText || o.label)+'</em>'});
        } else {
          chatAddMsg(chatId, {who:'Сіз', initials:'С', avatar:'var(--chat-blue)', me:true, text:chatEsc(o.chatText || o.label)});
        }
        res(o.value);
      };
      area.appendChild(b);
    });
    chatEl(chatId).appendChild(area);
    chatScroll(chatId);
  });
}
function chatTextInput(chatId, promptLabel, maxWords, placeholder){
  return new Promise(res=>{
    const area = document.createElement('div');
    area.className = 'choice-area';
    area.innerHTML = '<div class="prompt-lbl">'+chatEsc(promptLabel)+'</div>'+
      '<div class="chat-input-row"><textarea rows="2" placeholder="'+chatEsc(placeholder||'Жауабыңызды осында жазыңыз…')+'"></textarea>'+
      '<button class="send-btn" type="button" title="Жіберу">➤</button></div>'+
      '<div class="wordcount">0 / '+maxWords+' сөз</div>';
    const ta = area.querySelector('textarea'), btn = area.querySelector('.send-btn'), wc = area.querySelector('.wordcount');
    ta.addEventListener('input', ()=>{
      const n = wordCount(ta.value);
      wc.textContent = n+' / '+maxWords+' сөз';
      wc.classList.toggle('over', n > maxWords);
    });
    btn.onclick = ()=>{
      const v = ta.value.trim();
      if(!v) return;
      area.remove();
      chatAddMsg(chatId, {who:'Сіз', initials:'С', avatar:'var(--chat-blue)', me:true, text:chatEsc(v)});
      res(v);
    };
    chatEl(chatId).appendChild(area);
    chatScroll(chatId);
    ta.focus();
  });
}
function chatAssessArea(chatId, btnId, onclick){
  const area = document.createElement('div');
  area.className = 'choice-area';
  area.innerHTML = '<div class="prompt-lbl">Әңгіме аяқталды — енді жауаптарыңызды бағалауға жіберіңіз.</div>';
  const b = document.createElement('button');
  b.className = 'btn assess-btn'; b.id = btnId; b.textContent = 'БАҒАЛАУ'; b.onclick = onclick;
  area.appendChild(b);
  chatEl(chatId).appendChild(area);
  chatScroll(chatId);
}
