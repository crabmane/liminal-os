'use strict';
// An error with a code is usually the system's (a file, the database) and may name a path, so only
// its code is passed on. These codes are the app's own: their words are written for the owner, name
// no path and are passed on as they are.
const OWNER_CODES = Object.freeze(['CITY_DAMAGED', 'HARNESS_DB_DAMAGED', 'NOT_FOUND', 'DUPLICATE_ID', 'TRACE_EXPIRED',
  'VERSION_CONFLICT', 'NO_APPROVED_VERSION', 'QUARANTINED', 'RUN_CONFLICT', 'UNKNOWN_PHRASE', 'FREE_TEXT_NOT_ALLOWED']);
const errorWords = (err) => err.code && !OWNER_CODES.includes(err.code)
  ? 'Local operation could not finish (' + err.code + ').' : err.message;
module.exports = { OWNER_CODES, errorWords };
