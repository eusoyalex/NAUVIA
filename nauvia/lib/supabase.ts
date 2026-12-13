import { createBrowserClient } from '@supabase/ssr';
import { createDemoClient } from './demo-db';

let demo: any;

export function createClient() {
  if (process.env.NEXT_PUBLIC_DEMO !== '0') return (demo ??= createDemoClient());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return (demo ??= createDemoClient());
  return createBrowserClient(url, key);
}
