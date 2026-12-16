import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const reportOnly = process.argv.includes('--report-only');
const itemsDir = path.join(process.cwd(), 'data', 'items');
const files = fs
  .readdirSync(itemsDir)
  .filter((name) => name.endsWith('.yaml') || name.endsWith('.yml'))
  .sort();

const targets = [];
for (const file of files) {
  const doc = YAML.parse(fs.readFileSync(path.join(itemsDir, file), 'utf-8'));
  for (const link of doc.links ?? []) {
    targets.push({ id: doc.id, catalogNo: doc.catalogNo, url: link.url });
  }
}

async function probe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'RINSHIU-Atlas-LinkCheck/1.0 (+https://atlas.rinshiu.com/)' },
    });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'user-agent': 'RINSHIU-Atlas-LinkCheck/1.0 (+https://atlas.rinshiu.com/)' },
      });
    }
    return { status: res.status, finalUrl: res.url };
  } catch (error) {
    return { status: 0, error: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
  }
}

const ok = [];
const needsManual = [];
const broken = [];

for (let i = 0; i < targets.length; i += 6) {
  const batch = targets.slice(i, i + 6);
  const results = await Promise.all(
    batch.map(async (target) => ({ ...target, result: await probe(target.url) })),
  );
  for (const entry of results) {
    const { status } = entry.result;
    if (status >= 200 && status < 400) {
      ok.push(entry);
    } else if (status === 401 || status === 403 || status === 429) {
      needsManual.push(entry);
    } else {
      broken.push(entry);
    }
  }
}

console.log(`Checked ${targets.length} URLs: ${ok.length} OK, ${needsManual.length} needs-manual (401/403/429), ${broken.length} broken/timeout`);
if (needsManual.length > 0) {
  console.log('\nNeeds manual review (rate-limited or bot-protected):');
  for (const e of needsManual) console.log(`  - [${e.id}] ${e.url} (HTTP ${e.result.status})`);
}
if (broken.length > 0) {
  console.log('\nBroken or unreachable:');
  for (const e of broken) console.log(`  - [${e.id}] ${e.url} (${e.result.status || e.result.error})`);
  if (!reportOnly) process.exitCode = 1;
}
