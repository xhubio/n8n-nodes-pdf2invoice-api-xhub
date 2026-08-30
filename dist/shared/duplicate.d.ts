/**
 * Duplicate guard across runs.
 *
 * The file name already carries the content fingerprint, so storing twice is
 * harmless — but sending twice is not. Before anything leaves the system, the
 * fingerprint is looked up in a JSON-Lines log: a line with an "ok" status
 * and the same hash means this exact document was already processed.
 */
export interface DuplicateOptions {
    /** Field in the log line that holds the fingerprint (full `payloadHash` or `shortHash`). Default `payloadHash`. */
    hashField?: string;
    /** Older log lines may carry the fingerprint under another name (e.g. `fingerprint`). */
    fallbackHashField?: string;
    /** Field that holds the status. Default `status`. */
    statusField?: string;
    /** Status values that count as "already processed". Default ok, generated, sent. */
    okValues?: string[];
}
export interface DuplicateResult {
    duplicate: boolean;
    previous: Record<string, unknown> | null;
    /** How many log lines were readable. */
    entries: number;
}
export declare function parseJsonLines(text: unknown): Record<string, unknown>[];
/**
 * Two fingerprints denote the same document when they are equal or one is the
 * short form of the other — a prefix of at least 8 hex characters, whatever
 * length Fingerprint's *Short Hash Length* was set to. Case-insensitive.
 */
export declare function sameFingerprint(a: unknown, b: unknown): boolean;
export declare function findDuplicate(logText: unknown, hash: string, options?: DuplicateOptions): DuplicateResult;
//# sourceMappingURL=duplicate.d.ts.map