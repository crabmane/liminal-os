'use strict';
// Text on its way to another program (comms.js, proposals.js): what an answer may say, and how the
// text of a record is made ready for it.
const tools = require('./tools');

// Only a sentence made with say() reaches a client. Any other error is answered with a fixed line,
// because the text of an error can hold a path, an address or a name.
const say = (text) => Object.assign(Error(text), { said: true });
const NO_PROJECT = 'There is no such project here.';

// Keys are taken out before anything is measured or cut, so that a cut never leaves half of one.
const clean = (text) => tools.redact(String(text ?? '')).replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*$/, '[redacted secret]');
const whole = (text, max) => { const s = text.slice(0, max); return /[\ud800-\udbff]$/.test(s) ? s.slice(0, -1) : s; };
const oneLine = (text, max = 200) => { const s = clean(text).replace(/\s+/g, ' ').trim(); return s.length > max ? whole(s, max) + '…' : s; };

module.exports = { say, clean, whole, oneLine, NO_PROJECT };
