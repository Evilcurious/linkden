/**
 * Writes a shareable n8n workflow template to n8n/jober-workflow.json.
 * Instance-specific URLs and the shared secret are replaced with placeholders so
 * the committed file never contains a real credential.
 *
 *   npm run workflow:export                       # needs a running Jober
 *   JOBER_URL=http://localhost:3000 npm run workflow:export
 *
 * For a workflow wired to YOUR instance, use Settings → n8n → Download workflow.
 */
import { writeFileSync, mkdirSync } from 'node:fs';

const base = (process.env.JOBER_URL || 'http://localhost:3000').replace(/\/+$/, '');
const res = await fetch(`${base}/api/n8n/workflow?browser=http://jober-browser:8080`);
if (!res.ok) {
  console.error(`Could not fetch the workflow from ${base} (${res.status}). Is Jober running?`);
  process.exit(1);
}

const workflow = await res.json();
const PLACEHOLDER = 'REPLACE_WITH_YOUR_JOBER_CALLBACK_SECRET';

// Collect the embedded secret, then scrub every occurrence from the whole document.
const secrets = new Set();
for (const node of workflow.nodes) {
  for (const header of node.parameters?.headerParameters?.parameters ?? []) {
    if (header.name === 'X-Jober-Secret' && header.value) secrets.add(header.value);
  }
}

let text = JSON.stringify(workflow, null, 2);
for (const secret of secrets) text = text.split(secret).join(PLACEHOLDER);

const origin = new URL(base);
for (const host of [`${origin.protocol}//${origin.host}`, 'http://localhost:3000', origin.host]) {
  text = text.split(host).join(host.includes('://') ? 'https://jober.example.com' : 'jober.example.com');
}

mkdirSync(new URL('../n8n/', import.meta.url), { recursive: true });
writeFileSync(new URL('../n8n/jober-workflow.json', import.meta.url), text + '\n');

const parsed = JSON.parse(text);
console.log(`n8n/jober-workflow.json written — ${parsed.nodes.length} nodes, ${secrets.size} secret(s) scrubbed`);
console.log('For real use, download the instance-wired version from Settings → n8n.');
