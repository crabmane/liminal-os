// The programs of NIGHTDESK, in the order their icons stand on the desktop. One file a program, each
// exporting `app` (docs/home/YOUR_ROOM.md, "A program of NIGHTDESK").
import { app as chat } from './chat.mjs';
import { app as notes } from './notes.mjs';
import { app as control } from './control.mjs';
import { app as station } from './station.mjs';

export const APPS = [chat, notes, control, station];
