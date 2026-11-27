import type { AttachedChatFile } from '../types';

const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.csv', '.json', '.html', '.htm', '.xml'];

function isReadableTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  if (file.type === 'application/json') return true;
  const lower = file.name.toLowerCase();
  return TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Extracts bounded UTF-8 text snippets from uploaded reference files so the AI book planner
 * and chapter generator ground facts, outlines, and names directly in the user's materials.
 */
export async function extractReferenceContext(files: AttachedChatFile[]): Promise<string> {
  const parts: string[] = [];
  let remaining = 12000;

  for (const item of files) {
    if (!item.file) {
      parts.push(`[Attached file: ${item.name} (${item.kind})]`);
      continue;
    }

    if (item.kind === 'image') {
      parts.push(`[Attached visual reference image: ${item.name}]`);
      continue;
    }

    if (isReadableTextFile(item.file)) {
      try {
        const text = (await item.file.text()).trim();
        if (text) {
          const slice = text.slice(0, Math.min(remaining, 5000));
          remaining -= slice.length;
          parts.push(`--- Source: ${item.name} ---\n${slice}`);
        }
      } catch {
        parts.push(`[Attached reference document: ${item.name}]`);
      }
    } else {
      parts.push(`[Attached document: ${item.name} (${item.sizeLabel})]`);
    }

    if (remaining <= 0) break;
  }

  return parts.join('\n\n');
}

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
