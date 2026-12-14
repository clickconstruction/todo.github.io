import assert from 'node:assert/strict';
import { draftRequest, drainDrafts, propose } from './src/draft-inbox.js';
const card={title:'Run a workshop',steps:['Choose venue'],skips:['duration'],project_gain:true};
const item={card,owner:'alice',ticket:'lease',policy:{notes:'helpful'}};
const ai=response=>({run:async(_model,options)=>{
  assert(!options.messages[1].content.includes('alice'));
  assert(options.messages[0].content.includes('no target count'));
  return {response};
}});
const revision={title:'Plan a volunteer workshop',estimate_minutes:30,gain:'Duplicate',due:'2030-01-01',
  steps:[{title:'Choose venue'},{title:'Ask speakers',estimate_minutes:15},
    {title:'Invite attendees',after:[1]},{title:'Prepare materials',after:[1]},{title:'Host workshop',after:[2,3]}]};
const AI=ai({kind:'outcome',revision,decision:'done',project_id:'invented'});
const result=await propose(AI,item);
assert.deepEqual(result,{note:'',revision:{title:revision.title,steps:[
  {title:'Ask speakers',after:[]},{title:'Invite attendees',after:[0]},
  {title:'Prepare materials',after:[0]},{title:'Host workshop',after:[1,2]}]}});
assert.deepEqual(await propose(ai({kind:'single',revision}),item),{revision:{title:revision.title},note:''});
assert.deepEqual(await propose(AI,{...item,policy:{steps:'unnecessary',title:'unnecessary'}}),{skip:true});
assert.deepEqual(await propose(ai('{"question":"Which venue?"}'),item),{question:'Which venue?'});
const calls=[];
await drainDrafts({AI},async(path,opts)=>{
  calls.push([path,opts.body]);
  return path==='rpc/draft_claim'?item:false;
},'alice');
assert.deepEqual(calls,[['rpc/draft_claim',{owner:'alice'}],['rpc/draft_finish',{owner:'alice',ticket:'lease',result}]]);
const original=globalThis.fetch;
try {
  globalThis.fetch=async()=>Response.json({id:'alice'});
  for (const [op,status] of [['claim',400],['enable',200],['finish',400],['status',200]]) {
    const req=new Request('https://example.invalid/draft-inbox',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify({op,owner:'bob'})});
    const response=await draftRequest(req,{AI,SUPABASE_SECRET_KEY:'mock'}, {},async(path,{body})=>{
      assert.equal(path,'rpc/draft_control');assert.equal(body.owner,'alice');return {state:'idle'};
    },(body,code)=>({body,code}));
    assert.equal(response.code,status);
  }
} finally { globalThis.fetch=original; }
console.log('Inbox drafting passed');
