# The Infinite City: districts

Written by `node scripts/city-contract.js` from `src/core/city`; `npm test` fails if this file falls behind it.

The city is a grid of 64 m blocks. Each of the twelve districts is 3 by 3 blocks, laid out 4 districts wide and 3 deep, with the Central plaza at the origin. North is up.

| | West | | | East |
| --- | --- | --- | --- | --- |
| North | 12 Forgotten | 05 Memory | 04 Research | 06 Technology |
| Middle | 03 Agent | 01 Central | 02 Enterprise | 07 Creative |
| South | 09 Residential | 11 Transit | 08 Commercial | 10 Entertainment |

Past these twelve the city goes on: every further district has a stable id (`outer_<dx>_<dz>`) and a zone drawn from the seed.

A building either opens a real part of the app, or says why it does not. "Not built yet" means the screen belongs to work that has not landed in this version.

## 01 Central District

The city hub: administration, the dashboard, city hall, notifications, search, settings and the map. Stable id `central`; zone `civic`; on the colony map it is the nexus district.

| Building | Id | Opens |
| --- | --- | --- |
| Notification Center | `central.notification-center` | the Station Board (`station`) |
| Central Administration Tower | `central.admin-tower` | Command Mode (`command`) |
| User Settings | `central.user-settings` | Comfort and display (`settings`) |
| City Hall | `central.city-hall` | City Hall (`city`) |
| Global Search Terminal | `central.search-terminal` | the Station Finder |
| City Map | `central.city-map` | the city map |
| System Dashboard | `central.system-dashboard` | the Station desktop (`desktop`) |

## 02 Enterprise District

Headquarters, departments, HR, operations, planning rooms and the offices the business runs from. Stable id `enterprise`; zone `office`; on the colony map it is the industrial district.

| Building | Id | Opens |
| --- | --- | --- |
| Operations Center | `enterprise.operations-center` | the Automation Plant (`automation`) |
| HR Department | `enterprise.hr-department` | the HR Department (`hr`) |
| Workflow Hall | `enterprise.workflow-hall` | the Workflow Graph (`graphs`) |
| Planning Rooms | `enterprise.planning-rooms` | the Planning Room (`planning`) |
| Ledger Office | `enterprise.ledger-office` | the Ledger (`ledger`) |
| Treasury | `enterprise.treasury` | the Treasury (`treasury`) |
| Marketing Agency | `enterprise.marketing-agency` | the Campaign Desk (`campaigns`) |
| Customer Service Center | `enterprise.customer-service` | the Sales Floor (`crm`) |
| Executive Approval Office | `enterprise.executive-suite` | the Approval Office (`approvals`) |
| Web Studio | `enterprise.web-studio` | the Web Studio (`web`) |
| Company Headquarters | `enterprise.headquarters` | the Executive Headquarters (`hq`) · one per org |

## 03 Agent District

Where AI agents live and work: apartments, offices, recruitment, training and team rooms. Stable id `agent`; zone `housing`; on the colony map it is the residential district.

| Building | Id | Opens |
| --- | --- | --- |
| Recruitment Center | `agent.recruitment-center` | the HR Department (`hr`) |
| AI Training Academy | `agent.training-academy` | the Training Academy (`academy`) |
| After Hours Gate | `agent.after-hours-gate` | an expansion wing (`expansion`, W) |
| Staff Tower | `agent.staff-tower` | the Staff Tower (`staff`) |
| Agent Activity Board | `agent.activity-board` | Command Mode (`command`) |
| Employee Offices | `agent.employee-offices` | the Employee Office (`office`) · one per agent |
| Customization Shop | `agent.customization-shop` | Command Mode (`command`) |
| Team Headquarters | `agent.team-hq` | Crew Quarters (`crew`) |

## 04 Research District

Laboratories, research terminals, document analysis and project offices. Stable id `research`; zone `campus`; on the colony map it is the observatory district.

| Building | Id | Opens |
| --- | --- | --- |
| Research Terminals | `research.research-terminals` | Scout tools (`scout`) |
| Model Testing Rooms | `research.model-testing` | the Model Lab (`models`) |
| AI Research Laboratory | `research.research-lab` | the Research Lab (`research`) |
| Document Analysis Facility | `research.document-analysis` | the Memory Archive (`memory`) |

## 05 Memory District

Persistent memory made physical: the library, storage banks, vaults and archives. Stable id `memory`; zone `stacks`; on the colony map it is the archive district.

| Building | Id | Opens |
| --- | --- | --- |
| Memory Storage Bank | `memory.memory-bank` | the Memory Archive (`memory`) |
| Skylight Galleries Gate | `memory.skylight-gate` | an expansion wing (`expansion`, N) |
| Document Vault | `memory.document-vault` | the Memory Archive (`memory`) |
| Archive Warehouse | `memory.archive-warehouse` | the Time Machine (`timemachine`) |
| Conversation Archive | `memory.conversation-archive` | Crew chat (`chat`) |
| Infinite Library | `memory.infinite-library` | the Memory Archive (`memory`) |
| Knowledge Graph Room | `memory.knowledge-graph-room` | the Knowledge Library (`library`) |

## 06 Technology District

Data centers, the network operations center, inference, security and development studios. Stable id `technology`; zone `industry`; on the colony map it is the engineering district.

| Building | Id | Opens |
| --- | --- | --- |
| Data Center | `technology.data-center` | the Server Room (`server`) |
| GPU Monitoring Room | `technology.gpu-room` | the Server Room (`server`) |
| System Diagnostics Laboratory | `technology.diagnostics-lab` | Maintenance (`maintenance`) |
| Local Inference Facility | `technology.inference-facility` | the Server Room (`server`) |
| Cybersecurity Headquarters | `technology.cybersecurity-hq` | the Security Center (`security`) |
| Network Operations Center | `technology.network-operations` | the System Update Center (`updates`) |
| Software Development Studio | `technology.dev-studio` | the Engineering Lab (`lab`) |
| Communications Center | `technology.communications-center` | the Communications Center (`comms`) |

## 07 Creative District

Studios, workshops, the asset library and publishing. Stable id `creative`; zone `studio`; on the colony map it is the dreamscape district.

| Building | Id | Opens |
| --- | --- | --- |
| Publishing Office | `creative.publishing-office` | the Workflow Stockroom (`workflows`) |
| Asset Library | `creative.asset-library` | the Ecosystem Wing (`ecosystem`) |
| Design Studio | `creative.design-studio` | the Layout Studio (`layout`) |
| Media Production Studio | `creative.media-studio` | the Media Studio (`studio`) |
| Freight Annex Gate | `creative.freight-gate` | an expansion wing (`expansion`, E) |

## 08 Commercial District

The mall, plugin marketplace and storefronts. Installing a plugin opens a storefront here. Stable id `commercial`; zone `retail`; on the colony map it is the mall district.

| Building | Id | Opens |
| --- | --- | --- |
| Plugin Marketplace | `commercial.plugin-marketplace` | the Plugin Store (`market`) |
| Ecosystem Wing | `commercial.ecosystem-wing` | the Ecosystem Wing (`ecosystem`) |
| Customization Store | `commercial.customization-store` | Comfort and display (`settings`) |

## 09 Residential District

Your own spaces: a home office, a private library, a garage and a garden. Stable id `residential`; zone `suburb`; on the colony map it is the residential district.

| Building | Id | Opens |
| --- | --- | --- |
| Your Home | `residential.home-office` | your own room (`home`) |
| Private Library | `residential.private-library` | the Memory Archive (`memory`) |
| Garage | `residential.garage` | Scenery |

## 10 Entertainment District

Optional and apart from work: the arcade, the colony commons, a cinema and venues. Stable id `entertainment`; zone `leisure`; on the colony map it is the midnight district.

| Building | Id | Opens |
| --- | --- | --- |
| Arcade | `entertainment.arcade` | a room of the local view (arcade) |
| Cinema | `entertainment.cinema` | the Casebook (fiction) (`case`) · fiction |
| Colony Commons | `entertainment.colony-commons` | the colony simulation (`colony`) |
| Bowling Alley | `entertainment.bowling-alley` | Scenery |
| Music Venue | `entertainment.music-venue` | Scenery |
| Rooftop Lounge | `entertainment.rooftop-lounge` | Scenery |

## 11 Transit District

Stations, terminals, garages and the links to every district and world. Stable id `transit`; zone `transit`; on the colony map it is the hypernet district.

| Building | Id | Opens |
| --- | --- | --- |
| World Terminal | `transit.world-terminal` | the World Directory (`worlds`) |
| Central Station | `transit.central-station` | fast travel |
| Relay Tower | `transit.relay-tower` | the Relay Tower (`relay`) |
| Fast-Travel Terminal | `transit.travel-terminal` | fast travel |
| Parking Garage | `transit.parking-garage` | Scenery |
| Lower Concourse Gate | `transit.concourse-gate` | an expansion wing (`expansion`, S) |
| Bus Depot | `transit.bus-depot` | Scenery |

## 12 The Forgotten District

Optional and fictional: abandoned towers, an empty ballroom and a platform that is not on the map. Stable id `forgotten`; zone `forgotten`; on the colony map it is the backrooms district.

| Building | Id | Opens |
| --- | --- | --- |
| Abandoned Corporate Tower | `forgotten.abandoned-tower` | Scenery |
| Hotel Ballroom | `forgotten.empty-ballroom` | Scenery |
| Midnight Bureau | `forgotten.midnight-bureau` | the Casebook (fiction) (`case`) · fiction |
| Passage Gate | `forgotten.passage-gate` | a room of the local view (passage) |
| Forgotten Platform | `forgotten.forgotten-platform` | Scenery |
