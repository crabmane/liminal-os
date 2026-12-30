// Names for the controls of records that may share a title. A name is made of data that does not
// change while its record exists: the title, and only where two share it a short mark from the
// record's own id. Never a number by position, which would pass a name to another record when one
// is removed. A name is compared the way it is heard (case, runs of spaces and the Unicode form of
// a letter ignored), against the page's own fixed control names too.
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

// A name for every record of a list, by id. forms is as in namer; mark is what tells a record from
// another of its title. Should two marks of one title be alike, the whole ids are used.
export function nameAll(items,{id=x=>x.id,label=x=>x.title,mark=x=>String(id(x)).slice(0,6),reserved=[],forms=()=>[]}={}){
  const base=x=>String(label(x)).replace(/\s+/g,' ').trim(), said=name=>[name,...forms(name)].map(heard);
  const count=keys=>{const n=new Map();for(const k of keys)n.set(k,(n.get(k)??0)+1);return n;};
  const fixed=new Set(reserved.map(heard)), uses=count(items.flatMap(x=>[...new Set(said(base(x)))]));
  const shared=x=>said(base(x)).some(n=>fixed.has(n)||uses.get(n)>1);
  const marks=count(items.map(x=>heard(base(x)+' '+mark(x))));
  const full=x=>base(x)+' ('+(marks.get(heard(base(x)+' '+mark(x)))>1?id(x):mark(x))+')';
  // Plain names go first, so a title that happens to read like a marked one does not move them.
  const give=namer(reserved,forms), names=new Map();
  const order=[...items].sort((a,b)=>(shared(a)-shared(b))||(String(id(a))<String(id(b))?-1:1));
  for(const x of order)names.set(id(x),give(shared(x)?full(x):base(x)));
  return names;
}

// Gives a control the name it is heard by when its visible words are not enough to tell it from
// another. The name should start with those words.
export function heardAs(control,name){control.setAttribute('aria-label',name);return control;}
