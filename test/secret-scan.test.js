'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { scan, scanText } = require('../src/core/secret-scan');
const { redact, run, maskWouldReplace } = require('../src/harness/tools');
const { tempDir } = require('./tempdir');

const SECRET = ['TOKEN=abc123def456', 'export DB_PASSWORD="hunter22!"', '  "client_secret": "q9w8e7r6t5",', 'api_key=s3cr3tvalue',
  'sk-' + 'a'.repeat(30), '-----BEGIN RSA PRIVATE KEY-----',
  'TOKEN=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV', 'SENDGRID_API_KEY=SG.abcdefgh.ijklmnop', 'DB_PASSWORD=Xy7;kL9qPz',
  'ADMIN_PASSWORD=s3cr3t(9)x', '\uFEFFTOKEN=abc123def456', 'PASSWORD=abc#defgh', 'export TOKEN=abc123def456;', 'PGPASSWORD=hunter22', '"authToken": "q9w8e7r6t5"',
  'dbpassword=Xk29dLqPz81a', '"authtoken": "2Nq8xkPzabc123"', '"accesstoken": "q9w8e7r6t5"', '"clientsecret": "q9w8e7r6t5"', '"userpassword": "hunter22"',
  'secretkey=Xk29dLqPz81a', 'SECRETKEY=Xk29dLqPz81a', 'PASSWORD2=Xk29dLqPz81a', 'apitoken=Xk29dLqPz81a', 'PASSWORDS=Xk29dLqPz81a',
  'WEBHOOK_SECRET=https://hooks.slack.com/services/T000/B000/XyZabc123456', 'SLACK_WEBHOOK_TOKEN=https://discord.com/api/webhooks/123/abc',
  // Third round: a dotted or bracketed value that is not an expression, and words ending in a secret's name.
  'DB_PASSWORD=Summer.Password1', 'PASSWORD=admin.password123', 'ADMIN_PASSWORD=Tr0ub4dor.MyPassword1', 'DB_PASSWORD=config.Xk29dLqPz', 'PASSWORD=Qx9[vTm]',
  'rootpassword=Xk29dLqPz81a', 'mysqlpassword=Xk29dLqPz81a', '"adminpassword": "hunter22"', '"appsecret": "q9w8e7r6t5"', '"bearertoken": "q9w8e7r6t5"',
  // .env
  'MYSQL_ROOT_PASSWORD=r00tpw!x9', 'SMTP_PASSWORD=Mail.Sender2024', 'DISCORD_BOTTOKEN=Zk81mQpL0aVx', 'export JWT_SECRET="correct-horse-battery"', 'REDIS_PASSWORD=p@ss,word9',
  'AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCY', 'API_KEYS=Xk29dLqPz81a,Zq81mLopQ72b', 'STRIPE_SECRET=whsec_9aKd82mZ # live',
  // JSON, YAML flow style, Python, JavaScript
  '  "roottoken": "s.9fKd82mZq1",', '{"db": {"password": "Winter.Holiday7"}}', "    'client_secrets': 'aB3dE5gH7jK9mN1p',", '  "secretAccessKey": "wJalrXUtnFEMIK7MDENG",',
  "DATABASES = {'default': {'PASSWORD': 'pg-s3cr3t'}}", "const cfg = { apiKey: 1, 'appSecret': 'f0e1d2c3b4a5' };", 'MAX_TOKENS=a8f3k2m9q4z7x1',
  // HTML data, Docker compose interpolation file and translation file
  '<script>window.__env = {"botToken": "110201543:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw"}</script>', '"mysqlPassword": "compose-pass-77",', '  "masterpassword": "Xk29-dLqPz",',
  // A literal that a comma or semicolon follows, words ending in token, and values after a colon.
  '    password="Xk29dLqPz81a",', 'PASSWORD="Xk29dLqPz81a",', 'export DB_PASSWORD="hunter22!";', "    secret='q9w8e7r6t5')", 'githubtoken=Xk29dLqPz81a', '"slacktoken": "q9w8e7r6t5"',
  '"sessiontoken": "q9w8e7r6t5"', '"csrftoken": "q9w8e7r6t5"', '"jwttoken": "q9w8e7r6t5"', 'deploytoken=Xk29dLqPz81a', 'vaulttoken=Xk29dLqPz81a',
  '      POSTGRES_PASSWORD: hunter22', '      - POSTGRES_PASSWORD=hunter22', '  password: Xk29dLqPz81a', '  - apiKey: "q9w8e7r6t5"', "  password: 'hunter22',", '  secret: Xk29dLqPz81a # live', 'TOKEN=Qx9(12)'];
const ORDINARY = ['const token = getToken()', 'password: string', 'this.token = token', '    token=token,', 'PASSWORD=changeme', 'API_KEY=<your key>',
  'TOKEN=${TOKEN}', 'API_KEY=your-key-here', 'SECRET=', 'max_tokens=4096', '"password": "Password"', '"token": "xxx"', 'password = self.password',
  '    "jsonwebtoken": "^9.0.2",', '    "js-tokens": "^4.0.0",', '  "tokenizer_class": "LlamaTokenizer",', '  "forgotPassword": "Passwort?",',
  '    "passport-token": "~1.0.1",', '"token_endpoint": "/oauth/token"', 'TOKEN=$(cat token.txt)',
  'TOKEN=process.env.TOKEN', 'PASSWORD=self.password', '    SECRET_KEY=settings.SECRET_KEY,', 'API_KEY=os.environ[name]',
  "? 'max_completion_tokens' : 'max_tokens';", 'accesskey="s"', '"accesskey": "s"', '"passwords": "Passwörter"', '"tokens": "Jetons"',
  '    SECRET=secret,', '    API_KEY=API_KEY,', 'PASSWORD=password,', 'TOKEN=getToken()', 'TOKEN=os.getenv(key)', 'API_KEY=os.environ.get(name)',
  // .env and Docker compose
  'PASSWORD_FILE=/run/secrets/db_password', 'POSTGRES_PASSWORD=${POSTGRES_PASSWORD}', '      POSTGRES_PASSWORD_FILE: /run/secrets/pg', 'MAX_TOKENS=200000', 'TOKEN_TTL=3600', 'JWT_SECRET=<generate one>', 'SECRET_KEY=changeme # set me',
  // Python and JavaScript
  '    password=password)', '    token=self.token,', '    api_key=config.api_key,', 'TOKEN=os.environ["TOKEN"]', 'API_KEY=process.env[name];', 'SECRET=load_secret(path)', 'PASSWORD=input()', 'TOKEN=response.access_token', 'token = tokens[0]',
  // JSON, YAML, translation files and HTML
  '  "max_tokens": "max_new_tokens",', '  "secrets": "Geheimnisse",', '  "apiKeys": "apiKeys",', '  password: ${{ secrets.DB_PASSWORD }}', '<input type="password" name="password" autocomplete="current-password">', '<button accesskey="p">Print</button>', '  "tokenizer": "cl100k_base",',
  // Calls with numbers and named arguments, chains, indexes, and longer names under a known object.
  'SECRET_KEY=secrets.token_hex(32)', 'TOKEN=secrets.token_urlsafe(32)', 'SECRET=os.urandom(24)', 'TOKEN=uuid.uuid4().hex', 'TOKEN=getToken().trim()', 'TOKEN=fetch(url,1)',
  'PASSWORD=make_password(raw,salt=None),', 'TOKEN=self.tokens[0]', 'TOKEN=config.tokens[0]', 'PASSWORD=sys.argv[1]', 'API_KEY=process.env.OPENAI_API_KEY', '    SECRET_KEY=settings.DJANGO_SECRET_KEY,',
  '    API_KEY=self.config.openai_api_key,', '    SECRET=config.jwt_secret,', 'TOKEN=os.environ.DISCORD_TOKEN', '    PASSWORD=settings.EMAIL_HOST_PASSWORD,', '    PASSWORD=user.password_hash,',
  '  token: string;', '  password: string', '  secret: true', '  API_KEY: process.env.API_KEY,', '  apiKey: config.apiKey,', '  password: hashed,', '  tokens: number[];', '  - password: ${DB_PASSWORD}', '  eostoken: "abc"', '  POSTGRES_PASSWORD: ${PG}', '  password: undefined,'];

test('the scan finds what looks like a secret and leaves examples and ordinary code', () => {
  for (const line of SECRET) assert.equal(scanText(line).length, 1, line);
  for (const line of ORDINARY) assert.deepEqual(scanText(line), [], line);
});

test('reading a file masks the value and keeps the name; ordinary code stays readable', () => {
  assert.equal(redact('TOKEN=abc123def456\r\n"password": "hunter22"'), 'TOKEN=[redacted secret]\r\n"password": "[redacted secret]"');
  assert.equal(redact('.env:3: API_KEY=s3cr3t'), '.env:3: API_KEY=[redacted secret]');
  for (const line of ORDINARY) assert.equal(redact(line), line);
});

test('a finding names the file and line with three characters at most, and .git and links are not read', () => {
  const root = tempDir('scan-');
  fs.mkdirSync(path.join(root, '.git'));
  fs.writeFileSync(path.join(root, '.git', 'config'), SECRET[0]);
  fs.writeFileSync(path.join(root, '.env'), 'x=1\nTOKEN=abc123def456\n');
  if (process.platform !== 'win32') fs.symlinkSync(path.join(root, '.env'), path.join(root, 'link'));
  const r = scan(root);
  assert.deepEqual(r.found, [{ file: '.env', line: null, kind: 'secret-file', hint: '' }, { file: '.env', line: 2, kind: 'assignment', hint: 'abc...' }]);
  assert.doesNotMatch(JSON.stringify(r), /abc123/);
  assert.equal(scan(root, { limitFiles: 0 }).cut, true);
});

test('a short value is never shown whole', () => {
  assert.deepEqual(['PASSWORD=ab1', 'PASSWORD=ab'].map((l) => scanText(l)[0].hint), ['a...', '...']);
});

test('a value is masked in search results even when the line is longer than the 200 shown', () => {
  const root = tempDir('scan-');
  fs.writeFileSync(path.join(root, 'c.json'), '{\n  "access_token": "' + 'Zq9'.repeat(90) + '"\n}\n');
  const out = run('search_files', { query: 'access_token' }, root);
  assert.match(out, /c\.json:2: .*\[redacted secret\]/);
  assert.doesNotMatch(out, /Zq9/);
});

test('a write that would put the mask over a real value is refused and leaves the file', () => {
  const root = tempDir('scan-'), file = path.join(root, '.env'), was = 'NAME=a\r\nTOKEN=abc123def456\r\n';
  fs.writeFileSync(file, was);
  const read = run('read_file', { path: '.env' }, root);
  assert.throws(() => run('write_file', { path: '.env', content: read + 'MORE=1\n' }, root), /holds a real value/);
  assert.equal(fs.readFileSync(file, 'utf8'), was);
  assert.equal(maskWouldReplace('just text', 'say [redacted secret]'), false);
  assert.equal(maskWouldReplace('x = "[redacted secret]"\nTOKEN=abc123def456', 'x = "[redacted secret]"\nTOKEN=new'), false);
  run('write_file', { path: '.env', content: 'NAME=b\n' }, root);
  run('write_file', { path: 'notes.md', content: 'masked as [redacted secret]\n' }, root);
});

test('the file tool cannot write into .git, however the folder is spelled', () => {
  const root = tempDir('scan-');
  for (const name of ['.git/config', 'a/.GIT/hooks/x', 'git~1/config', '.g\u200cit/config'])
    assert.throws(() => run('write_file', { path: name, content: 'x' }, root), /not reached through file tools|belong to Git/, name);
  assert.deepEqual(fs.readdirSync(root), []);
  run('write_file', { path: '.gitignore', content: 'x\n' }, root);
});
