import { app, db, byId, esc, tagLabel, toast } from '../state.js';
import { ENERGY, suggestFor, livePeople } from '../gtd.js';
import { pendingSuggestion } from '../inbox-suggestion.js';
import { fieldPreferences, openFieldPreferences, fieldBadge } from '../field-preferences.js';
import { fieldGaps, FIELD_LEVELS } from '../field-policy.js';
import { applyRevitalize, undoRevitalize } from './service.js';
import { appendNotes, noteAddition } from '../notes.js';
import { refinement } from './rules.js';
import { cardGain, model, stale, changes, differs, stage, chooseGoal, proposals, patchFor, fields, intents, dates, has, busyDraft, validateSteps, waits } from './model.js';
import { renderSteps, stepEditor, stepInput, stepProblem, selectedSteps, stepSummary, savedSteps, moveStep } from './steps.js';

const groups = [
  ['', ['title','gain','notes','steps']],
  ['Organize',['project','tags','flagged','energy']],
  ['Time & dates',['duration','planned','due']],
  ['People',['person','follow']]
];
const prompts = {
  gain:'What makes this worth doing?', notes:'Keep the context you’ll need later.', steps:'Choose an action you can start.',
  project:'Where does this belong?', tags:'How will you find this again?', duration:'How many minutes will it take?',
  planned:'Choose when to work on this.', due:'Only add a date for a real deadline.',
  person:'Who are you waiting for?', follow:'When will you check back?'
};
const settingsIcon='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h5m4 0h9M3 12h11m4 0h3M3 18h2m4 0h12M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0"/></svg>';
const button=(action,text,k='',style='',label='')=>`<button type="button" data-rv="${action}" data-key="${k}" class="${style}" ${label?'aria-label="'+esc(label)+'" title="'+esc(label)+'"':''}>${text}</button>`;
const options=(list,value)=>list.map(([v,l])=>`<option value="${esc(v)}" ${value===v?'selected':''}>${esc(l)}</option>`).join('');
const projects=()=>db.projects.filter(x=>['active','on_hold'].includes(x.status));
const tags=()=>db.tags.filter(x=>!x.archived_at&&x.status!=='dropped');
const name=(list,id)=>byId(list,id)?.name || 'Unavailable';
const tagName=id=>byId(db.tags,id)?tagLabel(byId(db.tags,id)):'Unavailable tag';
const prettyDay=d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});
function inheritedGain(card){
  const gain=cardGain(card);
  return gain&&!gain.own?'<div class="rv-content">'+esc(gain.text)+'<small>From '+esc(gain.project)+'</small></div>':'';
}
function value(k,v,c,card=c.draft){
  if(k==='gain'&&!has(v)){
    const inherited=inheritedGain(card);
    if(inherited)return inherited;
  }
  if(k==='flagged')return v?'Flagged':'Off';
  if(!has(v))return '<span class="rv-muted">'+(k==='due'?'No deadline':k==='steps'&&c.intent==='single'?'Title is the action':'Not set')+'</span>';
  if(k==='steps')return stepSummary(v,c);
  const text=k==='tags'?v.map(tagName).join(' · '):k==='person'?name(db.people,v):k==='project'?name(db.projects,v):
    k==='duration'?v+' min':dates.includes(k)?prettyDay(v):v;
  return esc(text);
}
function editor(c,k,canSkip){
  const v=c.edit.value;
  const base='data-rv-input aria-label="'+fields[k]+'"';
  let html;
  if(c.edit.append){
    html='<small>Keeping these notes</small><div class="rv-content rv-original">'+esc(c.draft.notes)+'</div>'+
      '<label>Append to notes<textarea data-rv-input rows="4" placeholder="Add a detail or link…">'+esc(v)+'</textarea></label>';
  }else if(k==='steps')html=renderSteps(c);
  else if(k==='tags'){
    const selected=new Set(v);
    const list=[...new Set([...v,...tags().map(g=>g.id)])];
    html=`<div class="rv-tags">${list.map(id=>`<label><input type="checkbox" data-rv-tag value="${esc(id)}" ${selected.has(id)?'checked':''}> ${esc(tagName(id))}</label>`).join('')||'No tags available'}</div>`;
  }else if(['project','person','energy','flagged'].includes(k)){
    const list=k==='energy'?ENERGY:k==='flagged'?[['yes','Flagged'],['no','Off']]:(k==='project'?projects():livePeople()).map(x=>[x.id,x.name]);
    if(k!=='flagged'&&v&&!list.some(x=>x[0]===v))list.unshift([v,'Unavailable · current']);
    html='<select '+base+'>'+options(k==='flagged'?list:[['','None'],...list],k==='flagged'?v?'yes':'no':v)+'</select>';
  }else if(k==='duration'||dates.includes(k)){
    html=`<input ${base} type="${k==='duration'?'number':'date'}" value="${esc(v)}" ${k==='duration'?'min="1" max="100000" placeholder="Minutes"':''}>`;
  }else html=`<textarea ${base} rows="${k==='notes'?6:3}" ${k==='gain'?'maxlength="500"':''}>${esc(v)}</textarea>`;
  const inherited=k==='gain'&&inheritedGain(c.draft);
  if(inherited)html=inherited+'<small>Write a card-specific gain to override it.</small>'+html;
  return `<div class="rv-editor">${html}<div class="rv-error" role="alert">${esc(k==='steps'?stepProblem(c):'')}</div>
    <div class="rv-flex">${canSkip?button('skip','Not needed here',k):''}<span></span>${button('cancel','Cancel',k,'rv-muted')}${button('stage',k==='steps'?'Stage steps':c.edit.append?'Stage addition':'Stage change',k,'rv-main')}</div></div>`;
}
function rules(c) {
  const d=c.draft, checks={};
  if(!d.person&&(c.intent==='delegate'||d.follow))checks.person=d.follow?'A follow-up needs a person.':'Choose who you’re waiting for before saving a delegation.';
  if(c.intent==='file'&&!d.project&&!d.tags.length)checks.project='Choose a project or a tag to file.';
  if(d.planned&&d.due&&d.planned>d.due)checks.planned='The planned day falls after the due date. You can still save or file.';
  return checks;
}
function context(c,t){
  const policy=fieldPreferences(), checks=rules(c);
  const gaps=Object.fromEntries(fieldGaps({...c.draft,gain:cardGain(c.draft)?.text,steps:c.draft.steps.length>0||c.saved.some(x=>!x.completed_at&&!waits(x).length)},c.intent,policy).map(g=>[g.key,g.level]));
  for(const key in checks)gaps[key]=key==='planned'?'warning':'required';
  const similar=pendingSuggestion(t)?null:suggestFor(t);
  const {ideas,labels}=proposals(c,policy,similar);
  return {c,t,policy,gaps,checks,ideas,labels};
}
function row(ctx,k) {
  const {c,ideas,labels,gaps,checks}=ctx, label=fields[k], v=c.draft[k], dirty=differs(c,k);
  const level=gaps[k], personal=FIELD_LEVELS[level];
  const skipped=c.draft.skip.includes(k), suggested=k in ideas;
  const inherited=k==='gain'&&inheritedGain(c.draft);
  const active=c.edit?.key===k;
  const canSkip=k!=='title'&&k!=='flagged'&&k!=='energy'&&!has(v)&&!has(c.card[k])&&!checks[k]&&!(k==='steps'&&c.saved.length);
  const badge=personal?fieldBadge({key:k,level},'data-rv',false):level?button('info',(level==='warning'?'Warning':'Required')+' ⓘ',k,'rv-badge','Explain '+level+' for '+label):'';
  let content='',controls='';
  const action=(cmd,text,desc=text)=>button(cmd,text,k,'',desc+' '+label);
  if(active)content=editor(c,k,canSkip);
  else{
    if(k==='steps')content=savedSteps(c);
    if(suggested){
      const step=k==='steps'?ideas.steps[0]:null;
      if(has(v)&&!['title','notes','steps'].includes(k))content+='<small>Current · '+value(k,v,c)+'</small>';
      if(inherited)content+=inherited;
      const replace=k==='notes'&&has(v);
      const line=step?esc(step.title)+(step.estimate_minutes?' · '+step.estimate_minutes+' min':'')+'<br>'+action('edit','Review '+ideas.steps.length+' step'+(ideas.steps.length===1?'':'s')+' ›','Review proposed'):value(k,ideas[k],c);
      content+=`<div class="rv-idea" role="group" aria-label="${labels[k]}" title="${labels[k]}"><span aria-hidden="true">✦</span><div>${line}</div>${button('use',step?'First only':replace?'Replace':'✓ Use',k,'rv-accept',step?'Use just the first step':replace?'Replace notes with proposal':'Use proposed '+label)}</div>`;
    }else if(dirty)content+='<div class="rv-staged"><small>Staged</small>'+(skipped?'Not needed here':value(k,v,c))+'</div>';
    else if(inherited)content+=inherited;
    else if(skipped&&!checks[k])content+='Not needed here';
    else if(level&&!has(v))content+=button('edit',checks[k]||prompts[k],k,'rv-prompt');
    else if(k!=='steps'||!c.saved.length)content+='<div class="rv-content">'+value(k,v,c)+'</div>';
    if(k==='notes'&&has(v))content+=button('append','Append to notes',k,'rv-append');
    if(checks[k]&&(has(v)||dirty))content+='<small>'+checks[k]+'</small>';
    controls=action('edit',has(v)||suggested||k==='flagged'?'Edit':'Add');
    if(dirty)controls+=action('revert','Revert');
    else if(skipped)controls+=action('revisit','Revisit');
    else if(suggested)controls+=action('dismiss','Dismiss');
    else if(c.dismissed.includes(k))controls+=action('restore','Restore');
    else if(level&&canSkip)controls+=action('skip','Skip');
  }
  return `<div class="rv-field ${active?'rv-editing':''}" data-rv-field="${k}"><div class="rv-label"><strong>${label}</strong>${badge}</div>
    <div class="rv-value">${content}</div>${controls?'<div class="rv-controls">'+controls+'</div>':''}</div>`;
}
function group(ctx,[label,list],i){
  const rows=()=>list.map(k=>row(ctx,k)).join('');
  if(!label)return rows();
  const count=list.filter(k=>ctx.gaps[k]||k in ctx.ideas||differs(ctx.c,k)).length;
  const open=list.includes(ctx.c.edit?.key)||(ctx.c.closed[i]===undefined?!!count:!ctx.c.closed[i]);
  return `<div class="rv-group"><button type="button" data-rv="fold" data-key="${i}" aria-expanded="${open}"><strong>${label}</strong><small>${open?'':list.map(k=>fields[k]).join(' · ')}</small>${count&&!open?' <b>'+count+'</b>':''}<span>${open?'⌃':'⌄'}</span></button>${open?rows():''}</div>`;
}
function visibleOffers(ctx){
  return groups.flatMap(([,list],i)=>ctx.c.closed[i]?[]:list.filter(k=>k in ctx.ideas));
}
function guidance(ctx) {
  const {c,policy,t}=ctx;
  const outcome=c.intent==='outcome', ask=c.analysis.kind==='ask'&&!c.agent&&!c.saved.length&&c.intent==='single'&&!c.source.title;
  const refine=outcome&&!c.agent?.revision&&!c.saved.length&&!c.analysis.actions?.length&&policy.steps!=='unnecessary'&&!c.draft.skip.includes('steps');
  const reason=c.agent?.note|| (c.agent?.revision?'':ask?c.analysis.why:outcome&&c.analysis.kind==='split'&&!c.saved.length&&policy.steps!=='unnecessary'?c.analysis.why:'');
  return `<div class="rv-guidance">
    <label>Review as <select aria-label="Review as" data-rv-intent>${options(Object.entries(intents),c.intent)}</select></label>
    ${reason?'<p>'+esc(reason)+(ask?' '+button('edit','Clarify title','title'):'')+'</p>':''}
    ${!cardGain(c.draft)&&t.clarify_skips>=3&&policy.gain!=='unnecessary'&&!c.draft.skip.includes('gain')?'<p class="rv-caution">Skipped '+Number(t.clarify_skips)+' times. Would this fit better in Someday? See Classic decisions.</p>':''}
    ${refine?`<div class="rv-goals"><strong>What matters most?</strong>${refinement(c.card.title).choices.map((text,i)=>`<button type="button" data-rv="goal" data-key="${i}" aria-pressed="${i===c.goal}">${text}</button>`).join('')}</div>`:''}
    </div>`;
}

function review(ctx){
  const {c}=ctx, d=c.draft, changed=changes(c);
  const who=d.person?name(db.people,d.person):'';
  const where=[d.project?name(db.projects,d.project):'',...d.tags.map(tagName)].filter(Boolean).join(' · ');
  const canFile=projects().some(p=>p.id===d.project)||tags().some(g=>d.tags.includes(g.id));
  const needPerson=(d.follow||c.intent==='delegate')&&!d.person;
  const dirty=changed.length||c.intent!==c.initial;
  return `<div class="rv-head"><strong>Review before applying</strong>${button('back','‹ Back')}</div>
    <p class="rv-summary">${esc(intents[c.intent])} · ${esc(d.title)}</p>
    ${changed.map(k=>`<div class="rv-diff"><strong>${fields[k]}${k==='steps'?' to add':''}</strong>
      ${k==='steps'?'':'<div><small>Current</small>'+(c.card.skip.includes(k)?'Not needed here':value(k,c.card[k],c,c.card))+'</div>'}
      <div class="rv-staged"><small>After applying</small>${d.skip.includes(k)?'Not needed here':value(k,d[k],c)}</div></div>`).join('')}
    ${d.steps.length?'<p class="rv-summary">Existing steps stay in place. The card stays open when the last step is done.</p>':''}
    ${!dirty?'<p class="rv-summary">No field edits selected.</p>':''}
    ${c.agent&&Object.values(c.source).includes('agent')?'<p class="rv-summary">Applying marks this draft reviewed. Unselected suggestions will be set aside.</p>':''}
    ${ctx.checks.planned?'<p class="rv-summary">'+ctx.checks.planned+'</p>':''}
    <div class="rv-destination">${needPerson?'Choose the person you’re waiting for. '+button('fix','Choose person','person'):
       !canFile?'To file, choose a project or tag. '+button('fix','Project','project')+button('fix','Tags','tags'):
       '<strong>File as '+esc(who?'Waiting for '+who:'Next action')+'</strong><br>'+esc(where)}
       <p>Apply only keeps the card in the Inbox. Filing leaves it open. No message will be sent.</p></div>
    <div class="rv-footer">${button('back','Back')}${!needPerson&&dirty?button('apply','Apply only','','rv-alt'):''}
      ${!needPerson&&canFile?button('file','File &amp; next →','','rv-main'):''}</div>`;
}

export const guardDraft=(session,t)=>busyDraft(session.revCards?.get(t.id));
export function refreshDirty(session){
  app.revitalizeDirty=!!session.revPending||[...(session.revCards?.values()||[])].some(busyDraft);
}
function rememberFocus(c){
  const el=document.activeElement;
  if(!c.edit||!el?.closest('.rv-editor')||el.closest('[data-rv-card]')?.dataset.rvCard!==c.id)return;
  const inputs=[...el.closest('.rv-editor').querySelectorAll('textarea,input,select')];
  c.cursor={i:inputs.indexOf(el),start:el.selectionStart,end:el.selectionEnd};
}
export function renderRevitalize(session,t){
  const c=model(session,t), ctx=context(c,t);
  rememberFocus(c);
  const n=changes(c).length+Number(c.intent!==c.initial);
  const offers=visibleOffers(ctx).length;
  const conflict=stale(c,t);
  const tools=button('prefs',settingsIcon+' Field preferences','','rv-pref');
  const help=Object.values(ctx.labels);
  const description=help.includes('Assistant draft')?'Assistant draft':help.includes('From your words')?'From your words':offers?'Local suggestions':'';
  const notice=conflict?'<div class="rv-alert">This card changed elsewhere. Your edits are still here. Compare before starting over. '+button('discard','Discard and refresh')+'</div>':'';
  const discard=c.discard?`<div class="rv-alert">Discard all edits on this card? ${button('reset','Discard edits')} ${button('keep','Keep editing')}</div>`:'';
  return `<section data-rv-card="${esc(t.id)}" aria-label="Revitalize card" ${session.revPending?'inert aria-busy="true"':''}>
    ${notice}${discard}${c.error?'<p class="rv-alert" role="alert">'+esc(c.error)+'</p>':''}
    ${c.review?review(ctx):`
    <div class="rv-head"><strong>✦ Revitalized card</strong>${tools}</div>
    ${guidance(ctx)}
    <div class="rv-flex rv-caption">${description?'<small>'+description+'</small>':''}
      ${c.agent?.revision&&!busyDraft(c)?'<button type="button" class="btn small" data-clarify="dismiss-suggestion">Dismiss draft</button>':''}
      ${button('copy','Copy draft request','','','Copy a request for an assistant to draft this card')}
      ${offers?button('useAll','✓ Use all','','rv-alt'):''}</div>
    ${groups.map((g,i)=>group(ctx,g,i)).join('')}
    <div class="rv-footer"><small aria-live="polite">${n?n+' staged':'No changes staged'}</small>
      ${n||c.edit?button('discard','Discard','','rv-muted'):''}
      ${button('review',n?'Review &amp; process →':'Process card →','','rv-main')}</div>`}
    </section>`;
}
function repropose(c,t){
  // When editing a selected subset, offer the remaining steps as unchecked rows.
  const original={...c,draft:{...c.draft,steps:[]}};
  return context(original,t).ideas.steps || [];
}
function issue(c){
  if(!c.draft.title.trim())return 'Please give this card a title.';
  if(c.draft.gain.length>500)return 'Keep the gain within 500 characters.';
  return validateSteps(c.draft.steps,c);
}
function startEditor(c,t,k,ctx){
  if(k==='steps')c.edit=stepEditor(c,repropose(c,t));
  else c.edit={key:k,value:structuredClone(ctx.ideas[k]??c.draft[k])};
}
function stageEditor(c){
  const {key:k,value:v}=c.edit;
  const next=k==='steps'?selectedSteps(c.edit):typeof v==='string'?v.trim():v;
  if(c.edit.append){
    if(!next)return 'Enter text to add or cancel.';
    const source=c.edit.proposed||c.source.notes==='agent'?'agent':'manual';
    stage(c,'notes',appendNotes(c.draft.notes,next),source);
    return '';
  }
  if(k==='steps'&&stepProblem(c))return stepProblem(c);
  if(k==='title'&&!next)return 'A title is required.';
  if(k==='title'&&validateSteps(c.draft.steps,c,next))return 'This title would duplicate a step.';
  if(k==='duration'&&next!=null&&(!Number.isInteger(next)||next<1||next>100000))return 'Enter a whole number from 1 to 100,000 minutes.';
  stage(c,k,next);
  return '';
}
function focusRow(k){
  const row=document.querySelector('[data-rv-field="'+k+'"]');
  const el=row?.querySelector('.rv-editor textarea,.rv-editor input:not([type=checkbox]),.rv-editor select,.rv-editor input[data-rv-tag],.rv-controls button');
  el?.focus({preventScroll:true});
  if(el)el.scrollIntoView({block:'nearest'});
}
function repaint(c,k){
  c.cursor=null;
  refreshDirty(app.clarify);
  app.render();
  if(k)focusRow(k);
}
function adopt(ctx,k,all){
  const v=ctx.ideas[k];
  if(v===undefined)return;
  stage(ctx.c,k,k==='steps'&&!all?v.slice(0,1):v,ctx.labels[k]==='Assistant draft'?'agent':'idea');
}
async function commit(session,c,t,file){
  if(session.revPending||!c.review||stale(c,t)||issue(c))return;
  const patch=patchFor(c);
  if(c.agent&&Object.values(c.source).includes('agent')&&(c.agent.decision!=='delegate'||c.draft.person))patch.resolve_suggestion=true;
  session.revPending=true;
  refreshDirty(session);
  const root=document.querySelector('[data-rv-card]');
  if(root)root.inert=true;
  try {
    const result=await applyRevitalize({...t,updated_at:c.updated},patch,file);
    const kind=c.draft.person?'delegate':'next';
    c.review=false;c.error='';
    session.history.push({id:t.id,kind,undo_id:result.undo_id,revDraft:c,file});
    session.revCards.delete(t.id);
    if(file){
      session.counts[kind]=(session.counts[kind]||0)+1;
      session.done++;session.currentId=null;
    }
    toast(file?'Filed · Still open':'Applied · Still in the Inbox');
  }catch(error){
    c.error=error.message||'Could not save. Your draft is still here.';
  }finally {
    session.revPending=false;refreshDirty(session);app.render();
    if(location.hash.startsWith('#clarify'))document.querySelector('.view-head')?.scrollIntoView({block:'start'});
  }
}
export async function undoRevision(session){
  const h=session.history.at(-1);
  if(!h?.undo_id||session.revPending)return;
  if(busyDraft(session.revCards.get(h.id))){toast('Finish or discard the newer draft on that card before undoing.');return;}
  session.revPending=true;
  try{
    const result=await undoRevitalize(h.undo_id);
    session.history.pop();
    if(h.file){session.counts[h.kind]--;session.done--;}
    session.currentId=h.id;session.skipped.delete(h.id);
    session.mode=null;session.classic=false;
    const c=h.revDraft;
    c.updated=result.task.updated_at;
    session.revCards.set(h.id,c);
    toast('Undone · Draft restored');
  }catch(error){toast(error.message||'Could not undo. The history is intact.');}
  finally{session.revPending=false;refreshDirty(session);app.render();}
}

export function revKey(e,session){
  const block=e.target?.closest?.('[data-rv-card],.rv-tools');
  if(!block)return false;
  if(e.key==='Escape'){
    const c=session.revCards.get(session.currentId);
    if(c?.edit||c?.review||c?.discard){
      e.preventDefault();
      const key=c.edit?.key;c.edit=null;c.review=false;c.discard=false;repaint(c,key);
      return true;
    }
  }
  return ['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.key==='Enter'||e.key===' ';
}
function fieldInfo(ctx,k,origin){
  const dlg=document.createElement('dialog');
  dlg.className='rv-info';
  dlg.setAttribute('aria-label',fields[k]);
  dlg.innerHTML=`<strong>${fields[k]} · ${k==='planned'?'Warning':'Required'}</strong><p>${ctx.checks[k]}</p>
    <p>${k==='planned'?'Adjust either date if needed.':'This action depends on it. Field preferences cannot turn that requirement off.'}</p><button type="button" class="btn">Back to card</button>`;
  document.body.append(dlg);
  dlg.onkeydown=e=>e.stopPropagation();
  dlg.querySelector('button').onclick=()=>dlg.close();
  dlg.onclose=()=>{dlg.remove();origin.focus({preventScroll:true});};
  dlg.showModal();
}
export function mountRevitalize(session){
  const root=document.querySelector('[data-rv-card]');
  const c=session.revCards.get(root.dataset.rvCard);
  const task=()=>byId(db.tasks,c.id);
  if(c.edit&&c.cursor){
    const {i,start,end}=c.cursor;
    const el=root.querySelectorAll('.rv-editor :is(input,textarea,select)')[i];
    el?.focus({preventScroll:true});
    if(start!=null)el?.setSelectionRange(start,end);
    c.cursor=null;
  }
  root.oninput=e=>{
    if(!c.edit)return;
    const el=e.target;
    if(el.hasAttribute('data-rv-input'))c.edit.value=el.type==='number'?(el.value===''?null:el.valueAsNumber):c.edit.key==='flagged'?el.value==='yes':el.value;
    if(el.hasAttribute('data-rv-tag'))c.edit.value=[...root.querySelectorAll('[data-rv-tag]:checked')].map(x=>x.value).sort();
    if(el.dataset.part){
      stepInput(c.edit,el);
      root.querySelector('.rv-error').textContent=stepProblem(c);
    }
  };
  root.onchange=e=>{
    if(e.target.matches('[data-rv-intent]')){
      c.intent=e.target.value;c.closed={};repaint(c);
      document.querySelector('[data-rv-intent]')?.focus({preventScroll:true});
    }else if(e.target.dataset.part==='after'){
      const row=e.target.closest('[data-entry]').dataset.entry, v=e.target.value;
      repaint(c);
      document.querySelector('[data-entry="'+row+'"] [data-part=after][value="'+v+'"]')?.focus({preventScroll:true});
    }
  };
  root.onclick=async e=>{
    const btn=e.target.closest('[data-rv]');
    if(!btn||session.revPending)return;
    const {rv:cmd,key:k}=btn.dataset;
    const t=task();
    if(!t||session.currentId!==c.id||session.revCards.get(c.id)!==c)return;
    const ctx=context(c,t);
    if(cmd==='prefs'||cmd==='preferences'){
      openFieldPreferences(k||null,()=>{
        c.closed={};app.render();
        const target=document.querySelector('[data-rv-field="'+k+'"] .rv-label button')||document.querySelector('[data-rv-card] .rv-pref');
        target?.focus({preventScroll:true});
      },btn);
      return;
    }
    if(cmd==='info')return fieldInfo(ctx,k,btn);
    if(cmd==='copy')return (await import('../ask-claude.js')).copyAsk(t,'revitalize');
    if(c.discard&&!['reset','keep'].includes(cmd)){
      root.querySelector('[data-rv=keep]')?.focus();
      return;
    }
    if(cmd==='discard'||cmd==='keep'||cmd==='reset'){
      if(cmd==='reset')session.revCards.delete(c.id);
      c.discard=cmd==='discard';repaint(c);
      document.querySelector('[data-rv="keep"]')?.focus();
      return;
    }
    if(c.edit&&!['stage','cancel','first','all','up','down','addStep','fold'].includes(cmd)&&!(cmd==='skip'&&k===c.edit.key)){
      root.querySelector('.rv-error').textContent='Stage or cancel this edit first.';
      focusRow(c.edit.key);return;
    }
    c.error='';
    switch(cmd){
      case 'append':
        c.edit={key:'notes',append:true,proposed:!!ctx.ideas.notes,value:noteAddition(c.draft.notes,ctx.ideas.notes||'')};
        break;
      case 'edit':case 'fix':
        c.review=false;c.closed={};startEditor(c,t,k,ctx);break;
      case 'stage':{
        const message=stageEditor(c);
        if(message){root.querySelector('.rv-error').textContent=message;return;}
        break;
      }
      case 'first':case 'all':case 'up':case 'down':case 'addStep':{
        const idx=Number(btn.dataset.index);
        moveStep(c.edit,cmd,idx);repaint(c);
        const inputs=document.querySelectorAll('[data-part=title]');
        const n=cmd==='addStep'?inputs.length-1:cmd==='up'?idx-1:cmd==='down'?idx+1:0;
        inputs[n]?.focus();return;
      }
      case 'cancel':c.edit=null;break;
      case 'goal':chooseGoal(c,c.goal===Number(k)?null:Number(k));c.closed={};repaint(c);
        document.querySelector('[data-rv=goal][data-key="'+k+'"]')?.focus({preventScroll:true});return;
      case 'fold':c.closed[k]=btn.getAttribute('aria-expanded')==='true';repaint(c);
        document.querySelector('[data-rv=fold][data-key="'+k+'"]')?.focus({preventScroll:true});return;
      case 'use':adopt(ctx,k,false);break;
      case 'useAll':visibleOffers(ctx).forEach(key=>adopt(ctx,key,true));break;
      case 'dismiss':c.dismissed.push(k);break;
      case 'restore':c.dismissed=c.dismissed.filter(x=>x!==k);break;
      case 'skip':stage(c,k,c.draft[k],'manual',true);break;
      case 'revisit':stage(c,k,c.draft[k]);break;
      case 'revert':stage(c,k,c.card[k],'manual',c.card.skip.includes(k));break;
      case 'back':c.review=false;break;
      case 'review':c.error=issue(c);c.review=!c.error;break;
      case 'apply':case 'file':
        if(stale(c,t)){c.review=false;repaint(c);return;}
        return commit(session,c,t,cmd==='file');
      default:return;
    }
    repaint(c,k);
    if(cmd==='review'||cmd==='back'){
      const rev=document.querySelector('[data-rv-card]');
      rev?.querySelector('button')?.focus({preventScroll:true});
      rev?.scrollIntoView({block:'start'});
    }
  };
}
