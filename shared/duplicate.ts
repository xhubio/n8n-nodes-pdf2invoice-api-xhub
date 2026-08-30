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

export function parseJsonLines(text: unknown): Record<string, unknown>[] {
	return String(text ?? '')
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.map((l) => {
			try {
				const v = JSON.parse(l);
				return v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : null;
			} catch {
				return null;
			}
		})
		.filter((v): v is Record<string, unknown> => v !== null);
}

/**
 * Two fingerprints denote the same document when they are equal or one is the
 * short form of the other — a prefix of at least 8 hex characters, whatever
 * length Fingerprint's *Short Hash Length* was set to. Case-insensitive.
 */
export function sameFingerprint(a: unknown, b: unknown): boolean {
	if (typeof a !== 'string' || typeof b !== 'string') return false;
	const x = a.trim().toLowerCase();
	const y = b.trim().toLowerCase();
	if (!x || !y) return false;
	if (x === y) return true;
	const [short, long] = x.length <= y.length ? [x, y] : [y, x];
	return short.length >= 8 && long.startsWith(short);
}

export function findDuplicate(
	logText: unknown,
	hash: string,
	options: DuplicateOptions = {},
): DuplicateResult {
	const hashField = options.hashField ?? 'payloadHash';
	const fallback = options.fallbackHashField ?? 'fingerprint';
	const statusField = options.statusField ?? 'status';
	const ok = new Set((options.okValues ?? ['ok', 'generated', 'sent']).map((v) => v.toLowerCase()));
	const entries = parseJsonLines(logText);
	const previous =
		entries.find((e) => {
			const status = String(e[statusField] ?? '').toLowerCase();
			if (!ok.has(status)) return false;
			return sameFingerprint(e[hashField], hash) || sameFingerprint(e[fallback], hash);
		}) ?? null;
	return { duplicate: previous !== null, previous, entries: entries.length };
}
