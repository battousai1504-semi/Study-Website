import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const setupFile = fs.readFileSync(path.join(__dirname, '..', 'db', 'setup.ts'), 'utf8');

const match = setupFile.match(/const schemaStatements = \[([\s\S]*?)\];/);
if (match) {
  const content = match[1];
  const statements = [];
  const regex = /`([^`]+)`/g;
  let m;
  while ((m = regex.exec(content)) !== null) {
    statements.push(m[1]);
  }
  
  const sql = statements.map(s => s + ';').join('\n\n');
  fs.writeFileSync(path.join(__dirname, 'remote-schema.sql'), sql);
  console.log('Schema exported to remote-schema.sql');
} else {
  console.error('Could not find schemaStatements');
}
