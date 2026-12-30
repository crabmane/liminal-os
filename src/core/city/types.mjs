// Building types of the Infinite City. A type says what a building is and which real part of the app
// it opens. `opens` is either { panel } (a panel the window already has) or { action } (finder, map,
// travel, room). A type whose panel is not in the running app yet is shown as "not built yet" and
// opens nothing: a building is a way in, never a fake capability.
const T = (label, style, floors, opens, about, extra = {}) => Object.freeze({ label, style, floors, opens: opens ? Object.freeze(opens) : null, about, ...extra });
const panel = (id) => ({ panel: id });
const action = (id, arg = null) => ({ action: id, arg });

export const STYLES = Object.freeze(['tower', 'brutalist', 'glass', 'hall', 'archive', 'datacenter', 'lab', 'studio',
  'mall', 'shop', 'apartment', 'house', 'station', 'garage', 'venue', 'hotel', 'abandoned', 'warehouse', 'kiosk']);

export const TYPES = Object.freeze({
  // Central District
  admin_tower: T('Central Administration Tower', 'tower', 24, panel('command'), 'Your AI agents, projects, tasks and approvals (Command Mode).', { live: 'tasks' }),
  system_dashboard: T('System Dashboard', 'glass', 8, panel('desktop'), 'The station desktop: every app in one launcher.', { live: 'tasks' }),
  city_hall: T('City Hall', 'hall', 5, panel('city'), 'The city directory, layout tools and saved layouts.'),
  notification_center: T('Notification Center', 'brutalist', 4, panel('station'), 'Quests, focus, commands, recorded activity, opening hours and notices: the Station Board.', { live: 'approvals' }),
  user_settings: T('User Settings', 'brutalist', 4, panel('settings'), 'Comfort, display, keys and sound.'),
  search_terminal: T('Global Search Terminal', 'kiosk', 1, action('finder'), 'Find an app, district, building or crew member.'),
  city_map: T('City Map', 'kiosk', 1, action('map'), 'The whole city from above.'),
  // Enterprise District
  org_hq: T('Company Headquarters', 'tower', 18, panel('hq'), 'The headquarters of one organization (one world).', { binds: 'org', live: 'agents' }),
  department_office: T('Department Office', 'brutalist', 6, panel('command'), 'Stands for one department and opens Command Mode.', { binds: 'department', live: 'agents' }),
  hr_department: T('HR Department', 'brutalist', 6, panel('hr'), 'Hire sub-agents, review assignments or bring a former hire back.', { live: 'agents' }),
  operations_center: T('Operations Center', 'glass', 9, panel('automation'), 'Agent workflows the harness runs: schedules, retries and approvals.', { live: 'tasks' }),
  workflow_hall: T('Workflow Hall', 'hall', 4, panel('graphs'), 'Workflow graphs: plan, preview and replay.', { live: 'tasks' }),
  planning_rooms: T('Planning Rooms', 'glass', 5, panel('planning'), 'Plans: an objective in ordered steps that become real tasks.', { live: 'tasks' }),
  treasury: T('Treasury', 'brutalist', 7, panel('treasury'), 'Token budgets, spending limits and recorded use.'),
  marketing_agency: T('Marketing Agency', 'studio', 5, panel('campaigns'), 'Campaigns and their pieces. Nothing is published from the app.'),
  ledger_office: T('Ledger Office', 'brutalist', 3, panel('ledger'), 'The organization\'s own entries of money in and out, and an estimate of model cost from your prices.'),
  web_studio: T('Web Studio', 'studio', 4, panel('web'), 'Websites as folders of files: checked, drawn with scripts off, and approved as exactly those files. Nothing is published.'),
  customer_service: T('Customer Service Center', 'glass', 4, panel('crm'), 'The organization\'s own contacts and follow-ups. Nothing is sent to a contact.'),
  executive_suite: T('Executive Approval Office', 'tower', 12, panel('approvals'), 'The approval queue, with the autonomy level of each agent asking.', { live: 'approvals' }),
  training_academy: T('AI Training Academy', 'lab', 4, panel('academy'), 'Standing instructions and corrections from reviews.', { live: 'agents' }),
  // Agent District
  staff_tower: T('Staff Tower', 'tower', 14, panel('staff'), 'Crew profiles and local tools.', { live: 'agents' }),
  recruitment_center: T('Recruitment Center', 'glass', 3, panel('hr'), 'Hire a new sub-agent.', { live: 'agents' }),
  agent_office: T('Agent Office', 'brutalist', 3, panel('office'), 'Stands for one agent and opens the Employee Office, which shows whoever is assigned to that desk.', { binds: 'agent', live: 'agents' }),
  agent_apartment: T('Agent Apartment', 'apartment', 4, panel('crew'), 'Where an agent is drawn when it has nothing open. Off-duty life is a simulation.', { binds: 'agent', live: 'agents' }),
  customization_shop: T('Customization Shop', 'shop', 2, panel('command'), 'Change an agent\'s look and department in Command Mode.'),
  team_hq: T('Team Headquarters', 'brutalist', 5, panel('crew'), 'Review pairings from real completed reviews.', { live: 'agents' }),
  activity_board: T('Agent Activity Board', 'kiosk', 1, panel('command'), 'What every agent is doing now, from recorded events.', { live: 'tasks' }),
  // Research District
  research_lab: T('AI Research Laboratory', 'lab', 6, panel('research'), 'Research programs and their evidence.', { live: 'projects' }),
  research_terminals: T('Research Terminals', 'lab', 3, panel('scout'), 'Scout tools.', { live: 'projects' }),
  document_analysis: T('Document Analysis Facility', 'archive', 4, panel('memory'), 'Ingest and search documents with their sources.', { live: 'memory' }),
  model_testing: T('Model Testing Rooms', 'lab', 3, panel('models'), 'Each agent\'s model, its fallbacks and a reachability check.'),
  project_office: T('Project Office', 'brutalist', 4, panel('command'), 'Stands for one project and opens Command Mode.', { binds: 'project', live: 'projects' }),
  // Memory District
  infinite_library: T('Infinite Library', 'archive', 9, panel('memory'), 'Colony memory: search, edit and export, with sources.', { live: 'memory' }),
  memory_bank: T('Memory Storage Bank', 'archive', 6, panel('memory'), 'Stored memories by layer.', { live: 'memory' }),
  archive_warehouse: T('Archive Warehouse', 'warehouse', 3, panel('timemachine'), 'This app’s backups of this world: make, check and bring back.', { live: 'backups' }),
  conversation_archive: T('Conversation Archive', 'archive', 4, panel('chat'), 'Crew conversations kept on this device.', { live: 'memory' }),
  knowledge_graph_room: T('Knowledge Graph Room', 'glass', 3, panel('library'), 'The Knowledge Library: filed documents, their revisions and the memories tasks were given.', { live: 'memory' }),
  document_vault: T('Document Vault', 'brutalist', 2, panel('memory'), 'Filed documents, saved as memories with their earlier versions.', { live: 'memory' }),
  // Technology District
  data_center: T('Data Center', 'datacenter', 3, panel('server'), 'Measured memory, load and app processes on this device.', { live: 'machine' }),
  network_operations: T('Network Operations Center', 'glass', 5, panel('relay'), 'Worker machines linked to this colony.', { live: 'relay' }),
  inference_facility: T('Local Inference Facility', 'datacenter', 4, panel('server'), 'Tokens and model time recorded for this world’s tasks, on this computer or another. Scripted (not AI) steps are not counted.', { live: 'inference' }),
  gpu_room: T('GPU Monitoring Room', 'datacenter', 2, panel('server'), 'Graphics cards, their memory and memory in use where the driver reports them.', { live: 'graphics' }),
  cybersecurity_hq: T('Cybersecurity Headquarters', 'brutalist', 8, panel('security'), 'Alerts, who may do what, connections and secret scans.', { live: 'approvals' }),
  dev_studio: T('Software Development Studio', 'studio', 5, panel('lab'), 'Each project\'s repository and checks.', { live: 'lab' }),
  communications_center: T('Communications Center', 'glass', 4, panel('comms'), 'Outside AI clients, what they did, and the register of connections.'),
  diagnostics_lab: T('System Diagnostics Laboratory', 'lab', 3, panel('maintenance'), 'Health checks of this world and this computer, and the repairs on offer.'),
  // Creative District
  design_studio: T('Design Studio', 'studio', 5, panel('layout'), 'Furnish rooms in the Layout Studio.'),
  asset_library: T('Asset Library', 'archive', 3, panel('ecosystem'), 'The Ecosystem Wing.'),
  media_studio: T('Media Production Studio', 'studio', 6, panel('studio'), 'Scripts, storyboards, subtitles and media files, each approved by you. Nothing is generated here.'),
  publishing_office: T('Publishing Office', 'brutalist', 4, panel('workflows'), 'Release drafts and exports.', { live: 'tasks' }),
  // Commercial District
  plugin_marketplace: T('Plugin Marketplace', 'mall', 3, panel('market'), 'Plugins: sandboxed tools, professions, templates and themes.', { live: 'plugins' }),
  app_storefront: T('Application Storefront', 'shop', 2, panel('market'), 'Stands for one installed plugin and opens the Plugin Store.', { binds: 'plugin', live: 'plugins' }),
  ecosystem_wing: T('Ecosystem Wing', 'mall', 2, panel('ecosystem'), 'Community manifests and rooms.', { live: 'plugins' }),
  customization_store: T('Customization Store', 'shop', 2, panel('settings'), 'Comfort, display, keys and sound.'),
  // Residential District
  user_home: T('Your Home', 'house', 2, panel('home'), 'Your own room: furnish it as you like and use the PC in it.'),
  private_library: T('Private Library', 'house', 2, panel('memory'), 'Your memories and documents.', { live: 'memory' }),
  // Entertainment District (optional, apart from work)
  arcade: T('Arcade', 'venue', 2, action('room', 'arcade'), 'The Arcade QA floor in the local view.'),
  colony_commons: T('Colony Commons', 'venue', 3, panel('colony'), 'The colony simulation, labelled as a game.'),
  cinema: T('Cinema', 'venue', 3, panel('case'), 'Replays the optional case scene. Fiction.', { fiction: true }),
  // Transit District
  central_station: T('Central Station', 'station', 3, action('travel'), 'Fast travel to any district.'),
  world_terminal: T('World Terminal', 'station', 2, panel('worlds'), 'The world directory: every world on this device.'),
  relay_tower: T('Relay Tower', 'tower', 10, panel('relay'), 'Links to worker machines.', { live: 'relay' }),
  travel_terminal: T('Fast-Travel Terminal', 'kiosk', 1, action('travel'), 'Fast travel to any district.'),
  // The Forgotten District (optional fiction)
  midnight_bureau: T('Midnight Bureau', 'abandoned', 6, panel('case'), 'The optional casebook. Fiction: it changes no real record.', { fiction: true }),
  expansion_gate: T('Expansion Gate', 'station', 2, panel('expansion'), 'A generated expansion wing of the colony, past one of the four gates. Colony simulation.'),
  passage_gate: T('Passage Gate', 'abandoned', 2, action('room', 'passage'), 'Generated wings past the gate, in the local view.'),
  // Scenery: no app behind it, and it says so.
  scenery: T('Scenery', 'abandoned', 4, null, 'Scenery. Nothing runs here.', { scenery: true }),
  vacant: T('Vacant building', 'brutalist', 4, null, 'No app is assigned to this building.', { vacant: true }),
});

// Building types that plugins add: data only, known for as long as the plugin is switched on.
// Each process that reads the contract is told the current list (setPluginTypes).
export const PLUGIN_TYPE = /^plugin\.[a-z][a-z0-9-]{0,29}\.[a-z][a-z0-9-]{0,29}$/;
const added = new Map();
export function setPluginTypes(list = []) { added.clear(); for (const t of list) if (t && PLUGIN_TYPE.test(t.id)) added.set(t.id, Object.freeze({ ...t })); }
export const pluginTypes = () => [...added.entries()].map(([id, t]) => ({ id, ...t }));
export const typeOf = (id) => (Object.hasOwn(TYPES, id) ? TYPES[id] : added.get(id) ?? null);
// What a building opens. An explicit assignment made by the owner wins over the type's default.
export function opensOf(building) {
  if (building.app !== undefined) return building.app;
  return typeOf(building.type)?.opens ?? null;
}
