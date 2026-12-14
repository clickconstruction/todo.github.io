import { esc } from '../state.js';
import { norm, validateSteps, waits } from './model.js';

export function savedSteps(c) {
  let found=false;
  return c.saved.map(step=>{
    const blocked=waits(step);
    const state=step.completed_at?'Done':blocked.length?'Waiting for '+blocked.map(s=>s.title).join(', '):found?'Available':'Next';
    if(!blocked.length&&!step.completed_at)found=true;
    return '<div class="rv-step"><small>'+esc(state)+'</small> '+esc(step.title)+(step.estimate_minutes?' · '+step.estimate_minutes+' min':'')+'</div>';
  }).join('');
}

export function stepSummary(rows,c) {
  return rows.map((s,i)=>{
    const label=s.after.length?'After '+s.after.map(n=>n+1).join(', '):i||c.saved.some(s=>!s.completed_at)?'Independent':'Next';
    return '<div class="rv-step"><small>'+(i+1)+' · '+label+'</small> '+esc(s.title)+(s.estimate_minutes?' · '+s.estimate_minutes+' min':'')+'</div>';
  }).join('');
}

// Editor dependency IDs stay stable on reorder. Only convert to the RPC's compact
// zero-based indices after filtering the chosen subset.
export function stepEditor(c,ideas) {
  const staged=c.draft.steps, options=ideas || [];
  const rows=staged.map((s,i)=>({...s,id:i,chosen:true}));
  const ids=new Map();
  for(const [i,step] of options.entries()){
    const hit=rows.find(s=>norm(s.title)===norm(step.title));
    if(hit){ids.set(i,hit.id);continue;}
    if(step.after.some(id=>!ids.has(id)))continue;
    ids.set(i,rows.length);
    rows.push({...step,after:step.after.map(id=>ids.get(id)),id:rows.length,chosen:!staged.length});
  }
  if(!rows.length)rows.push({id:0,title:'',after:[],chosen:true});
  return {key:'steps',rows};
}
export function selectedSteps(edit) {
  const chosen=edit.rows.filter(s=>s.chosen);
  return chosen.map(s=>({
    title:s.title.trim(),
    ...(s.estimate_minutes==null?{}:{estimate_minutes:s.estimate_minutes}),
    after:s.after.map(id=>chosen.findIndex(step=>step.id===id))
  }));
}
export function stepProblem(c) {
  const rows=selectedSteps(c.edit);
  if(!rows.length&&!c.draft.steps.length)return 'Choose a step or cancel.';
  return validateSteps(rows,c);
}
export function moveStep(edit,action,index) {
  const rows=edit.rows;
  if(action==='addStep')rows.push({id:rows.length,title:'',after:[],chosen:true});
  if(action==='first'||action==='all')rows.forEach((s,i)=>{s.chosen=!i||action==='all';});
  if(action==='up'||action==='down'){
    const to=index+(action==='up'?-1:1);
    if(to>=0&&to<rows.length)rows.splice(to,0,rows.splice(index,1)[0]);
  }
}
export function renderSteps(c) {
  const rows=c.edit.rows;
  return `<div class="rv-plan">${savedSteps(c)}
    <div class="rv-flex"><strong>New steps</strong><button type="button" data-rv="first">First only</button><button type="button" data-rv="all">Select all</button></div>
    ${rows.map((s,i)=>`<div class="rv-entry" data-entry="${s.id}">
      <label><input type="checkbox" data-part="chosen" ${s.chosen?'checked':''}> Step ${i+1}</label>
      <input type="number" aria-label="Step ${i+1} minutes" placeholder="Min" data-part="minutes" value="${s.estimate_minutes??''}" min="1" max="100000">
      <button type="button" data-rv="up" data-index="${i}" aria-label="Move step ${i+1} up" ${!i?'disabled':''}>↑</button>
      <button type="button" data-rv="down" data-index="${i}" aria-label="Move step ${i+1} down" ${i===rows.length-1?'disabled':''}>↓</button>
      <textarea data-part="title" aria-label="Step ${i+1}" rows="2" placeholder="What can you do next?">${esc(s.title)}</textarea>
      ${rows.length>1?`<div class="rv-deps"><span>After</span> ${rows.map((other,j)=>other.id===s.id||j>=i&&!s.after.includes(other.id)?'':`<label><input data-part="after" value="${other.id}" type="checkbox" ${s.after.includes(other.id)?'checked':''}> ${j+1}</label>`).join('')||'—'}${!s.after.length?' · Independent':''}</div>`:''}
    </div>`).join('')}
    <button type="button" data-rv="addStep">＋ Add step</button></div>`;
}
export function stepInput(edit,input) {
  const row=edit.rows.find(s=>s.id===Number(input.closest('[data-entry]').dataset.entry));
  switch(input.dataset.part){
    case 'title':row.title=input.value;break;
    case 'minutes':row.estimate_minutes=input.value===''?null:input.valueAsNumber;break;
    case 'chosen':row.chosen=input.checked;break;
    case 'after':row.after=input.checked?[...row.after,Number(input.value)]:row.after.filter(id=>id!==Number(input.value));break;
  }
}
