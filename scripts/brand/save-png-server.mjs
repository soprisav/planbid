// Tiny local helper: accepts PNG uploads from the preview page and writes them
// into the project's samples/brand folder. Listens on localhost only.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
const OUT = process.argv[2];
mkdirSync(OUT, { recursive: true });
createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') return res.end();
  const name = basename(new URL(req.url, 'http://x').searchParams.get('name') || 'out.png');
  if (!/^[\w.-]+\.png$/.test(name)) {
    res.statusCode = 400;
    return res.end('bad name');
  }
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const buf = Buffer.concat(chunks);
    writeFileSync(join(OUT, name), buf);
    console.log('saved', name, buf.length);
    res.end('ok');
  });
}).listen(5199, '127.0.0.1', () => console.log('listening'));
