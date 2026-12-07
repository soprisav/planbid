/**
 * Named ports on schematic boxes ("HDMI Out 1", "IR 3"). A symbol may list its
 * usual ports in its library; a connection names the port at each end, picked
 * from that list or typed. Pure: no stores, no DOM.
 */

import type { Connection, Id } from './types';

/**
 * Expand a library's port list: "IR {1-8}" becomes IR 1 … IR 8. Anything else
 * is kept as written. Throws on a range that runs backwards or is too long.
 */
export function expandPorts(list: readonly string[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const m = /^(.*)\{(\d+)-(\d+)\}(.*)$/.exec(raw);
    if (!m) {
      out.push(raw.trim());
      continue;
    }
    const from = Number(m[2]);
    const to = Number(m[3]);
    if (to < from || to - from > 63)
      throw new Error(`port range "${raw}" should count up, at most 64`);
    for (let n = from; n <= to; n++) out.push(`${m[1]}${n}${m[4]}`.trim());
  }
  return out;
}

/** Port names already used on a box, by any connection, at either end. */
export function portsInUse(
  connections: readonly Connection[],
  blockId: Id,
  skip?: Id,
): Set<string> {
  const used = new Set<string>();
  for (const c of connections) {
    if (c.id === skip) continue;
    if (c.fromBlockId === blockId && c.fromPort) used.add(norm(c.fromPort));
    if (c.toBlockId === blockId && c.toPort) used.add(norm(c.toPort));
  }
  return used;
}

const norm = (s: string) => s.trim().toLowerCase();

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Port words a cable type's name points at. "HDMI" → HDMI ports only; HDBaseT
 * runs over Cat6, so "Cat6" means LAN and HDBaseT ports; speaker wire means
 * speaker outputs.
 */
const ALSO: Record<string, string[]> = {
  cat5e: ['lan', 'ethernet', 'poe', 'hdbaset', 'network', 'port', 'wan'],
  cat6: ['lan', 'ethernet', 'poe', 'hdbaset', 'network', 'port', 'wan'],
  cat6a: ['lan', 'ethernet', 'poe', 'hdbaset', 'network', 'port', 'wan'],
  fiber: ['sfp', 'fiber'],
  coax: ['rf', 'antenna', 'cable', 'coax'],
  rg6: ['rf', 'antenna', 'cable', 'coax'],
  speaker: ['speaker', 'spk', 'zone'],
  control: ['com', 'rs', '232', 'relay', 'io', 'control', 'ir'],
  emitter: ['ir'],
  power: ['power', 'outlet', 'ac'],
};

function typeWords(typeName: string): Set<string> {
  const set = new Set<string>();
  // Numbers in a cable's name ("16/4", "22/4") are its gauge, not a port number.
  for (const w of words(typeName).filter((x) => !/^\d+$/.test(x))) {
    set.add(w);
    for (const a of ALSO[w] ?? []) set.add(a);
  }
  return set;
}

/**
 * The first free port on a box that suits a cable type, for the line's
 * `end`: an "Out" port where the signal leaves, an "In" port where it
 * arrives (ports that say neither suit both). Null when nothing fits: better
 * blank than wrong.
 */
export function suggestPort(
  ports: readonly string[],
  used: ReadonlySet<string>,
  typeName: string,
  end: 'from' | 'to',
): string | null {
  const want = typeWords(typeName);
  const wrongWay = end === 'from' ? 'in' : 'out';
  const rightWay = end === 'from' ? 'out' : 'in';
  let neutral: string | null = null;
  for (const port of ports) {
    if (used.has(norm(port))) continue;
    const w = words(port);
    if (!w.some((x) => want.has(x))) continue;
    if (w.includes(rightWay)) return port;
    if (!w.includes(wrongWay) && neutral === null) neutral = port;
  }
  return neutral;
}
