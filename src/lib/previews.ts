import fs from 'node:fs';
import path from 'node:path';

export interface PreviewEntry {
  status: 'captured' | 'fallback';
  src?: string;
  capturedAt?: string;
  reason?: string;
}

let cached: Record<string, PreviewEntry> | null = null;

export function getPreviewManifest(): Record<string, PreviewEntry> {
  if (cached) return cached;
  const manifestPath = path.join(process.cwd(), 'data', 'previews.json');
  if (!fs.existsSync(manifestPath)) {
    cached = {};
    return cached;
  }
  cached = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Record<string, PreviewEntry>;
  return cached;
}

export function getItemPreview(id: string): PreviewEntry {
  const manifest = getPreviewManifest();
  return manifest[id] ?? { status: 'fallback', reason: 'not-captured' };
}
