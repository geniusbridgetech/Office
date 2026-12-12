/**
 * GIFs for chat: search GIPHY from the server, so the GIPHY key never reaches the app.
 *
 *   Api/.env   GIPHY_API_KEY=<key from developers.giphy.com>   (without it the picker says GIFs are not set up)
 *
 * The app shows the results, downloads the GIF you pick and sends it as an ordinary picture message.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data) => reply.send({ error: "False", status: 1, message: "OK", data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

const LIMIT = 24;
const cache = new Map();   // query → { at, data }, for a few minutes (the same search from many people)
const CACHE_MS = 5 * 60 * 1000;

const pick = (g) => {
    const im = g.images || {};
    const small = im.fixed_width || im.fixed_height || im.downsized || {};
    // the picture that is sent: the smallest full one under about 2 MB
    const send = [im.downsized_medium, im.downsized, im.fixed_height, im.original].find((x) => x?.url && Number(x.size || 0) < 2.5 * 1024 * 1024) || small;
    return {
        id: g.id,
        title: String(g.title || "GIF").slice(0, 80),
        preview: small.url || "",
        w: Number(small.width) || 200,
        h: Number(small.height) || 200,
        url: send.url || small.url || "",
    };
};

/** POST /searchGifs { q } → { gifs: [...], set_up } (no q: what is popular now) */
const SearchGifs = async (req, reply) => {
    const key = process.env.GIPHY_API_KEY;
    if (!key) return ok(reply, { gifs: [], set_up: false });
    const q = String(body(req).q || "").trim().slice(0, 50);
    const k = q.toLowerCase();
    const hit = cache.get(k);
    if (hit && Date.now() - hit.at < CACHE_MS) return ok(reply, { gifs: hit.data, set_up: true });
    try {
        const url = q
            ? `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&limit=${LIMIT}&rating=g&lang=en`
            : `https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(key)}&limit=${LIMIT}&rating=g`;
        const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!r.ok) return fail(reply, "GIF search is not answering right now. Try again in a moment.");
        const j = await r.json();
        const gifs = (j.data || []).map(pick).filter((g) => g.preview && g.url && /^https:\/\/[a-z0-9.-]*giphy\.com\//.test(g.url));
        cache.set(k, { at: Date.now(), data: gifs });
        if (cache.size > 300) cache.delete(cache.keys().next().value);
        return ok(reply, { gifs, set_up: true });
    } catch (err) {
        console.error("SearchGifs error:", err.message);
        return fail(reply, "GIF search is not answering right now. Try again in a moment.");
    }
};

module.exports = { SearchGifs };
