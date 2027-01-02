/* Platypus mail link, browser half. Everything private is encrypted here or on the laptop; the relay only ever sees scrambled text. */
(function(g){
"use strict";
const enc=new TextEncoder(),dec=new TextDecoder(),S=g.crypto.subtle;
const b64=u=>{let s="";for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const cat=(...a)=>{const o=new Uint8Array(a.reduce((n,x)=>n+x.length,0));let p=0;for(const x of a){o.set(x,p);p+=x.length}return o};
async function deviceCode(raw){const A="ABCDEFGHJKMNPQRSTVWXYZ0123456789",h=new Uint8Array(await S.digest("SHA-256",raw));let acc=0,bits=0,s="";
  for(const x of h){acc=((acc<<8)|x)&0xFFFF;bits+=8;while(bits>=5&&s.length<12){bits-=5;s+=A[(acc>>bits)&31]}if(s.length>=12)break}return s}
async function deriveKeys(priv,laptopRaw){
  const pub=await S.importKey("raw",laptopRaw,{name:"ECDH",namedCurve:"P-256"},false,[]);
  const root=await S.importKey("raw",await S.digest("SHA-256",await S.deriveBits({name:"ECDH",public:pub},priv,256)),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const k={};for(const n of["enc-laptop","mac-laptop","enc-page","mac-page"]){const b=await S.sign("HMAC",root,enc.encode("platypus-mail-1|"+n));
    k[n]=n.startsWith("enc")?await S.importKey("raw",b,"AES-CBC",false,["encrypt","decrypt"]):await S.importKey("raw",b,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"])}
  return k}
const head=(d,to,n,i,c)=>enc.encode(["1",d,to,n,i,c].join("|"));
async function seal(k,d,to,n,i,c,plain){const iv=g.crypto.getRandomValues(new Uint8Array(16));const ct=new Uint8Array(await S.encrypt({name:"AES-CBC",iv},k["enc-"+to],plain));
  const mac=new Uint8Array(await S.sign("HMAC",k["mac-"+to],cat(head(d,to,n,i,c),iv,ct)));return b64(cat(iv,ct,mac))}
async function open(k,d,to,n,i,c,b){const u=unb64(b);if(u.length<64)throw new Error("short");const e=u.length-32;
  if(!await S.verify("HMAC",k["mac-"+to],u.subarray(e),cat(head(d,to,n,i,c),u.subarray(0,e))))throw new Error("bad mac");
  return new Uint8Array(await S.decrypt({name:"AES-CBC",iv:u.subarray(0,16)},k["enc-"+to],u.subarray(16,e)))}

/* This browser's own key. The private half can't be read out, even by this page. */
function idb(mode,fn){return new Promise((ok,no)=>{const r=indexedDB.open("platypus-mail",1);r.onupgradeneeded=()=>r.result.createObjectStore("k");r.onerror=()=>no(r.error);
  r.onsuccess=()=>{const t=r.result.transaction("k",mode),q=fn(t.objectStore("k"));t.oncomplete=()=>{r.result.close();ok(q.result)};t.onerror=()=>no(t.error)}})}
async function deviceKey(){let p=await idb("readonly",s=>s.get("device"));
  if(!p){p=await S.generateKey({name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);await idb("readwrite",s=>s.put(p,"device"))}
  const raw=new Uint8Array(await S.exportKey("raw",p.publicKey));return{priv:p.privateKey,raw,code:await deviceCode(raw)}}

async function connect(sb,laptopPub,onState){
  const dev=await deviceKey(),k=await deriveKeys(dev.priv,unb64(laptopPub)),wait=new Map();
  await sb.realtime.setAuth();
  const ch=sb.channel("platypus-mail",{config:{private:true,broadcast:{self:false,ack:false}}});
  const cast=(event,payload)=>ch.send({type:"broadcast",event,payload});
  ch.on("broadcast",{event:"state"},({payload:p})=>{if(p&&p.d===dev.code)onState(p.state==="approved"?"approved":"pending")});
  ch.on("broadcast",{event:"m"},async({payload:p})=>{const w=p&&p.to==="page"&&p.d===dev.code&&wait.get(p.n);if(!w)return;
    try{if(!(p.c>0&&p.c<=40&&p.i>=0&&p.i<p.c))return;const part=await open(k,dev.code,"page",p.n,p.i,p.c,p.b);if(w.c&&w.c!==p.c)return;w.c=p.c;w.parts[p.i]=part;
      if(Object.keys(w.parts).length===p.c){wait.delete(p.n);clearTimeout(w.t);w.ok(JSON.parse(dec.decode(cat(...Array.from({length:p.c},(_,i)=>w.parts[i])))))}}catch(e){/* a message that doesn't check out is ignored */}});
  await new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error("timeout")),20000);ch.subscribe(s=>{if(s==="SUBSCRIBED"){clearTimeout(t);ok()}else if(s==="CHANNEL_ERROR"){clearTimeout(t);no(new Error("refused"))}})});
  return{code:dev.code,
    pair(){return cast("pair",{pub:b64(dev.raw)})},
    async ask(op,args,ms=20000){const n=b64(g.crypto.getRandomValues(new Uint8Array(18)));
      const b=await seal(k,dev.code,"laptop",n,0,1,enc.encode(JSON.stringify({...args,op,ts:Math.floor(Date.now()/1000)})));
      return new Promise((ok,no)=>{wait.set(n,{ok,parts:{},c:0,t:setTimeout(()=>{wait.delete(n);no(new Error("no answer"))},ms)});cast("m",{v:1,d:dev.code,to:"laptop",n,i:0,c:1,b})})},
    close(){sb.removeChannel(ch)}}}
g.PlatypusMailLink={connect,_t:{deviceCode,deriveKeys,seal,open,b64,unb64,cat}};
})(globalThis);
