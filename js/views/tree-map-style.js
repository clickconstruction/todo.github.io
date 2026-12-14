// Scoped to the tree map shadow root.
export const styles = `
:host{--ink:#202334;--sub:#656b80;--faint:#ebedf4;--line:#dfe2ec;--purple:#5b4df0;--lav:#eeebff;--green:#12835a;--shadow:0 8px 32px #26234c1c,0 2px 5px #22204509;--pad:clamp(16px,2.2vw,42px)}
*{box-sizing:border-box}
[hidden]{display:none!important}
#surface{margin:0;height:100%;overflow:hidden;background:#f7f8fc;color:var(--ink);font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;-webkit-font-smoothing:antialiased}
button,input,select,textarea{color:inherit;font:inherit}
button{cursor:pointer;background:none;border:0;padding:0;display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:8px;font-weight:550;transition:background .12s,color .12s}
button:disabled{cursor:default;opacity:.45}
button:not(:disabled):hover{background:#f0f0fa;color:#4e40dc}
button:focus-visible,select:focus-visible,input:focus-visible,textarea:focus-visible,[tabindex]:focus-visible{outline:3px solid #8373ff;outline-offset:2px}
input,select,textarea{background:white;border:1px solid #d6d9e5;border-radius:9px;min-width:0;padding:9px 10px}
input{width:100%}
svg{display:block;flex:none}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(22px,2.15vw,36px);letter-spacing:-.035em;line-height:1.18}
h2{font-size:20px;letter-spacing:-.025em;line-height:1.24;overflow-wrap:anywhere}
h3{font-size:14px}
small,.sub{color:var(--sub);font-size:12.5px;font-weight:450}
.row,nav,header,.tools,.legend,.stage,.nodeMain,.nodeFoot,.minirow{display:flex;align-items:center;gap:9px}
.grow{flex:1;min-width:0}
.wrap{flex-wrap:wrap}
.between{justify-content:space-between}
.stack{display:grid;gap:10px;min-width:0}
.rule{height:1px;background:var(--faint);margin:4px 0}
.eyebrow{text-transform:uppercase;letter-spacing:1.05px;font-size:11px;font-weight:700;color:var(--sub)}
.icon{width:35px;height:35px;color:var(--sub);flex:none}
.btn{font-size:13.5px;min-height:38px;padding:7px 13px;border:1px solid var(--line);background:white;box-shadow:0 1px 2px #29274809;white-space:nowrap}
.btn.primary{background:var(--purple);color:white;border-color:#5042da;box-shadow:0 2px 4px #5042da26}
.btn.primary:hover:not(:disabled){background:#4839d1;color:white}
.btn.soft,.active{color:#5344e6;background:var(--lav);border-color:#d8d2ff}
.btn.tiny{font-size:12.5px;padding:4px 9px;min-height:31px}
.link{color:var(--purple);font-size:13px;padding:5px}
nav,header{padding:0 var(--pad);flex:none;background:white}
nav{height:58px;border-bottom:1px solid var(--faint);gap:12px}
.brand{font-size:16px;letter-spacing:-.35px;font-weight:720}
.crumb{font-weight:600;gap:6px}
.local{color:#656b80;border-radius:6px;background:#f1f2f7;padding:4px 8px;font-size:11.5px;font-weight:550}
.spacer{width:1px;height:22px;background:var(--line);margin:0 3px}
#find{background:#f7f8fb;color:var(--sub);width:clamp(155px,18vw,280px);padding:6px 9px;font-weight:450;border:1px solid var(--faint);font-size:13px}
#find:hover{border-color:#c7c1fa}
kbd{font:12px -apple-system,BlinkMacSystemFont,sans-serif;border:1px solid var(--line);box-shadow:0 1px #e5e5ef;border-radius:5px;padding:1px 5px;color:var(--sub);background:white}
nav .quiet{height:34px;padding:0 6px;color:#555b70;font-size:13px}
header{padding-block:19px;border-bottom:1px solid var(--line);gap:15px;justify-content:space-between}
.legend{gap:15px;margin-top:8px;flex-wrap:wrap}
.legend button{font-size:12.5px;color:var(--sub);gap:5px;font-weight:500}
.legend button:hover,.legend button.on{box-shadow:0 0 0 4px var(--lav);background:var(--lav);color:var(--purple)}
.legend b{font-weight:650;color:var(--ink)}
.tools{flex-shrink:0}
.count{background:#f1f1f8;font-variant-numeric:tabular-nums;padding:2px 6px;font-size:12px;border-radius:5px;color:#54586e}
#layout{display:flex;flex:1;min-height:0;position:relative}
#work{min-width:0;flex:1;position:relative;isolation:isolate;overflow:hidden}
#stages{position:relative;overflow:hidden;height:55px;background:#fbfbfe;border-bottom:1px solid var(--line)}
.stage{position:absolute;top:0;bottom:0;font-size:15px;font-weight:640;letter-spacing:-.25px;gap:9px;white-space:nowrap}
.stage .num{font-size:12px;padding:3px 6px;letter-spacing:.3px;border-radius:6px;color:#626880;background:#eaeaf4;font-weight:650}
.stage .tally{font-size:12px;font-weight:550;margin-left:auto;letter-spacing:0;color:var(--sub);display:flex;align-items:center;gap:4px}
.stage .tally{flex:none}
.stage.cleared :is(.num,.tally){color:var(--green)}
.stage.cleared .num{background:#dff6ed}
.stage.current .num{color:var(--purple);background:#e8e5ff}
.stage.current:after{position:absolute;bottom:0;left:0;right:0;content:"";height:2px;background:#8374fc}
#canvas{background-image:radial-gradient(#d8dbe8 .86px,transparent .96px);background-size:18px 18px;overflow:hidden;overflow:clip;position:absolute;inset:55px 0 0;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;outline-offset:-4px}
#world,#lanes,#edges,#nodes,#ghost{position:absolute;inset:0 auto auto 0;transform-origin:0 0}
#edges{overflow:visible;pointer-events:none}
.edge{stroke:var(--c);stroke-width:2.1;fill:none}
.edgeHit{stroke:transparent;stroke-width:16;fill:none;pointer-events:stroke;cursor:pointer}
.edgeHit:hover+.edge,.edge.lit{stroke-width:3.8;stroke:var(--purple)}
.lane{position:absolute;top:0;bottom:0;height:100vh;border-right:1px solid #e5e7f1;pointer-events:none}
#lanes{pointer-events:none}
.completed{--c:#14845b;--tint:#e3f7ee;--border:#6cc6a0;--fill:#fafefb;--lite:#86dcaf}
.available{--c:#5e43df;--tint:#eeeaff;--border:#9986fa;--fill:#fdfcff;--lite:#b0a3ff}
.pursuing{--c:#995a04;--tint:#ffefc9;--border:#e4a431;--fill:#fffaf0;--lite:#ffd26a}
.locked,.unmapped{--c:#697288;--tint:#edf0f6;--border:#cdd3e0;--fill:#fff;--lite:#c3cadb}
.proposed{--c:#755da3;--tint:#f1ebfb;--border:#a088c6;--fill:#fcfaff;--lite:#c8b3ee}
.status{display:inline-flex;align-items:center;color:var(--c);gap:5px;font-size:12.5px;font-weight:620;line-height:1.25}
.node{position:absolute;display:flex;flex-direction:column;justify-content:space-between;align-items:stretch;width:224px;height:108px;padding:13px 14px 12px;text-align:left;gap:9px;border-radius:15px;background:var(--fill);border:1.6px solid var(--border);box-shadow:0 2px 3px #3030530a,0 4px 10px #27245007;cursor:pointer;color:var(--ink);user-select:none;-webkit-user-select:none}
@keyframes opened{0%,40%{box-shadow:0 0 0 5px #9681ff60,0 0 25px #8a79ff7a}100%{box-shadow:0 0 0 11px #9681ff00}}
@media(prefers-reduced-motion:no-preference){.node.opened{animation:opened 1.6s ease-out}}
.node.pursuing{box-shadow:0 0 0 3px #f9cc6a40,0 4px 12px #ba8e2521}
.node.proposed{border-style:dashed;border-width:2px}
.node:hover,.node.selected,.node.target,.node:focus-visible{background:var(--fill);color:var(--ink);z-index:2;box-shadow:0 0 0 3px #7966fa43,0 7px 17px #3030531c;border-color:var(--purple);opacity:1}
.node.target.bad{box-shadow:0 0 0 3px #e87b7b66;border-color:#cf4d4d}
.node.selected{outline:2px solid var(--purple);outline-offset:2px}
.dim{opacity:.26}
.nodeMain{gap:11px}
.art{color:var(--c);background:var(--tint);width:43px;height:43px;border-radius:13px;display:grid;place-items:center;flex:none}
.art svg{width:34px;height:34px}
.node strong{font-weight:650;line-height:1.22;font-size:16.5px;letter-spacing:-.28px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.nodeFoot{justify-content:space-between;gap:3px}
.nodeFoot .status{white-space:nowrap;font-size:13px;background:var(--tint);padding:4px 8px 4px 6px;border-radius:7px}
.type{font-weight:500;color:#636c82;font-size:12.5px;display:flex;align-items:center;gap:4px}
.port{position:absolute;width:30px;height:36px;right:-16px;top:calc(50% - 18px);display:grid;place-items:center;cursor:crosshair;color:var(--border)}
.port:before{content:"";height:9px;width:9px;border:2px solid currentColor;background:white;border-radius:50%;box-shadow:0 1px 3px #25244412}
.port:hover:before,.node.selected .port:before{background:var(--purple);border-color:white;width:15px;height:15px;box-shadow:0 0 0 1px var(--purple)}
.port:hover:after,.node.selected .port:after{position:absolute;content:"+";font-size:15px;color:white}
#ghost{pointer-events:none;z-index:4;overflow:visible}
#slot{position:absolute;border:2px dashed var(--purple);border-radius:15px;background:#6554ef16;pointer-events:none}
#dock{position:absolute;inset:auto 0 0;display:flex;align-items:end;gap:18px;padding:0 var(--pad) 20px;pointer-events:none;z-index:3}
#dock>*{pointer-events:auto}
#zoom,#mini{background:white;border:1px solid var(--line);box-shadow:0 2px 8px #2927480d;border-radius:12px;display:flex;align-items:center;padding:4px;gap:2px}
#percent{font-size:13px;width:46px;height:32px;font-variant-numeric:tabular-nums}
#dock .hint{font-size:12.5px;color:#646a80;background:#f7f8fcdf;align-self:flex-end;margin-bottom:10px;pointer-events:none}
#mini{width:164px;height:78px;padding:6px;cursor:crosshair;touch-action:none;overflow:hidden}
#mini svg{width:100%;height:100%}
#list{overflow:auto;height:100%;padding:0 15px 20px}
#list .stage{position:sticky;bottom:auto;height:49px;background:#f7f8fc;z-index:3}
#list section{display:flow-root}
#list .stage button{color:var(--purple)}
#list .node{scroll-margin-top:55px;position:relative;width:100%;height:auto;min-height:92px;margin:9px 0;touch-action:manipulation}
#list .port{display:none}
#list .node strong{-webkit-line-clamp:unset}
#list .nodeFoot{justify-content:start;flex-wrap:wrap}
#list .stage+.node{margin-top:5px}
.panel{padding:17px;box-shadow:var(--shadow);border-radius:16px;background:white;border:1px solid var(--line);width:min(388px,calc(100vw - 20px));overflow:auto;overscroll-behavior:contain}
#pop{position:fixed;z-index:20;max-height:calc(100dvh - 22px)}
.editable{display:block;text-align:left;font:inherit;letter-spacing:inherit;color:inherit;cursor:text;width:calc(100% + 12px);padding:5px 6px;margin:-5px -6px;overflow-wrap:anywhere;white-space:pre-wrap}
.editable:not(:disabled):hover{background:#f3f2ff;color:inherit}
.editable.empty{color:var(--purple);font-weight:550}
#detailsForm{gap:15px}
#detailsForm textarea,#cardForm textarea{width:100%;resize:vertical;min-height:82px;max-height:36dvh;line-height:1.45;font-weight:400;font-size:14px}
#cardForm label{gap:7px}
#detailsForm input{font-weight:600;font-size:16px}
#detailsForm .field{gap:8px}
#detailsForm .row{justify-content:flex-end}
#detailsForm .fail:empty{display:none}
#detailsForm .field:focus-within{color:#5042da}
#detailsForm :is(textarea,input){color:var(--ink)}
.version{border:1px solid var(--line);border-radius:12px;padding:12px;overflow-wrap:anywhere}
.version p{white-space:pre-wrap}
.version.current{background:#f6f5ff;border-color:#e7e4ff}
@media(max-width:760px){#detailsForm textarea,#cardForm textarea{font-size:16px}.editable{min-height:32px}}
#rail{width:340px;background:white;overflow:auto;padding:20px;border-left:1px solid var(--line);z-index:6;flex:none}
#rail h2{margin:6px 0 10px}
.close{margin:-5px -5px -4px 0}
.tag{padding:4px 8px;background:var(--tint);color:var(--c);border-radius:7px;font-size:12px;display:inline-flex;align-items:center;gap:5px}
.segment{display:flex;flex-wrap:wrap;gap:7px 5px;background:#f2f3f8;padding:9px 7px 7px;border-radius:12px}
.segment #stepLabel{flex-basis:100%;padding-left:4px;font-size:13px;font-weight:620;color:#484d62}
.todayAction{display:flex;width:100%;text-align:left;gap:10px;padding:9px 10px;border:1px solid var(--line);color:var(--purple);font-size:13.5px}
.todayAction small{display:block;margin-top:2px;font-size:12px}
@media(max-width:480px){.tools .todaySuffix{display:none}}
.segment button{flex:1;height:36px;gap:4px;font-size:13px;background:white;box-shadow:0 1px 3px #21214612;color:#5141d6}
@media(max-width:350px){.segment button svg{display:none}}
#entry{gap:13px}
#entry h2{margin-right:6px}
#entry p{font-size:13.5px;color:var(--sub);line-height:1.5;overflow-wrap:anywhere}
#entry p b{color:var(--ink);font-weight:550}
#entry input{padding:11px 12px}
#entry summary{cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;font-size:13px;color:var(--sub);min-height:30px}
#entry summary::-webkit-details-marker{display:none}
#entry summary .row{color:var(--purple);gap:4px;font-weight:550}
#entry details[open] summary svg{transform:rotate(180deg)}
#entry details .fields{margin-top:7px;align-items:end}
.field{display:grid;gap:6px;font-size:12.5px;font-weight:550}
.selectWrap{position:relative;display:flex}
.selectWrap select{appearance:none;-webkit-appearance:none;width:100%;padding:10px 33px 10px 11px;font-weight:450;font-size:14px}
.selectWrap svg{position:absolute;pointer-events:none;right:13px;top:50%;transform:translateY(-50%)}
@media(forced-colors:active){.selectWrap select{appearance:auto}.selectWrap svg{display:none}}
#newFields{gap:12px}
#matches .roll{margin-top:6px}
#entry .switch{min-height:35px}
.roll{max-height:215px;overflow:auto;overscroll-behavior:contain}
.item{width:100%;text-align:left;padding:8px 6px;justify-content:start;font-weight:550;font-size:13.5px;gap:9px;overflow-wrap:anywhere}
.item small{display:block;margin-top:2px;font-size:12px}
.item .status{font-size:12px}
.item .art{width:34px;height:34px;border-radius:10px}
.item .art svg{width:27px;height:27px}
.item.chosen{background:var(--lav)}
#pop .group{font-size:12px;color:var(--sub);font-weight:650}
#pop .minirow{gap:4px}
#pop .minirow .item{padding-block:6px}
.fail{font-size:13px;color:#ae342f}
#toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);color:white;background:#25253b;padding:12px 16px;border-radius:12px;box-shadow:var(--shadow);font-size:14px;z-index:40;max-width:min(90vw,620px);width:max-content;overflow-wrap:anywhere}
#toast button{color:#c8c1ff;padding:3px 6px;font-size:13px}
#toast button:hover{background:#41415b}
#toast.error{background:#892e38}
dialog{padding:22px;border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow);width:min(490px,calc(100vw - 20px));max-height:90dvh;color:inherit;overscroll-behavior:contain}
dialog::backdrop{background:#2422463b;backdrop-filter:blur(3px)}
dialog .roll{max-height:50dvh}
dialog p,#rail p,.note{font-size:13px;line-height:1.5;color:var(--sub);overflow-wrap:anywhere}
.note{border-radius:10px;background:#f5f5fb;padding:10px}
dialog .stack{gap:15px}
dialog .item{text-align:left}
/* Keep the two sets of cards together and the save action within reach. */
#modal:has(#plan){width:min(850px,calc(100vw - 24px));max-width:none;max-height:95dvh;padding:0;overflow:hidden}
#plan{display:flex;flex-direction:column;max-height:calc(95dvh - 2px);--gutter:23px}
.planTop,.planBottom{padding:18px var(--gutter);gap:14px;flex:none}
.planTop{align-items:flex-start;border-bottom:1px solid var(--line)}
.planTop h2{font-size:22px;margin-bottom:4px}
.planLogo{display:grid;place-items:center;width:43px;height:43px;background:var(--lav);color:var(--purple);border-radius:13px;flex:none;margin-top:3px}
.planBody{display:grid;grid-template-columns:1fr 1fr;overflow:auto;overscroll-behavior:contain;min-height:0;scrollbar-gutter:stable both-edges}
@media(min-width:761px){.planBody{grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(355px,auto)}}
.planBody section{min-width:0;padding:20px var(--gutter) 24px}
.planBody h3{font-size:16px;letter-spacing:-.2px}
.planBody .sectionHead{min-height:28px;margin-bottom:10px}
.planBody .sectionHead small{font-variant-numeric:tabular-nums}
.priorities{background:#f7f7fd;border-right:1px solid var(--line)}
.slots{display:flex;gap:5px;margin:0 0 16px}
.slots i{height:5px;background:#e3e3f1;flex:1;border-radius:8px}
.slots i.used{background:var(--purple)}
.priorities ol{list-style:none;padding:0;margin:0;display:grid;gap:8px;grid-template-columns:minmax(0,1fr)}
.priority{padding:11px 8px 11px 12px;border:1px solid var(--line);background:white;border-radius:12px;box-shadow:0 1px 3px #20234506;gap:10px}
.priority .rank{width:26px;height:26px;font-weight:650;font-size:13px}
.priority .status{font-size:12px;font-weight:550;margin-top:4px;display:flex}
.priority .status svg{width:13px;height:13px}
.priority:first-child .rank{background:var(--purple);color:white}
.planBody strong{display:block;font-weight:620;overflow-wrap:anywhere;line-height:1.32;font-size:14px;letter-spacing:-.1px}
.priority .controls{gap:0;flex:none}
.priority .icon{width:30px;height:34px}
.priority .icon:disabled{opacity:.25}
.priority .icon[data-act=remove]:hover{color:#b63140;background:#fff2f2}
.emptyPlan{padding:21px 14px;text-align:center;border:1px dashed #cbcadf;border-radius:12px;margin-bottom:10px}
.emptyPlan p{margin-top:4px}
#plan .suggest{width:100%;margin-top:12px;color:#5143d9;background:#eeecff;border:1px solid #ddd8ff;min-height:39px;font-size:13.5px}
#plan .suggest:hover{background:#e5e1ff}
.planHint{margin-top:12px}
.candidate{display:flex;align-items:center;text-align:left;width:100%;padding:12px 5px;gap:12px}
.candidate+.candidate{border-top:1px solid var(--faint);border-radius:0}
.candidate:not(:disabled):hover{border-radius:9px;background:#f5f4ff}
.candidate .art{width:38px;height:38px;border-radius:11px}
.candidate .art svg{width:30px;height:30px}
.candidate small{display:block;margin-top:3px;font-size:12.5px;line-height:1.4;overflow-wrap:anywhere}
.candidate .addMark{display:grid;place-items:center;background:var(--lav);color:var(--purple);border-radius:50%;width:28px;height:28px;flex:none}
.candidate:disabled{opacity:1}
.candidate:disabled .addMark{background:var(--faint);color:#9297a8}
.candidate .status{font-size:12px;display:flex;margin-top:3px}
.candidate:not(:disabled):hover .addMark{background:var(--purple);color:white}
.planOptions .sectionHead{margin-bottom:3px}
.planOptions .count{font-size:12px}
.planOptions .scope{margin-bottom:6px}
.planOptions .note{margin-top:10px}
.planOptions input{margin:10px 0 2px}
.planBottom{border-top:1px solid var(--line);padding-block:14px;gap:9px}
.planBottom .link{margin-left:-4px}
.planBottom .btn{min-height:40px}
@media(max-width:760px){
 #modal:has(#plan){width:min(510px,calc(100vw - 16px))}
 #plan{--gutter:16px;max-height:calc(min(95dvh,var(--vh,100dvh)) - 4px)}
 .planTop{padding-block:14px;gap:10px}
 .planTop h2{font-size:20px}
 .planLogo{display:none}
 .planTop p{font-size:12.5px}
 .planBody{display:block}
 .planBody section{padding-block:14px}
 .priorities{border-right:none;border-bottom:1px solid var(--line)}
 .priority{padding:9px 5px 9px 9px;gap:8px}
 .priority .icon{width:32px;height:38px}
 .candidate{gap:10px;padding-block:11px}
 .planBottom{padding-block:10px;gap:7px}
 .planBottom .btn{padding:7px 10px;font-size:13px}
}
@media(max-width:350px){.planBottom .btn svg{display:none}.planBottom .btn{font-size:12px;padding-inline:7px}.priority .icon{width:28px}}
label{cursor:pointer}
label:has(:disabled){opacity:.5;cursor:default}
.progress{background:#eeeff6;height:6px;border-radius:8px;overflow:hidden}
.progress div{height:100%;background:var(--green)}
.rank{width:23px;height:23px;display:grid;place-items:center;border-radius:7px;color:var(--purple);background:var(--lav);font-size:12.5px;flex:none}
#rail summary{cursor:pointer;font-size:13px;font-weight:600;padding-block:6px}
#rail .stack{gap:13px}
#rail .item{padding-inline:3px}
#rail .section{border-top:1px solid var(--faint);padding-top:14px}
#rail .section h3{margin-bottom:6px}
#rail .eyebrow{color:var(--purple)}
#rail .unavailable{color:#a94716}
#banner{position:absolute;top:62px;left:50%;transform:translateX(-50%);z-index:7;width:max-content;max-width:96%;padding:6px 12px;background:white;border-radius:10px;box-shadow:var(--shadow);font-size:13px}
#banner span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#banner button{flex:none}
#surface.focus nav{display:none}
@media(max-height:790px) and (min-width:761px){
nav{height:48px}header{padding-block:11px}.legend{margin-top:6px}
#stages{height:46px}#canvas{top:46px}#dock{padding-bottom:12px}#mini{height:60px;width:136px}
}
@media(max-width:1080px){.tools .btn{padding-inline:10px}.legend{gap:10px}.hint{display:none}.tools{gap:5px}.legend button{font-size:12px}.brand span{display:none}}
@media(max-width:960px){#rail{position:absolute;right:0;top:0;bottom:0;max-width:100%;box-shadow:var(--shadow)}.tools .count{display:none}.legend{max-width:400px}.local{display:none}}
@media(max-width:760px){
nav{height:48px;gap:5px;padding:0 10px}.hid,.quiet span,#find span,#find kbd,.tools .count{display:none}
#find{width:35px;height:35px;background:white;color:var(--sub);border:0}
nav .quiet{width:34px;padding:0}.brand{gap:4px}.crumb{font-size:14px}
header{align-items:stretch;flex-direction:column;padding:11px 14px;gap:11px}h1{font-size:23px}.legend{gap:6px 12px;max-width:none;flex-wrap:wrap;padding:3px 1px;margin-top:4px}.legend button{white-space:nowrap}
.tools{gap:6px}.tools .btn{flex:1;min-height:36px;font-size:13px;padding:6px;gap:5px}.tools .count{display:inline}.tools .icon{background:#f0effb}
#stages{height:45px}#canvas{top:45px}
#rail{width:min(100vw,380px);padding:14px}
#pop{bottom:var(--bottom,6px);top:auto!important;left:50%!important;transform:translateX(-50%);max-height:78dvh;max-height:min(78dvh,calc(var(--vh,100dvh) - 15px));padding:15px}
#dock{padding:0 10px 10px;gap:4px}#mini{width:102px;height:50px;padding:4px}
#zoom{gap:0;padding:2px}#zoom .icon{width:30px}
#toast{bottom:auto;top:48px;font-size:13px}input,select{font-size:16px}
#surface.focus header{padding:4px 10px}#surface.focus header>.grow{display:none}
}
@media(max-width:390px){.tools .count{display:none}.tools .btn{font-size:12px}#pop .btn{font-size:12px;padding-inline:7px}.segment button{font-size:12px}}

:host{display:block;height:100vh;height:100dvh;color-scheme:light}
@media(max-width:899px){:host{height:calc(100dvh - var(--tabbar-h) - env(safe-area-inset-bottom) - env(safe-area-inset-top));margin-top:env(safe-area-inset-top)}}
#surface.focus{position:fixed;inset:0;z-index:25}
#surface[aria-busy=true]{cursor:progress}
#surface[aria-busy=true] button{pointer-events:none}
h1,.stage .name{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;min-width:0}
.stage .name{display:block;font:inherit;cursor:pointer}
.legend{flex-wrap:wrap}
nav .back{font-size:14px;white-space:nowrap;text-decoration:none;color:var(--purple);font-weight:600}
nav .classic{white-space:nowrap;font-size:13px}
.proposal{border:1px dashed #ac94db;padding:10px;border-radius:12px;overflow-wrap:anywhere}
#modal .saveError{position:sticky;bottom:0;background:white;padding:10px}
#toast{overflow-wrap:anywhere}
@media(max-width:1250px){.hint{display:none}.tools .btn{padding-inline:8px}.tools{gap:4px}}
@media(max-width:380px){nav .spacer{display:none}nav{gap:2px}}
`;
