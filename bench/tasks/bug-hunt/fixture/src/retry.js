// Generic retry with exponential backoff and full jitter.
// `attempts` counts the first try: attempts = 3 means 1 try + 2 retries.
// `fn` receives the 1-based attempt number.
export async function withRetry(fn, { attempts = 3, baseDelayMs = 50, retryOn = () => true, sleep = defaultSleep } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await fn(attempt);
        } catch (err) {
            lastError = err;
            if (attempt === attempts || !retryOn(err)) break;
            const delay = Math.random() * baseDelayMs * 2 ** (attempt - 1);
            await sleep(delay);
        }
    }
    throw lastError;
}

function defaultSleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
