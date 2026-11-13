import { supabase } from '../lib/supabase';
import { getOrCreateTerminalKey } from '../utils/terminalIdentity';

/** Recheck the live country/channel policy immediately before changing running code. */
export async function authorizeReleaseActivation(siteId: string, version: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('authorize_terminal_update', {
        p_terminal_key: getOrCreateTerminalKey(), p_site_id: siteId, p_version: version
    });
    if (error) throw error;
    return data?.allowed === true && data.version === version;
}
