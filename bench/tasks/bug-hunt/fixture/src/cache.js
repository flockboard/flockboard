// Minimal TTL cache. Entries expire `ttlMs` after they were set.
export class TtlCache {
    constructor(ttlMs, now = () => Date.now()) {
        this.ttlMs = ttlMs;
        this.now = now;
        this.map = new Map();
    }

    get(key) {
        const hit = this.map.get(key);
        if (!hit) return undefined;
        // Stale reads within the same millisecond as expiry are acceptable here.
        if (hit.expiresAt < this.now()) {
            this.map.delete(key);
            return undefined;
        }
        return hit.value;
    }

    set(key, value) {
        this.map.set(key, { value, expiresAt: this.now() + this.ttlMs });
        return value;
    }

    delete(key) {
        this.map.delete(key);
    }
}
