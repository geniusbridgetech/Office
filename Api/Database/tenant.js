const { AsyncLocalStorage } = require("async_hooks");

/**
 * Workspaces (tenants). GBT itself is workspace 1 and uses the main database.
 * Every other workspace (a business that signed up, or one person's personal space)
 * has its own database, so its data can never be read by another workspace's queries.
 *
 * The current workspace travels with each request / socket event (AsyncLocalStorage);
 * db.js sends queries to that workspace's database, and live socket rooms are prefixed with it.
 */
const als = new AsyncLocalStorage();
const MAIN_ID = 1;

let mainDb = null;
const setMainDb = (name) => { mainDb = name; };
const main = () => ({ id: MAIN_ID, db: mainDb, kind: "business", name: "GeniusBridgeTech" });

/** The workspace for the code running now (GBT when none was set). */
const current = () => als.getStore() || main();
const run = (ws, fn) => als.run(ws || main(), fn);
const isMain = (ws = current()) => Number(ws.id) === MAIN_ID;

/** Socket.io room for the current workspace (GBT keeps its old room names). */
const room = (name, ws = current()) => (isMain(ws) ? String(name) : `w${ws.id}:${name}`);
/** Key for in-memory maps shared by all workspaces. */
const key = (k, ws = current()) => `${ws.id}:${k}`;

/** A Map whose keys are separated per workspace (values() only lists the current one). */
class WorkspaceMap {
    constructor() { this.m = new Map(); }
    get(k) { return this.m.get(key(k)); }
    set(k, v) { this.m.set(key(k), v); return this; }
    has(k) { return this.m.has(key(k)); }
    delete(k) { return this.m.delete(key(k)); }
    /** [key, value] pairs of the current workspace (keys as they were set, when they look like numbers). */
    entries() {
        const p = `${current().id}:`;
        return [...this.m.entries()].filter(([k]) => k.startsWith(p)).map(([k, v]) => { const raw = k.slice(p.length); return [/^\d+$/.test(raw) ? Number(raw) : raw, v]; })[Symbol.iterator]();
    }
    values() { return [...this.entries()].map(([, v]) => v)[Symbol.iterator](); }
    keys() { return [...this.entries()].map(([k]) => k)[Symbol.iterator](); }
    [Symbol.iterator]() { return this.entries(); }
    get size() { return [...this.entries()].length; }
}

/** Socket.io server wrapper: to()/in() go to the current workspace's rooms; socket ids pass through. */
const wrapIo = (io) => {
    const target = (r) => (io.sockets.sockets.has(r) ? r : room(r));
    return new Proxy(io, {
        get(obj, prop) {
            if (prop === "to" || prop === "in") return (r) => obj[prop](Array.isArray(r) ? r.map(target) : target(r));
            if (prop === "raw") return obj;
            const v = obj[prop];
            return typeof v === "function" ? v.bind(obj) : v;
        },
    });
};

/**
 * Makes a connected socket workspace-aware: its event handlers run inside its workspace,
 * and join/leave/to/rooms use that workspace's room names.
 */
const wrapSocket = (socket) => {
    const ws = () => socket.data.workspace || main();
    const on = socket.on.bind(socket);
    // socket.data.onlyEvents (a Set) limits what a restricted connection (a meeting guest) may send
    socket.on = (ev, fn) => on(ev, (...args) => {
        const only = socket.data.onlyEvents;
        if (only && !only.has(ev)) return undefined;
        return run(ws(), () => fn(...args));
    });
    const join = socket.join.bind(socket);
    const leave = socket.leave.bind(socket);
    const to = socket.to.bind(socket);
    socket.join = (r) => join(Array.isArray(r) ? r.map((x) => room(x, ws())) : room(r, ws()));
    socket.leave = (r) => leave(room(r, ws()));
    socket.to = (r) => to(room(r, ws()));
    socket.inRoom = (r) => socket.rooms.has(room(r, ws()));
    socket.workspaceRoom = (r) => room(r, ws());
    return socket;
};

module.exports = { als, MAIN_ID, setMainDb, main, current, run, isMain, room, key, WorkspaceMap, wrapIo, wrapSocket };
