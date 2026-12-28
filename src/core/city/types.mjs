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
  system_dashboard: T('System Dashboard', 'glass', 8, panel('desktop'), 'The station desktop: every app in one launcher.'),
  city_hall: T('City Hall', 'hall', 5, panel('city'), 'The city directory, layout tools and saved layouts.'),
  notification_center: T('Notification Center', 'brutalist', 4, panel('station'), 'Quests, focus, commands, recorded activity, opening hours and notices: the Station Board.', { live: 'approvals' }),
  user_settings: T('User Settings', 'brutalist', 4, panel('settings'), 'Comfort, display, keys and sound.'),
  search_terminal: T('Global Search Terminal', 'kiosk', 1, action('finder'), 'Find an app, district, building or crew member.'),
  city_map: T('City Map', 'kiosk', 1, action('map'), 'The whole city from above.'),
  // Enterprise District
  org_hq: T('Company Headquarters', 'tower', 18, panel('hq'), 'The headquarters of one organization (one world).', { binds: 'org' }),
  department_office: T('Department Office', 'brutalist', 6, panel('command'), 'One department and its agents.', { binds: 'department' }),
  hr_department: T('HR Department', 'brutalist', 6, panel('hr'), 'Hire sub-agents, review assignments or bring a former hire back.'),
  operations_center: T('Operations Center', 'glass', 9, panel('automation'), 'Agent workflows the harness runs: schedules, retries and approvals.', { live: 'workflows' }),
  workflow_hall: T('Workflow Hall', 'hall', 4, panel('workflows'), 'Your saved workflows.'),
  planning_rooms: T('Planning Rooms', 'glass', 5, panel('graphs'), 'Workflow graphs: plan, preview and replay.'),
  treasury: T('Treasury', 'brutalist', 7, panel('treasury'), 'Budgets, usage and costs.'),
  marketing_agency: T('Marketing Agency', 'studio', 5, panel('marketing'), 'Campaigns and content.'),
  customer_service: T('Customer Service Center', 'glass', 4, panel('crm'), 'Customer records and follow-ups.'),
  executive_suite: T('Executive Approval Office', 'tower', 12, panel('approvals'), 'Approval queue and autonomy levels.'),
  training_academy: T('AI Training Academy', 'lab', 4, panel('academy'), 'Instructions, corrections and evaluations.'),
  // Agent District
  staff_tower: T('Staff Tower', 'tower', 14, panel('staff'), 'Crew profiles and local tools.'),
  recruitment_center: T('Recruitment Center', 'glass', 3, panel('hr'), 'Hire a new sub-agent.'),
  agent_office: T('Agent Office', 'brutalist', 3, panel('office'), 'One agent\'s office terminal.', { binds: 'agent' }),
  agent_apartment: T('Agent Apartment', 'apartment', 4, panel('crew'), 'Where an agent is drawn when it has nothing open. Off-duty life is a simulation.', { binds: 'agent' }),
  customization_shop: T('Customization Shop', 'shop', 2, panel('command'), 'Change an agent\'s name, avatar and profession.'),
  team_hq: T('Team Headquarters', 'brutalist', 5, panel('crew'), 'Review pairings from real completed reviews.'),
  activity_board: T('Agent Activity Board', 'kiosk', 1, panel('command'), 'What every agent is doing now, from recorded events.', { live: 'agents' }),
  // Research District
  research_lab: T('AI Research Laboratory', 'lab', 6, panel('research'), 'Research programs and their evidence.'),
  research_terminals: T('Research Terminals', 'lab', 3, panel('scout'), 'Scout tools.'),
  document_analysis: T('Document Analysis Facility', 'archive', 4, panel('memory'), 'Ingest and search documents with their sources.'),
  model_testing: T('Model Testing Rooms', 'lab', 3, panel('lab'), 'Repositories, diffs and the checks agents may run.'),
  project_office: T('Project Office', 'brutalist', 4, panel('command'), 'One project and its tasks.', { binds: 'project' }),
  // Memory District
  infinite_library: T('Infinite Library', 'archive', 9, panel('memory'), 'Colony memory: search, edit and export, with sources.', { live: 'memories' }),
  memory_bank: T('Memory Storage Bank', 'archive', 6, panel('memory'), 'Stored memories by layer.'),
  archive_warehouse: T('Archive Warehouse', 'warehouse', 3, panel('maintenance'), 'Verified backups of this world.'),
  conversation_archive: T('Conversation Archive', 'archive', 4, panel('chat'), 'Crew conversations kept on this device.'),
  knowledge_graph_room: T('Knowledge Graph Room', 'glass', 3, panel('library'), 'Knowledge laid out as a graph.'),
  document_vault: T('Document Vault', 'brutalist', 2, panel('memory'), 'Documents kept with their versions.'),
  // Technology District
  data_center: T('Data Center', 'datacenter', 3, panel('server'), 'Measured memory, load and app processes on this device.', { live: 'telemetry' }),
  network_operations: T('Network Operations Center', 'glass', 5, panel('relay'), 'Worker machines linked to this colony.', { live: 'workers' }),
  inference_facility: T('Local Inference Facility', 'datacenter', 4, panel('server'), 'Tokens and model time recorded for this world.', { live: 'usage' }),
  gpu_room: T('GPU Monitoring Room', 'datacenter', 2, panel('server'), 'Graphics hardware readings. Unknown where the device reports none.', { live: 'telemetry' }),
  cybersecurity_hq: T('Cybersecurity Headquarters', 'brutalist', 8, panel('approvals'), 'Permissions, approvals and the audit trail.'),
  dev_studio: T('Software Development Studio', 'studio', 5, panel('lab'), 'Each project\'s repository and checks.'),
  diagnostics_lab: T('System Diagnostics Laboratory', 'lab', 3, panel('staff'), 'Tool discovery and transcript diagnosis.'),
  // Creative District
  design_studio: T('Design Studio', 'studio', 5, panel('layout'), 'Furnish and theme rooms in the Layout Studio.'),
  asset_library: T('Asset Library', 'archive', 3, panel('ecosystem'), 'The Ecosystem Wing.'),
  media_studio: T('Media Production Studio', 'studio', 6, panel('studio'), 'Image, video and audio production.'),
  publishing_office: T('Publishing Office', 'brutalist', 4, panel('workflows'), 'Release drafts and exports.'),
  // Commercial District
  plugin_marketplace: T('Plugin Marketplace', 'mall', 3, panel('market'), 'Plugins: sandboxed tools, professions, templates and themes.', { live: 'plugins' }),
  app_storefront: T('Application Storefront', 'shop', 2, panel('market'), 'One installed plugin.', { binds: 'plugin' }),
  ecosystem_wing: T('Ecosystem Wing', 'mall', 2, panel('ecosystem'), 'Community manifests and rooms.'),
  customization_store: T('Customization Store', 'shop', 2, panel('settings'), 'Themes, comfort and display.'),
  // Residential District
  user_home: T('Your Home Office', 'house', 2, panel('desktop'), 'Your own desk: the station desktop.'),
  private_library: T('Private Library', 'house', 2, panel('memory'), 'Your memories and documents.'),
  // Entertainment District (optional, apart from work)
  arcade: T('Arcade', 'venue', 2, action('room', 'arcade'), 'The Arcade QA floor in the local view.'),
  colony_commons: T('Colony Commons', 'venue', 3, panel('colony'), 'The colony simulation, labelled as a game.'),
  cinema: T('Cinema', 'venue', 3, panel('case'), 'Replays the optional case scene. Fiction.', { fiction: true }),
  // Transit District
  central_station: T('Central Station', 'station', 3, action('travel'), 'Fast travel to any district.'),
  world_terminal: T('World Terminal', 'station', 2, panel('worlds'), 'The world directory: every world on this device.'),
  relay_tower: T('Relay Tower', 'tower', 10, panel('relay'), 'Links to worker machines.'),
  travel_terminal: T('Fast-Travel Terminal', 'kiosk', 1, action('travel'), 'Fast travel to any district.'),
  // The Forgotten District (optional fiction)
  midnight_bureau: T('Midnight Bureau', 'abandoned', 6, panel('case'), 'The optional casebook. Fiction: it changes no real record.', { fiction: true }),
  expansion_gate: T('Expansion Gate', 'station', 2, panel('expansion'), 'A generated expansion wing of the colony, past one of the four gates. Colony simulation.'),
  passage_gate: T('Passage Gate', 'abandoned', 2, action('room', 'passage'), 'Generated wings past the gate, in the local view.'),
  // Scenery: no app behind it, and it says so.
  scenery: T('Scenery', 'abandoned', 4, null, 'Scenery. Nothing runs here.', { scenery: true }),
  vacant: T('Vacant building', 'brutalist', 4, null, 'No app is assigned to this building.', { vacant: true }),
});

export const typeOf = (id) => (Object.hasOwn(TYPES, id) ? TYPES[id] : null);
// What a building opens. An explicit assignment made by the owner wins over the type's default.
export function opensOf(building) {
  if (building.app !== undefined) return building.app;
  return typeOf(building.type)?.opens ?? null;
}
