const tenant = require("../Database/tenant");

/**
 * Wraps an async setup function (CREATE TABLE IF NOT EXISTS…) so it runs only once per server start
 * for each workspace database. If it fails, the next call retries.
 */
module.exports = function once(fn) {
    const pending = new Map();
    return () => {
        const db = tenant.current().db || "main";
        if (!pending.has(db)) {
            pending.set(db, Promise.resolve().then(fn).catch((err) => {
                pending.delete(db);
                throw err;
            }));
        }
        return pending.get(db);
    };
};
