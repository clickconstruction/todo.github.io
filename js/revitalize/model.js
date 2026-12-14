import { app, db, byId, tagsFor, taskSort, isOpen } from '../state.js';
import { gainOf } from '../gain.js';
import { pendingSuggestion } from '../inbox-suggestion.js';
import { dayKey, ENERGY } from '../gtd.js';
import { atDefaultTime } from '../dates.js';
import { detect, refinement } from './rules.js';

export const fields = {
  title:'Title', gain:'Gain', notes:'Notes', steps:'Steps', project:'Project', tags:'Tags',
  duration:'Duration', planned:'Planned', due:'Due', person:'Waiting on', follow:'Follow up',
  flagged:'Flag', energy:'Energy'
};
const columns = { duration:'estimate_minutes', planned:'planned_at', due:'due_at', project:'project_id', tags:'tag_ids', person:'waiting_on', follow:'follow_up_at' };
export const intents = {single:'Single action',outcome:'Outcome',delegate:'Waiting for someone',timebox:'Planning time',file:'Filing'};
export const keys = Object.keys(fields);
export const dates = ['planned','due','follow'];
export const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export const has = v => Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? !!v.trim() : !!v;
export const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu,' ').trim();
export const children = t => db.tasks.filter(s => s.parent_id === t.id && !s.dropped_at).sort(taskSort);
export const waits = t => (db.taskWaits || []).filter(w => w.task_id === t.id).map(w => byId(db.tasks,w.waits_for)).filter(s => s && isOpen(s));
const day = value => value ? dayKey(new Date(value)) : '';
const validDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && day(d+'T12:00:00') === d;
const validId = (list,id) => list.some(x => x.id === id && !x.archived_at && !['dropped','completed'].includes(x.status));
export function readCard(t) {
  return {
    title:t.title, gain:t.gain || '', notes:t.notes || '', steps:[],
    project:t.project_id || '', tags:tagsFor(t.id).map(x=>x.id).sort(),
    duration:t.estimate_minutes || null, planned:day(t.planned_at), due:day(t.due_at),
    person:t.waiting_on || '', follow:day(t.follow_up_at), flagged:!!t.flagged, energy:t.energy || '',
    skip:[...(t.field_skips || [])]
  };
}
export const differs = (c,k) => !same(c.card[k], c.draft[k]) || c.card.skip.includes(k) !== c.draft.skip.includes(k);
export const changes = c => keys.filter(k => differs(c,k));
export const busyDraft = c => !!(c && (c.edit || c.review || c.intent !== c.initial || changes(c).length));
const fingerprint = t => JSON.stringify([readCard(t),t.card_intent,t.suggestion,children(t).map(s=>[s.id,s.title,s.completed_at,waits(s).map(w=>w.id)])]);
export const stale = (c,t) => !t || t.id !== c.id || !t.in_inbox || !isOpen(t) || c.updated !== t.updated_at || c.base !== fingerprint(t);
export function model(session,t) {
  if (session.revUser !== app.user?.id) {
    session.revUser = app.user?.id;
    session.revCards = new Map();
  }
  session.revCards ||= new Map();
  let c = session.revCards.get(t.id);
  if (!c || (!busyDraft(c) && stale(c,t))) {
    const card = readCard(t), saved = children(t);
    const analysis = detect(card.title,card.notes);
    const suggestion = pendingSuggestion(t);
    const agent = ['next_action','delegate'].includes(suggestion?.decision) ? suggestion : null;
    const outcome = saved.length || agent?.revision?.steps?.length || analysis.kind === 'split';
    const intent = t.card_intent || (agent?.decision === 'delegate' || card.person ? 'delegate' : outcome ? 'outcome' : 'single');
    c = { id:t.id, updated:t.updated_at, savedFollow:t.follow_up_at, initial:intent, base:fingerprint(t), card, draft:structuredClone(card), saved, analysis, agent, intent,
      closed:{}, dismissed:[], source:{}, goal:null, selections:{}, edit:null };
    session.revCards.set(t.id,c);
  }
  return c;
}
export function stage(c,k,value,source='manual',skip=false) {
  c.draft[k]=structuredClone(value);
  c.draft.skip=c.draft.skip.filter(x=>x!==k);
  if(skip)c.draft.skip.push(k);
  if(differs(c,k))c.source[k]=source;else delete c.source[k];
  c.dismissed=c.dismissed.filter(x=>x!==k);
  c.edit=null;
}
export function chooseGoal(c,goal) {
  if(c.goal===goal)return;
  if(c.source.steps!=='manual'&&!c.draft.skip.includes('steps')){
    c.selections[c.goal]=c.draft.steps;
    c.draft.steps=c.selections[goal] || [];
    if(c.draft.steps.length)c.source.steps='idea';else delete c.source.steps;
  }
  for(const k of ['title','gain'])if(c.source[k]==='idea')stage(c,k,c.card[k]);
  c.dismissed=c.dismissed.filter(k=>!['steps','title','gain'].includes(k));
  c.goal=goal;
}
export function validateSteps(rows,c,selectedTitle=c.draft.title) {
  if(rows.length>40)return 'Select up to 40 steps at once.';
  const used=new Set([selectedTitle,...c.saved.map(s=>s.title)].map(norm));
  for(const [i,s] of rows.entries()){
    if(typeof s?.title!=='string'||!norm(s.title))return 'Give step '+(i+1)+' a name.';
    if(used.has(norm(s.title)))return 'Step '+(i+1)+' repeats the title or another step.';
    used.add(norm(s.title));
    if(s.estimate_minutes!=null&&(!Number.isInteger(s.estimate_minutes)||s.estimate_minutes<1||s.estimate_minutes>100000))return 'Use 1 to 100,000 minutes or leave the estimate blank.';
    if(!Array.isArray(s.after)||s.after.some(j=>!Number.isInteger(j)||j<0||j>=i))return 'Step '+(i+1)+' needs an earlier selected step. Check the order and dependencies.';
  }
  return '';
}
// Resolve from the staged project without copying its purpose into a card field.
export const cardGain = card => gainOf({ gain:card.gain, project_id:card.project },db.projects);
export function proposals(c,policy,similar) {
  const a=c.agent || {}, r=a.revision || {}, ideas={}, labels={};
  const put=(k,v,label='Assistant draft')=>{
    if(policy[k]==='unnecessary'||c.draft.skip.includes(k)||c.dismissed.includes(k)||differs(c,k)||same(c.card[k],v)||v==null||v==='')return;
    ideas[k]=v;labels[k]=label;
  };
  for(const k of ['title','gain','notes'])if(typeof r[k]==='string'&&r[k].trim())put(k,r[k].trim());
  if(Number.isInteger(r.estimate_minutes)&&r.estimate_minutes>0&&r.estimate_minutes<=100000)put('duration',r.estimate_minutes);
  for(const [k,v] of [['planned',a.planned],['due',r.due],['follow',a.follow_up]])if(validDay(v))put(k,v);
  if(validId(db.projects,a.project_id))put('project',a.project_id);
  else if(!c.card.project&&similar?.project)put('project',similar.project.id,'From similar items');
  if(validId(db.people,a.person_id))put('person',a.person_id);
  if(typeof a.flagged==='boolean')put('flagged',a.flagged);
  if(ENERGY.some(([k])=>k===a.energy))put('energy',a.energy);
  const tags=(Array.isArray(a.tag_ids)?a.tag_ids:(similar?.tags||[]).map(t=>t.id)).filter(id=>validId(db.tags,id));
  if(tags.length)put('tags',[...new Set([...c.card.tags,...tags])].sort(),a.tag_ids?'Assistant draft':'From similar items');
  if(c.intent==='outcome'||(c.intent==='delegate'&&r.steps?.length)){
    const local=refinement(c.card.title,c.goal);
    if(c.goal!=null){
      if(!cardGain(c.draft))put('gain',local.gain,'Local suggestion');
      put('title',local.title,'Local suggestion');
    }
    const fromAgent=Array.isArray(r.steps)&&r.steps.length>0;
    const input=c.goal!=null?local.steps:fromAgent?r.steps:(c.analysis.actions||[]).map(s=>({title:s.text,order:s.order}));
    const rows=[];
    const used=new Set([c.draft.title,...c.saved.map(s=>s.title)].map(norm));
    const remap=new Map();
    for(const [i,s] of input.entries()){
      if(typeof s?.title!=='string'||!s.title.trim()||used.has(norm(s.title)))continue;
      const after=s.order&&rows.length?[rows.length-1]:(s.after??[]);
      if(!Array.isArray(after)||after.some(j=>!remap.has(j))||new Set(after).size!==after.length)continue;
      const item={title:s.title.trim(),after:after.map(j=>remap.get(j))};
      if(s.estimate_minutes!=null)item.estimate_minutes=s.estimate_minutes;
      remap.set(i,rows.length);used.add(norm(item.title));rows.push(item);
    }
    if(rows.length&&!validateSteps(rows,c))put('steps',rows,c.goal!=null?'Local suggestion':fromAgent?'Assistant draft':'From your words');
  }
  return {ideas,labels};
}
export function patchFor(c) {
  const patch={};
  patch.card_intent=c.intent;
  for(const k of changes(c)){
    const v=c.draft[k];
    if(same(v,c.card[k]))continue;
    const column=columns[k] || k;
    if(dates.includes(k))patch[column]=v?atDefaultTime(new Date(v+'T00:00:00'),k==='follow'?'planned_at':column).toISOString():null;
    else patch[column]=v==='' && ['person','project','energy'].includes(k)?null:v;
  }
  // The server clears an existing follow-up on a person change unless explicitly included.
  if('waiting_on' in patch && c.draft.person && c.draft.follow && !('follow_up_at' in patch))patch.follow_up_at=c.savedFollow;
  if(!same(c.card.skip,c.draft.skip))patch.field_skips=c.draft.skip;
  return patch;
}
