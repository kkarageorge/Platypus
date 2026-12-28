/* Platypus web host: stands in for the Claude artifact runtime (claude.use) so the page runs on GitHub Pages.
   db -> Supabase table public.platypus_docs (one row per document, realtime), signed in with Microsoft (Petrelis) or an email link.
   dictation -> browser speech recognition. downloads -> file download. desktop.install -> browser "Install app". */
(function(){
"use strict";
const SB_URL="https://kigbyxxmhxxfdqqacrfc.supabase.co";
const SB_KEY="sb_publishable_-AiJurIhfKaOyud5vWL25Q_IIr8JYL4";
const TABLE="platypus_docs";
const HOME=location.origin+location.pathname.replace(/index\.html$/,"");

/* ---------- sign-in ---------- */
let sb=null,session=null,authResolve,authReady=new Promise(r=>authResolve=r);
function el(t,a,txt){const e=document.createElement(t);if(a)for(const k in a)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=txt;return e}
function css(){
  const s=el("style");s.textContent=`
#pl-gate{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#f7f9fc;font-family:Arial,Helvetica,sans-serif;color:#0f1b33;padding:20px}
#pl-gate .box{max-width:380px;width:100%;background:#fff;border:1px solid #9fb0c6;border-radius:12px;padding:28px 24px;text-align:center}
#pl-gate img{width:72px;height:72px;border-radius:16px}
#pl-gate h1{font-size:22px;margin:12px 0 4px}
#pl-gate p{font-size:14px;color:#34415a;margin:6px 0 16px}
#pl-gate button{font:inherit;font-size:16px;width:100%;padding:11px 14px;border-radius:8px;cursor:pointer}
#pl-gate .ms[hidden]{display:none}
#pl-gate .ms{background:#174a7c;color:#fff;border:1px solid #174a7c;font-weight:bold}
#pl-gate .ln{background:#fff;color:#174a7c;border:1px solid #174a7c;margin-top:8px}
#pl-gate input{font:inherit;font-size:16px;width:100%;box-sizing:border-box;padding:10px;border:1px solid #9fb0c6;border-radius:8px;margin-top:14px}
#pl-gate .or{font-size:13px;color:#34415a;margin:16px 0 0}
#pl-gate .msg{font-size:14px;margin-top:12px;min-height:18px}
#pl-gate .msg.err{color:#b42318}
@media (prefers-color-scheme:dark){#pl-gate{background:#0c121c;color:#f2f5fa}#pl-gate .box{background:#223148;border-color:#4a5d7a}#pl-gate p,#pl-gate .or{color:#c3cede}#pl-gate .ms{background:#6fa8dc;color:#0f1622;border-color:#6fa8dc}#pl-gate .ln{background:transparent;color:#6fa8dc;border-color:#6fa8dc}#pl-gate input{background:#141e2d;color:#f2f5fa;border-color:#4a5d7a}}
#pl-acct{position:fixed;right:10px;bottom:8px;z-index:50;font:12px Arial,sans-serif;color:#34415a;background:transparent;border:0;cursor:pointer;opacity:.7}
#pl-acct:hover{opacity:1;text-decoration:underline}\n#pl-wrong{max-width:1360px;margin:8px auto 12px;padding:12px 16px;border-radius:8px;background:#FDE7E9;color:#5c0a12;font:15px Arial,sans-serif;line-height:1.5}\n#pl-wrong button{margin-left:8px;font:bold 15px Arial,sans-serif;padding:6px 14px;border-radius:6px;border:0;background:#B10E1C;color:#fff;cursor:pointer}\n@media (max-width:900px){#pl-acct{position:static;display:block;margin:20px auto 16px;padding:8px 12px;font-size:14px}}`;
  document.head.appendChild(s);
}
function gate(errText){
  let g=document.getElementById("pl-gate");if(g)g.remove();
  g=el("div",{id:"pl-gate"});const b=el("div",{class:"box"});
  const ic=el("img",{src:"icons/icon-192.png",alt:""});
  const ms=el("button",{type:"button",class:"ms"},"Sign in with Microsoft");
  const or=el("p",{class:"or"},"Or get a sign-in link by email");
  const em=el("input",{type:"email",placeholder:"Work email",autocomplete:"email"});
  const ln=el("button",{type:"button",class:"ln"},"Email me a link");
  const msg=el("div",{class:"msg"+(errText?" err":"")},errText||"");
  const app=window.PLATYPUS_APP||{};/* 29-Dec: Kookaburra (/kookaburra/) shares this sign-in and names itself here */
  b.append(ic,el("h1",null,app.name||"Platypus"),el("p",null,app.blurb||"Your task board and notes. Sign in to carry on."),ms,or,em,ln,msg);
  g.append(b);document.body.appendChild(g);
  ms.hidden=true;or.textContent="Get a sign-in link by email";
  fetch(SB_URL+"/auth/v1/settings",{headers:{apikey:SB_KEY}}).then(r=>r.json()).then(j=>{if(j&&j.external&&j.external.azure){ms.hidden=false;or.textContent="Or get a sign-in link by email"}}).catch(()=>{});
  ms.onclick=async()=>{msg.className="msg";msg.textContent="Opening Microsoft sign-in…";
    const{error}=await sb.auth.signInWithOAuth({provider:"azure",options:{scopes:"openid email profile offline_access",redirectTo:HOME,queryParams:{prompt:"select_account"}}});
    if(error){msg.className="msg err";msg.textContent="Microsoft sign-in is not switched on yet. Use the email link for now."}};
  ln.onclick=async()=>{const v=(em.value||"").trim();if(!/.+@.+\..+/.test(v)){msg.className="msg err";msg.textContent="Type your email first.";return}
    ln.disabled=true;msg.className="msg";msg.textContent="Sending…";
    const{error}=await sb.auth.signInWithOtp({email:v,options:{emailRedirectTo:HOME}});
    ln.disabled=false;
    if(error){msg.className="msg err";msg.textContent="Could not send the link: "+error.message}
    else msg.textContent="Check your email and open the link on this device."};
  em.addEventListener("keydown",e=>{if(e.key==="Enter")ln.click()});
}
function acct(){
  if(document.getElementById("pl-acct"))return;
  const a=el("button",{id:"pl-acct",type:"button",title:"Signed in as "+((session&&session.user&&session.user.email)||"")},"Sign out");
  a.onclick=async()=>{await sb.auth.signOut();location.reload()};
  document.body.appendChild(a);
  /* 15-Dec: another account (such as a work one) signs in fine but sees nothing. Say so, rather than show an empty board. */
  setTimeout(async()=>{try{const{data,error}=await sb.rpc("platypus_is_owner");if(error||data!==false||document.getElementById("pl-wrong"))return;
    const em=(session&&session.user&&session.user.email)||"this account";
    const w=el("div",{id:"pl-wrong",role:"alert"});
    w.innerHTML="<b>Wrong account.</b> You are signed in as <span></span>, which can't see your Platypus board. Sign out, then sign in with your Petrelis account. ";
    w.querySelector("span").textContent=em;
    const b=el("button",{type:"button"},"Sign out");b.onclick=async()=>{await sb.auth.signOut();location.reload()};w.appendChild(b);
    document.body.insertBefore(w,document.body.firstChild)}catch(e){}},300);
}
function boot(){
  css();
  if(!window.supabase||!window.supabase.createClient){document.body.insertAdjacentHTML("afterbegin","<p style='color:#b42318;font:16px Arial;padding:16px'>Could not load the sign-in library. Check the internet connection and refresh.</p>");return}
  sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}});
  const qs=new URLSearchParams(location.search),hs=new URLSearchParams(location.hash.replace(/^#/,""));
  const urlErr=qs.get("error_description")||hs.get("error_description");
  sb.auth.onAuthStateChange((ev,s)=>{
    session=s;
    if(s){const g=document.getElementById("pl-gate");if(g)g.remove();acct();
      if(location.search.includes("code=")||location.hash.includes("access_token"))history.replaceState(null,"",HOME+(location.hash.startsWith("#board")||location.hash.startsWith("#backlog")?location.hash:""));
      authResolve(sb);}
    else if(ev==="SIGNED_OUT"||ev==="INITIAL_SESSION")gate(urlErr?("Sign-in failed: "+urlErr):"");
  });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();

/* ---------- db: Firestore-like API over platypus_docs ---------- */
const cols=new Map(); // name -> {docs:Map(id->data), listeners:Set, loaded:bool, loading:Promise}
function col(name){let c=cols.get(name);if(!c){c={docs:new Map(),listeners:new Set(),loaded:false,loading:null};cols.set(name,c)}return c}
function snap(c){const docs=[...c.docs.entries()].map(([id,data])=>({id,data:()=>JSON.parse(JSON.stringify(data)),exists:true}));return{docs,size:docs.length,empty:!docs.length,forEach:f=>docs.forEach(f)}}
const pending=new Set();let flushQ=false;
function emit(name){pending.add(name);if(flushQ)return;flushQ=true;queueMicrotask(()=>{flushQ=false;const names=[...pending];pending.clear();
  for(const n of names){const c=col(n);if(!c.loaded)continue;const s=snap(c);for(const l of c.listeners){try{l.next(s)}catch(e){console.error(e)}}}})}
async function load(name){
  const c=col(name);
  const rows=[];let from=0;
  try{await sb.auth.getSession()}catch(e){} /* refreshes a token that has run out before the first read */
  for(;;){let data,error;
    /* 15-Dec: a sign-in token that ran out while the app was closed made the first reads fail, and the page then showed an empty board. Refresh the token and try again. */
    for(let t=0;;t++){({data,error}=await sb.from(TABLE).select("id,data").eq("collection",name).range(from,from+999));
      if(!error||t>=4)break;
      try{if(t===0)await sb.auth.refreshSession();else await sb.auth.getSession()}catch(e){}
      await new Promise(r=>setTimeout(r,400*(t+1)))}
    if(error)throw error;rows.push(...data);if(data.length<1000)break;from+=1000}
  c.docs=new Map(rows.map(r=>[r.id,r.data]));c.loaded=true;emit(name);
}
function ensure(name){const c=col(name);if(!c.loading)c.loading=load(name).catch(e=>{c.loading=null;for(const l of c.listeners){try{l.error&&l.error(e)}catch(_){}}throw e});return c.loading}
let channel=null;
function realtime(){
  if(channel)return;
  channel=sb.channel("platypus-docs").on("postgres_changes",{event:"*",schema:"public",table:TABLE},p=>{
    const row=p.eventType==="DELETE"?p.old:p.new;if(!row||!row.collection)return;
    const c=col(row.collection);if(!c.loaded)return;
    if(p.eventType==="DELETE")c.docs.delete(row.id);else c.docs.set(row.id,row.data||{});
    emit(row.collection);
  }).subscribe(st=>{if(st==="SUBSCRIBED"){/* catch up on anything missed while offline */for(const[n,c]of cols){if(c.loaded)load(n).catch(()=>{});else if(c.listeners.size)ensure(n).catch(()=>{})}}
    if(st==="CHANNEL_ERROR"||st==="TIMED_OUT"||st==="CLOSED"){channel=null;setTimeout(()=>{try{sb.removeAllChannels()}catch(e){}realtime()},3000)}});
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&sb&&session)for(const[n,c]of cols){if(c.loaded)load(n).catch(()=>{});else if(c.listeners.size)ensure(n).catch(()=>{})}});
function newId(){const a="abcdefghijklmnopqrstuvwxyz0123456789",r=crypto.getRandomValues(new Uint8Array(20));let s="";for(const b of r)s+=a[b%36];return s}
function split(path){const i=path.indexOf("/");if(i<1||path.indexOf("/",i+1)>-1)throw new Error("Bad document path: "+path);return[path.slice(0,i),path.slice(i+1)]}
function clean(o){return JSON.parse(JSON.stringify(o===undefined?{}:o))}
function docRef(path){
  const[name,id]=split(path);
  return{id,path,
    async get(){await ensure(name);const d=col(name).docs.get(id);return{id,exists:!!d,data:()=>d?clean(d):undefined}},
    async set(data){data=clean(data);const c=col(name),prev=c.docs.get(id);if(c.loaded){c.docs.set(id,data);emit(name)}
      const{error}=await sb.from(TABLE).upsert({collection:name,id,data},{onConflict:"collection,id"});
      if(error){if(c.loaded){prev?c.docs.set(id,prev):c.docs.delete(id);emit(name)}throw error}},
    async update(patch){patch=clean(patch);const c=col(name),prev=c.docs.get(id);if(c.loaded&&prev){c.docs.set(id,{...prev,...patch});emit(name)}
      const{data,error}=await sb.rpc("platypus_merge",{p_collection:name,p_id:id,p_patch:patch});
      if(error){if(c.loaded&&prev){c.docs.set(id,prev);emit(name)}throw error}
      if(c.loaded&&data){c.docs.set(id,data);emit(name)}},
    async delete(){const c=col(name),prev=c.docs.get(id);if(c.loaded){c.docs.delete(id);emit(name)}
      const{error}=await sb.from(TABLE).delete().eq("collection",name).eq("id",id);
      if(error){if(c.loaded&&prev){c.docs.set(id,prev);emit(name)}throw error}},
    onSnapshot(next,err){const c=col(name);const l={next:s=>{const d=s.docs.find(x=>x.id===id);next({id,exists:!!d,data:()=>d?d.data():undefined})},error:err};c.listeners.add(l);ensure(name).catch(()=>{});realtime();return()=>c.listeners.delete(l)}
  };
}
const db={
  collection(name){return{
    doc(id){return docRef(name+"/"+(id||newId()))},
    onSnapshot(next,err){const c=col(name);const l={next,error:err};c.listeners.add(l);
      if(c.loaded)queueMicrotask(()=>{if(c.listeners.has(l))next(snap(c))});else ensure(name).catch(()=>{});
      realtime();return()=>c.listeners.delete(l)},
    async get(){await ensure(name);return snap(col(name))}
  }},
  doc(path){return docRef(path)}
};

/* ---------- dictation: browser speech recognition ---------- */
function makeDictation(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return null;
  const L={p:new Set(),f:new Set(),s:new Set()};let rec=null,want=false,timer=null,fast=0,startedAt=0;
  const fire=(set,v)=>set.forEach(f=>{try{f(v)}catch(e){console.error(e)}});
  /* 17-Dec: restarts back off. Before, a speech service that kept ending at once (busy mic, network) was restarted
     ~200 times a second, which can swamp the browser and the PC's audio. Now: quick restarts only after a healthy run,
     otherwise wait 0.5s, 1s, 2s ... up to 60s between tries. Recording is not affected. */
  function begin(){timer=null;startedAt=0;const r=new SR();rec=r;r.continuous=true;r.interimResults=true;r.lang=navigator.language||"en-AU";
    r.onstart=()=>{startedAt=Date.now();fire(L.s,{state:"listening"})};
    r.onresult=e=>{let interim="";for(let i=e.resultIndex;i<e.results.length;i++){const x=e.results[i];if(x.isFinal)fire(L.f,{text:x[0].transcript});else interim+=x[0].transcript}fire(L.p,{text:interim})};
    r.onerror=e=>{if(e.error==="not-allowed"||e.error==="service-not-allowed"){want=false;fire(L.s,{state:"idle",reason:"denied"})}};
    r.onend=()=>{if(rec===r)rec=null;
      if(!want){fire(L.s,{state:"idle",reason:"stopped"});return}
      if(!startedAt||Date.now()-startedAt<5000)fast++;else fast=0;
      const wait=fast?Math.min(60000,250*Math.pow(2,fast)):250;
      if(fast>2)fire(L.s,{state:"idle",reason:"retrying"});
      clearTimeout(timer);timer=setTimeout(()=>{if(want&&!rec){try{begin()}catch(e){fire(L.s,{state:"idle",reason:"error"})}}},wait)};
    r.start()}
  return{
    async start(){want=true;fast=0;clearTimeout(timer);if(rec){const o=rec;rec=null;o.onend=null;try{o.abort()}catch(e){}}begin()},
    async stop(){want=false;clearTimeout(timer);timer=null;const o=rec;try{o&&o.stop()}catch(e){}},
    onPartial(f){L.p.add(f);return()=>L.p.delete(f)},onFinal(f){L.f.add(f);return()=>L.f.delete(f)},onState(f){L.s.add(f);return()=>L.s.delete(f)}
  };
}
/* ---------- downloads ---------- */
const downloads={async save({filename,data,mimeType}){const blob=data instanceof Blob?data:new Blob([data],{type:mimeType||"application/octet-stream"});
  const u=URL.createObjectURL(blob);const a=el("a",{href:u,download:filename||"download"});document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}};
/* ---------- install as app (browser PWA prompt) ---------- */
let deferred=null;const standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferred=e;const b=document.getElementById("install");if(b&&b.hidden&&window.__plRefreshInstall)window.__plRefreshInstall()});
const desktop={install:{async state(){if(standalone())return"standalone";return deferred?"available":"unavailable"},
  async request(){if(!deferred)return;deferred.prompt();try{await deferred.userChoice}catch(e){}deferred=null}}};

/* ---------- the runtime the page calls ---------- */
const dict=makeDictation();
window.claude={async use(name){
  if(name==="db"){await authReady;return db}
  if(name==="dictation")return dict;
  if(name==="downloads")return downloads;
  if(name==="desktop")return desktop;
  return null}};
window.platypus={get sb(){return sb},get session(){return session}};

if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
})();
