// Names for the controls of records that may share a title. Two rules keep a name pointing at one
// record: records are numbered in the order they were made, so archiving one or adding a newer
// one never moves a name to another record; and a name is compared the way it is heard (case and
// runs of spaces ignored), against the page's own fixed control names too.
const heard=s=>String(s).replace(/\s+/g,' ').trim().toLowerCase();

// Gives each label a name no earlier label and no reserved name has.
export function namer(reserved=[]){
  const taken=new Set(reserved.map(heard));
  return label=>{
    const base=String(label).replace(/\s+/g,' ').trim();
    let name=base;
    for(let i=2;taken.has(heard(name));i++)name=base+' ('+i+')';
    taken.add(heard(name));
    return name;
  };
}

// A name for every record of a list, by id. Pass every record the screen can show (the archived
// and retired ones too), or a name would move when one of them changes lists.
export function nameAll(items,{id=x=>x.id,label=x=>x.title,made=x=>x.createdAt,reserved=[]}={}){
  const give=namer(reserved), names=new Map();
  const order=[...items].sort((a,b)=>(made(a)-made(b))||(String(id(a))<String(id(b))?-1:1));
  for(const x of order)names.set(id(x),give(label(x)));
  return names;
}
