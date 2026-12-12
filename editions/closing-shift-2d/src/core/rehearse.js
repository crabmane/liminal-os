const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Mall } = require('./shift');
const dir = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'liminal-2d-'));
const mall = new Mall(dir);
try {
  const sample = mall.summary().projects[0] || mall.claim('single');
  const latest = mall.summary().receipts.find((r) => r.project === sample.id);
  const receipt = latest ? mall.receipt(latest.id) : mall.run(sample.id, true);
  console.log(JSON.stringify({ profile: dir, receipt }, null, 2));
  if (receipt.status !== 'review') process.exitCode = 1;
} finally { mall.close(); }
