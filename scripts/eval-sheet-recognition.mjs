// Dev tool: run sheet recognition over every page of one or more PDFs and print
// what it finds. Use it to check changes to src/core/sheetInfo.ts against real plan sets:
//   node scripts/eval-sheet-recognition.mjs samples/*.pdf
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import { analyzeSheetText } from '../src/core/sheetInfo.ts';
const mul = (a, b) => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
for (const file of process.argv.slice(2)) {
  const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 })
    .promise;
  console.log(`\n=== ${file.split('/').pop()}`);
  let found = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.map((t) => {
      const m = mul(vp.transform, t.transform);
      return { str: t.str, x: m[4] / vp.width, y: m[5] / vp.height, size: Math.hypot(m[2], m[3]) };
    });
    const r = analyzeSheetText(items);
    if (r.number) found++;
    console.log(
      `${String(i).padStart(3)}  ${(r.number ?? '—').padEnd(9)} ${(r.title ?? '').slice(0, 52).padEnd(52)} [${r.tags.join(', ')}]`,
    );
  }
  console.log(`  → number found on ${found}/${doc.numPages} sheets`);
}
