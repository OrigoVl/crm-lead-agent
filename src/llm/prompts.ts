import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Prompt {
  name: string;
  version: string;
  text: string;
  tag: string;
}
const DIR = fileURLToPath(new URL('../prompts/', import.meta.url));
const cache = new Map<string, Prompt>();

export function loadPrompt(name: string): Prompt {
  const hit = cache.get(name);
  if (hit) return hit;
  const raw = fs.readFileSync(`${DIR}${name}.md`, 'utf8');
  const version = /<!--\s*version:\s*(\S+)\s*-->/.exec(raw)?.[1] ?? 'v0';
  const p = { name, version, text: raw.replace(/<!--[\s\S]*?-->/g, '').trim(), tag: `${name}@${version}` };
  cache.set(name, p);
  return p;
}
