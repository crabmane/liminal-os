// Local-only bounded RSS 2.0 metadata comparison. The browser's actual XML
// parser receives inert text after external grammar/PI refusal; no parsed node
// is inserted into the live document, and no URL is fetched or opened.
export const LIMIT=Object.freeze({bytes:131072,nodes:4096,depth:24,items:100,title:200,identifier:512});
const fail=()=>Error('Unsupported or invalid bounded RSS 2.0 snapshot.');
const forbidden=/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u;
function literal(element,max){
 if(!element||Array.from(element.childNodes).some(n=>![3,4,8].includes(n.nodeType)))throw fail();
 const s=element.textContent;
 if(!s||s!==s.trim()||s.length>max||forbidden.test(s))throw fail();
 return s;
}
const direct=(node,name)=>Array.from(node.children).filter(child=>child.localName===name);
function one(node,name,required=true){
 const entries=direct(node,name);
 if(entries.length>1||required&&entries.length!==1)throw fail();return entries[0]??null;
}
function documentFor(input){
 if(typeof input!=='string'||!input||input.length>LIMIT.bytes||new TextEncoder().encode(input).byteLength>LIMIT.bytes||input.includes('\u0000'))throw fail();
 // Only an optional, initial XML 1.0 UTF-8 declaration. XML text is already
 // Unicode; external entities, DTDs, stylesheets and any other PI are refused
 // before the native parser sees the supplied data, including in CDATA.
 let source=input.startsWith('\uFEFF')?input.slice(1):input;
 if(source.startsWith('<?xml')){
  const declaration=/^<\?xml[ \t\r\n]+version=(?:"1\.0"|'1\.0')(?:[ \t\r\n]+encoding=(?:"[Uu][Tt][Ff]-8"|'[Uu][Tt][Ff]-8'))?(?:[ \t\r\n]+standalone=(?:"(?:yes|no)"|'(?:yes|no)'))?[ \t\r\n]*\?>/.exec(source);
  if(!declaration)throw fail();source=source.slice(declaration[0].length);
 }
 if(source.includes('<?')||/<!(?!--|\[CDATA\[)/i.test(source))throw fail();
 // Bound syntactic allocation before parsing. Then verify actual XML nodes,
 // depth, supported namespace and document shape independently.
 if((source.match(/</g)??[]).length>LIMIT.nodes)throw fail();
 const doc=new DOMParser().parseFromString(source,'application/xml');
 if(doc.doctype||!doc.documentElement||doc.getElementsByTagName('parsererror').length)throw fail();
 let seen=0;const queue=[[doc,0]];
 while(queue.length){
  const [n,depth]=queue.pop();
  if(++seen>LIMIT.nodes||depth>LIMIT.depth||![1,3,4,8,9].includes(n.nodeType))throw fail();
  if(n.nodeType===1){
   if(n.namespaceURI!==null&&n.namespaceURI!==''||n.prefix||n.attributes.length>16)throw fail();
   for(const attr of n.attributes)if(attr.namespaceURI||attr.prefix||attr.name==='xmlns'||attr.name.includes(':'))throw fail();
  }
  for(const child of n.childNodes)queue.push([child,depth+1]);
 }
 return doc.documentElement;
}
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const unavailable=()=>({state:'unavailable',value:null});
function dateOf(el){
 if(!el)return {state:'not-reported',value:null};
 let raw;try{raw=literal(el,100);}catch{return unavailable();}
 // A deliberately narrow, timezone-explicit RFC-822/1123 style subset.
 // Unsupported or malformed date literals remain unavailable, never guessed.
 const m=/^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat), )?(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2})(?::(\d{2}))? (GMT|UTC|UT|[+-]\d{4})$/.exec(raw);
 if(!m)return unavailable();
 const [,weekday,ds,mon,ys,hs,ms,ss,zone]=m,y=+ys,d=+ds,h=+hs,min=+ms,sec=+(ss??'0'),month=months.indexOf(mon);
 if(y<1900||y>2100||d<1||d>31||h>23||min>59||sec>59||zone==='-0000')return unavailable();
 const local=new Date(Date.UTC(y,month,d,h,min,sec));
 if(local.getUTCFullYear()!==y||local.getUTCMonth()!==month||local.getUTCDate()!==d||weekday&&weekdays[local.getUTCDay()]!==weekday)return unavailable();
 let offset=0;
 if(/^[+-]/.test(zone)){
  const zh=+zone.slice(1,3),zm=+zone.slice(3,5);if(zh>23||zm>59)return unavailable();
  offset=(zone[0]==='-'?-1:1)*(zh*60+zm);
 }
 return {state:'recorded',value:new Date(+local-offset*60000).toISOString()};
}
// Only standard, explicitly recognized unnamespaced RSS elements are
// accepted. Ignored descriptions/metadata may contain text or CDATA, never
// nested markup. These few standard channel containers have bounded known
// scalar children, none of which are interpreted or rendered.
const channelFields=['title','link','description','language','copyright','managingEditor','webMaster','pubDate','lastBuildDate','category','generator','docs','cloud','ttl','image','rating','textInput','skipHours','skipDays','item'];
const itemFields=['title','link','description','author','category','comments','enclosure','guid','pubDate','source'];
const containers={image:['url','title','link','width','height','description'],textInput:['title','description','name','link'],skipHours:['hour'],skipDays:['day']};
function recognized(parent,fields,repeat=[]){
 for(const child of parent.children)if(!fields.includes(child.localName))throw fail();
 for(const field of fields)if(!repeat.includes(field))one(parent,field,false);
}
function passiveField(element,containerAllowed=false){
 const allowed=containerAllowed&&Object.hasOwn(containers,element.localName)?containers[element.localName]:null;
 if(!allowed){if(element.children.length)throw fail();return;}
 recognized(element,allowed,['hour','day']);
 for(const child of element.children)passiveField(child);
}
function feed(input){
 const root=documentFor(input);
 if(root.localName!=='rss'||root.getAttribute('version')!=='2.0'||root.children.length!==1)throw fail();
 const channel=one(root,'channel');recognized(channel,channelFields,['category','item']);
 for(const child of channel.children)if(child.localName!=='item')passiveField(child,true);
 const title=literal(one(channel,'title'),LIMIT.title),link=literal(one(channel,'link'),LIMIT.identifier);
 // The channel link is compared as an opaque exact supplied identifier; the
 // URL constructor only validates syntax, it does not open anything.
 let url;try{url=new URL(link);}catch{throw fail();}
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.hash)throw fail();
 // Check the known RSS singleton fields, even where the body is ignored;
 // RSS category is repeatable. Standard metadata extensions/namespaces are
 // deliberately unsupported by this narrowly scoped comparison.
 for(const field of ['description','language','copyright','managingEditor','webMaster','pubDate','lastBuildDate','generator','docs','cloud','ttl','image','rating','textInput','skipHours','skipDays'])one(channel,field,false);
 const items=direct(channel,'item');if(items.length>LIMIT.items)throw fail();
 const entries=new Map();
 for(const item of items){
  recognized(item,itemFields,['category']);
  for(const child of item.children)passiveField(child);
  const id=literal(one(item,'guid'),LIMIT.identifier),label=literal(one(item,'title'),LIMIT.title),date=dateOf(one(item,'pubDate',false));
  for(const key of ['link','description','author','comments','enclosure','source'])one(item,key,false);
  if(entries.has(id))throw fail();entries.set(id,{title:label,date});
 }
 return {title,link,entries};
}
export function compareRssSnapshots(before,after){
 const a=feed(before),b=feed(after);
 // User must explicitly attest same publication separately in the UI.
 // Exact recorded title/link agreement is not verified source identity.
 if(a.title!==b.title||a.link!==b.link)throw Error('The supplied channel title or link does not match.');
 const result={channelTitle:a.title,beforeCount:a.entries.size,afterCount:b.entries.size,newlyListed:[],noLongerListed:[],changed:[],unchanged:[],indeterminate:[]};
 for(const [id,x] of a.entries){
  const y=b.entries.get(id);
  if(!y){result.noLongerListed.push(x);continue;}
  const changes=[];
  if(x.title!==y.title)changes.push('title');
  const unknown=x.date.state==='unavailable'||y.date.state==='unavailable';
  if(!unknown&&(x.date.state!==y.date.state||x.date.value!==y.date.value))changes.push('reported date metadata');
  if(changes.length)result.changed.push({before:x,after:y,fields:changes,dateIndeterminate:unknown});
  else if(unknown)result.indeterminate.push({before:x,after:y});
  else result.unchanged.push(y);
 }
 for(const [id,y] of b.entries)if(!a.entries.has(id))result.newlyListed.push(y);
 // No identifiers, source links, description/HTML or raw date literal escape.
 return result;
}
