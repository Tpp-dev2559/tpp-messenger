import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://xbpqjlxtyfepjiryrthb.supabase.co'
const supabaseAnonKey = 'sb_publishable_D0RRF7YtThZuQ_RLLTTvOw_Guh0xPj9'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
