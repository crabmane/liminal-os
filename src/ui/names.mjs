// Names for the controls of records that may share a title. Two rules keep a name pointing at one
// record: records are numbered in the order they were made, so archiving one or adding a newer
// one never moves a name to another record; and a name is compared the way it is heard (case,
// runs of spaces and the Unicode form of a letter ignored), against the page's own fixed control
// names too.
const heard=s=>String(s).normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();

// Gives each label a name no earlier label and no reserved name has. forms(name) lists every
// control name the page writes with a name ("Remove X", "Remove X for good"): a name is given
// only when none of those is taken either, so a control of one record is never called like a
// control of another, or like a fixed one.
export function namer(reserved=[],forms=()=>[]){
  const taken=new Set(reserved.map(heard));
  return label=>{
    const base=String(label).replace(/\s+/g,' ').trim();
    for(let i=1;;i++){
      const name=i===1?base:base+' ('+i+')', all=[name,...forms(name)].map(heard);
      if(all.some(n=>taken.has(n)))continue;
      for(const n of all)taken.add(n);
      return name;
    }
  };
}

// A name for every record of a list, by id. Pass every record the screen can show (the archived
// and retired ones too), or a name would move when one of them changes lists.
export function nameAll(items,{id=x=>x.id,label=x=>x.title,made=x=>x.createdAt,reserved=[],forms}={}){
  const give=namer(reserved,forms), names=new Map();
  const order=[...items].sort((a,b)=>(made(a)-made(b))||(String(id(a))<String(id(b))?-1:1));
  for(const x of order)names.set(id(x),give(label(x)));
  return names;
}
