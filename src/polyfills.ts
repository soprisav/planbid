/**
 * Fallbacks for newer JavaScript features that PDF.js uses but older Safari lacks
 * (iPadOS 16 ships Safari 16.6). PDF.js's legacy build covers some of these itself;
 * this fills in the rest. Each one is added only when the browser doesn't have it.
 *
 * Loaded first by the app (main.tsx) and by the PDF.js worker (pdf/pdf.worker.ts).
 * To check: a test that removes these features, then opens a PDF, must still work.
 */

const P = Promise as any;

// Safari 17.4
if (typeof P.withResolvers !== 'function') {
  P.withResolvers = function <T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

// Safari 17.4. PDF.js's worker uses this to hand drawing data back; without it, sheets
// draw their images but none of their lines or text. A copy stands in for the move.
const AB = ArrayBuffer.prototype as any;
for (const name of ['transfer', 'transferToFixedLength']) {
  if (typeof AB[name] !== 'function') {
    AB[name] = function (this: ArrayBuffer, length = this.byteLength) {
      const out = new ArrayBuffer(length);
      new Uint8Array(out).set(new Uint8Array(this, 0, Math.min(length, this.byteLength)));
      return out;
    };
  }
}

// Safari 18.2
if (typeof P.try !== 'function') {
  P.try = function (fn: (...args: unknown[]) => unknown, ...args: unknown[]) {
    return new Promise((resolve) => resolve(fn(...args)));
  };
}

export {};
