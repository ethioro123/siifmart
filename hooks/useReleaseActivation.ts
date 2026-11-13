import { useCallback, useRef, useState } from 'react';
import { authorizeReleaseActivation } from '../services/release-activation.service';
import { getTerminalTelemetryState } from '../utils/terminalTelemetryState';
import { isReleaseEligible } from '../utils/releaseEligibility';
import { getUpdateSafetySnapshot } from '../utils/updateSafety';

export function useReleaseActivation() {
    const busy = useRef(false);
    const [failed, setFailed] = useState(false);
    const authorize = useCallback(async (version?: string): Promise<boolean> => {
        if (busy.current) return false;
        busy.current = true;
        setFailed(false);
        try {
            const state = getTerminalTelemetryState();
            if (!version || !state.terminal || !getUpdateSafetySnapshot().safe || !isReleaseEligible(state, version)) return false;
            const allowed = await authorizeReleaseActivation(state.terminal.siteId, version);
            const current = getTerminalTelemetryState();
            // Work, identity or policy may have changed while the server was responding.
            return allowed && getUpdateSafetySnapshot().safe && isReleaseEligible(current, version) &&
                current.terminal?.id === state.terminal.id;
        } catch {
            setFailed(true);
            return false;
        } finally { busy.current = false; }
    }, []);
    return { authorize, failed };
}
