/* One writing box for all of KK's apps (G32). Same icons, same order and same shortcuts as the Platypus notes toolbar.
   Whatever is typed or pasted is read into a few plain shapes (paragraph, two headings, answer in blue, lists, table),
   so stray fonts, colours and gaps can't get in. email() writes those shapes the way Word-based Outlook draws them best.
   Use: const ed=KKEditor.create(box,{tools:[...],extras:[...]}); ed.html() ed.email() ed.set(html) ed.empty() ed.focus() */
(function(g){
"use strict";
const D=document,esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const mk=(t,c,x)=>{const e=D.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const okPic=s=>/^data:image\/(png|jpeg|gif);base64,/i.test(s||""),blank=e=>!e.textContent.replace(/\u200b/g,"").trim()&&!e.querySelector("img");
const okLink=h=>/^(https?:|mailto:|tel:)/i.test(h||"");

/* ---------- reading: any HTML in, plain shapes out ---------- */
const BLOCK=/^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|PRE|HR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|TBODY|THEAD|TR|TD|TH|CENTER|DL|DT|DD|FIGURE)$/;
const SKIP=/^(STYLE|SCRIPT|TITLE|META|LINK|HEAD|TEMPLATE|NOSCRIPT|IFRAME|OBJECT|SVG|IMG|INPUT|BUTTON|SELECT|TEXTAREA|O:P)$/;
function look(n,st){const s={...st},t=n.tagName,c=(n.getAttribute("style")||"").toLowerCase();
  if(t==="B"||t==="STRONG")s.b=1;if(t==="I"||t==="EM")s.i=1;if(t==="U"||t==="INS")s.u=1;
  const w=(c.match(/font-weight\s*:\s*([a-z0-9]+)/)||[])[1];if(w)s.b=w==="bold"||w==="bolder"||+w>=600?1:0;
  if(/font-style\s*:\s*italic/.test(c))s.i=1;else if(/font-style\s*:\s*normal/.test(c))s.i=0;if(/text-decoration[^;]*underline/.test(c))s.u=1;
  if(t==="A"){const h=n.getAttribute("href");if(okLink(h)){s.a=h;s.u=0}}return s}
function read(root){
  const out=[];let run=null,kind="p";
  const flush=()=>{if(run){const r=trim(run);if(r.length)out.push({t:kind,r})}run=null};
  function walk(n,st,sink){
    for(const c of[...n.childNodes]){
      if(c.nodeType===3){const x=c.nodeValue.replace(/[\u00a0\s]+/g," ");if(x)sink(x,st);continue}
      if(c.nodeType===1&&c.tagName==="IMG"&&sink===add&&okPic(c.getAttribute("src"))){flush();out.push({t:"img",src:c.getAttribute("src"),w:Math.min(600,+c.getAttribute("width")||600),h:+c.getAttribute("height")||0});continue}
      if(c.nodeType!==1||SKIP.test(c.tagName))continue;
      if(c.tagName==="BR"){sink("\n",st);continue}
      if(/mso-list\s*:\s*ignore/i.test(c.getAttribute("style")||""))continue;
      if(BLOCK.test(c.tagName)&&sink===add){block(c,look(c,st));continue}
      if(BLOCK.test(c.tagName))sink(" ",st);
      walk(c,look(c,st),sink)}}
  const add=(x,st)=>{(run=run||[]).push({x,...st})};
  function inline(n,st){const r=[];for(const c of[...n.childNodes]){const d=D.createElement("span");if(c.nodeType===1&&/^(UL|OL)$/.test(c.tagName))continue;d.append(c.cloneNode(true));walk(d,st,(x,s)=>r.push({x,...s}))}return trim(r)}
  function list(el,st){const o=el.tagName==="OL",items=[];
    for(const c of[...el.children]){
      if(/^(UL|OL)$/.test(c.tagName)){const sub=list(c,st);if(items.length)items[items.length-1].k.push(sub);else items.push(...sub.items);continue}
      const it={r:inline(c,st),k:[]};for(const s of c.querySelectorAll("ul,ol"))if(s.parentElement.closest("li,ul,ol")===c)it.k.push(list(s,st));
      if(it.r.length||it.k.length)items.push(it)}
    return{t:"list",o,items}}
  function table(el,st){const rows=[];for(const tr of el.rows||[]){const cells=[...tr.cells].map(td=>({r:inline(td,look(td,{})),h:td.tagName==="TH"}));if(cells.some(c=>c.r.length))rows.push(cells);else if(el.closest(".kke-body"))rows.push(cells)}
    const w=Math.max(0,...rows.map(r=>r.length));if(w===1&&!el.closest(".kke-body")){for(const tr of el.rows)for(const td of tr.cells)block(td,st);return}
    rows.forEach(r=>{while(r.length<w)r.push({r:[],h:r[0]&&r[0].h})});if(rows.length)out.push({t:"table",rows})}
  function block(el,st){flush();const t=el.tagName;
    if(t==="UL"||t==="OL"){const l=list(el,st);if(l.items.length)out.push(l);return}
    if(t==="TABLE"){table(el,st);return}
    if(t==="HR")return;
    const sty=el.getAttribute("style")||"",lv=(sty.match(/mso-list\s*:[^;]*level(\d)/i)||[])[1];
    if(lv){const ig=[...el.querySelectorAll("span")].find(s=>/mso-list\s*:\s*ignore/i.test(s.getAttribute("style")||""));word(+lv,/^\s*[0-9a-z]{1,3}[.)]/i.test(ig?ig.textContent:""),inline(el,st));return}
    const was=kind;kind=/^H[12]$/.test(t)?"h2":/^H[3-6]$/.test(t)?"h3":el.classList.contains("ans")?"ans":was;
    const inner=/^H/.test(t)?{...st,b:0}:st;walk(el,inner,add);flush();kind=was}
  /* Word and Outlook paste bullets as ordinary paragraphs with a typed dot: turn them back into a real list */
  function word(lv,o,r){let l=out[out.length-1];if(!l||l.t!=="list"||!l.w){l={t:"list",o,items:[],w:1};out.push(l)}
    let cur=l;for(let i=1;i<lv;i++){const last=cur.items[cur.items.length-1];if(!last)break;if(!last.k.length)last.k.push({t:"list",o,items:[]});cur=last.k[0]}cur.items.push({r,k:[]})}
  walk(root,{},add);flush();return out}
function trim(r){ /* join like with like, one space at a time, no space or break at either end */
  const o=[];for(const s of r){const p=o[o.length-1];let x=s.x;if(x!=="\n"&&(!p||/[\s\n]$/.test(p.x)))x=x.replace(/^ +/,"");if(!x)continue;
    if(p&&!!p.b===!!s.b&&!!p.i===!!s.i&&!!p.u===!!s.u&&p.a===s.a)p.x+=x;else o.push({...s,x})}
  while(o.length){const p=o[0];p.x=p.x.replace(/^[\s\n]+/,"");if(p.x)break;o.shift()}
  while(o.length){const p=o[o.length-1];p.x=p.x.replace(/[\s\n]+$/,"");if(p.x)break;o.pop()}
  return o}
const spans=(r,link)=>r.map(s=>{let h=esc(s.x).replace(/\n/g,"<br>");if(s.u)h="<u>"+h+"</u>";if(s.i)h="<i>"+h+"</i>";if(s.b)h="<b>"+h+"</b>";if(s.a)h='<a href="'+esc(s.a)+'"'+(link||"")+">"+h+"</a>";return h}).join("");
const plain=r=>r.map(s=>s.x).join("");

/* ---------- writing it back: for the box, and for an email ---------- */
function toBox(m){const li=l=>"<"+(l.o?"ol":"ul")+">"+l.items.map(i=>"<li>"+(spans(i.r)||"<br>")+i.k.map(li).join("")+"</li>").join("")+"</"+(l.o?"ol":"ul")+">";
  const pic=b=>'<p><img src="'+esc(b.src)+'" width="'+b.w+'"'+(b.h?' height="'+b.h+'"':"")+' alt="Picture"></p>';
  return m.map(b=>b.t==="img"?pic(b):b.t==="list"?li(b):b.t==="table"?"<table><tbody>"+b.rows.map(r=>"<tr>"+r.map(c=>(c.h?"<th>":"<td>")+(spans(c.r)||"<br>")+(c.h?"</th>":"</td>")).join("")+"</tr>").join("")+"</tbody></table>":b.t==="ans"?'<p class="ans">'+spans(b.r)+"</p>":"<"+b.t+">"+spans(b.r)+"</"+b.t+">").join("")}
const F="font-family:Arial,sans-serif;font-size:11pt;line-height:15pt;",LK=' style="color:#0563C1"';
const isNum=s=>/^[\s$€£(+\-–−]*[\d,.]+\s*[%)]*\s*([kKmMbB]|x)?$/.test(s)&&/\d/.test(s);
function toEmail(m,opt){const col=(opt&&opt.color)||"#000000";let afterTable=false;
  const lst=(l,top,last)=>{const n=l.items.length;return"<"+(l.o?"ol":"ul")+' style="margin:0 0 0 24pt;padding:0">'+l.items.map((i,x)=>{const end=last&&x===n-1;
      return'<li style="margin:'+(top&&x===0&&afterTable?"10pt":"0")+" 0 "+(end&&!i.k.length?"10pt":"0")+" 0;"+F+"color:"+col+'">'+spans(i.r,LK)+i.k.map((k,y)=>lst(k,false,end&&y===i.k.length-1)).join("")+"</li>"}).join("")+"</"+(l.o?"ol":"ul")+">"};
  return m.map((b,ix)=>{const up=afterTable?"10pt":"0";let h;
    if(b.t==="img")h='<p style="margin:'+up+' 0 10pt 0"><img src="'+esc(opt&&opt.pic?opt.pic(b):b.src)+'" width="'+b.w+'"'+(b.h?' height="'+b.h+'"':"")+' style="width:'+b.w+"px;"+(b.h?"height:"+b.h+"px":"")+'" alt="Picture"></p>';
    else if(b.t==="list")h=lst(b,true,true);
    else if(b.t==="table"){const w=b.rows[0].length,num=[];for(let c=0;c<w;c++){const v=b.rows.filter(r=>!r[c].h).map(r=>plain(r[c].r)).filter(Boolean);num[c]=v.length>0&&v.every(isNum)}
      h='<table border="0" cellspacing="0" cellpadding="0" style="border-collapse:collapse">'+b.rows.map(r=>"<tr>"+r.map((c,x)=>'<td valign="top"'+(num[x]?' align="right"':"")+(c.h?' bgcolor="#174A7C"':"")+' style="border:1pt solid #9FB0C6;padding:3pt 8pt 3pt 8pt;'+(c.h?"background:#174A7C;":"")+'"><p'+(num[x]?' align="right"':"")+' style="margin:0;'+(num[x]?"text-align:right;":"")+F+"color:"+(c.h?"#FFFFFF":col)+'">'+(c.h?"<b>"+(spans(c.r)||"&nbsp;")+"</b>":spans(c.r,LK)||"&nbsp;")+"</p></td>").join("")+"</tr>").join("")+"</table>"}
    else if(b.t==="h2"||b.t==="h3")h='<p style="margin:'+up+" 0 "+(b.t==="h2"?"4pt":"0")+" 0;font-family:Arial,sans-serif;font-size:"+(b.t==="h2"?"14pt;line-height:18pt":"11pt;line-height:15pt")+";color:"+col+'"><b>'+spans(b.r,LK)+"</b></p>";
    else h='<p style="margin:'+up+" 0 10pt 0;"+F+"color:"+(b.t==="ans"?"#0070C0":col)+'">'+spans(b.r,LK)+"</p>";
    afterTable=b.t==="table";return h}).join("")}
const parse=h=>new DOMParser().parseFromString(String(h||""),"text/html").body; /* inert: nothing in it runs or loads */

/* ---------- the box ---------- */
const IC={h2:"M4 12h8M4 18V6M12 18V6M17 12l3-2v8",h3:"M4 12h8M4 18V6M12 18V6M21 18h-4c0-4 4-3 4-6 0-1.5-2-2.5-4-1",p:"M13 4v16M17 4v16M19 4H9.5a4.5 4.5 0 0 0 0 9H13",
  bold:"M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8",italic:"M19 4h-9M14 20H5M15 4 9 20",underline:"M6 4v6a6 6 0 0 0 12 0V4M4 20h16",
  ul:"M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13",ol:"M10 12h11M10 18h11M10 6h11M4 10h2M4 6h1v4M6 18H4c0-1 2-2 2-3s-1-1.5-2-1",
  table:"M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 3v18M3 9h18M3 15h18",link:"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  clear:"M4 7V4h16v3M5 20h6M13 4 8 20m7-5 5 5m0-5-5 5",ans:"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 8h8M8 12h5",img:"M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM21 15l-3.1-3.1a2 2 0 0 0-2.8 0L6 21"};
const NAMES={h2:"Heading",h3:"Subheading",p:"Normal text",bold:"Bold (Ctrl+B)",italic:"Italic (Ctrl+I)",underline:"Underline (Ctrl+U)",ul:"Bulleted list (Ctrl+.)",ol:"Numbered list (Ctrl+/)",table:"Insert a table",link:"Add a link (Ctrl+K)",clear:"Clear formatting",ans:"Answer in blue",img:"Insert a picture"};
const ALL=["h2","h3","p",0,"bold","italic","underline",0,"ul","ol",0,"table","link",0,"clear"];
const svg=d=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
const CSS=`.kke{border:1px solid var(--line,#9fb0c6);border-radius:8px;background:var(--card,#fff);color:var(--fg,#0f1b33)}
.kke-tb{display:flex;align-items:center;gap:2px;padding:4px 6px;border-bottom:1px solid var(--line,#9fb0c6);overflow-x:auto;scrollbar-width:none}
.kke-tb button{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;width:34px;height:34px;padding:0;border:1px solid transparent;background:transparent;color:inherit;border-radius:6px;cursor:pointer}
.kke-tb button:hover{border-color:var(--line,#9fb0c6)}.kke-tb button.on{border-color:var(--accent,#174a7c);color:var(--accent,#174a7c)}
.kke-tb button:focus-visible{outline:2px solid var(--accent,#174a7c);outline-offset:1px}
.kke-tb button.wide{width:auto;padding:0 8px;font:14px Arial,sans-serif}.kke-tb [data-k=ans]{color:#0070c0}
.kke-sep{flex:0 0 1px;height:22px;background:var(--line,#9fb0c6);margin:0 4px}
.kke-link{display:flex;gap:6px;padding:6px;border-bottom:1px solid var(--line,#9fb0c6)}.kke-link[hidden],.kke-tb [hidden]{display:none}.kke-link input{flex:1;min-width:0;font:16px Arial,sans-serif;padding:6px 8px;border:1px solid var(--line,#9fb0c6);border-radius:6px;background:transparent;color:inherit}
.kke-link button{font:14px Arial,sans-serif;padding:6px 12px;border:1px solid var(--accent,#174a7c);border-radius:6px;background:transparent;color:var(--accent,#174a7c);cursor:pointer}
.kke-body{min-height:220px;padding:14px 16px;outline:none;font:11pt/15pt Arial,sans-serif;overflow-wrap:anywhere}
.kke-body p{margin:0 0 10pt}.kke-body h2{font-size:14pt;line-height:18pt;margin:0 0 4pt}.kke-body h3{font-size:11pt;line-height:15pt;margin:0}
.kke-body ul,.kke-body ol{margin:0 0 10pt;padding:0 0 0 24pt}.kke-body li>ul,.kke-body li>ol{margin:0}.kke-body ul ul{list-style:circle}
.kke-body img{max-width:100%;height:auto;vertical-align:top}
.kke-body p.ans{color:#0070c0}.kke-body a{color:var(--accent,#0563c1)}
.kke-body table{border-collapse:collapse;margin:0 0 10pt}.kke-body td,.kke-body th{border:1px solid #9fb0c6;padding:3pt 8pt;min-width:48px;text-align:left;vertical-align:top}.kke-body th{background:#174a7c;color:#fff}
@media (max-width:700px){.kke-tb button{width:40px;height:40px}}`;
function create(host,o){o=o||{};if(!D.getElementById("kke-css")){const s=mk("style");s.id="kke-css";s.textContent=CSS;D.head.append(s)}
  const root=mk("div","kke"),tb=mk("div","kke-tb"),lk=mk("div","kke-link"),body=mk("div","kke-body");
  tb.setAttribute("role","toolbar");tb.setAttribute("aria-label","Formatting");lk.hidden=true;
  body.contentEditable="true";body.setAttribute("role","textbox");body.setAttribute("aria-multiline","true");body.setAttribute("aria-label",o.label||"Message");body.innerHTML="<p><br></p>";
  root.append(tb,lk,body);host.append(root);
  const ex=(c,v)=>{body.focus();D.execCommand("styleWithCSS",false,false);D.execCommand(c,false,v==null?null:v);state();o.change&&o.change()};
  try{D.execCommand("defaultParagraphSeparator",false,"p")}catch(e){}
  const node=()=>{const s=getSelection();if(!s.rangeCount)return null;let n=s.anchorNode;if(n&&n.nodeType===3)n=n.parentElement;return n&&body.contains(n)?n:null};
  const caret=(n,end)=>{const r=D.createRange();r.selectNodeContents(n);r.collapse(!end);const s=getSelection();s.removeAllRanges();s.addRange(r)};
  const top=()=>{let n=node();while(n&&n!==body&&n.parentElement!==body)n=n.parentElement;return n===body?null:n};
  const cell=()=>{const n=node();return n&&n.closest("td,th")};
  /* the browser sometimes leaves a list inside a paragraph, or a list straight inside a list: put both right without moving the cursor */
  function tidy(){const s=getSelection(),a=s.rangeCount?[s.anchorNode,s.anchorOffset]:null;
    body.querySelectorAll("p>ul,p>ol").forEach(l=>{const p=l.parentElement;p.after(l);if(!p.textContent.trim()&&!p.querySelector("br"))p.remove();else if(!p.textContent.trim())p.remove()});
    body.querySelectorAll("ul>ul,ul>ol,ol>ol,ol>ul").forEach(l=>{const p=l.previousElementSibling;if(p&&p.tagName==="LI")p.append(l)});
    if(a&&a[0]&&body.contains(a[0]))try{s.collapse(a[0],a[1])}catch(e){}}
  /* our own indent and outdent: the browser's versions mix up nested lists */
  const lis=()=>{const s=getSelection();if(!s.rangeCount)return[];const r=s.getRangeAt(0),n=node(),one=n&&n.closest("li");const a=r.collapsed?[one]:[...body.querySelectorAll("li")].filter(l=>{for(const c of l.childNodes)if(!/^(UL|OL)$/.test(c.nodeName)&&r.intersectsNode(c))return true;return false});
    return a.filter(l=>l&&!a.some(m=>m!==l&&m&&m.contains(l)))};
  const hold=f=>{const s=getSelection(),a=s.rangeCount?[s.anchorNode,s.anchorOffset,s.focusNode,s.focusOffset]:null;f();if(a&&body.contains(a[0])&&body.contains(a[2]))try{s.setBaseAndExtent(...a)}catch(e){}o.change&&o.change()};
  const sub=l=>[...l.children].reverse().find(c=>/^(UL|OL)$/.test(c.tagName));
  function indent(){hold(()=>{for(const l of lis()){const p=l.previousElementSibling;if(!p)continue;let u=sub(p);if(!u){u=mk(l.parentElement.tagName);p.append(u)}u.append(l)}})}
  function outdent(){let to=null;hold(()=>{for(const l of lis().reverse()){const u=l.parentElement,up=u.parentElement.closest("li");const rest=[];let x=l.nextElementSibling;while(x){rest.push(x);x=x.nextElementSibling}
      if(up){if(rest.length){let v=sub(l);if(!v){v=mk(u.tagName);l.append(v)}v.append(...rest)}up.after(l)}
      else{const p=mk("p"),subs=[];for(const c of[...l.childNodes])if(/^(UL|OL)$/.test(c.nodeName))subs.push(c);else p.append(c);if(!p.childNodes.length)p.append(mk("br"));let ref=u;u.after(p);ref=p;for(const s of subs){ref.after(s);ref=s}if(rest.length){const v=mk(u.tagName);v.append(...rest);ref.after(v)}l.remove();if(!p.textContent)to=p}
      if(!u.children.length)u.remove()}});if(to)caret(to)}
  const list=c=>{ex(c);tidy();state()};
  function link(){const s=getSelection(),r=s.rangeCount&&body.contains(s.anchorNode)?s.getRangeAt(0).cloneRange():null,a=node()&&node().closest("a");
    lk.textContent="";const i=mk("input");i.type="url";i.placeholder="Paste or type a web address";i.value=a?a.getAttribute("href"):"";const ok=mk("button",null,"Add"),no=mk("button",null,"Cancel");ok.type=no.type="button";
    const done=go=>{lk.hidden=true;body.focus();if(r){s.removeAllRanges();s.addRange(r)}if(!go)return;let u=i.value.trim();if(!u){ex("unlink");return}if(!/^[a-z]+:/i.test(u))u=(/^[^\s@/]+@[^\s@]+$/.test(u)?"mailto:":"https://")+u;if(!okLink(u))return;
      if(a)a.setAttribute("href",u);else if(r&&!r.collapsed)ex("createLink",u);else ex("insertHTML",'<a href="'+esc(u)+'">'+esc(u.replace(/^mailto:/,""))+"</a>&nbsp;")};
    ok.onclick=()=>done(true);no.onclick=()=>done(false);i.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();done(true)}if(e.key==="Escape")done(false)};lk.append(i,ok,no);lk.hidden=false;i.focus()}
  function after(el){const t=top();if(t)t.after(el);else body.append(el);return el}
  function table(){const t=mk("table"),b=mk("tbody");t.append(b);for(let r=0;r<3;r++){const tr=mk("tr");for(let c=0;c<3;c++){const d=mk(r?"td":"th");d.append(mk("br"));tr.append(d)}b.append(tr)}
    const cur=top();after(t);if(cur&&cur.tagName==="P"&&blank(cur))cur.remove();if(!t.nextElementSibling){const p=mk("p");p.append(mk("br"));t.after(p)}body.focus();caret(t.rows[0].cells[0]);state();o.change&&o.change()}
  function answer(){const p=mk("p","ans","KK: ");p.append("\u200b");after(p);const prev=p.previousElementSibling;if(prev&&prev.tagName==="P"&&blank(prev))prev.remove();body.focus();caret(p,true);o.change&&o.change()}
  /* a picture is shrunk to at most 1600 pixels wide, shown at most 600 wide, and kept inside the box as data */
  async function picture(file){if(!file||!/^image\//.test(file.type))return false;const at=top();
    const url=await new Promise((y,n)=>{const r=new FileReader();r.onload=()=>y(r.result);r.onerror=n;r.readAsDataURL(file)}),im=await new Promise((y,n)=>{const i=new Image();i.onload=()=>y(i);i.onerror=n;i.src=url});
    const k=Math.min(1,1600/im.naturalWidth),c=mk("canvas");c.width=Math.max(1,Math.round(im.naturalWidth*k));c.height=Math.max(1,Math.round(im.naturalHeight*k));const x=c.getContext("2d");x.drawImage(im,0,0,c.width,c.height);
    let s=c.toDataURL("image/png");if(s.length>1200000){x.globalCompositeOperation="destination-over";x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);s=c.toDataURL("image/jpeg",.88)}
    const w=Math.min(600,im.naturalWidth),p=mk("p"),i=mk("img");i.src=s;i.width=w;i.height=Math.round(w*im.naturalHeight/im.naturalWidth);i.alt="Picture";p.append(i);
    if(at&&body.contains(at))at.after(p);else body.append(p);if(at&&at.tagName==="P"&&blank(at))at.remove();let n=p.nextElementSibling;if(!n){n=mk("p");n.append(mk("br"));p.after(n)}body.focus();caret(n);o.change&&o.change();return true}
  const pick=()=>{const i=mk("input");i.type="file";i.accept="image/*";i.hidden=true;i.onchange=()=>{const f=i.files[0];i.remove();picture(f).catch(()=>o.fail&&o.fail("That picture couldn't be opened."))};i.oncancel=()=>i.remove();D.body.append(i);i.click()};
  const F2={h2:()=>ex("formatBlock","<h2>"),h3:()=>ex("formatBlock","<h3>"),p:()=>{const t=top();ex("formatBlock","<p>");const n=top();if(t&&n&&n.classList)n.classList.remove("ans")},bold:()=>ex("bold"),italic:()=>ex("italic"),underline:()=>ex("underline"),ul:()=>list("insertUnorderedList"),ol:()=>list("insertOrderedList"),table,link,clear:()=>{ex("removeFormat");ex("unlink")},ans:answer,img:pick};
  const btns={};const use=(o.tools||ALL).concat(o.extras&&o.extras.length?[0,...o.extras]:[]);
  for(const k of use){if(!k){tb.append(mk("span","kke-sep"));continue}const b=mk("button");b.type="button";b.dataset.k=k;b.title=NAMES[k];b.setAttribute("aria-label",NAMES[k]);b.innerHTML=svg(IC[k]);b.onmousedown=e=>e.preventDefault();b.onclick=F2[k];tb.append(b);btns[k]=b}
  const T=[["+ Row",c=>{const r=c.parentElement.cloneNode(true);[...r.cells].forEach((x,i)=>{const d=mk("td");d.append(mk("br"));x.replaceWith(d)});c.parentElement.after(r);caret(r.cells[c.cellIndex])}],
    ["+ Column",c=>{const i=c.cellIndex;for(const r of c.closest("table").rows){const d=mk(r.cells[i].tagName);d.append(mk("br"));r.cells[i].after(d)}}],
    ["− Row",c=>{const t=c.closest("table");c.parentElement.remove();if(!t.rows.length)t.remove()}],["− Column",c=>{const t=c.closest("table"),i=c.cellIndex;for(const r of[...t.rows])r.cells[i].remove();if(!t.rows[0].cells.length)t.remove()}]].map(([n,f])=>{const b=mk("button","wide",n);b.type="button";b.hidden=true;b.onmousedown=e=>e.preventDefault();b.onclick=()=>{const c=cell();if(c){f(c);state();o.change&&o.change()}};tb.append(b);return b});
  function state(){for(const k of["bold","italic","underline"])if(btns[k]){let v=false;try{v=D.queryCommandState(k)}catch(e){}btns[k].classList.toggle("on",v);btns[k].setAttribute("aria-pressed",String(v))}const c=!!cell();T.forEach(b=>{b.hidden=!c})}
  D.addEventListener("selectionchange",()=>{if(node())state()});
  body.addEventListener("keydown",e=>{const m=e.ctrlKey||e.metaKey,n=node(),li=n&&n.closest("li");
    if(m&&!e.altKey){const k=e.key.toLowerCase(),f={b:F2.bold,i:F2.italic,u:F2.underline,".":F2.ul,"/":F2.ol,k:F2.link}[k];if(f){e.preventDefault();f();return}}
    if(e.key==="Tab"){const c=cell();if(c){e.preventDefault();const all=[...c.closest("table").querySelectorAll("td,th")],x=all[all.indexOf(c)+(e.shiftKey?-1:1)];if(x)caret(x);return}
      if(li){e.preventDefault();e.shiftKey?outdent():indent()}return}
    if(e.key==="Enter"&&!e.shiftKey&&li&&getSelection().isCollapsed&&![...li.childNodes].some(c=>!/^(UL|OL)$/.test(c.nodeName)&&c.textContent.replace(/\u200b/g,"").trim())){e.preventDefault();outdent();return}
    if(e.key==="Enter"&&!e.shiftKey&&!li&&!cell()){const t=top();if(t&&/^P$/.test(t.tagName)&&blank(t)){e.preventDefault();return}}});
  body.addEventListener("input",e=>{
    if(e.inputType==="insertText"&&e.data===" "){const s=getSelection(),n=s.anchorNode;if(n&&n.nodeType===3&&!n.parentElement.closest("li,td,th")){const m=n.nodeValue.slice(0,s.anchorOffset).match(/^(?:([-*•])|1[.)])[\s\u00a0]$/);const t=top();
      if(m&&t&&t.textContent.startsWith(m[0])){n.nodeValue=n.nodeValue.slice(s.anchorOffset);if(!t.textContent)t.append(mk("br"));caret(t);list(m[1]?"insertUnorderedList":"insertOrderedList")}}}
    if(!body.firstChild)body.innerHTML="<p><br></p>";o.change&&o.change()});
  body.addEventListener("paste",e=>{const c=e.clipboardData;if(!c)return;e.preventDefault();const h=c.getData("text/html"),t=c.getData("text/plain");
    let m=h?read(parse(h)):t.split(/\r?\n\s*\n|\r?\n/).filter(x=>x.trim()).map(x=>({t:"p",r:[{x:x.trim()}]}));if(!m.length&&t)m=[{t:"p",r:[{x:t}]}];if(!m.length){const f=[...c.files].find(f=>/^image\//.test(f.type));if(f&&use.includes("img"))picture(f).catch(()=>{});return}
    if(m.length===1&&m[0].t!=="list"&&m[0].t!=="table")ex("insertHTML",spans(m[0].r));
    else if(cell())ex("insertText",t.replace(/\s+/g," "));
    else{const cur=top(),d=mk("div");d.innerHTML=toBox(m);const k=[...d.childNodes];let ref=cur;for(const x of k){if(ref)ref.after(x);else body.append(x);ref=x}if(cur&&cur.tagName!=="TABLE"&&blank(cur))cur.remove();if(ref.tagName==="TABLE"&&!ref.nextElementSibling){const p=mk("p");p.append(mk("br"));ref.after(p);ref=p}caret(ref,true);o.change&&o.change()}});
  body.addEventListener("drop",e=>{e.preventDefault()});
  const model=()=>{const c=body.cloneNode(true);const w=D.createTreeWalker(c,4);while(w.nextNode())w.currentNode.nodeValue=w.currentNode.nodeValue.replace(/\u200b/g,"");c.className="kke-body";return read(c)};
  return{el:root,body,html:()=>toBox(model()),email:x=>toEmail(model(),x),picture,text:()=>body.innerText.replace(/\u200b/g,""),empty:()=>!model().length,set(h){body.innerHTML=toBox(read(parse(h)))||"<p><br></p>"},focus(){body.focus()}}}
g.KKEditor={create,_t:{read,toEmail,toBox,parse}};
})(window);
