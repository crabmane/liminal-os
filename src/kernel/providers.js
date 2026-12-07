// Model providers. One for now: Anthropic (Claude). The API key is never stored in the database,
// sent to the renderer or written to logs: it lives in the injected `secrets` store (in the app,
// encrypted with Windows' DPAPI through Electron safeStorage). Without a stored key the SDK's own
// lookup is used (ANTHROPIC_API_KEY, or a profile from `ant auth login`).
const KEY_NAME = 'anthropic.apiKey';
const cc = () => require('./claudecode'); // lazy: claudecode requires agent, which requires this file

function defaultCreateClient(apiKey) {
  const Anthropic = require('@anthropic-ai/sdk');
  const C = Anthropic.default || Anthropic;
  return apiKey ? new C({ apiKey }) : new C();
}

class Providers {
  constructor(kernel, { secrets, createClient = defaultCreateClient, runCli, findCli } = {}) {
    this.k = kernel;
    this.secrets = secrets || memorySecrets();
    this.createClient = createClient;
    this.runCli = runCli || ((o) => cc().runClaudeCli(o));
    this.findCli = findCli || (() => cc().findClaude());
    this.lastTest = null;
  }

  setApiKey(key) {
    if (typeof key !== 'string' || !/^\S{20,300}$/.test(key.trim())) throw new Error('That does not look like an API key.');
    this.secrets.set(KEY_NAME, key.trim());
    this.lastTest = null;
    this.k.emit('provider.key_changed', { provider: 'anthropic', stored: true });
  }
  clearApiKey() {
    this.secrets.clear(KEY_NAME);
    this.lastTest = null;
    this.k.emit('provider.key_changed', { provider: 'anthropic', stored: false });
  }

  credentialSource() {
    if (this.secrets.has(KEY_NAME)) return 'stored';
    if (process.env.ANTHROPIC_API_KEY) return 'environment';
    return 'sdk-default';
  }

  // Throws a readable error when no credentials can be found.
  client() {
    const key = this.secrets.get(KEY_NAME);
    try {
      return this.createClient(key || undefined);
    } catch (err) {
      throw new Error(`No Claude credentials: add an API key in Settings, or run "ant auth login". (${err.message})`);
    }
  }

  cliPath() { return this.findCli(); }

  info() {
    const mode = this.k.getSetting('provider');
    return {
      mode,
      cli: mode === 'claude-code' ? { path: this.cliPath(), model: this.k.getSetting('cliModel') || 'Claude Code default' } : null,
      provider: 'anthropic',
      model: this.k.getSetting('model'),
      effort: this.k.getSetting('effort'),
      credential: this.credentialSource(),
      lastTest: this.lastTest,
    };
  }

  // Subscription mode: one tiny prompt through Claude Code (uses a little of the plan's usage).
  async testCli() {
    const exe = this.cliPath();
    if (!exe) this.lastTest = { ok: false, at: Date.now(), error: 'Claude Code is not installed (claude.exe not found on PATH or in your .local\\bin folder).' };
    else {
      try {
        const out = await this.runCli({ exe, args: cc().cliArgs(this.k, 'Reply with the single word OK.'), input: 'Say OK.', timeoutMs: 120000 });
        this.lastTest = out.is_error
          ? { ok: false, at: Date.now(), error: String(out.result ?? out.subtype).slice(0, 300) }
          : { ok: true, at: Date.now(), name: 'Claude Code' + (out.modelUsage ? ' (' + Object.keys(out.modelUsage).join(', ') + ')' : '') };
      } catch (err) { this.lastTest = { ok: false, at: Date.now(), error: err.message.slice(0, 300) }; }
    }
    this.k.emit('provider.tested', { provider: 'claude-code', ok: this.lastTest.ok });
    return this.lastTest;
  }

  // Free check: looks the configured model up. Never sends a prompt.
  async test() {
    if (this.k.getSetting('provider') === 'claude-code') return this.testCli();
    const model = this.k.getSetting('model');
    try {
      const m = await this.client().models.retrieve(model);
      this.lastTest = { ok: true, at: Date.now(), model: m.id, name: m.display_name ?? m.id };
    } catch (err) {
      this.lastTest = { ok: false, at: Date.now(), error: describeError(err) };
    }
    this.k.emit('provider.tested', { provider: 'anthropic', ok: this.lastTest.ok });
    return this.lastTest;
  }
}

function describeError(err) {
  const s = err?.status;
  if (s === 401) return 'The API key was rejected (401). Check it in Settings.';
  if (s === 403) return 'This key has no access to that model (403).';
  if (s === 404) return 'Model not found (404). Check the model name in Settings.';
  if (s === 429) return 'Rate limited (429). Try again shortly.';
  if (/resolve authentication method/i.test(err?.message)) return 'No Claude credentials: paste an API key in Settings, or run "ant auth login".';
  return String(err?.message || err).slice(0, 300);
}

function memorySecrets() {
  const m = new Map();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), has: (k) => m.has(k), clear: (k) => m.delete(k) };
}

module.exports = { Providers, memorySecrets, describeError, KEY_NAME };
