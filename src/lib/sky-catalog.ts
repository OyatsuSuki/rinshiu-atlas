import { readFileSync } from 'node:fs';
import type { SkyCatalog } from '../scripts/sky-projection';

export const sky = JSON.parse(readFileSync('public/data/sky/core.json', 'utf8')) as SkyCatalog;
