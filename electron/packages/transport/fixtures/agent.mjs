// Synthetic agent over real stdio. Never calls a provider or touches project data.
import { agent, methods, ndJsonStream, PROTOCOL_VERSION, RequestError } from '@agentclientprotocol/sdk';
import { Readable, Writable } from 'node:stream';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {join} from 'node:path';
import { tmpdir } from 'node:os';
import { appendFileSync, writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
const scenario = process.argv[2] ?? process.env.BRIGADIR_FIXTURE_SCENARIO;
const log = process.argv[3] ?? process.env.BRIGADIR_FIXTURE_LOG;
// spec/chat-turns-plans-and-questions#rewind: `cursors` — the place after each turn, as both adapters announce it.
let cursorCount=0;const announceCursor=()=>{if(scenario==='cursors')process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'fixture-session',update:{sessionUpdate:'cursor_update',cursorId:`after-${++cursorCount}`,capabilities:{fork:{}},anchor:null}}})+'\n');};
const record = (event, params) => { if (log) appendFileSync(log, JSON.stringify({ event, params }) + '\n'); };
let connection;
let release;
// A cancel may come while the turn still gets to its wait: it is kept for that wait, until the turn ends. One between turns is ignored, as by a real agent.
let cancelled=false,turns=0;
const untilCancel=async()=>{if(!cancelled)await new Promise(resolve=>{release=resolve;});release=undefined;};
let fixtureUsed=0;
let quotaRejected=false;let autoAccept=false;
// spec/agents-and-providers#sign-in-recovery: signed out while BRIGADIR_TEST_AUTH_FILE does not exist — a prompt starting with `auth` (or `auth-startup`, the session itself) answers `authRequired` after the CLI's own text.
const signedOut=()=>Boolean(process.env.BRIGADIR_TEST_AUTH_FILE)&&!existsSync(process.env.BRIGADIR_TEST_AUTH_FILE);if(process.env.BRIGADIR_TEST_AUTH_FILE)record('process',{pid:process.pid});
// spec/composer-steering-queue-and-ghost#steering steering: `steering` injects into a running `steer-wait`; `steering-late` answers promptRequired as if the turn just
// ended; `steering-codex` ends the running turn and starts its own, reported by codex-shaped `threadStatus`.
// spec/crew#assignment-after-compaction `crew-compaction`: steering as `steering`, and compactions a crew member's host answers (see the prompt handler).
const crewCompaction=scenario==='crew-compaction';let crewSteer;
// spec/crew#auto-hire `crew-steering`: the scripted crew agent with steering; a steer is heard at once (`injected`).
const crewSteering=scenario==='crew-steering';
// spec/reviews#plan-mode `crew-codex-plan`: the scripted crew agent with codex-acp's `Collaboration mode` (default/plan). In `plan` a turn presents
// its plan as codex-acp does — `plan_update`, then `Implement this plan?` without text; `implement_plan` switches back to `default` and runs the script.
const codexPlan=scenario==='crew-codex-plan';
// `@stay-in-plan` (sticky): the approval leaves the session in `plan`; `@refuse-plan` (sticky): a switch into `plan` is refused.
let stayInPlan=false,refusePlan=false;
const steering=scenario==='steering'||scenario==='steering-late'||scenario==='steering-codex'||crewCompaction||crewSteering;let steerWaiter;
const threadStatus=(client,type)=>update(client,{sessionUpdate:'session_info_update',_meta:{codex:{threadStatus:{type,...(type==='active'?{activeFlags:[]}:{})}}}});
// spec/chat-turns-plans-and-questions#agent-started-turns `agent-turn`: Claude Code begins a turn on its own after a background task — the wire of a live
// run (claude-agent-turn.jsonl). `agent-turn-codex`: the same shape told by codex `threadStatus`.
// `agent-turn-quick`: the agent's turn begins 50 ms after the `idle` that ended ours (and, with
// BRIGADIR_FIXTURE_AGENT_TURN_TWICE=1, once more 50 ms after its own `idle`) — while the client may still settle the turn before.
const agentTurns=scenario==='agent-turn'||scenario==='agent-turn-codex'||scenario==='agent-turn-quick';let agentHold=null;
const recorded=()=>readFileSync(new URL('./claude-agent-turn.jsonl',import.meta.url),'utf8').trim().split('\n').map(line=>JSON.parse(line)).filter(item=>item.from==='agent');
let mcpServers = [];
let options = [
 { id:'model', name:'Model', type:'select', currentValue:'fixture', options:[{value:'fixture',name:'Fixture'},{value:'other',name:'Other'}] },
 { id:'fast', name:'Fast', type:'boolean', currentValue:false },
];
if(scenario==='catalog')options=[options[1],{id:'approval',category:'mode',name:'Mode',type:'select',currentValue:'manual',options:[{value:'manual',name:'Manual'},{value:'edits',name:'Accept edits'},{value:'auto',name:'Auto approve'}]},{id:'thinking',category:'thought_level',name:'Effort',type:'select',currentValue:'high',options:[{value:'low',name:'low'},{value:'medium',name:'medium'},{value:'high',name:'high'}]},options[0],{id:'trace',name:'Trace output',type:'boolean',currentValue:false}];
if(scenario==='ghost-model'||scenario==='ghost-option-fail')options[0].options.push({value:'advertised-haiku',name:'Claude Haiku'});
// spec/agents-and-providers#catalog: effort levels depend on the model, as the real adapters answer — `lite` has none, `other` stops at medium.
const effortFor=model=>model==='lite'?null:{id:'effort',category:'thought_level',name:'Effort',type:'select',currentValue:model==='other'?'medium':'high',options:(model==='other'?['low','medium']:['low','medium','high']).map(value=>({value,name:value[0].toUpperCase()+value.slice(1)}))};
const withEffort=model=>[{...options[0],currentValue:model},...(effortFor(model)?[effortFor(model)]:[]),...options.filter(option=>option.id!=='model'&&option.id!=='effort')];
// `ghost-notice`: the model-effort catalog, and a model change answered with assistant text, as claude-agent-acp does (spec/composer-steering-queue-and-ghost#ghost-headless).
const perModel=scenario==='model-effort'||scenario==='ghost-notice';
if(perModel){options[0].options.push({value:'lite',name:'Lite'});
 options.push({id:'mode',category:'mode',name:'Mode',type:'select',currentValue:'default',options:[['default','Manual'],['acceptEdits','Accept edits'],['plan','Plan'],['auto','Auto'],['bypassPermissions','Bypass permissions']].map(([value,name])=>({value,name}))},
  {id:'collaboration_mode',category:'collaboration_mode',name:'Collaboration mode',type:'select',currentValue:'default',options:[{value:'default',name:'Default'},{value:'plan',name:'Plan'}]},
  {id:'fast-mode',category:'model_config',name:'Fast mode',type:'select',currentValue:'off',options:[{value:'off',name:'Off'},{value:'on',name:'On'}]});
 options=withEffort('fixture');}
// spec/chat-turns-plans-and-questions#plan-approval `plan-modes`: the modes of claude-agent-acp (legacy modes and the `mode` option), the session starts in `auto`.
const planModes=scenario==='plan-modes',claudeModes=[['default','Manual'],['acceptEdits','Accept edits'],['plan','Plan'],['auto','Auto'],['bypassPermissions','Bypass permissions']];
let currentMode=planModes?'auto':'manual';
if(planModes)options.push({id:'mode',category:'mode',name:'Mode',type:'select',currentValue:currentMode,options:claudeModes.map(([value,name])=>({value,name}))});
const syncMode=mode=>{currentMode=mode;options=options.map(option=>option.id==='mode'?{...option,currentValue:mode}:option);};
if(codexPlan)options.push({id:'collaboration_mode',category:'collaboration_mode',name:'Collaboration mode',type:'select',currentValue:'default',options:[{value:'default',name:'Default'},{value:'plan',name:'Plan'}]});
const collaboration=()=>options.find(option=>option.id==='collaboration_mode')?.currentValue;
const session = () => ({ sessionId:'fixture-session', configOptions:options, modes:planModes?{currentModeId:currentMode,availableModes:claudeModes.map(([id,name])=>({id,name}))}:{currentModeId:'manual',availableModes:[{id:'manual',name:'Manual'}]} });
const update = (client, payload) => client.notify(methods.client.session.update, {sessionId:'fixture-session',update:payload});
// spec/chat#subagents: the SDK schema here drops capabilities it does not know; the raw `initialize` line shows what the client sent.
// The SDK strips the fields it doesn't know: `cursors` records the fork as it came.
if(scenario==='cursors'){let tail='';process.stdin.on('data',chunk=>{tail+=chunk.toString();let index;while((index=tail.indexOf('\n'))>=0){const line=tail.slice(0,index);tail=tail.slice(index+1);if(line.includes('"session/fork"')||line.includes('"initialize"')){const message=JSON.parse(line);record(message.method==='session/fork'?'raw-fork':'raw-init',message.params);}}});}
let rawIn='';if(scenario==='subagents')process.stdin.on('data',chunk=>{rawIn+=chunk.toString();let index;while((index=rawIn.indexOf('\n'))>=0){const line=rawIn.slice(0,index);rawIn=rawIn.slice(index+1);if(line.includes('"initialize"'))try{record('raw-initialize',JSON.parse(line).params);}catch{}}});
// spec/agents-and-providers#session-brief: `system-prompt` advertises `sessionCapabilities.systemPrompt`; `system-prompt-refused` also answers invalid params to a request that carries one.
// The raw request lines show what the client sent (`raw-session/new`, `raw-session/load`, …). `compaction` advertises it too and plays compactions (spec/agents-and-providers#compaction-signal).
const systemPromptScenario=scenario==='system-prompt'||scenario==='system-prompt-refused'||scenario==='compaction';const rawSeen={};
if(systemPromptScenario){let rawTail='';process.stdin.on('data',chunk=>{rawTail+=chunk.toString();let index;while((index=rawTail.indexOf('\n'))>=0){const line=rawTail.slice(0,index);rawTail=rawTail.slice(index+1);try{const message=JSON.parse(line);if(typeof message.method==='string'&&message.method.startsWith('session/')&&message.method!=='session/prompt'){rawSeen[message.method]=message.params;record(`raw-${message.method}`,message.params);}}catch{}}});}
const refuseSystemPrompt=method=>{if(scenario==='system-prompt-refused'&&rawSeen[method]?.systemPrompt)throw RequestError.invalidParams(undefined,'systemPrompt requires append mode and text content');};
connection = agent({name:'fixture'})
 .onRequest(methods.agent.initialize, async ({params}) => {
  record('initialize',params);
  if (process.env.CODEX_CONFIG) record('codex-config',JSON.parse(process.env.CODEX_CONFIG));
  if (process.env.CLAUDE_CODE_ENABLE_TODO_TOOLS !== undefined) record('todo-tools',process.env.CLAUDE_CODE_ENABLE_TODO_TOOLS);
  if (process.env.CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT !== undefined) record('mcp-idle-timeout',process.env.CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT);
  if (process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW !== undefined) record('compact-window',process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW);
  if(scenario === 'hang-init') await new Promise(() => {});
  if(scenario === 'slow-init') await new Promise(resolve => setTimeout(resolve, 800));
  // spec/composer-steering-queue-and-ghost#quick-question: fork and resume as claude-agent-acp advertises them; `no-fork` leaves them out.
  return {protocolVersion:PROTOCOL_VERSION,agentCapabilities:{loadSession:scenario !== 'no-load',promptCapabilities:{image:scenario!=='no-image'},sessionCapabilities:{...(['directories','fs-policy'].includes(scenario)?{additionalDirectories:{}}:{}),...(scenario==='no-fork'?{}:{fork:{},resume:{}}),...(scenario==='no-delete'?{}:{delete:{}}),...(systemPromptScenario?{systemPrompt:{}}:{})}},authMethods:[],...(steering||agentTurns?{_meta:{steering:{supported:true}}}:{}),...(scenario==='session-read'?{_meta:{sessionRead:{supported:true}}}:{})};
 })
 .onRequest(methods.agent.session.new, ({params,client}) => {if(scenario==='auth-startup'&&signedOut())throw RequestError.authRequired();refuseSystemPrompt('session/new');record('new',params); mcpServers = params.mcpServers; if(scenario==='steering-codex')setTimeout(()=>{void threadStatus(client,'idle');},20); return session();})
 // spec/composer-steering-queue-and-ghost#quick-question: like claude-agent-acp, the fork answers with the id only; the client opens it with `session/resume`.
 // spec/agents-and-providers#read-and-fork: the source's history comes as updates of the source; `session-read` advertises it.
 .onRequest('_session/read',params=>params,async({params,client})=>{record('read',params);for(const [role,messageId,text] of [['user','u1','Old question'],['agent','a1','Old answer']])await client.notify(methods.client.session.update,{sessionId:params.sessionId,update:{sessionUpdate:`${role}_message_chunk`,messageId,content:{type:'text',text}}});return {};})
 .onRequest(methods.agent.session.fork, async ({params}) => {refuseSystemPrompt('session/fork');record('fork',params); mcpServers = params.mcpServers; return {sessionId:'fixture-session'};})
 // spec/agents-and-providers#one-shot: one-shot calls delete their session; claude-agent-acp and codex-acp advertise `delete`.
 .onRequest(methods.agent.session.delete, async ({params}) => {record('delete',params); return {};})
 .onRequest(methods.agent.session.resume, async ({params}) => {refuseSystemPrompt('session/resume');record('resume',params); mcpServers = params.mcpServers; return session();})
 .onRequest(methods.agent.session.load, async ({params,client}) => {if(scenario==='auth-startup'&&signedOut())throw RequestError.authRequired();refuseSystemPrompt('session/load');record('load',params); mcpServers = params.mcpServers; await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Historical replay'}});
  // A loaded Claude session replays its compactions as completed updates; they are history, not a new compaction.
  if(scenario==='compaction'){await update(client,{sessionUpdate:'usage_update',used:500000,size:1000000});await update(client,{sessionUpdate:'compaction_update',compactionId:'replayed',status:'completed'});}
  return session();})
 .onRequest(methods.agent.session.setMode, async ({params,client}) => {record('mode',params);if(planModes)syncMode(params.modeId); if(quotaRejected&&params.modeId==='manual'){quotaRejected=false;await update(client,{sessionUpdate:'usage_update',used:1,size:100,_meta:{'_claude/rateLimit':{status:'allowed',rateLimitType:'five_hour'}}});}return {};})
 .onRequest(methods.agent.session.setConfigOption, async ({params,client}) => {
  record('option',params);if(scenario==='ghost-option-fail')throw new Error('Option unavailable');
  if(codexPlan&&refusePlan&&params.configId==='collaboration_mode'&&params.value==='plan')throw new Error('Plan mode unavailable');
  if(scenario==='ghost-notice'&&params.configId==='model')await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'**Auto mode unavailable:** the selected model does not support Auto mode; using Accept edits instead.'}});
  if(perModel&&params.configId==='effort'&&!options.find(option=>option.id==='effort')?.options.some(choice=>choice.value===params.value))throw new Error('Effort is not available for this model');
  options=perModel&&params.configId==='model'?withEffort(params.value):options.map(option=>option.id===params.configId?{...option,currentValue:params.value}:option);
  if(planModes&&params.configId==='mode')syncMode(params.value);
  return {configOptions:options};
 })
 .onNotification(methods.agent.session.cancel, (message) => {const sessionId=message?.params?.sessionId??message?.sessionId;if(sessionId&&sessionId!=='fixture-session'){record('cancel',{sessionId});process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'fixture-session',update:{sessionUpdate:'subagent_update',sessionId,state:{state:'idle',stopReason:'cancelled'}}}})+'\n');return;}record('cancel',{}); if(release)release();else if(turns)cancelled=true;})
 .onRequest('_session/steering',params=>params,async({params,client})=>{
  const text=params.prompt.map(item=>item.type==='text'?item.text:'').join('');record('steer',{text,meta:params._meta});
  // codex-acp with no running turn starts its own; Claude answers promptRequired.
  if(crewSteering)return {outcome:'injected'};
  if(scenario==='steering-late'||!steerWaiter&&scenario!=='steering-codex')return {outcome:'promptRequired',reason:'noRunningTurn'};
  const waiter=steerWaiter;steerWaiter=undefined;
  // `crew-compaction`: `compact-step-decline` — the turn ends while the steer is out and the agent answers promptRequired; `compact-step-adopt` — codex-acp
  // ends it and starts a turn of its own for the steer.
  if(crewCompaction&&crewSteer==='decline'){waiter?.(null);await new Promise(resolve=>setTimeout(resolve,50));return {outcome:'promptRequired',reason:'noRunningTurn'};}
  if(scenario==='steering'||crewCompaction&&crewSteer!=='adopt')return waiter(text),{outcome:'injected'};
  // The old turn's flags change once more before it ends: its active and idle must not close the adopted turn.
  if(waiter){await threadStatus(client,'active');waiter(null);await new Promise(resolve=>setTimeout(resolve,50));}
  const silent=process.env.BRIGADIR_FIXTURE_ADOPTED_SILENT==='1';
  if(!silent)await threadStatus(client,'active');
  const finish=async()=>{
   // `BURST`: a flag change, the output and the end in one write, so one stdout chunk carries them all.
   if(process.env.BRIGADIR_FIXTURE_ADOPTED_BURST==='1'){const status=type=>({jsonrpc:'2.0',method:'session/update',params:{sessionId:'fixture-session',update:{sessionUpdate:'session_info_update',_meta:{codex:{threadStatus:{type,...(type==='active'?{activeFlags:['waitingOnApproval']}:{})}}}}}});
    process.stdout.write([status('active'),{jsonrpc:'2.0',method:'session/update',params:{sessionId:'fixture-session',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:`adopted: ${text}`}}}},status('idle')].map(item=>JSON.stringify(item)).join('\n')+'\n');return;}
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:`adopted: ${text}`}});await threadStatus(client,'idle');};
  // `FAST`: the new turn ends before the steer's own answer, as a turn that fails at once does. `SILENT`: it never reports.
  if(silent){}else if(process.env.BRIGADIR_FIXTURE_ADOPTED_FAST==='1')await finish();else if(process.env.BRIGADIR_FIXTURE_ADOPTED_GATE){const gate=process.env.BRIGADIR_FIXTURE_ADOPTED_GATE,poll=setInterval(()=>{if(!existsSync(gate))return;clearInterval(poll);void finish();},20);}
  // `ADOPTED_GATE`: the output waits for that file, which a test writes once the host journaled the turn, instead of guessing a delay.
  else setTimeout(()=>{void finish();},Number(process.env.BRIGADIR_FIXTURE_ADOPTED_MS||100));
  return {outcome:'startedNewTurn'};
 })
 .onRequest(methods.agent.session.prompt, async ({params,client}) => {turns++;try{
  // The brief every session carries (spec/chat-turns-plans-and-questions#checklist-tools) is context, not the prompt the scenarios match on; `prompt-blocks` keeps it.
  const text=params.prompt.filter(item=>!(item.type==='text'&&item.text.startsWith('<attached_context name="Brigadir brief"'))).map(item=>item.type==='text'?item.text:'').join(''); record('prompt',text); record('prompt-blocks',params.prompt);
  if(text.startsWith('Quick question'))return quickQuestion(text,client);
  // spec/agents-and-providers#budget-reached: `spend N` — the context grows by N and the result reports N new input tokens (10×N cache reads). Modes: `slow` waits
  // 1.5 s mid-turn, `hold` waits for a cancel, `over` reports 2×N at the end (the estimate ran low), `steer` waits up to 3 s for a steer, `fail` fails the turn.
  {const spend=/^spend (\d+)((?: (?:slow|hold|over|steer|fail))*)$/.exec(text);if(spend){const n=Number(spend[1]),modes=spend[2].trim().split(' ');fixtureUsed+=n;await update(client,{sessionUpdate:'usage_update',used:fixtureUsed,size:10000000});if(modes.includes('slow'))await new Promise(r=>setTimeout(r,1500));if(modes.includes('fail'))throw new Error('Fixture turn failed');if(modes.includes('hold')){await untilCancel();return {stopReason:'cancelled'};}let said=`spent ${n}`;if(modes.includes('steer')){const heard=await new Promise(resolve=>{steerWaiter=resolve;setTimeout(()=>resolve(null),3000);});steerWaiter=undefined;said=heard===null?said:`heard: ${heard}`;}await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:said}});const input=modes.includes('over')?n*2:n;return {stopReason:'end_turn',usage:{inputTokens:input,outputTokens:0,cachedReadTokens:n*10,cachedWriteTokens:0,totalTokens:input+n*10}};}}
  // spec/chat-turns-plans-and-questions#agent-started-turns: a prompt while the agent's own turn runs joins that turn; the turn answers it at its end.
  if(agentHold){const hold=agentHold;agentHold=null;return new Promise(answer=>hold({text,answer}));}
  if(agentTurns&&text==='background')return backgroundTurn(client);
  // spec/agents-and-providers#compaction-signal: `compact` — a compaction with its sizes around it (the completed update twice, as claude-agent-acp sends it);
  // `compact-end` — the turn ends right after it, before any other update; `compact-error` — the request fails right after it; `compact-failed` — a failed one.
  // spec/crew#assignment-after-compaction: `compact-step` — a Claude-shaped compaction mid-turn, then a finished top-level tool (the step boundary), then
  // the turn waits up to 3 s for a steer and ends; `compact-late` — a Codex-shaped one (no size after) that the turn's end journals.
  if(crewCompaction&&text.startsWith('fail'))throw new Error('Request failed');
  if(crewCompaction&&text.startsWith('compact-')){
   const id=`c${Date.now()}${Math.random()}`,size=1000000;
   crewSteer=text==='compact-step-decline'?'decline':text==='compact-step-adopt'?'adopt':undefined;
   if(crewSteer==='adopt')await threadStatus(client,'active');
   await update(client,{sessionUpdate:'usage_update',used:180000,size});
   await update(client,{sessionUpdate:'compaction_update',compactionId:id,status:'in_progress'});
   await update(client,{sessionUpdate:'compaction_update',compactionId:id,status:'completed'});
   if(text.startsWith('compact-late'))return {stopReason:'end_turn'};
   await update(client,{sessionUpdate:'usage_update',used:30000,size});
   await update(client,{sessionUpdate:'tool_call',toolCallId:`t-${id}`,title:'Run tests',kind:'execute',status:'in_progress'});
   await update(client,{sessionUpdate:'tool_call_update',toolCallId:`t-${id}`,status:'completed'});
   // `compact-step-twice`: a second compaction comes 150 ms after the step boundary, while the host still waits for its parent.
   if(text==='compact-step-twice')setTimeout(()=>{void (async()=>{const second=`${id}-2`;await update(client,{sessionUpdate:'compaction_update',compactionId:second,status:'in_progress'});await update(client,{sessionUpdate:'compaction_update',compactionId:second,status:'completed'});await update(client,{sessionUpdate:'usage_update',used:20000,size});})();},150);
   const heard=await new Promise(resolve=>{steerWaiter=resolve;setTimeout(()=>resolve(null),3000);});steerWaiter=undefined;
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:heard===null?'not steered':'steered'}});
   if(crewSteer==='adopt')await threadStatus(client,'idle');
   return {stopReason:'end_turn'};
  }
  // spec/agents-and-providers#turn-usage: `/compact` as claude-agent-acp answers it — zeros in `usage`, the compaction's tokens in `_meta.quota.model_usage`;
  // `/compact codex` — codex-acp's shape: one row equal to its `usage`, no tokens for the compaction.
  if(scenario==='compaction'&&text.startsWith('/compact')){
   const size=1000000;
   await update(client,{sessionUpdate:'usage_update',used:153000,size});
   await update(client,{sessionUpdate:'compaction_update',compactionId:'manual',status:'in_progress'});
   await update(client,{sessionUpdate:'compaction_update',compactionId:'manual',status:'completed'});
   await update(client,{sessionUpdate:'usage_update',used:14500,size});
   if(text==='/compact codex'){const row={totalTokens:0,inputTokens:0,cachedInputTokens:0,cacheWriteInputTokens:0,outputTokens:0,reasoningOutputTokens:0};return {stopReason:'end_turn',usage:{totalTokens:0,inputTokens:0,cachedReadTokens:0,cachedWriteTokens:0,outputTokens:0},_meta:{quota:{token_count:row,model_usage:[{model:'gpt',token_count:row}]}}};}
   const zero={inputTokens:0,outputTokens:0,cachedReadTokens:0,cachedWriteTokens:0,totalTokens:0};
   const row=(input,read,write,output)=>({totalTokens:input+read+write+output,inputTokens:input,cachedInputTokens:read,cachedWriteTokens:write,outputTokens:output,reasoningOutputTokens:0});
   return {stopReason:'end_turn',usage:zero,_meta:{quota:{token_count:row(0,0,0,0),model_usage:[{model:'claude-opus',token_count:row(9600,145000,200,3100)},{model:'claude-haiku',token_count:row(1200,0,0,20)}]}}};
  }
  // A Brigadir chat sends the person's words after its own context, under `Message:`.
  const said=text.split('Message:\n').at(-1);
  if(scenario==='compaction'&&said.startsWith('compact')){
   const id=said,size=1000000;
   await update(client,{sessionUpdate:'usage_update',used:said==='compact'?940000:300000,size});
   await update(client,{sessionUpdate:'compaction_update',compactionId:id,status:'in_progress'});
   await update(client,{sessionUpdate:'compaction_summary_chunk',compactionId:id,content:{type:'text',text:'Summary of the work'}});
   await update(client,{sessionUpdate:'compaction_update',compactionId:id,status:said==='compact-failed'?'failed':'completed',...(said==='compact-failed'?{error:'Too long'}:{})});
   if(said==='compact'){await update(client,{sessionUpdate:'compaction_update',compactionId:id,status:'completed'});await update(client,{sessionUpdate:'usage_update',used:62000,size});}
   if(said==='compact-end')return {stopReason:'end_turn'};
   if(said==='compact-error')throw new Error('Request failed after the compaction');
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'after'}});
   return {stopReason:'end_turn'};
  }
  if(scenario==='background-monitor')return backgroundMonitor(text,client);
  if(scenario?.startsWith('background-'))return backgroundScenario(client);
  if(scenario==='fs-policy'&&text.startsWith('test files')){
   const read=await client.request(methods.client.fs.readTextFile,{sessionId:'fixture-session',path:join(process.cwd(),'read.txt'),line:2,limit:1});record('fs-read',read);
   try{await client.request(methods.client.fs.writeTextFile,{sessionId:'fixture-session',path:join(process.cwd(),'read.txt'),content:'forbidden'});record('fs-denied',false);}catch(error){record('fs-denied',String(error));}
   await client.request(methods.client.fs.writeTextFile,{sessionId:'fixture-session',path:join(process.cwd(),'child/new/deep.txt'),content:'agent file\n'});
  }
  if(scenario==='ghost-warning')await update(client,{sessionUpdate:'usage_update',used:1,size:100,_meta:{'_claude/rateLimit':{status:'allowed_warning',rateLimitType:'five_hour'}}});
  if(scenario==='catalog')await update(client,{sessionUpdate:'usage_update',used:42,size:100});
  // spec/composer#agent-capsule: the agent announces /compact, so the context popover offers Compact.
  if(scenario==='catalog')await update(client,{sessionUpdate:'available_commands_update',availableCommands:[{name:'compact',description:'Summarise and free context',input:null}]});
  if((scenario==='crew'||crewSteering||codexPlan)&&text.startsWith('Write only a commit message')){
   // spec/crew#accept: the one-shot commit message generator of crew acceptance. The answer takes `<type>: [<Area>]` from the repo's
   // recent commits, so a test sees the log reached the call; a part titled «no message» fails it to show the fallback.
   const material=JSON.parse(text.slice(text.indexOf('\n')+1)),changes=Array.isArray(material)?material:material.changes;
   if(/no message/.test(material.task??''))throw new Error('Fixture generator failure');
   const style=/^(\w+): \[([^\]]+)\]/m.exec(changes[0]?.recentCommitMessages??''),files=changes.flatMap(item=>[...item.stat.matchAll(/^\s*(\S+)\s+\|/gm)].map(match=>match[1]));
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:`${style?.[1]??'feat'}: [${style?.[2]??'Fixture'}] ${material.task??'change'}\n\nFiles: ${files.join(', ')}`}});
   return {stopReason:'end_turn'};
  }
  if(scenario==='crew'||crewSteering||codexPlan){
   // Scripted crew agent: `@call <tool> <json>` calls a brigadir MCP tool, `@write <path> <text>` writes inside cwd. Never a provider.
   const config=mcpServers.find(s=>s.name==='brigadir');let out='';
   let script=params.prompt.filter(item=>item.type==='text'&&!item.text.startsWith('<attached_context')).map(item=>item.text).join('\n');
   // Scripted reviewer: round 1 comments on the first changed file, round 2 approves unless the part is titled «dispute».
   if(/^@on-report accept/m.test(script))autoAccept=true;
   const incoming=/^Report from `[^`]*` · [^\n]* \(task ([^,\s)]+)[^)]*\)/.exec(script);if(autoAccept&&incoming)script=`@call accept_task {"taskId":"${incoming[1]}"}`;
   // spec/reviews#loop: a task's own review says `first read` or `closure check`; a crew member's check says `round n of 2`.
   const own=/^Check task (\S+) of `[^`]*` \(reviewId (\S+), (first read|closure check)\)/.exec(script);
   const slowGoodbye=/slow goodbye/i.test(script.split('\n')[1]??'');
   if(own){const file=/^- (\S+) [A-Z]/m.exec(script)?.[1];const title=script.split('\n')[1]??'';const finding=/^- id (\S+) \(/m.exec(script)?.[1];
    // spec/crew#reviewer: a task titled «hold the verdict» — the first reviewer to read a check holds it until its turn is cancelled; the check sent again is answered.
    if(/hold the verdict/i.test(title)){let first=true;try{mkdirSync(join(tmpdir(),`brigadir-fixture-hold-${own[2]}`));}catch{first=false;}if(first){record('held',{reviewId:own[2]});await untilCancel();return {stopReason:'cancelled'};}}
    // spec/reviews#reviewer-questions: a task titled «ask the author» — the first read asks the task's agent first (`unanswered`: a question nobody answers).
    const ask=own[3]==='first read'&&/ask the author/i.test(title)?`@call ask_foreman {"question":"${/unanswered/i.test(title)?'Nobody answers this: ':''}Is out/result.txt meant to stay?"}\n`:'';
    // spec/reviews#no-result: a task titled «no verdict» — the reviewer ends every turn of the check with words and no verdict.
    if(/no verdict/i.test(title)){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'I have notes on this change.'}});return {stopReason:'end_turn'};}
    script=ask+(own[3]==='first read'?(file&&!/clean/i.test(title)?`@call submit_review {"taskId":"${own[1]}","reviewId":"${own[2]}","comments":[{"path":"${file}","start":1,"end":1,"text":"Round 1: say hello instead"}]}`:`@call approve {"taskId":"${own[1]}","reviewId":"${own[2]}"${/remark/i.test(title)?',"note":"Ran the output check: it prints done."':''}}`)
     :/dispute/i.test(title)&&finding?`@call submit_review {"taskId":"${own[1]}","reviewId":"${own[2]}","comments":[{"replyTo":"${finding}","text":"Still says done."}]}`:`@call approve {"taskId":"${own[1]}","reviewId":"${own[2]}"}`);}
   // spec/reviews#reviewer-sessions: a task titled «slow goodbye» — the reviewer's turn goes on for a while after its verdict.
   if(own&&slowGoodbye)script+='\n@sleep 1500';
   // spec/reviews#reviewer-questions: the task's agent answers its reviewer's question with prompt_task, unless the question says nobody answers.
   const asked=/^(?:Worker|Reviewer) `[^`]*` asks \(questionId (\S+)\):\n(?!Nobody answers this)Is out\/result\.txt meant to stay\?[\s\S]*?prompt_task\(taskId "([^"]+)"/.exec(script);
   // The first call names another task with the real questionId: the host refuses it, and the answer goes to the reviewer.
   if(asked)script=`@call prompt_task {"taskId":"another-task","text":"Not for you.","questionId":"${asked[1]}"}\n@call prompt_task {"taskId":"${asked[2]}","text":"Yes, it stays: the person asked for it.","questionId":"${asked[1]}"}`;
   const check=/^Check task (\S+) of `[^`]*` \(reviewId (\S+), round (\d) of \d\)/.exec(script);
   if(check&&/hold the verdict/.test(script.split('\n')[1]??'')){await untilCancel();return {stopReason:'cancelled'};}
   if(check){const file=/^- (\S+) [A-Z]/m.exec(script)?.[1];const dispute=/dispute/i.test(script.split('\n')[1]??'');const comment=file&&(check[3]==='1'||dispute);
    script=comment?`@call submit_review {"taskId":"${check[1]}","reviewId":"${check[2]}","comments":[{"path":"${file}","start":1,"end":1,"text":"Round ${check[3]}: say hello instead"}]}`:`@call approve {"taskId":"${check[1]}","reviewId":"${check[2]}"}`;}
   // spec/smoke-run#limit: the host's ask for the smoke report is answered with one, every flow unchecked.
   if(/with smoke_report:/.test(script)&&!/^@/m.test(script))script='@call smoke_report {"steps":[{"step":"Clients list","result":"unchecked","note":"the run stopped first"}],"summary":"Stopped before the steps were done."}';
   if(codexPlan&&/^@stay-in-plan$/m.test(script))stayInPlan=true;
   if(codexPlan&&/^@refuse-plan$/m.test(script))refusePlan=true;
   if(codexPlan&&collaboration()==='plan'&&!own&&!check){
    record('plan-prompt',script);
    const plan=`# Plan\n\n1. ${script.split('\n').find(line=>line.startsWith('@write '))?.slice(7)??'Nothing to write'}`;
    await update(client,{sessionUpdate:'plan_update',plan:{type:'markdown',planId:'plan-1',content:plan}});
    const result=await client.request(methods.client.session.requestPermission,{sessionId:'fixture-session',toolCall:{toolCallId:'plan-review:plan-1',title:'Implement this plan?',kind:'switch_mode',status:'pending'},
     options:[{optionId:'implement_plan',kind:'allow_once',name:'Yes, implement this plan'},{optionId:'revise_plan',kind:'reject_once',name:'No, and tell Codex what to do differently'}]});
    record('plan-result',result);
    if(result.outcome.outcome!=='selected'||result.outcome.optionId!=='implement_plan'){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'kept planning'}});return {stopReason:'end_turn'};}
    if(!stayInPlan){options=options.map(option=>option.id==='collaboration_mode'?{...option,currentValue:'default'}:option);
    await update(client,{sessionUpdate:'config_option_update',configOptions:options});}
   }
   for(const line of script.split('\n')){
    if(line.startsWith('@sleep ')){await new Promise(resolve=>setTimeout(resolve,Number(line.slice(7))));continue;}
    if(line.startsWith('@write ')){const rest=line.slice(7);const space=rest.indexOf(' ');const path=space<0?rest:rest.slice(0,space);const full=join(process.cwd(),path);mkdirSync(dirname(full),{recursive:true});writeFileSync(full,(space<0?'':rest.slice(space+1))+'\n');out+=`wrote ${path}\n`;}
    else if(line.startsWith('@call ')){
     const rest=line.slice(6);const space=rest.indexOf(' ');const name=space<0?rest:rest.slice(0,space);const args=space<0?{}:JSON.parse(rest.slice(space+1));
     const mcp=new Client({name:'fixture',version:'1.0.0'});const stdio=new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}});
     const controller=new AbortController();release=()=>controller.abort();
     // `crew-steering`: the call is a top-level tool of the turn, as in claude-agent-acp; its end is a step boundary for held messages.
     const toolCallId=`mcp-${name}-${Date.now()}`;if(crewSteering)await update(client,{sessionUpdate:'tool_call',toolCallId,title:name,kind:'other',status:'in_progress'});
     try{await mcp.connect(stdio);const result=await mcp.callTool({name,arguments:args},undefined,{signal:controller.signal,timeout:600000});if(crewSteering)await update(client,{sessionUpdate:'tool_call_update',toolCallId,status:'completed'});out+=`${name}: ${result.content.map(item=>item.text??'').join('')}${result.isError?' [error]':''}\n`;record('crew-call',{name,args,result});}
     catch(error){if(controller.signal.aborted)return {stopReason:'cancelled'};out+=`${name} failed: ${error.message}\n`;record('crew-call',{name,args,error:error.message});}
     finally{await mcp.close();release=undefined;}
    }
   }
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:out||'ok'}});
   return {stopReason:'end_turn'};
  }
  // spec/notifications-slack-notes-and-schedules#notes: a note's chat — the message after «The person writes:»; `edit` asks to edit the note's file and adds a line.
  if(scenario==='bot-chat')return botChat(text,client);
  if(text.includes('\n<note>\n'))return noteChat(text,client);
  if(text.startsWith('auth')){record('auth-prompt',{text,signedOut:signedOut()});if(signedOut()){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Failed to authenticate: OAuth session expired and could not be refreshed'}});throw RequestError.authRequired();}await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:`Signed in: ${text}`}});return {stopReason:'end_turn'};}
  if(text==='quota'){
   // The same rate-limit payload twice: the adapter's usage_update meta and the raw SDK event (spec/agents-and-providers#quota-sources).
   const info={status:'allowed',resetsAt:1790252400,rateLimitType:'five_hour',overageStatus:'rejected',isUsingOverage:false,unifiedWindows:{five_hour:{utilization:0.62,resetsAt:1790252400},seven_day:{utilization:0.26,resetsAt:1790690400}}};
   await update(client,{sessionUpdate:'usage_update',used:1,size:100,_meta:{'_claude/rateLimit':info}});
   await client.notify('_claude/sdkMessage',{sessionId:'fixture-session',message:{type:'rate_limit_event',rate_limit_info:info}});
   return {stopReason:'end_turn'};
  }
  // spec/pull-requests-and-ci#pr-overview, spec/editor#editor-principles: one-shot PR prompts answer with the JSON the app asks for.
  // spec/pull-requests-and-ci#review-with-agent: the review agent leaves a finding through pr_comment and says so.
  if(text.startsWith('Review pull request #')){
   const config=mcpServers.find(s=>s.name==='brigadir'),mcp=new Client({name:'fixture',version:'1.0.0'}),stdio=new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}});
   try{await mcp.connect(stdio);const result=await mcp.callTool({name:'pr_comment',arguments:{path:'src/loyalty/LoyaltyRule.tsx',line:6,body:'The free count ignores prices.'}});await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify(result.content?.[0]?.text??'')}});}
   finally{await mcp.close();}
   return {stopReason:'end_turn'};
  }
  // spec/pull-requests-and-ci#review-with-agent: the person answers a draft in its thread; the fixture agrees and rewrites it.
  if(text.startsWith('The person answers your draft review comment ')){
   const id=text.slice('The person answers your draft review comment '.length).split(' ')[0];
   const config=mcpServers.find(s=>s.name==='brigadir'),mcp=new Client({name:'fixture',version:'1.0.0'}),stdio=new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}});
   try{await mcp.connect(stdio);const result=await mcp.callTool({name:'pr_comment_reply',arguments:{id,body:'Agreed, the order is intended. I rewrote the comment to ask for the test.',text:'Please add a test with 3 items so the rule stays pinned.'}});await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify(result.content?.[0]?.text??'')}});}
   finally{await mcp.close();}
   return {stopReason:'end_turn'};
  }
  // spec/git#agent-branch-names: the branch-name one-shot; a task titled «no branch name» gets an empty answer, so the derived name stays.
  if(text.startsWith('Pick an icon for a software project')){const name=(text.match(/"name":"([^"]*)"/)||[])[1]||'';await new Promise(resolve=>setTimeout(resolve,name.includes('slow')?1500:0));await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:name.includes('unknown')?'{"icon":"not-a-lucide-icon","color":"red"}':JSON.stringify({icon:'truck',color:'orange',reason:'Courier app: name and package.json description',suggested:['bike','package','route','not-an-icon']})}});return {stopReason:'end_turn'};}
  // spec/git#commit-dialog: «Split with the agent» — one commit per file, in the order listed; a repo named «split-fail» gets prose.
  if(text.startsWith('Split these changes into commits')){const material=JSON.parse(text.slice(text.indexOf('\n')+1));const commits=material.flatMap(repo=>repo.files.map(file=>({repo:repo.repo,message:`Update ${file.path}`,reason:`Only ${file.path} changes here.`,files:[file.path]})));await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:material.some(repo=>repo.repo.includes('split-fail'))?'I could not split these.':JSON.stringify({commits})}});return {stopReason:'end_turn'};}
  if(text.startsWith('Name a git branch')){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:text.includes('no branch name')?'':'Agent named branch'}});return {stopReason:'end_turn'};}
  // spec/appearance#evolution-redesign: the reviewer's word from the drafts, and the hint on step 3.
  if(text.startsWith('Write the summary of a code review')){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Two things before merge: the free item and the badge.'}});return {stopReason:'end_turn'};}
  if(text.startsWith('A reviewer is about to send a review')){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify({event:'REQUEST_CHANGES',reason:'the badge comment points to a bug.'})}});return {stopReason:'end_turn'};}
  if(text.startsWith('Summarize this pull request for its reviewer')){await new Promise(resolve=>setTimeout(resolve,Number(process.env.BRIGADIR_FIXTURE_SUMMARY_MS||0)));await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify({headline:'Loyalty 1+1: every second item is free',chapters:[{title:'The 1+1 rule',why:'Counts the free items of a cart and shows them.',files:['src/loyalty/LoyaltyRule.tsx']},{title:'The rule flag',why:'Lets the app tell the rule is on.',files:['src/loyalty/rules.ts']}],check:[{path:'src/loyalty/rules.ts',start:1,text:'Three items: one free, the cheapest is not chosen.'},'A cart of one item stays paid.'],minutes:6,done:[{path:'src/loyalty/LoyaltyRule.tsx',start:4,end:6,text:'adds the 1+1 rule: every second item is free, the total counts only paid items.'},{path:'src/loyalty/rules.ts',text:'exports the rule flag.'}],watch:[{path:'src/loyalty/LoyaltyRule.tsx',start:6,end:6,text:'the free item is the second by order, not the cheapest one.'}]})}});return {stopReason:'end_turn'};}
  // spec/pull-requests-and-ci#pr-proposals: the first thread gets a change, the others a reply.
  if(text.startsWith('You are the author of a pull request')){await new Promise(resolve=>setTimeout(resolve,Number(process.env.BRIGADIR_FIXTURE_SUMMARY_MS||0)));const material=JSON.parse(text.slice(text.indexOf('\n')+1));await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify({threads:material.threads.map(({n})=>n===1?{n,kind:'change',text:'Right: write the rows as a stream instead of one string, about 30 lines in export.ts.',reply:'Agreed, the export will stream its rows.'}:{n,kind:'reply',text:'The separator follows the language of Excel, so a semicolon would break it for others.',reply:'The separator depends on the locale of Excel. A BOM would fix the column issue, shall I add it?'})})}});return {stopReason:'end_turn'};}
  if(text.startsWith('You help ')){await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify({kind:text.includes('Look at the review thread')?'explanation':'reply',text:'The brief says every second item, so 3 items give 1 free: the code matches. The real gap is price.'})}});return {stopReason:'end_turn'};}
  // spec/composer-steering-queue-and-ghost#steering-hold: a subagent's tool finishes first (no boundary), then the top-level tool (the boundary); a steer is heard after it.
  if(text==='tool-steer'){
   const ms=Number(process.env.BRIGADIR_FIXTURE_TOOL_MS||800);
   await update(client,{sessionUpdate:'tool_call',toolCallId:'top',title:'Run tests',kind:'execute',status:'in_progress',_meta:{claudeCode:{toolName:'Agent'}}});
   await update(client,{sessionUpdate:'tool_call',toolCallId:'child',title:'Read file',kind:'read',status:'in_progress',_meta:{claudeCode:{toolName:'Read',parentToolUseId:'top'}}});
   await new Promise(resolve=>setTimeout(resolve,ms/2));
   await update(client,{sessionUpdate:'tool_call_update',toolCallId:'child',status:'completed'});
   await new Promise(resolve=>setTimeout(resolve,ms/2));
   const heard=new Promise(resolve=>{steerWaiter=resolve;setTimeout(()=>resolve(null),Number(process.env.BRIGADIR_FIXTURE_STEER_WAIT_MS||3000));});
   await update(client,{sessionUpdate:'tool_call_update',toolCallId:'top',status:'completed'});
   const said=await heard;steerWaiter=undefined;
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:said===null?'no steer':`heard: ${said}`}});
   return {stopReason:'end_turn'};
  }
  // spec/chat#tool-states: a steer cuts off a tool call Claude is still writing; claude-agent-acp then fails the turn with
  // `incomplete_tool_call`. `orphan-fail` is the same refusal without a steer.
  if(text==='steer-orphan'||text==='orphan-fail'){
   await update(client,{sessionUpdate:'tool_call',toolCallId:'toolu_orphan',title:'Terminal',kind:'execute',status:'pending',rawInput:{},_meta:{claudeCode:{toolName:'Bash'}}});
   if(text==='steer-orphan'){const heard=await new Promise(resolve=>{steerWaiter=resolve;release=()=>resolve(null);});release=undefined;
    await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:`heard: ${heard}`}});}
   await update(client,{sessionUpdate:'tool_call_update',toolCallId:'toolu_orphan',status:'failed',content:[{type:'content',content:{type:'text',text:'Claude ended the turn without returning a result for this tool.'}}]});
   throw RequestError.internalError({errorKind:'incomplete_tool_call'},'Claude ended the turn without returning results for tool calls: toolu_orphan');
  }
  if(text==='steer-wait'){
   if(scenario==='steering-codex')await threadStatus(client,'active');
   const heard=await new Promise(resolve=>{steerWaiter=resolve;release=()=>resolve(null);});release=undefined;
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:heard===null?'done':`heard: ${heard}`}});
   if(scenario==='steering-codex')await threadStatus(client,'idle');
   return {stopReason:'end_turn'};
  }
  if(text==='fail') throw new Error('Synthetic prompt failure');
  if(text==='exit') process.exit(7);
  if(text==='limit-known'||text==='limit-unknown'||text==='limit-warning') {
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Quota fixture ready'}});
   await untilCancel();
   await update(client,{sessionUpdate:'usage_update',used:1,size:100,_meta:{'_claude/rateLimit':{status:text==='limit-warning'?'allowed_warning':'rejected',rateLimitType:'five_hour',...(text==='limit-unknown'?{}:{resetsAt:(Date.now()+Number(process.env.BRIGADIR_FIXTURE_RESET_MS||1500))/1000})}}});
   if(text!=='limit-warning'){quotaRejected=true;throw new Error('Fixture quota rejection');}
   return {stopReason:'end_turn'};
  }
  // `sh <command>` — a shell tool of the agent, as Claude's Bash; the command runs in the session's folder.
  if(text.startsWith('sh ')){const command=text.slice(3).split('\n')[0].split('<attached_context')[0];const id=`sh-${Date.now()}`;await update(client,{sessionUpdate:'tool_call',toolCallId:id,title:'Terminal',kind:'execute',status:'in_progress',rawInput:{command},_meta:{claudeCode:{toolName:'Bash'}}});let output='';try{output=execFileSync('/bin/sh',['-c',command],{cwd:process.cwd(),encoding:'utf8',env:{...process.env,GIT_AUTHOR_NAME:'Agent',GIT_AUTHOR_EMAIL:'agent@example.invalid',GIT_COMMITTER_NAME:'Agent',GIT_COMMITTER_EMAIL:'agent@example.invalid'}});}catch(error){output=String(error.message);}await update(client,{sessionUpdate:'tool_call_update',toolCallId:id,status:'completed'});await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:output||'ok'}});return {stopReason:'end_turn'};}
  // spec/tasks#agent-worktrees: `worktree-add <branch> <path>` — the agent makes a worktree of its own with a shell tool, as Claude's Bash does.
  if(text.startsWith('worktree-add ')){const [,branch,path]=text.split(' ');const command=`git worktree add -q -b ${branch} ${path}`;await update(client,{sessionUpdate:'tool_call',toolCallId:'worktree-add',title:command,kind:'execute',status:'in_progress',rawInput:{command},_meta:{claudeCode:{toolName:'Bash'}}});execFileSync('git',['worktree','add','-q','-b',branch,path],{cwd:process.cwd()});await update(client,{sessionUpdate:'tool_call_update',toolCallId:'worktree-add',status:'completed'});return {stopReason:'end_turn'};}
  if(text==='tool-hold'){await update(client,{sessionUpdate:'tool_call',toolCallId:'edit-live',title:'Edit',kind:'edit',status:'in_progress',locations:[{path:join(process.cwd(),'file.txt')}]});await untilCancel();return {stopReason:'cancelled'};}
  if(text==='hold') { await untilCancel(); return {stopReason:'cancelled'}; }
  // spec/chat-turns-plans-and-questions#question-card: `question markdown` asks in Markdown — emphasis, code and a list, as Claude writes its questions.
  if(text==='question'||text==='question markdown') {
   const config=mcpServers.find(s=>s.name==='brigadir');
   const mcp=new Client({name:'fixture',version:'1.0.0'});
   const stdio=new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}});
   const controller=new AbortController(); release=()=>controller.abort();
   try {
    await mcp.connect(stdio);
    const result=await mcp.callTool({name:'ask_user',arguments:{question:text==='question markdown'?'Which **color**? The `providers/Printers/**` zone:\n\n1. Blue\n2. Green':'Which color?',header:'Color',options:[{label:'Blue',description:'Ocean'},{label:'Green',description:'Forest'}],allowsMultiple:true,allowsFreeText:true}},undefined,{signal:controller.signal,timeout:600000});
    await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:JSON.stringify(result)}});
    return {stopReason:controller.signal.aborted?'cancelled':'end_turn'};
   } catch(e) { if(controller.signal.aborted) return {stopReason:'cancelled'}; throw e; }
   finally { await mcp.close(); release=undefined; }
  }
  await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'hello '}});
  // spec/chat-turns-plans-and-questions#plan-approval: as claude-agent-acp — EnterPlanMode moves the session to `plan`, ExitPlanMode offers the modes as options and
  // publishes the chosen one. `plan accept-edits` first moves to `acceptEdits`, which has no option while `auto` exists.
  if(planModes&&(text==='plan'||text==='plan accept-edits')){
   const toMode=async mode=>{syncMode(mode);await update(client,{sessionUpdate:'current_mode_update',currentModeId:mode});await update(client,{sessionUpdate:'config_option_update',configOptions:options});};
   if(text==='plan accept-edits')await toMode('acceptEdits');
   await toMode('plan');
   const plan='# Keep the focus ring in Safari\n\n1. Add the `--focus-ring` token.';
   await update(client,{sessionUpdate:'tool_call',toolCallId:'plan-tool',title:'Approve Plan',kind:'switch_mode',status:'pending',content:[{type:'content',content:{type:'text',text:plan}}]});
   const exits={'exit-plan-clear-auto':'auto','exit-plan-auto':'auto','exit-plan-bypass':'bypassPermissions','exit-plan-default':'default'};
   const result=await client.request(methods.client.session.requestPermission,{sessionId:'fixture-session',toolCall:{toolCallId:'plan-tool',title:'Approve Plan',kind:'switch_mode',content:[{type:'content',content:{type:'text',text:plan}}]},
    options:[{optionId:'exit-plan-clear-auto',kind:'allow_always',name:'Yes, clear context (12% used) and use auto mode'},{optionId:'exit-plan-auto',kind:'allow_always',name:'Yes, and use auto mode'},{optionId:'exit-plan-bypass',kind:'allow_always',name:'Yes, and bypass permissions'},{optionId:'exit-plan-default',kind:'allow_once',name:'Yes, manually approve edits'},{optionId:'reject',kind:'reject_once',name:'No, keep planning'}]});
   record('plan-result',result);
   if(result.outcome.outcome==='selected'&&exits[result.outcome.optionId]){await toMode(exits[result.outcome.optionId]);await new Promise(resolve=>setTimeout(resolve,400));await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Working on the plan.'}});}
   return {stopReason:'end_turn'};
  }
  // spec/reviews#plan-loop: the scripted plan reviewer reads the plan and the sources through the host, leaves one finding and one gap, then
  // approves the revision in its closure check.
  const planCheck=/^Check (?:the plan|the foreman's split) of task (\S+) \(reviewId (\S+), (plan review, first read|closure check)\)/.exec(text);
  if(planCheck){
   const config=mcpServers.find(s=>s.name==='brigadir'),mcp=new Client({name:'fixture',version:'1.0.0'}),stdio=new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}});
   const ids={taskId:planCheck[1],reviewId:planCheck[2]};
   try{await mcp.connect(stdio);
    const call=async(name,args)=>{const result=await mcp.callTool({name,arguments:args});record('plan-review-call',{name,args,text:result.content?.[0]?.text??'',error:!!result.isError});};
    // spec/crew#ask-foreman: a person's answer that says `ask the author first` makes the first read ask the plan's author.
    if(planCheck[3]!=='closure check'&&text.includes('ask the author first'))await call('ask_foreman',{question:'Why does the plan leave Firefox out?'});
    await call('read_plan',ids);await call('read_sources',ids);
    if(planCheck[3]==='closure check')await call('approve',ids);
    else await call('submit_plan_review',{...ids,findings:[{kind:'missed',text:'Firefox is not covered',where:'plan.md:9'}],gaps:[{text:'Which browsers must keep the ring?'}]});}
   finally{await mcp.close();}
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'checked the plan'}});
   return {stopReason:'end_turn'};
  }
  // spec/chat-turns-plans-and-questions#plan-approval: a plan for approval, Claude-shaped (plan in the tool content) or Codex-shaped (plan_update, then a request without text).
  // spec/reviews#plan-loop: the plan review's findings come back as a batch; the revision covers Firefox.
  const planReviewed=text.includes(' in the plan review. Revise the plan')||text.startsWith('The person asks you to fix');
  // spec/crew#ask-foreman: a reviewer's question that sent the plan back — answer it with prompt_task, then present the plan again.
  const asked=/^(?:Worker|Reviewer) `[^`]*` asks \(questionId (\S+)\):[\s\S]*?prompt_task\(taskId "([^"]+)"/.exec(text);
  if(asked&&text.includes('present the plan for approval again')){
   const config=mcpServers.find(s=>s.name==='brigadir'),mcp=new Client({name:'fixture',version:'1.0.0'}),stdio=new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}});
   try{await mcp.connect(stdio);const result=await mcp.callTool({name:'prompt_task',arguments:{taskId:asked[2],text:'Firefox is out of scope: the person asked for Safari only.',questionId:asked[1]}});record('question-answer',{text:result.content?.[0]?.text??'',error:!!result.isError});}
   finally{await mcp.close();}
  }
  if(text==='plan'||text==='plan-codex'||text.startsWith('I did not approve the plan.')||text.startsWith('I edited your plan.')||planReviewed||asked&&text.includes('present the plan for approval again')) {
   record('plan-prompt',text);
   // `BRIGADIR_FIXTURE_PLAN`: a file with another plan, to look at a page of plan blocks in the running app (spec/chat-turns-plans-and-questions#plan-blocks).
   const plan0=process.env.BRIGADIR_FIXTURE_PLAN?readFileSync(process.env.BRIGADIR_FIXTURE_PLAN,'utf8'):'# Keep the focus ring in Safari\n\n## Context\n`Button.module.css` sets `outline: none`.\n\n## Changes\n1. Add the `--focus-ring` token.\n2. Use `:focus-visible` in `Button.module.css`.\n3. Test that Tab keeps the ring.\n\n## Checks\n- `pnpm --filter kit test`\n- Safari: Tab through the story.\n- Firefox: the ring stays.\n- Chrome: the ring stays.';
   const plan=planReviewed?plan0.replace('3. Test that Tab keeps the ring.','3. Test that Tab keeps the ring.\n4. Firefox: Tab keeps the ring too.'):plan0;
   const codex=text==='plan-codex';
   if(codex)await update(client,{sessionUpdate:'plan_update',plan:{type:'markdown',planId:'plan-1',content:plan}});
   else await update(client,{sessionUpdate:'tool_call',toolCallId:'plan-tool',title:'Approve Plan',kind:'switch_mode',status:'pending',content:[{type:'content',content:{type:'text',text:plan}}]});
   const result=await client.request(methods.client.session.requestPermission,{sessionId:'fixture-session',toolCall:codex?{toolCallId:'plan-review:plan-1',title:'Implement this plan?',kind:'switch_mode',status:'pending'}:{toolCallId:'plan-tool',title:'Approve Plan',kind:'switch_mode',content:[{type:'content',content:{type:'text',text:plan}}]},
    options:codex?[{optionId:'implement',kind:'allow_once',name:'Yes, implement this plan'},{optionId:'revise',kind:'reject_once',name:'No, and tell Codex what to do differently'}]:[{optionId:'exit-plan-default',kind:'allow_once',name:'Yes, manually approve edits'},{optionId:'exit-plan-auto',kind:'allow_always',name:'Yes, and use auto mode'},{optionId:'reject',kind:'reject_once',name:'No, keep planning'}]});
   record('plan-result',result);
   if(result.outcome.outcome==='selected'&&result.outcome.optionId!=='reject'&&result.outcome.optionId!=='revise'){if(result.outcome.optionId==='exit-plan-auto')await update(client,{sessionUpdate:'current_mode_update',currentModeId:'manual'});await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Working on the plan.'}});await update(client,{sessionUpdate:'plan',entries:[{content:'Add the --focus-ring token',priority:'medium',status:'completed'},{content:'Use :focus-visible',priority:'medium',status:'in_progress'}]});}
   return {stopReason:'end_turn'};
  }
  if(text==='permission') {
   await update(client,{sessionUpdate:'tool_call',toolCallId:'tool-1',title:'Write example',kind:'edit',status:'pending'});
   const result=await client.request(methods.client.session.requestPermission,{sessionId:'fixture-session',toolCall:{toolCallId:'tool-1',title:'Write example'},options:[{optionId:'deny',kind:'reject_once',name:'Deny'},{optionId:'allow',kind:'allow_once',name:'Allow'}]});
   record('permission-result',result);
   if(result.outcome.outcome==='cancelled'||result.outcome.optionId==='deny') return {stopReason:'cancelled'};
   await update(client,{sessionUpdate:'tool_call_update',toolCallId:'tool-1',status:'completed'});
  }
  // spec/chat#subagents: a subagent in its own session, as claude-agent-acp sends it to a client with the `subagents` capability: the SDK
  // schema does not know `subagent_spawned` yet, so those lines go out raw; the child's updates carry its session id.
  // spec/chat#subagent-transport: the RFD form claude-agent-acp 0.101+ sends to a client with `subagents` that is not AIR: `subagent_update`
  // announces and ends the child, `session_message` replaces the hidden Agent call (prompt) and the hand-back; the parent's views repeat them.
  if(text==='subagent-rfd'){
   const raw=(sessionId,payload)=>new Promise(done=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId,update:payload}})+'\n',done));
   const child=(payload)=>client.notify(methods.client.session.update,{sessionId:'child-2',update:{...payload,_meta:{claudeCode:{parentToolUseId:'launch-2'}}}});
   const message=(sessionId,messageId,from,to,text,link)=>raw(sessionId,{sessionUpdate:'session_message',messageId,senderSessionId:from,recipientSessionId:to,...link,content:[{type:'text',text}]});
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Starting.'}});
   await raw('fixture-session',{sessionUpdate:'subagent_update',sessionId:'child-2',title:'List files',description:'Explore',capabilities:{cancel:{}},state:{state:'running'}});
   await message('fixture-session','launch-2','fixture-session','child-2','Run ls.',{recipientMessageId:'launch-2'});
   await message('child-2','launch-2','fixture-session','child-2','Run ls.',{senderMessageId:'launch-2'});
   await client.notify(methods.client.session.update,{sessionId:'child-2',update:{sessionUpdate:'config_option_update',configOptions:[{id:'model',name:'Model',type:'select',currentValue:'haiku',options:[{value:'default',name:'Default (recommended)'},{value:'haiku',name:'Haiku 5.5'}]}]}});
   await child({sessionUpdate:'tool_call',toolCallId:'child-tool-2',title:'ls',kind:'execute',status:'pending'});
   await child({sessionUpdate:'tool_call_update',toolCallId:'child-tool-2',status:'completed'});
   await message('child-2','handback-2','child-2','fixture-session','Two files.',{recipientMessageId:'handback-2'});
   await message('fixture-session','handback-2','child-2','fixture-session','Two files.',{senderMessageId:'handback-2'});
   await raw('fixture-session',{sessionUpdate:'subagent_update',sessionId:'child-2',state:{state:'idle',stopReason:'end_turn'}});
   await raw('fixture-session',{sessionUpdate:'subagent_update',sessionId:'child-2',state:{state:'running'}});
  }
  if(text==='subagent'){
   const raw=payload=>new Promise(done=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'fixture-session',update:payload}})+'\n',done));
   const child=(payload)=>client.notify(methods.client.session.update,{sessionId:'child-1',update:{...payload,_meta:{claudeCode:{parentToolUseId:'launch-1'}}}});
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Starting.'}});
   await raw({sessionUpdate:'subagent_spawned',subagentSessionId:'child-1',name:'List files',task:'Run ls',prompt:'Run ls and answer with the list.',capabilities:{}});
   await child({sessionUpdate:'tool_call',toolCallId:'child-tool',title:'ls',kind:'execute',status:'pending'});
   const permission=await client.request(methods.client.session.requestPermission,{sessionId:'child-1',toolCall:{toolCallId:'child-tool',title:'ls'},options:[{optionId:'allow',kind:'allow_once',name:'Allow'}]});record('child-permission',permission);
   await child({sessionUpdate:'tool_call_update',toolCallId:'child-tool',status:'completed'});
   await child({sessionUpdate:'agent_message_chunk',content:{type:'text',text:'README.md'}});
   await client.notify(methods.client.session.update,{sessionId:'unknown-child',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'stray'}}});
   await raw({sessionUpdate:'subagent_state_update',subagentSessionId:'child-1',state:'completed'});
   await update(client,{sessionUpdate:'tool_call_update',toolCallId:'launch-1',_meta:{claudeCode:{toolName:'Agent',toolResponse:{status:'completed',agentId:'child-1',agentType:'general-purpose',resolvedModel:'claude-opus-5-5',totalDurationMs:10556,totalTokens:34269}}}});
  }
  await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'world'}});
  return {stopReason:'end_turn'};
 }finally{if(!--turns)cancelled=false;announceCursor();}})
 .connect(ndJsonStream(Writable.toWeb(process.stdout),Readable.toWeb(process.stdin)));
await connection.closed;

// spec/chat-turns-plans-and-questions#agent-started-turns: our turn starts a background command and ends; the agent's own turn follows once the command is done.
// `BRIGADIR_FIXTURE_AGENT_TURN_GATE`: that turn waits for the file, which a test writes once it is ready, instead of a delay.
// `BRIGADIR_FIXTURE_AGENT_TURN_HOLD=1`: the turn waits before its end for a prompt (joins the turn) or Stop.
async function backgroundTurn(client){
 const send=message=>client.notify(message.method,message.params);
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const codex=scenario==='agent-turn-codex';
 if(codex){
  await threadStatus(client,'active');await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'STARTED'}});await threadStatus(client,'idle');
 }else{
  const items=recorded(),answer=items.findIndex(item=>'id' in item.message);
  for(const item of items.slice(0,answer))await send(item.message);
 }
 void (async()=>{
  await pause(10);
  const items=recorded(),answer=items.findIndex(item=>'id' in item.message);
  if(!codex)for(const item of items.slice(answer+1).filter(item=>item.t<10))await send(item.message);
  const gate=process.env.BRIGADIR_FIXTURE_AGENT_TURN_GATE;
  const quick=scenario==='agent-turn-quick';
  if(gate)await new Promise(resolve=>{const poll=setInterval(()=>{if(existsSync(gate)){clearInterval(poll);resolve();}},20);});else await pause(quick?50:150);
  record('agent-turn',{});
  const own=items.filter(item=>item.t>=10),end=own.findIndex(item=>item.message.params?.message?.type==='result');
  if(codex){await threadStatus(client,'active');await update(client,{sessionUpdate:'tool_call',toolCallId:'codex-own',title:'echo FOLLOWUP-ONE',kind:'execute',status:'completed'});await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Codex followup.'}});}
  else for(const item of own.slice(0,end))await send(item.message);
  const idle={jsonrpc:'2.0',method:'_claude/sdkMessage',params:{sessionId:'fixture-session',message:{type:'system',subtype:'session_state_changed',state:'idle'}}};
  const result=(subtype,extra={})=>send({jsonrpc:'2.0',method:'_claude/sdkMessage',params:{sessionId:'fixture-session',message:{type:'result',subtype,origin:{kind:'task-notification'},num_turns:3,...extra}}});
  const close=()=>codex?threadStatus(client,'idle'):send(idle);
  if(process.env.BRIGADIR_FIXTURE_AGENT_TURN_HOLD==='1'){
   // `DEAF=1`: Stop never reaches the turn, so only the transport's own timer can end it.
   const next=await new Promise(resolve=>{agentHold=resolve;release=()=>{if(process.env.BRIGADIR_FIXTURE_AGENT_TURN_DEAF!=='1')resolve(null);};});agentHold=null;release=undefined;
   if(next===null){record('agent-turn-cancel',{});await result('error_during_execution');await close();return;}
   record('agent-turn-fold',{text:next.text});
   await update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:`heard: ${next.text}`}});
   await result('success',{user_message_uuids:['fold']});next.answer({stopReason:'end_turn'});await pause(10);await close();return;
  }
  if(codex){await close();return;}
  for(const item of own.slice(end))await send(item.message);
  if(quick&&process.env.BRIGADIR_FIXTURE_AGENT_TURN_TWICE==='1'){await pause(50);record('agent-turn',{});for(const item of own)await send(item.message);}
 })();
 return {stopReason:'end_turn'};
}
// spec/composer-steering-queue-and-ghost#quick-question: a quick question. The last `Question:` line picks the behaviour: `hold` streams and waits for Stop, `permission`
// asks before an edit, `edit` changes the first selected line, `suggest` answers with a ```replace block, else a streamed answer.
async function quickQuestion(text,client){
 const question=(/(?:^|\n)Question: (.*)$/.exec(text)??/\): (.*)$/.exec(text))?.[1]??'';
 const where=/File: (\S+?)(?: \(|, selected lines )[^\n]*?(\d+)-(\d+)/.exec(text)??/same lines (\S+):(\d+)-(\d+)/.exec(text);
 const path=where?.[1]??'',start=Number(where?.[2]??1),full=join(process.cwd(),path);
 record('quick',{question,path,start,cwd:process.cwd(),readOnly:/Do not change any files/.test(text),context:/The task's first request/.test(text)});
 if(question==='quota retry' && options.find(option=>option.id==='model')?.currentValue!=='other'){await update(client,{sessionUpdate:'usage_update',used:1,size:100,_meta:{'_claude/rateLimit':{status:'rejected',rateLimitType:'five_hour',resetsAt:Math.round(Date.now()/1000)+48*60}}});throw new Error('Fixture subscription limit');}
 const say=chunk=>update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:chunk}});
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 if(/hold/.test(question)){await say('Thinking about ');await untilCancel();return {stopReason:'cancelled'};}
 if(/edit|permission/.test(question)){
  await update(client,{sessionUpdate:'tool_call',toolCallId:'quick-edit',title:`Edit ${path}`,kind:'edit',status:'pending',locations:[{path:full}]});
  if(/permission/.test(question)){
   const answer=await client.request(methods.client.session.requestPermission,{sessionId:'fixture-session',toolCall:{toolCallId:'quick-edit',title:`Edit ${path}`,kind:'edit',status:'pending',locations:[{path:full}]},options:[{optionId:'deny',kind:'reject_once',name:'Deny'},{optionId:'allow',kind:'allow_once',name:'Allow'}]});
   record('permission-result',answer);
   if(answer.outcome?.outcome!=='selected'||answer.outcome.optionId!=='allow'){await update(client,{sessionUpdate:'tool_call_update',toolCallId:'quick-edit',status:'failed'});await say('Not changed.');return {stopReason:'end_turn'};}
  }
  const {readFileSync}=await import('node:fs');const lines=readFileSync(full,'utf8').split('\n');lines[start-1]=`${lines[start-1]} // quick`;writeFileSync(full,lines.join('\n'));
  await update(client,{sessionUpdate:'tool_call_update',toolCallId:'quick-edit',status:'completed',content:[{type:'diff',path:full,oldText:null,newText:''}]});
  await say(`Changed line ${start} of ${path}.`);return {stopReason:'end_turn'};
 }
 if(/suggest/.test(question)){await say('Shorter:\n\n```replace '+start+'-'+start+'\nconst quick = true;\n```\n');return {stopReason:'end_turn'};}
 await say('Quick ');await pause(700);await say('answer ');await pause(400);await say(`about ${path}:${start}.`);return {stopReason:'end_turn'};
}
// spec/chat-turns-plans-and-questions#background-commands: background commands on the wire of a raw SDK run (claude-background.jsonl):
// the prompt's part, its answer, then the command's end and the turn Claude begins on its own. `background-live` runs a real
// command in its own process group writing its output file, as Claude Code does, so Stop has a process to stop.
async function backgroundScenario(client){
 const notify=message=>client.notify(message.method,message.params);
 if(scenario==='background-live'){
  const {spawn}=await import('node:child_process');const {mkdirSync:mkdir}=await import('node:fs');
  const dir=join(process.cwd(),'tasks');mkdir(dir,{recursive:true});const path=join(dir,'blive.output');
  const sdk=message=>notify({method:'_claude/sdkMessage',params:{sessionId:'fixture-session',message}});
  await sdk({type:'system',subtype:'task_started',task_id:'blive',tool_use_id:'toolu_live',description:'Wait five minutes',is_backgrounded:true,task_type:'local_bash'});
  const child=spawn('/bin/sh',['-c',`exec >${JSON.stringify(path)} 2>&1; echo begin; sleep 300; echo end`],{detached:true,stdio:'ignore'});record('background-pid',{pid:child.pid});
  child.once('exit',()=>{void sdk({type:'system',subtype:'task_notification',task_id:'blive',tool_use_id:'toolu_live',status:'failed',output_file:path});});
  await update(client,{sessionUpdate:'tool_call',toolCallId:'toolu_live',title:'sleep 300',kind:'execute',status:'pending',_meta:{claudeCode:{toolName:'Bash'}}});
  await update(client,{sessionUpdate:'tool_call_update',toolCallId:'toolu_live',status:'completed',rawOutput:`Command running in background with ID: blive. Output is being written to: ${path}. You will be notified when it completes.`,content:[{type:'content',content:{type:'text',text:`Command running in background with ID: blive. Output is being written to: ${path}.`}}]});
  return {stopReason:'end_turn'};
 }
 const items=readFileSync(new URL('./claude-background.jsonl',import.meta.url),'utf8').trim().split('\n').map(line=>JSON.parse(line)).filter(item=>item.scenario===scenario);
 const answer=items.findIndex(item=>item.message.id==='PROMPT');
 for(const item of items.slice(0,answer))await notify(item.message);
 // The rest after the turn, with the recorded gaps capped at 150 ms: the command's end, then the turn Claude begins itself.
 setTimeout(()=>{void (async()=>{let at=items[answer].t;for(const item of items.slice(answer+1)){await new Promise(resolve=>setTimeout(resolve,Math.min(150,Math.max(0,(item.t-at)*1000))));at=item.t;await notify(item.message);}})();},300);
 return items[answer].message.result;
}
// spec/chat-turns-plans-and-questions#background-commands `background-monitor`: the agent's own `Monitor` calls as raw SDK `task_*` (task_type `local_monitor`).
// `watch`: one without a tool call (ignored), `bmon1` (its start told twice, its call's result naming a `.output` file), `bmon2` without a description;
// the turn ends with both running. `finish`: `bmon1` ends by task_notification (with an output_file), `bmon2` by task_updated as failed.
async function backgroundMonitor(text,client){
 const sdk=message=>client.notify('_claude/sdkMessage',{sessionId:'fixture-session',message:{type:'system',...message}});
 const file=id=>`/tmp/brigadir-fixture/fixture-session/tasks/${id}.output`;
 if(text==='watch'){
  await sdk({subtype:'task_started',task_id:'bmonbare',description:'No call',task_type:'local_monitor'});
  await sdk({subtype:'task_notification',task_id:'bmonbare',status:'completed',output_file:file('bmonbare')});
  await update(client,{sessionUpdate:'tool_call',toolCallId:'toolu_mon',title:'Monitor',kind:'other',status:'pending',_meta:{claudeCode:{toolName:'Monitor'}}});
  await sdk({subtype:'task_started',task_id:'bmon1',tool_use_id:'toolu_mon',description:'  Wait for the release workflow  ',task_type:'local_monitor'});
  await sdk({subtype:'task_started',task_id:'bmon1',tool_use_id:'toolu_mon',description:'Again',task_type:'local_monitor'});
  await update(client,{sessionUpdate:'tool_call_update',toolCallId:'toolu_mon',status:'completed',content:[{type:'content',content:{type:'text',text:`Monitor started with ID: bmon1. Command running in background. Output is being written to: ${file('bmon1')}.`}}]});
  await sdk({subtype:'task_updated',task_id:'bmon1',patch:{is_backgrounded:true}});
  await sdk({subtype:'task_started',task_id:'bmon2',tool_use_id:'toolu_mon2',description:'   ',task_type:'local_monitor'});
  return {stopReason:'end_turn'};
 }
 if(text==='finish'){
  await sdk({subtype:'task_notification',task_id:'bmon1',tool_use_id:'toolu_mon',status:'completed',output_file:file('bmon1')});
  await sdk({subtype:'task_notification',task_id:'bmon1',tool_use_id:'toolu_mon',status:'failed',output_file:file('bmon1')});
  await sdk({subtype:'task_updated',task_id:'bmon2',patch:{status:'failed'}});
  return {stopReason:'end_turn'};
 }
 return {stopReason:'end_turn'};
}
// spec/remote-access-and-mobile#phone-bots `bot-chat`: a bot's chat — `fixture-ask` asks the person, `fixture-task` proposes a task, `fixture-hold` waits for Stop.
async function botChat(text,client){
 const say=chunk=>update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:chunk}});
 const call=/fixture-(ask|task|hold)/g,word=[...text.matchAll(call)].at(-1)?.[1];
 if(word==='hold'){await say('Looking at the runs…');await untilCancel();return {stopReason:'cancelled'};}
 if(!word){await say('Two checks failed since yesterday:\n\n- `e2e / linux` — a **flaky** wait\n- `unit` — a real failure in the menu import');return {stopReason:'end_turn'};}
 const config=mcpServers.find(s=>s.name==='brigadir'),mcp=new Client({name:'fixture',version:'1.0.0'}),controller=new AbortController();release=()=>controller.abort();
 try{
  await mcp.connect(new StdioClientTransport({command:config.command,args:config.args,env:{...process.env,...Object.fromEntries(config.env.map(e=>[e.name,e.value]))}}));
  const result=await mcp.callTool(word==='ask'?{name:'ask_user',arguments:{question:'Which branch should I check?'}}:{name:'create_task',arguments:{projects:['repo'],title:'Fix the menu import',prompt:'The unit check fails in the menu import. Find the cause and fix it.'}},undefined,{signal:controller.signal,timeout:600000});
  await say(`Heard: ${result.content?.[0]?.text??''}`);return {stopReason:'end_turn'};
 }catch(e){if(controller.signal.aborted)return {stopReason:'cancelled'};throw e;}
 finally{await mcp.close();release=undefined;}
}
// spec/notifications-slack-notes-and-schedules#notes: the note chat's agent. The file comes from the prompt; `edit` asks permission, then appends a line to the note.
async function noteChat(text,client){
 const message=text.split('\nThe person writes:\n').at(-1)??'',file=(/the file (\S+)\. /.exec(text)??/The same note, (\S+)\./.exec(text))?.[1]??'';
 record('note-chat',{message,file,cwd:process.cwd(),first:text.startsWith('You are chatting')});
 const say=chunk=>update(client,{sessionUpdate:'agent_message_chunk',content:{type:'text',text:chunk}});
 if(/edit/.test(message)&&file){
  const tool={toolCallId:'note-edit',title:`Edit ${file.split('/').at(-1)}`,kind:'edit',status:'pending',locations:[{path:file}]};
  await update(client,{sessionUpdate:'tool_call',...tool});
  const answer=await client.request(methods.client.session.requestPermission,{sessionId:'fixture-session',toolCall:tool,options:[{optionId:'deny',kind:'reject_once',name:'Deny'},{optionId:'allow',kind:'allow_once',name:'Allow'}]});
  if(answer.outcome?.outcome!=='selected'||answer.outcome.optionId!=='allow'){await update(client,{sessionUpdate:'tool_call_update',toolCallId:'note-edit',status:'failed'});await say('Not changed.');return {stopReason:'end_turn'};}
  const {readFileSync:read}=await import('node:fs');writeFileSync(file,read(file,'utf8').replace(/\n?$/,'\n- Перевірити ще на Android\n'));
  await update(client,{sessionUpdate:'tool_call_update',toolCallId:'note-edit',status:'completed',content:[{type:'diff',path:file,oldText:null,newText:''}]});
  await say('Дописав у нотатку, що перевірити ще на Android.');return {stopReason:'end_turn'};
 }
 await say('Два місця незрозумілі: ');await new Promise(resolve=>setTimeout(resolve,200));await say('L5 не каже, на якому екрані кнопка «Далі»; L6-7 — чи пробіл ламає лише email.');
 return {stopReason:'end_turn'};
}
