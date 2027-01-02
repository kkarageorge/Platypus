/* Platypus mail. Emails and unsent drafts are held in memory only and are gone when the page closes or the sign-in ends.
   No names, addresses or signatures live in this file: they come from the laptop, encrypted, once this browser is approved. */
(function(){
"use strict";
const SB_URL="https://kigbyxxmhxxfdqqacrfc.supabase.co",SB_KEY="sb_publishable_-AiJurIhfKaOyud5vWL25Q_IIr8JYL4";
const LAPTOP_PUB="BLKsqrbCpyAFPtCOXdCZid0yxNqGW1U2MVCiQxTCGGYLnDoa2P71KbQ1fr5dP/KvDz8hchM+u2npaPqn6P40f8Y=";/* the laptop's public key: safe to publish, and lets this page be sure it is talking to the right laptop */
const $=id=>document.getElementById(id),show=(id,on)=>{$(id).hidden=!on};
const state=(t,c)=>{$("state").textContent=t||"";$("state").className=c||""};
let sb,link=null,approved=false,accs=[],testing=[],acc=null,cur=null,ed=null,reply=null,waiting=null,tick=0,holdT=null,sending=false;
const SHOW="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:\"><meta name=\"referrer\" content=\"no-referrer\">";
const safe=h=>DOMPurify.sanitize(h||"",{FORBID_TAGS:["form","input","button","textarea","select","iframe","object","embed","link","meta","base"],WHOLE_DOCUMENT:true});
const when=(iso,short)=>{const d=new Date(iso);if(isNaN(d))return"";const today=d.toDateString()===new Date().toDateString();return short?(today?d.toLocaleTimeString("en-AU",{timeStyle:"short"}):d.toLocaleDateString("en-AU",{day:"numeric",month:"short"})):d.toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short"})};
function pane(p){show("mail",p==="mail");show("compose",p==="compose");show("none",!p);$("app").classList.toggle("reading",!!p)}
function wipe(){cur=reply=null;clearInterval(holdT);holdT=null;for(const f of["body","quote"])$(f).removeAttribute("srcdoc");$("list").textContent=$("subj").textContent=$("meta").textContent=$("sign").textContent="";for(const i of["to","cc","subject"])$(i).value="";if(ed)ed.set("");files=[];listFiles();pane("")}
function signedOut(t){wipe();accs=[];$("accs").textContent="";show("app",false);show("new",false);show("pair",false);show("retry",false);show("signin",true);clearTimeout(waiting);if(link){link.close();link=null}approved=false;state(t||"You're signed out. Sign in to Platypus first.","bad")}
async function ask(op,args,ms){let r;try{r=await link.ask(op,args||{},ms)}catch(e){throw new Error(approved?"The laptop isn't answering. It may be off or offline.":"This browser isn't approved yet.")}
  if(!r.ok){const e=new Error(r.error||"The laptop couldn't do that.");e.unsure=r.unsure;e.told=true;throw e}return r}
/* ---------- reading ---------- */
async function inbox(){const t=++tick;state("Getting your inbox…");$("list").textContent="";
  try{const r=await ask("list",{acc:acc.key},45000);if(t!==tick)return;
    for(const m of r.items||[]){const li=document.createElement("li"),b=document.createElement("button"),top=document.createElement("span"),f=document.createElement("b"),d=document.createElement("span"),s=document.createElement("span");b.type="button";top.className="top";f.textContent=m.from||"Unknown";d.textContent=when(m.at,true);s.textContent=m.subject||"(no subject)";top.append(f,d);b.append(top,s);if(m.unread)b.className="un";b.onclick=()=>openMail(m.id,b);li.append(b);$("list").append(li)}
    state(r.items&&r.items.length?"":"This inbox is empty.")}catch(e){if(t===tick)state(e.message,"bad")}}
async function openMail(id,b){if(writing()){state("You have an unsent email open. Send or discard it first.","bad");return}const t=++tick;state("Opening…");
  try{const m=await ask("open",{acc:acc.key,id},45000);if(t!==tick)return;cur=m;document.querySelectorAll("#list [aria-current]").forEach(x=>x.removeAttribute("aria-current"));if(b)b.setAttribute("aria-current","true");
    show("replyrow",!m.report);const h=safe(m.html);$("subj").textContent=m.subject||"(no subject)";$("meta").textContent="From "+(m.from||"unknown")+" · "+when(m.at);
    const n=[];if(/<img/i.test(h))n.push("Pictures aren't shown yet.");if(m.files&&m.files.length)n.push("Open Outlook for attachments: "+m.files.join(", "));$("note").textContent=n.join(" ");show("note",n.length);
    $("body").srcdoc=SHOW+h;pane("mail");state("")}catch(e){if(t===tick)state(e.message,"bad")}}
/* ---------- writing ---------- */
const writing=()=>!$("compose").hidden&&(sending||holdT||(ed&&!ed.empty())||files.length);
function compose(mode){if(writing()){state("You have an unsent email open. Send or discard it first.","bad");return}
  reply=mode?cur:null;const me=a=>String(a).toLowerCase()===acc.address.toLowerCase(),u=a=>[...new Set(a.filter(Boolean))];
  let to=[],cc=[];if(reply){to=u(reply.replyTo.map(p=>p.addr));if(mode==="all"){const rest=reply.people.filter(p=>p.addr&&!me(p.addr)&&!to.includes(p.addr));to=u(to.concat(rest.filter(p=>!p.cc).map(p=>p.addr)));cc=u(rest.filter(p=>p.cc).map(p=>p.addr))}}
  $("ctitle").textContent=reply?"Reply":"New email";$("cfrom").textContent="From "+acc.address;$("to").value=to.join("; ");$("cc").value=cc.join("; ");$("subject").value=reply?reply.reSubject:"";$("subject").readOnly=false;
  if(!ed)ed=KKEditor.create($("ed"),{label:"Email text",extras:["ans","img"],fail:t=>state(t,"bad")});ed.set("");files=[];listFiles();
  const s=new DOMParser().parseFromString(DOMPurify.sanitize(acc.sign||""),"text/html").body;$("sign").replaceChildren(...s.childNodes);
  $("testing").textContent=testing.length?"Testing: this can send only to "+testing.join(", ")+".":"";
  if(reply)$("quote").srcdoc=SHOW+safe(reply.html);show("qwrap",!!reply);show("sendrow",true);show("undo",false);show("sure",false);pane("compose");state("");(reply?ed:$("to")).focus()}
const addrs=v=>v.split(/[;,\s]+/).map(x=>x.replace(/^<|>$/g,"")).filter(Boolean);
const ascii=h=>h.replace(/[\u0080-\u{10ffff}]/gu,c=>"&#"+c.codePointAt(0)+";");
/* attachments: held in memory, sent to the laptop in encrypted pieces only once the undo time is over */
const MAX=20*1024*1024,PIECE=110000,AT_ONCE=4;let files=[];
const size=n=>n>1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB";
function listFiles(){$("files").replaceChildren(...files.map(f=>{const li=document.createElement("li"),b=document.createElement("button");li.append(f.name+" ("+size(f.size)+")");b.type="button";b.textContent="Remove";b.setAttribute("aria-label","Remove "+f.name);b.onclick=()=>{if(holdT||sending)return;files=files.filter(x=>x!==f);listFiles()};li.append(b);return li}));show("big",files.reduce((a,f)=>a+f.size,0)>10*1024*1024)}
function addFiles(l){if(holdT||sending)return;for(const f of l){if(files.reduce((a,x)=>a+x.size,0)+f.size>MAX){state("Attachments can be up to 20 MB in total. "+f.name+" wasn't added.","bad");break}if(!f.size){state(f.name+" is empty, so it wasn't added.","bad");continue}files.push(f)}listFiles()}
const b64=u=>{let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
async function upload(key,list){const all=list.reduce((a,f)=>a+Math.ceil(f.bytes.length/PIECE),0);let done=0;
  const jobs=[];list.forEach((x,f)=>{const n=Math.ceil(x.bytes.length/PIECE);for(let i=0;i<n;i++)jobs.push([f,i,n])});let at=0,stop=false;
  const run=async()=>{while(at<jobs.length&&!stop){const[f,i,n]=jobs[at++];try{await ask("file",{key,f,i,n,data:b64(list[f].bytes.subarray(i*PIECE,(i+1)*PIECE))},40000)}catch(e){stop=true;throw e}done++;state("Sending files, "+Math.round(100*done/all)+"%")}};
  await Promise.all(Array.from({length:AT_ONCE},run))}
let warned="";
function send(){const to=addrs($("to").value),cc=addrs($("cc").value),bad=to.concat(cc).find(a=>!/^[^@]+@[^@]+\.[^@]+$/.test(a));
  if(!to.length)return state("Add someone to the To line.","bad");if(bad)return state("Check this address: "+bad,"bad");if(ed.empty())return state("The email is empty.","bad");
  const q=(!$("subject").value.trim()?"There's no subject.":!files.length&&/\b(attached|attachment|attaching)\b/i.test(ed.text())?"You mention an attachment, but nothing is attached.":"");
  if(q&&warned!==q){warned=q;return state(q+" Press Send again to send it anyway.","bad")}warned="";
  const k=crypto.getRandomValues(new Uint8Array(18)),job={acc:acc.key,mode:reply?"reply":"new",id:reply?reply.id:"",to,cc,subject:$("subject").value.trim(),key:btoa(String.fromCharCode(...k)),files:files.map(f=>({name:f.name}))},pics=[];
  job.html=ascii(ed.email({pic:b=>{let i=pics.indexOf(b.src);if(i<0)i=pics.push(b.src)-1;return"cid:kkpic"+(i+1)+"@platypus"}}));const up=files.slice();pics.forEach((p,i)=>{job.files.push({name:"picture"+(i+1)+(/^data:image\/jpeg/.test(p)?".jpg":/^data:image\/gif/.test(p)?".gif":".png"),cid:"kkpic"+(i+1)+"@platypus"})});
  if(up.reduce((a,f)=>a+f.size,0)+pics.reduce((a,p)=>a+p.length*.75,0)>MAX)return state("The pictures and files are too big together. Keep them under 20 MB.","bad");
  if(job.html.length>70000)return state("This email is too long to send from here yet.","bad");
  lock(true);let n=10;const say=()=>{$("undot").textContent="Sending in "+n+" seconds"};say();show("sendrow",false);show("undo",true);state("");
  holdT=setInterval(()=>{n--;if(n>0)return say();clearInterval(holdT);holdT=null;go(job,up,pics)},1000)}
function lock(on){ed.body.contentEditable=on?"false":"true";for(const i of["to","cc","subject"])$(i).readOnly=on}
function undo(){clearInterval(holdT);holdT=null;lock(false);show("undo",false);show("sendrow",true);state("Not sent. You can keep writing.");ed.focus()}
async function go(job,up,pics){sending=true;show("undo",false);state("Sending…");let asked=false;
  try{const list=[];for(const f of up)list.push({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())});pics.forEach((p,i)=>list.push({name:job.files[up.length+i].name,bytes:Uint8Array.from(atob(p.slice(p.indexOf(",")+1)),c=>c.charCodeAt(0))}));
    await upload(job.key,list);state("Sending…");asked=true;const r=await ask("send",job,job.files.length?240000:90000);files=[];listFiles();sending=false;lock(false);ed.set("");pane(cur?"mail":"");state("Sent "+when(r.at)+". It's in Sent Items.","ok")}
  catch(e){sending=false;lock(false);show("sendrow",true);state(e.told?e.message:!asked?"The files didn't reach the laptop, so nothing was sent. Try again.":"The laptop didn't confirm this. Check Sent Items before sending again.","bad")}}
function discard(yes){if(!yes&&(!ed.empty()||files.length)){show("sendrow",false);show("sure",true);return}show("sure",false);show("sendrow",true);ed.set("");files=[];listFiles();pane(cur?"mail":"");state("")}
/* ---------- connecting ---------- */
async function ready(){show("pair",false);state("Connected. Getting your mailboxes…");
  try{const r=await ask("accounts",{},45000);accs=r.accounts||[];testing=r.testing||[];$("accs").textContent="";
    for(const a of accs){const b=document.createElement("button");b.type="button";b.textContent=a.label;b.onclick=()=>pick(a);a.b=b;$("accs").append(b)}
    if(!accs.length)return state("The laptop has no mailboxes set up.","bad");show("app",true);show("new",true);pick(accs[0])}catch(e){state(e.message,"bad");show("retry",true)}}
function pick(a){if(writing()){state("You have an unsent email open. Send or discard it first.","bad");return}acc=a;accs.forEach(x=>x.b.setAttribute("aria-pressed",String(x===a)));cur=null;pane("");inbox()}
function onState(s){clearTimeout(waiting);show("retry",false);const was=approved;approved=s==="approved";if(approved){if(!was||!accs.length)ready();return}
  show("app",false);show("new",false);show("pair",true);$("code").textContent=link?link.code.replace(/(.{4})(?=.)/g,"$1-"):"";state("Waiting for this browser to be approved.")}
function check(){state("Looking for the laptop…");show("retry",false);clearTimeout(waiting);link.pair();
  waiting=setTimeout(()=>{show("pair",false);show("retry",true);state("The laptop isn't answering. It may be off or offline.","bad")},8000)}
async function start(){
  sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:"pkce"}});
  sb.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT")signedOut()});
  const{data}=await sb.auth.getSession();if(!data.session)return signedOut();
  const{data:owner,error}=await sb.rpc("platypus_is_owner");if(error)return state("Couldn't check your sign-in. Refresh to try again.","bad");
  if(owner!==true)return signedOut("This account can't open mail. Sign in to Platypus with your Petrelis account.");
  state("Connecting…");try{link=await PlatypusMailLink.connect(sb,LAPTOP_PUB,onState)}catch(e){return state("Couldn't open the private link. Refresh to try again.","bad")}
  check()}
$("again").onclick=$("retryb").onclick=()=>{accs=[];approved=false;check()};$("new").onclick=()=>compose();$("reply").onclick=()=>compose("one");$("replyall").onclick=()=>compose("all");
$("send").onclick=send;$("attach").onclick=()=>{const i=document.createElement("input");i.type="file";i.multiple=true;i.hidden=true;i.onchange=()=>{addFiles(i.files);i.remove()};i.oncancel=()=>i.remove();document.body.append(i);i.click()};
$("compose").addEventListener("dragover",e=>e.preventDefault());$("compose").addEventListener("drop",e=>{e.preventDefault();addFiles(e.dataTransfer.files)});
$("undob").onclick=undo;$("discard").onclick=()=>discard(false);$("sureyes").onclick=()=>discard(true);$("sureno").onclick=()=>{show("sure",false);show("sendrow",true);ed.focus()};
$("back").onclick=()=>{if(writing()){state("You have an unsent email open. Send or discard it first.","bad");return}pane("");state("")};
$("copy").onclick=async()=>{try{await navigator.clipboard.writeText($("code").textContent);$("copy").textContent="Copied"}catch(e){}};
addEventListener("beforeunload",e=>{if(writing()){e.preventDefault();e.returnValue=""}});
start();
})();
