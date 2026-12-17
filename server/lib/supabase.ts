import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import ws from 'ws';
import { isExternalDatabaseConfigured } from '../db/client.js';

let cachedAdminClient: SupabaseClient | null = null;
let cachedAnonClient: SupabaseClient | null = null;

// Node.js < 22 lacks native WebSocket support, which @supabase/supabase-js
// requires for its Realtime client. Provide the `ws` package as the transport
// when running on Node 20 (local dev + Vercel serverless).
function buildClientOptions(): Record<string, unknown> {
  return {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: { transport: ws },
  };
}

export function getSupabaseUrl(): string {
  return (
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    ''
  );
}

export function getSupabaseAnonKey(): string {
  return (
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    ''
  );
}

export function getSupabaseServiceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseAnonKey());
}

export function isSupabaseStorageConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseServiceRoleKey());
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey) return null;
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, serviceKey, buildClientOptions());
  }
  return cachedAdminClient;
}

export function getSupabaseAnonClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey) return null;
  if (!cachedAnonClient) {
    cachedAnonClient = createClient(url, anonKey, buildClientOptions());
  }
  return cachedAnonClient;
}

export function getSupabaseInfrastructureStatus() {
  return {
    databaseConnected: isExternalDatabaseConfigured(),
    supabaseUrlConfigured: Boolean(getSupabaseUrl()),
    supabaseAuthConfigured: isSupabaseAuthConfigured(),
    supabasePrivateStorageConfigured: isSupabaseStorageConfigured(),
    receiptBucket: 'payment-receipts',
  };
}
