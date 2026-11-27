import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { normalizeEnvValue } from './env.js';

function isHttpUrl(val: string | undefined): boolean {
  if (!val) return false;
  try {
    const u = new URL(val);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Loads local .env values for non-production development without allowing empty
 * or invalid/placeholder host environment variables to shadow valid local .env entries.
 */
if (process.env.NODE_ENV !== 'production') {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    try {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      for (const [key, val] of Object.entries(parsed)) {
        if (typeof val !== 'string' || val.length === 0) continue;
        const current = normalizeEnvValue(process.env[key]);
        if (!current) {
          process.env[key] = val;
          continue;
        }
        if (key.endsWith('_URL') && !isHttpUrl(current) && isHttpUrl(val)) {
          process.env[key] = val;
        }
      }
    } catch {
      // Ignore unreadable local .env
    }
  }
}
