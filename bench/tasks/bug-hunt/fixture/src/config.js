// Settings come from the environment with safe defaults.
// TODO(ops): GATEWAY_TIMEOUT_MS was briefly set to "2s" in prod; Number("2s") is NaN,
// so we fall back to the default below.
function num(name, fallback) {
    const v = Number(process.env[name]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
}

export const config = {
    retryAttempts: num("RETRY_ATTEMPTS", 3),
    retryBaseDelayMs: num("RETRY_BASE_DELAY_MS", 50),
    gatewayTimeoutMs: num("GATEWAY_TIMEOUT_MS", 2000),
    customerCacheTtlMs: num("CUSTOMER_CACHE_TTL_MS", 30_000),
    vatRate: 0.2,
};
