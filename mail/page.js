/* Mail test page. Emails are held in memory only and are gone when the page closes or the sign-in ends. */
(function(){
"use strict";
const SB_URL="https://kigbyxxmhxxfdqqacrfc.supabase.co",SB_KEY="sb_publishable_-AiJurIhfKaOyud5vWL25Q_IIr8JYL4";
const LAPTOP_PUB="BLKsqrbCpyAFPtCOXdCZid0yxNqGW1U2MVCiQxTCGGYLnDoa2P71KbQ1fr5dP/KvDz8hchM+u2npaPqn6P40f8Y=";/* the laptop's public key: safe to publish, and lets this page be sure it is talking to the right laptop */
const $=id=>document.getElementById(id),show=(id,on)=>{$(id).hidden=!on};
const state=(t,c)=>{$("state").textContent=t;$("state").className=c||""};
let sb,link=null,approved=false;
function clearMail(){show("mail",false);$("body").removeAttribute("srcdoc");$("subj").textContent=$("meta").textContent=""}
function signedOut(t){clearMail();show("tools",false);show("pair",false);show("signin",true);show("retry",false);clearTimeout(waiting);if(link){link.close();link=null}approved=false;state(t||"You're signed out. Sign in to Platypus first.","bad")}
const SHOW="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:\"><meta name=\"referrer\" content=\"no-referrer\">";
function showMail(m){
  const clean=DOMPurify.sanitize(m.html||"",{FORBID_TAGS:["form","input","button","textarea","select","iframe","object","embed","link","meta","base"],WHOLE_DOCUMENT:true});
  $("subj").textContent=m.subject||"(no subject)";$("meta").textContent="From "+(m.from||"unknown")+" · "+new Date(m.at).toLocaleString("en-AU",{dateStyle:"medium",timeStyle:"short"});
  show("pics",/<img/i.test(clean));$("body").srcdoc=SHOW+clean;show("mail",true)}
async function get(op){for(const b of["sample","real"])$(b).disabled=true;clearMail();state("Asking the laptop…");
  try{const r=await link.ask(op,op==="testmail"?45000:20000);if(r.ok){showMail(r);state("Shown live from the laptop. Nothing was saved.","ok")}else state(r.error||"The laptop couldn't do that.","bad")}
  catch(e){state(approved?"The laptop isn't answering. It may be off or offline.":"This browser isn't approved yet.","bad")}
  for(const b of["sample","real"])$(b).disabled=false}
function onState(s){clearTimeout(waiting);show("retry",false);approved=s==="approved";show("pair",!approved);show("tools",approved);$("code").textContent=link?link.code.replace(/(.{4})(?=.)/g,"$1-"):"";state(approved?"Connected to the laptop.":"Waiting for this browser to be approved.",approved?"ok":"")}
let waiting=null;
function check(){state("Looking for the laptop…");show("retry",false);clearTimeout(waiting);link.pair();
  waiting=setTimeout(()=>{show("tools",false);show("pair",false);show("retry",true);state("The laptop isn't answering. It may be off or offline.","bad")},8000)}
async function start(){
  sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:"pkce"}});
  sb.auth.onAuthStateChange((ev)=>{if(ev==="SIGNED_OUT")signedOut()});
  const{data}=await sb.auth.getSession();if(!data.session)return signedOut();
  const{data:owner,error}=await sb.rpc("platypus_is_owner");if(error)return state("Couldn't check your sign-in. Refresh to try again.","bad");
  if(owner!==true)return signedOut("This account can't open mail. Sign in to Platypus with your Petrelis account.");
  state("Connecting…");
  try{link=await PlatypusMailLink.connect(sb,LAPTOP_PUB,onState)}catch(e){return state("Couldn't open the private link. Refresh to try again.","bad")}
  check()}
$("sample").onclick=()=>get("sample");$("real").onclick=()=>get("testmail");$("again").onclick=check;$("retryb").onclick=check;
$("copy").onclick=async()=>{try{await navigator.clipboard.writeText($("code").textContent);$("copy").textContent="Copied"}catch(e){}};
start();
})();
