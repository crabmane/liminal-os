// Window-local navigation only. The persisted enum cannot register a system-wide
// hotkey, execute a command or introduce a conflicting arbitrary binding.
export const FINDER_SHORTCUT_CHOICES=Object.freeze(['standard','shifted','disabled']);
export const finderShortcutMode=value=>FINDER_SHORTCUT_CHOICES.includes(value)?value:'standard';
export const finderShortcutLabel=value=>({
  standard:'Ctrl / Cmd + K',shifted:'Ctrl / Cmd + Shift + K',disabled:'Shortcut off'
})[finderShortcutMode(value)];

export function finderShortcutMatches(event,value){
  const mode=finderShortcutMode(value);
  if(mode==='disabled'||event.defaultPrevented||event.isComposing||event.repeat||event.altKey||
    event.getModifierState?.('AltGraph')||!!event.ctrlKey===!!event.metaKey||
    !!event.shiftKey!==(mode==='shifted')||typeof event.key!=='string'||event.key.toLowerCase()!=='k')return false;
  // Don't steal typing, editing, select controls or IME input. The visible Find
  // button stays available even if the shortcut is disabled.
  if(event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'))return false;
  return true;
}

export function applyFinderShortcut(button,value){
  if(!button)return;
  const mode=finderShortcutMode(value);
  if(mode==='disabled')button.removeAttribute('aria-keyshortcuts');
  else button.setAttribute('aria-keyshortcuts',mode==='shifted'?'Control+Shift+k Meta+Shift+k':'Control+k Meta+k');
  button.title=mode==='disabled'?'Station Finder (shortcut off)':'Station Finder ('+finderShortcutLabel(mode)+')';
}
