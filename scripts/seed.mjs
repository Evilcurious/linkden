/**
 * Loads the sample workspace into a running Jober instance.
 *   npm run db:seed                                  # http://localhost:3000
 *   JOBER_URL=https://jober.example.com JOBER_TOKEN=… npm run db:seed
 *   npm run db:seed -- --reset                       # wipe jobs/apps first
 */
const base = (process.env.JOBER_URL || 'http://localhost:3000').replace(/\/+$/, '');
const token = process.env.JOBER_TOKEN || '';
const reset = process.argv.includes('--reset');
const url = `${base}/api/seed${token ? `?token=${encodeURIComponent(token)}` : ''}`;

const res = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Jober-Token': token } : {}) },
  body: JSON.stringify({ reset }),
});
if (!res.ok) {
  console.error(`Seed failed (${res.status}): ${await res.text()}`);
  process.exit(1);
}
const json = await res.json();
console.log(`✅ ${json.note}`);
console.log(`   profile:   ${json.profileId}`);
console.log(`   platforms: +${json.platformsAdded}`);
console.log(`   jobs:      +${json.jobsAdded}`);
console.log(`   pipeline:  +${json.appsAdded} applications`);
console.log(`\nOpen ${base} to explore.`);
