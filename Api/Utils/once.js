/**
 * Wraps an async setup function so it runs only once per server start.
 * If it fails, the next call retries.
 */
module.exports = function once(fn) {
    let pending = null;
    return () => {
        if (!pending) {
            pending = Promise.resolve().then(fn).catch((err) => {
                pending = null;
                throw err;
            });
        }
        return pending;
    };
};
