// Only the draft strip updates while the user is typing. Opening a result is
// explicit. The app's existing Revitalize editor owns all approval and undo.
import { app, db, sb, byId, esc, syncRow, toast } from './state.js';
import { pendingSuggestion, suggestionLine } from './inbox-suggestion.js';
import { guardDraft } from './revitalize/card.js';

let session, timer;
function current() {
  if (!session || session.user!==app.user?.id) {
    clearTimeout(timer);
    session={user:app.user?.id,job:{},seen:new Set(),updated:0};
  }
  return session;
}
const eligible=(s,t)=>!t.suggestion && !question(current().job,t) && !guardDraft(s,t) && !(s.currentId===t.id && (s.mode || s.title));
const question=(j,t)=>{
  const q=j.questions?.[t.id];
  return q && !t.suggestion && Date.parse(q.version)===Date.parse(t.updated_at) ? q.text : '';
};
const button=(name,label,style='link-btn',attrs='')=>
  `<button type="button" class="${style}" data-clarify="draft-${name}" ${attrs}>${label}</button>`;

export function draftStrip(s,queue) {
  const a=current(), j=a.job;
  const n=queue.filter(pendingSuggestion).length;
  const missing=queue.filter(t=>eligible(s,t)).length;
  const asked=queue.filter(t=>question(j,t)).length;
  const running=j.state==='running', paused=['paused','error'].includes(j.state);
  const active=running||paused;
  const actions=[];
  let title='',hint='';
  if (n) actions.push(button('review',`Review drafts (${n})`,'btn small','aria-haspopup="dialog"'));
  if (asked) actions.push(button('questions',`Needs input (${asked})`,'btn small','aria-haspopup="dialog"'));
  if (active) {
    title=running?'Drafting your Inbox':j.state==='error'?'Drafting interrupted':'Drafting paused';
    hint=`${j.total-j.remaining} of ${j.total} checked · ${j.ready.length} drafted`;
    actions.push(button(running?'stop':'resume',running?'Stop':'Resume drafting','btn small',a.busy?'disabled':''));
  } else if (missing && j.enabled && !a.error) {
    title=`${missing} ${missing===1?'card without a draft':'cards without drafts'}`;
    hint=j.state==='done'&&j.skipped ? `${j.skipped} left unchanged last run` : 'Existing drafts stay as they are.';
    actions.push(button('start','✦ Draft my Inbox','btn small draft-start',a.busy?'disabled':''));
  } else if (asked) title=n?'Drafts and questions':'Your input is needed';
  else if (n && !missing) title='Ready for review';
  if (a.error && (missing || active)) {
    hint='Couldn’t reach drafting. Saved drafts are still available.';
    actions.push(button('status','Retry'));
  }
  if (missing || active) actions.push(button('prompt',j.enabled||a.error?'Drafting options':'Set up drafting','link-btn','aria-haspopup="dialog"'));
  if (!actions.length) return '';
  const progress=running?`<progress aria-label="Cards checked" max="${j.total}" value="${j.total-j.remaining}"></progress>`:'';
  return `<div class="cl-draft ${title?'draft-panel':''}">
    <div aria-live="polite">${title?'<strong>'+esc(title)+'</strong>':''}${hint?'<small>'+esc(hint)+'</small>':''}</div>
    <div class="draft-actions">${actions.join('')}</div>${progress}</div>`;
}

async function request(op,cards=[]) {
  if (window.__mock) return window.__mock.drafting?.(op,cards) ?? {enabled:false,state:'idle'};
  const {data}=await sb.auth.getSession();
  if (!data?.session || data.session.user.id!==app.user?.id) throw new Error('Sign in');
  const res=await fetch('https://mcp.todotooling.com/draft-inbox',{
    method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({op,cards}),signal:AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error('Unavailable');
  return res.json();
}
function repaint(a) {
  const el=document.querySelector('[data-draft-strip]');
  if (el && a.draw && a===current()) {
    const html=a.draw();
    if (a.last!==html) { el.innerHTML=html; a.last=html; }
  }
}
async function update(op='status',cards=[]) {
  const a=current();
  if (a.busy || !a.user) return false;
  const seq=a.seq=(a.seq||0)+1;
  clearTimeout(timer);
  a.busy=op!=='status';
  if (a.busy) repaint(a);
  try {
    const job=await request(op,cards);
    if (a!==current() || seq!==a.seq) return false;
    a.job=job;
    // Realtime can be off. Fetch only this run's new rows, and never replace newer local data.
    const ids=(job.ready||[]).filter(id=>!a.seen.has(id) && byId(db.tasks,id));
    for (let i=0;i<ids.length;i+=60) {
      const {data,error}=await sb.from('tasks').select('*').in('id',ids.slice(i,i+60));
      if (a!==current() || seq!==a.seq) return false;
      if (error) throw error;
      for (const row of data) {
        const t=byId(db.tasks,row.id);
        if (t && !(Date.parse(t.updated_at)>Date.parse(row.updated_at))) syncRow('tasks',t,row);
        a.seen.add(row.id);
      }
    }
    a.error=false;
    if (op==='start' && !job.total) toast('No eligible cards. Existing drafts were kept.');
    if (op==='stop') toast('Drafting paused. Finished drafts are saved.');
    if (op==='enable') toast('Drafting enabled. Choose Draft my Inbox to start.');
    if (op==='disable') toast('Drafting turned off. Saved drafts were kept.');
    return true;
  } catch {
    if (a===current() && seq===a.seq) {
      a.error=true;
      if (op!=='status') toast('Couldn’t confirm that change. Check drafting status and retry.');
    }
    return false;
  } finally {
    if (a===current() && seq===a.seq) {
      a.busy=false;
      a.updated=Date.now();
      repaint(a);
      if (a.job.state==='running'||a.error) timer=setTimeout(()=>{
        if (a===current() && document.querySelector('[data-draft-strip]')) update();
      },a.error?12000:3200);
    }
  }
}
export function watchDrafts(draw) {
  const a=current();
  a.draw=draw; a.last=draw();
  if (!a.busy && Date.now()-a.updated>10000 && document.querySelector('[data-draft-strip]')) update();
}

export function setupDrafting(form) {
  const box=form.querySelector('[data-draft-setup]');
  const draw=()=>{
    const a=current();
    const enabled=a.job.enabled;
    box.innerHTML=`<strong>One-click drafting · ${enabled?'On':enabled===false?'Off':'Status unavailable'}</strong>
      <p>When you press Draft my Inbox, Cloudflare Workers AI (Llama 3.3) receives each eligible card’s title, notes, gain, existing steps, time estimate, intent and relevant field preferences. Attachments stay private.</p>
      <p>It can suggest a title, gain, time and steps, or ask a question. You approve each change. Runs continue if you leave. Service limits apply and usage may incur charges on paid plans.</p>
      ${enabled?'<p>Turning off drafting also stops unfinished work. Saved suggestions stay available.</p>':''}
      <button type="button" class="btn ${enabled?'':'primary'}" data-enable-drafting>${a.error||enabled==null?'Check availability':enabled?'Turn off drafting':'Enable drafting'}</button>`;
    const b=box.querySelector('button');
    b.onclick=async()=>{
      b.disabled=true;
      const action=a.error||enabled==null?'status':enabled?'disable':'enable';
      if (await update(action) && action!=='status') form.closest('dialog')?.close();
      else draw();
    };
  };
  draw();
  if (!current().updated || Date.now()-current().updated>10000) update().then(()=>{if (box.isConnected) draw();});
}

export function draftAction(action,s,queue) {
  const op=action.slice(6);
  if (op==='start') {
    const ids=queue.filter(t=>eligible(s,t)).map(t=>t.id);
    if (ids.length) update(op,ids); else toast('Finish your edits before drafting.');
    return;
  }
  if (['stop','resume','status'].includes(op)) { update(op); return; }
  const a=current(), questions=op==='questions', dialog=document.querySelector('#sheet2');
  const rows=queue.filter(t=>questions?question(a.job,t):pendingSuggestion(t));
  if (!rows.length) { repaint(a); return; }
  const title=questions?'Needs your input':'Review drafts';
  dialog.innerHTML=`<form method="dialog" class="inbox-request">
    <div class="ir-head"><h2>${title} (${rows.length})</h2><button aria-label="Close">×</button></div>
    <p>${questions?'Open a card to add the missing detail, then draft again.':'Choose a card to review. Opening it won’t apply any changes.'}</p>
    <div>${rows.map(t=>`<button class="draft-row" type="button" data-draft-id="${esc(t.id)}"><b>${esc(t.title)}</b>
      <small>${esc(questions?question(a.job,t):suggestionLine(t.suggestion))}</small></button>`).join('')}</div></form>`;
  dialog.querySelectorAll('[data-draft-id]').forEach(b=>b.onclick=()=>{
    if (a!==current()) return;
    const id=b.dataset.draftId;
    if (s.mode || s.title || s.revPending) { toast('Finish editing this card first.'); return; }
    s.skipped.delete(id); s.currentId=id; s.classic=false;
    dialog.close(); app.render();
    document.querySelector('[data-rv-card]')?.scrollIntoView({block:'nearest'});
  });
  dialog.setAttribute('aria-label',title);
  dialog.addEventListener('close',()=>dialog.removeAttribute('aria-label'),{once:true});
  dialog.showModal();
}
