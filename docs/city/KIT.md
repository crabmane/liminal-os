# The Infinite City: the modular kit

Written by `node scripts/city-assets.js` from `src/core/city/kit.mjs`; `npm test` fails if this file or the files it lists fall behind it.

52 original parts, 2992 triangles in all. Each is one `.glb` in `assets/city/kit/`: metres, +Y up, the front facing +Z, the origin at the centre of the base, flat colours and no texture. How they are made and checked is in [ASSET_PIPELINE.md](ASSET_PIPELINE.md).

## Street

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Streetlight | `streetlight` | 0.7 × 5.6 × 0.7 | 44 | a circle of 0.2 m |
| Bench | `bench` | 2.4 × 0.9 × 0.7 | 24 | 1 box |
| Bollard | `bollard` | 0.3 × 0.9 × 0.3 | 32 | a circle of 0.2 m |
| Litter bin | `trash_bin` | 0.66 × 1 × 0.66 | 64 | a circle of 0.35 m |
| Planter | `planter` | 2 × 1.4 × 1 | 24 | 1 box |
| Bus stop | `bus_stop` | 4 × 2.8 × 1.6 | 72 | 1 box |
| Street sign | `sign_post` | 1.2 × 3 × 0.13 | 44 | a circle of 0.12 m |
| Public terminal | `kiosk_terminal` | 4.5 × 4.5 × 4.5 | 36 | 1 box |
| Crosswalk | `crosswalk` | 6 × 0.02 × 3 | 60 | nothing |
| Road piece | `road_piece` | 4 × 0.05 × 4 | 24 | nothing |
| Sidewalk piece | `walk_piece` | 4 × 0.15 × 4 | 36 | nothing |

## Nature

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Small tree | `tree_small` | 2.6 × 4.7 × 2.6 | 44 | a circle of 0.3 m |
| Tree | `tree_medium` | 5.2 × 9.4 × 5.2 | 44 | a circle of 0.4 m |
| Tall tree | `tree_large` | 7.8 × 14.1 × 7.8 | 44 | a circle of 0.5 m |
| Hedge | `hedge` | 4 × 1.2 × 0.8 | 12 | 1 box |
| Fountain | `fountain` | 9 × 2.6 × 9 | 96 | a circle of 4.6 m |

## Vehicle

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Car | `car` | 1.8 × 1.5 × 4.2 | 164 | 1 box |
| Delivery van | `van` | 2 × 2.4 × 5.4 | 164 | 1 box |
| City bus | `bus` | 2.64 × 3.2 × 11.04 | 164 | 1 box |
| Train carriage | `train_carriage` | 3.06 × 3.8 × 18.04 | 84 | 1 box |
| Monorail car | `monorail_car` | 2.84 × 3.2 × 12.04 | 48 | 1 box |

## Transit

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Subway entrance | `subway_entrance` | 5 × 3.4 × 8 | 132 | 3 boxes |
| Station platform | `platform` | 6 × 1.2 × 24 | 36 | 1 box |
| Elevator | `elevator_cab` | 2.4 × 3 × 2.4 | 60 | 3 boxes |
| Stairs | `stairs` | 3 × 4 × 8 | 96 | 1 box |

## Furniture

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Desk | `desk` | 1.6 × 0.76 × 0.8 | 48 | 1 box |
| Office chair | `office_chair` | 0.6 × 1.1 × 0.6 | 88 | a circle of 0.3 m |
| Reception desk | `reception_desk` | 4.1 × 1.15 × 1.1 | 48 | 1 box |
| Conference table | `conference_table` | 4.8 × 0.76 × 1.6 | 36 | 1 box |
| Sofa | `sofa` | 2.2 × 0.85 × 0.9 | 48 | 1 box |
| Potted plant | `plant_pot` | 0.7 × 1.6 × 0.7 | 44 | a circle of 0.3 m |
| Floor lamp | `floor_lamp` | 0.5 × 1.9 × 0.5 | 96 | a circle of 0.2 m |
| Whiteboard | `whiteboard` | 2.4 × 2 × 0.5 | 36 | 1 box |
| Bookshelf | `bookshelf` | 2 × 2.4 × 0.52 | 60 | 1 box |
| Filing cabinet | `filing_cabinet` | 0.9 × 1.4 × 0.62 | 48 | 1 box |
| Shop counter | `counter` | 3.1 × 1.05 × 0.9 | 24 | 1 box |
| Vending machine | `vending_machine` | 1 × 1.9 × 0.82 | 36 | 1 box |
| Bed | `bed` | 1.2 × 0.9 × 2.1 | 48 | 1 box |
| Reading table | `reading_table` | 2.4 × 1.06 × 1.2 | 36 | 1 box |
| Lab bench | `lab_bench` | 3.05 × 1.35 × 0.95 | 48 | 1 box |
| Arcade cabinet | `arcade_cabinet` | 0.8 × 1.9 × 1.1 | 48 | 1 box |

## Tech

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Computer terminal | `terminal` | 0.56 × 0.5 × 0.69 | 48 | nothing |
| Server rack | `server_rack` | 0.8 × 2.2 × 1.12 | 72 | 1 box |
| Wall monitor | `wall_monitor` | 2.4 × 1.4 × 0.1 | 24 | nothing |
| Operations console | `console_desk` | 3.2 × 1.3 × 1 | 60 | 1 box |

## Building

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Entrance | `door_frame` | 2.4 × 2.9 × 0.4 | 24 | nothing |
| Awning | `awning` | 6 × 0.25 × 3 | 12 | nothing |
| Roof unit | `roof_unit` | 2.2 × 1.6 × 2.2 | 44 | 1 box |
| Water tank | `water_tank` | 2.8 × 4.2 × 2.8 | 92 | 1 box |
| Antenna mast | `antenna` | 0.6 × 9.6 × 0.6 | 44 | 1 box |
| Balcony | `balcony` | 2.6 × 1.1 × 1.2 | 48 | nothing |

## Character

| Part | Id | Width × height × depth (m) | Triangles | Stops a walker with |
| --- | --- | --- | --- | --- |
| Agent | `agent` | 0.82 × 1.82 × 0.32 | 84 | 1 box |
