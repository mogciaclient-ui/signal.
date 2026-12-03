import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const trace = JSON.parse(await readFile(new URL('../.next/server/app/api/[...path]/route.js.nft.json', import.meta.url), 'utf8'));
assert.ok(trace.files.some(file => file.endsWith('/@google-cloud/tasks/build/esm/src/v2/cloud_tasks_client_config.json')), 'Cloud Tasks runtime JSON must be included in the deployment');
await import('../.next/standalone/node_modules/@google-cloud/tasks/build/esm/src/index.js');
console.log('Verified packaged Cloud Tasks runtime files.');
