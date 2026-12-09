import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { ConfigSupabase } from './config.ts'

// Cliente para el servidor: usa la clave secreta y no guarda sesión.
export function crearClienteSupabase(config: ConfigSupabase): SupabaseClient {
  return createClient(config.url, config.claveServidor, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
