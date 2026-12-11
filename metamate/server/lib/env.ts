import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const envPath = path.join(root, '.env');
const result = dotenv.config({ path: envPath });

if (result.error) {
  console.warn(`[env] could not load ${envPath}`);
} else {
  console.log(`[env] loaded ${envPath}`);
}
