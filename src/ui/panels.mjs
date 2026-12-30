// Every panel of the console, once. The captions, the station desktop, its saved pins (display.js
// reads the ids from here) and the Station Finder are all made from this list. To add a panel, add one
// line below. Its panel function goes in the modules map in app.mjs, a district gives it a door
// (colony-map.mjs), and a named building opens it (src/core/city/looks.mjs and types.mjs):
//   [id, short code, group, label, rest of the caption, one true sentence, extra search words]
// A group of null keeps it off the desktop, so it cannot be pinned; the finder still finds it.
// No imports here: display.js loads this file with require().
export const GROUPS = Object.freeze(['Work', 'Business', 'Knowledge & people', 'System', 'Places & fiction']);
const [WORK, BUSINESS, PEOPLE, SYSTEM, PLACES] = GROUPS;
export const PANELS = Object.freeze([
  ['command', 'CMD', WORK, 'Command Mode', 'AI agents', 'Review agents, queue tasks and approve exact writes.'],
  ['office', 'OFF', WORK, 'Employee Office', 'task and memory terminal', 'An assigned employee’s recorded work, budget and reports.'],
  ['automation', 'AUT', WORK, 'Automation Plant', 'agent workflows', 'Manage real agent workflows and schedules.'],
  ['workflows', 'BOX', WORK, 'Workflow Stockroom', '', 'Open the existing sample workflow stockroom.'],
  ['graphs', 'GPH', WORK, 'Workflow Graph', '', 'Build and inspect the existing workflow graph.'],
  ['lab', 'LAB', WORK, 'Engineering Lab', 'repositories and checks', 'Repositories, check evidence and local development tools.'],
  ['approvals', 'APR', WORK, 'Approval Office', '', 'Approve or deny what waits for you, and see what was decided.', 'approvals'],
  ['hq', 'HQ', BUSINESS, 'Executive Headquarters', '', 'Record your organization’s objectives, products and policies. Nothing here starts work.', 'organization'],
  ['planning', 'PLN', BUSINESS, 'Planning Room', '', 'Break objectives into steps that become real agent tasks when you start them.', 'plans'],
  ['crm', 'CRM', BUSINESS, 'Sales Floor', '', 'Your own record of contacts. Nothing here sends them anything.', 'customers contacts'],
  ['campaigns', 'CMP', BUSINESS, 'Campaign Desk', '', 'Plan campaigns and approve wording. Nothing here publishes.', 'campaigns marketing'],
  ['web', 'WEB', BUSINESS, 'Web Studio', '', 'Build a website from files, check it, and approve exactly what you looked at. Nothing here is put online.', 'websites pages'],
  ['studio', 'MED', BUSINESS, 'Media Studio', '', 'Write scripts, storyboards and subtitles, and keep image, video and audio files with their approvals. Nothing here is published.', 'media video images audio productions'],
  ['ledger', 'LDG', BUSINESS, 'Ledger', '', 'Your own record of money in and out. Nothing here pays or charges.', 'revenue expenses'],
  ['treasury', 'TRS', BUSINESS, 'Treasury', '', 'Recorded model token use and your limits that pause work. No money amounts.', 'budget'],
  ['memory', 'MEM', PEOPLE, 'Memory Archive', 'colony memory', 'Search saved memory and inspect its source and versions.'],
  ['library', 'LIB', PEOPLE, 'Knowledge Library', '', 'Keep the documents your agents may read, shelf by shelf.', 'documents'],
  ['academy', 'ACA', PEOPLE, 'Training Academy', '', 'Write standing instructions later tasks are given to read. No model is trained.'],
  ['research', 'RES', PEOPLE, 'Research Lab', 'synthetic experiments', 'Run the existing synthetic colony experiments (simulation).'],
  ['models', 'MDL', PEOPLE, 'Model Lab', '', 'Choose each agent’s model and fallbacks, and check they can be reached.', 'models'],
  ['hr', 'HR', PEOPLE, 'HR Department', '', 'Recruit and manage employee records.'],
  ['staff', 'STF', PEOPLE, 'Staff Tower', '', 'Manage the station’s staff and recorded sessions.'],
  ['crew', 'CREW', PEOPLE, 'Crew Quarters', 'pairings and off-duty life', 'Manage pairings and view fictional off-duty life.'],
  ['chat', 'CHAT', PEOPLE, 'Crew chat', '', 'Talk with a crew member through a model you approve for each message.'],
  ['station', 'STN', SYSTEM, 'Station Board', 'quests, focus, commands, activity, hours, notices', 'Quests, focus, commands, activity, hours and notices from recorded events.'],
  ['server', 'SRV', SYSTEM, 'Server Room', 'this device', 'Inspect this device’s real resource readings.'],
  ['comms', 'COM', SYSTEM, 'Communications Center', '', 'Let an outside AI program read what you choose, and see what it suggests. Nothing it suggests happens until you approve it.', 'mcp connections integrations clients'],
  ['market', 'PKG', SYSTEM, 'Plugin Store', 'plugins', 'Review and manage the existing plugin catalog.'],
  ['relay', 'RLY', SYSTEM, 'Relay Tower', 'worker machines', 'Review worker machines and their connection scope.'],
  ['scout', 'SCT', SYSTEM, 'Scout tools', 'context, budget, skills, patrol, watchtower', 'Inspect context, budgets, skills and monitors. Nothing here is saved.'],
  ['settings', 'CFG', SYSTEM, 'Comfort and display', '', 'Dream Radio, display, accessibility and presence settings.', 'settings'],
  ['updates', 'UPD', SYSTEM, 'System Update Center', 'manual releases', 'Manually check public stable releases and verify a selected archive.', 'version upgrade checksum'],
  ['maintenance', 'MNT', SYSTEM, 'Maintenance', '', 'See how this world and this computer are doing, and repair.', 'health repair diagnostics'],
  ['timemachine', 'BKP', SYSTEM, 'Time Machine', 'backups of this world', 'Make, check and bring back this app’s own copies of this world.', 'backup restore snapshot'],
  ['security', 'SEC', SYSTEM, 'Security Center', '', 'See who may do what, what was connected to, and look for secrets in a project.', 'secrets privacy network'],
  ['home', 'HOME', PLACES, 'Your room', '', 'Your own private room, in 2D or 3D, with a PC to reach your agents.', 'bedroom furniture desk pc'],
  ['city', 'CITY', PLACES, 'City Hall', 'the Infinite City', 'Walk or manage the city view of this app. Scenery is labelled.'],
  ['worlds', 'WLD', PLACES, 'World Directory', '', 'Manage and switch local worlds.'],
  ['layout', 'FIT', PLACES, 'Layout Studio', '', 'Fit out rooms within the current local floor.'],
  ['ecosystem', 'ECO', PLACES, 'Ecosystem Wing', '', 'Open the existing ecosystem and integration tools.'],
  ['colony', 'SIM', PLACES, 'Colony', 'simulation', 'Inspect colony resources and routines (simulation).'],
  ['case', 'CASE', PLACES, 'Casebook', 'the missing Platform 13 (fiction)', 'Read and investigate the optional fictional mystery.'],
  ['expansion', 'EXP', null, 'Expansion wing', 'colony simulation', 'Survey and fit out wings entered from a station gate (colony simulation).'],
  ['desktop', 'DSK', null, 'Station desktop', 'application launcher', 'Open and pin the station’s applications.'],
].map(([id, code, group, label, rest, description, words = '']) => Object.freeze({
  id, code, group, label, description, words, caption: rest ? label + ' · ' + rest : label,
})));
export const panelCaptions = Object.freeze(Object.fromEntries(PANELS.map(p => [p.id, p.caption])));
export const DESKTOP_GROUPS = Object.freeze(GROUPS.map(name =>
  Object.freeze({ name, entries: Object.freeze(PANELS.filter(p => p.group === name)) })));
export const DESKTOP_APP_IDS = Object.freeze(DESKTOP_GROUPS.flatMap(g => g.entries.map(e => e.id)));
