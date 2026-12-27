/** Stable server reason; UI supplies the translated worker-facing message. */
export class PutawayBinLotConflictError extends Error {
    constructor(message = 'The bin contains a different batch or expiry.') {
        super(message);
        this.name = 'PutawayBinLotConflictError';
    }
}
