// Off-duty routines: where an agent with no open task is drawn, and what the card says they are
// doing there. A simulation over the device clock. It is shown only while an agent is idle and is
// never consulted when work starts: a task or workflow runs at once wherever the avatar is drawn.
const freeze=Object.freeze;
export const SLOTS=freeze(['morning','afternoon','evening','night']);
export function slotAt(hour){
  const h=Number.isInteger(hour)?((hour%24)+24)%24:12;
  return h>=6&&h<12?'morning':h>=12&&h<18?'afternoon':h>=18&&h<22?'evening':'night';
}
const R=(morning,afternoon,evening,night)=>freeze({morning:freeze(morning),afternoon:freeze(afternoon),evening:freeze(evening),night:freeze(night)});
const HOME_NIGHT=['residential','Asleep at home'];
// The three starter agents of the world design, by name.
const NAMED=freeze({
  june:R(['mall','Hunting old shop directories along the Infinite Mall'],['archive','Filing the day’s directories in the Archive'],['residential','At home, comparing two directories of the same floor'],HOME_NIGHT),
  kit:R(['hypernet','Sketching platforms at the Hypernet Transit Hub'],['engineering','Building a tiny train station at the workbench'],['residential','At home, painting a tiny signal box'],HOME_NIGHT),
  moss:R(['residential','Asleep at home after the night round'],['residential','At home, reading garden notes'],['botanical','Watering the conservatory beds'],['botanical','Tending the night-blooming flowers']),
});
// Everyone else, by profession.
const BY_PROFESSION=freeze({
  Architect:R(['nexus','Walking the Nexus plaza with a sketchbook'],['dreamscape','Looking over the Dreamscape gardens'],['residential','At home, redrawing a floor plan'],HOME_NIGHT),
  Engineer:R(['engineering','Tidying the workbench'],['hypernet','Watching the trains come in'],['residential','At home, mending a lamp'],HOME_NIGHT),
  Oracle:R(['observatory','Reading the morning sky log'],['archive','Browsing the Archive stacks'],['residential','At home with a pot of tea'],['observatory','Stargazing from the Observatory steps']),
  Sentinel:R(['residential','Asleep at home after the night round'],['residential','At home, oiling the lantern'],['midnight','Walking the Midnight District rounds'],['midnight','Keeping the night watch']),
  Archivist:R(['archive','Shelving returns in the Archive'],['mall','Browsing the Infinite Mall bookstalls'],['residential','At home, labelling boxes'],HOME_NIGHT),
  Caretaker:R(['botanical','Watering the glasshouse beds'],['residential','Sweeping the pool courtyard'],['residential','At home, sorting seeds'],HOME_NIGHT),
});
const OTHER=R(['residential','At home, having breakfast'],['nexus','Out for a walk around the Nexus'],['residential','At home for the evening'],HOME_NIGHT);
// {district, doing, slot} for a crew member at an hour of the device clock (0 to 23).
export function routineFor(member,hour){
  const slot=slotAt(hour), name=String(member?.name??member?.label??'').trim().toLowerCase();
  const table=Object.hasOwn(NAMED,name)?NAMED[name]:Object.hasOwn(BY_PROFESSION,member?.profession??'')?BY_PROFESSION[member.profession]:OTHER;
  return {district:table[slot][0],doing:table[slot][1],slot};
}
