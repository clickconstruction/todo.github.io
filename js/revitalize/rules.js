// Preserve whole objects and recipient lists. Only split on a new action verb.
const outcomeVerb=/^(?:plan|organize|organise|prepare|launch|renovate|redesign|research|investigate|look into|coordinate|build|develop|overhaul|set up|implement|migrate|arrange|improve|relocate|open a new)\b/i;
const actionVerb=/^(?:ask|buy|call|check|collect|confirm|count|download|email|file|find|get|obtain|list|order|pay|pick up|print|read|renew|review|save|scan|schedule|send|sign|submit|text|update|upload|write|book|compare|draft|contact|choose|request|measure|gather|reserve|return|mail|visit|water|replace|take|bring|wash|delete|sort|clean|attach|drive|move|carry|walk|ride|fly|deliver|drop off|post|cancel|pack|finish|approve|edit|test|publish|install|record|invite|notify|share)\b/i;
const tidy=s=>s.trim().replace(/^([-*•]|\d+[.)])\s*/,'').replace(/^(?:please |need to |we need to |i need to |to )/i,'').trim();
function clauses(text){
  const parts=[];
  const separator=/\s*(?:[,;:]?\s*\b(?:and then|and|then|before|after|also|next)\b|[.,;:!?\n&]+)\s*/gi;
  let start=0,order=false;
  for(const match of text.matchAll(separator)){
    const end=match.index+match[0].length;
    const next=tidy(text.slice(end));
    if(!(actionVerb.test(next)||outcomeVerb.test(next)))continue;
    const phrase=tidy(text.slice(start,match.index));
    if(phrase)parts.push({text:phrase,order});
    order=/\b(?:then|before|next)\b/i.test(match[0]);
    start=end;
  }
  parts.push({text:tidy(text.slice(start)),order});
  return parts;
}
export function detect(title,notes=''){
  const text=tidy(title),detail=tidy(notes.slice(0,4000));
  const single=why=>({kind:'single',label:'Keep one action',why});
  const split=(why,actions=[])=>({kind:'split',label:'Consider a few steps',why,actions});
  const ask={kind:'ask',label:'Clarify first',why:'The words don’t tell me what counts as finished. What result do you want, and what could you do first?'};
  if(!text)return {...ask,why:'Enter a title to check the wording.'};
  const unique=new Set(),actions=[];
  const pieces=[...clauses(text),...clauses(detail)];
  for(const part of pieces){
    const verb=part.text.match(actionVerb);
    if(!verb||!part.text.slice(verb[0].length).trim())continue;
    const key=part.text.toLowerCase().replace(/[\p{P}\s]+/gu,' ').trim();
    if(!unique.has(key)){
      unique.add(key);
      actions.push({text:part.text,order:actions.length>0&&part.order});
    }
  }
  if(actions.length>1){
    return split('I found '+actions.length+' action phrases. '+(actions.some(a=>a.order)?'The wording suggests an order. Check the dependencies before applying.':'Check whether any of them depend on one another.'),actions);
  }
  const clues=pieces.filter(p=>actionVerb.test(p.text)||outcomeVerb.test(p.text));
  if(clues.length>1&&new Set(clues.map(c=>(c.text.match(actionVerb)||c.text.match(outcomeVerb))[0].toLowerCase())).size>1)
    return split('I found several action words. What can you finish separately?');
  const ready=/^(?:get|make|have)\s+.+\s+(?:ready|prepared|set up|in shape|up and running)\b/i;
  const quotes=/^(?:get|obtain|request|gather|collect|compare|solicit|find)\s+(?:(?:at least|about)\s+)?(?:(?:[2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten|several|multiple|a few|some|competitive|different)\s+)?(?:[\w-]+\s+){0,3}(?:quotes|quotations|estimates|bids|proposals)\b/i;
  if([text,detail].some(s=>quotes.test(s)))return split('Each quote or bid can arrive separately. Is there one request you can start with?');
  if([text,detail].some(s=>ready.test(s)))return split('Getting something ready describes an outcome. What is the first thing you need to check?');
  const outcome=text.match(outcomeVerb);
  if(outcome&&text.slice(outcome[0].length).trim().length>1){
    return split('“'+outcome[0]+'” often describes a larger outcome. Is there a first check you could finish in five minutes?');
  }
  const verb=text.match(actionVerb);
  if(verb&&!/^(?:it|this|that|them|something|stuff|things)?[.?!]*$/i.test(text.slice(verb[0].length).trim()))
    return single('“'+verb[0]+'” gives you a starting action. I couldn’t identify a separate action in the wording.');
  return ask;
}

// Only propose wording from the card, explicit clauses or a goal chosen by the user.
// No inferred people, dates, promises, or contacts.
export function refinement(title, goal) {
  const subject = title.trim().replace(/^(look into|research|investigate|improve|review|check|plan)\s+/i, '').replace(/[.!?]+$/, '');
  const lighting = /\blighting\b/i.test(subject);
  const choices = lighting ? ['Better visibility', 'Lower energy costs'] : ['Explore options', 'Make a plan'];
  if (goal == null) return { choices };
  const step = (title, estimate_minutes, after = []) => ({ title, estimate_minutes, after });
  if (lighting && goal === 0) return {
    choices, title: 'Identify where to improve ' + subject, gain: 'Make it easier to see in poorly lit areas.',
    steps: [step('List the areas that look too dim.', 5), step('Note which activities need better lighting.', 5), step('Check the fixtures in the areas listed.', 10, [0])]
  };
  if (lighting) return {
    choices, title: 'Estimate the cost of ' + subject, gain: 'Find where to reduce electricity costs.',
    steps: [step('Find the electricity rate on a recent bill.', 5), step('Count the lights in one area and note their wattage.', 10), step('Estimate their weekly hours of use.', 5), step('Calculate the weekly cost for that area.', 10, [0, 1, 2])]
  };
  if (goal === 0) return {
    choices, title: 'Compare options for ' + subject, gain: 'Choose an option that fits the constraints.',
    steps: [step('Write down two criteria for comparing options.', 5), step('List the options worth considering.', 5), step('Compare each option against the criteria.', 10, [0, 1])]
  };
  return {
    choices, title: 'Plan how to ' + title.replace(/^./, c => c.toLowerCase()), gain: 'Know what to tackle first and what can wait.',
    steps: [step('Write one sentence describing the finished result.', 5), step('List the resources already available.', 5), step('Identify the first milestone and what could block it.', 10, [0, 1])]
  };
}
