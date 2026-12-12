const crypto = require("crypto");
const fs = require("fs");
const axios = require("axios");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");
const { saveUpload, publicFilePath } = require("../Office/common");
const AI = require("../Agents/Agents");

/**
 * Make with AI (Social → New post): a person writes what picture they want, picks the AI and its model,
 * and gets 3 pictures. The one they choose goes into the Media library and the post; the others are deleted.
 *
 *   Nano Banana   Google Gemini picture models (key saved here by an Admin)
 *   ChatGPT       OpenAI GPT Image models (the ChatGPT key from AI Hub, or one saved here)
 *
 * The model lists come from each provider's own "list models" call, so new models show up without a code change.
 * Keys are stored encrypted (AES-GCM, key made from the server secret) in social_ai.
 */
const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const clean = (v, n) => String(v ?? "").replace(/\u0000/g, "").trim().slice(0, n);
const me = (req) => ({ id: parseInt(req.userdata?.id, 10) || 0, type: parseInt(req.userdata?.type, 10) || 0, name: clean(req.userdata?.name || req.userdata?.username || "User", 120) });

const ensureTable = once(async () => {
    await excuteQuery("CREATE TABLE IF NOT EXISTS social_ai (k VARCHAR(40) PRIMARY KEY, v TEXT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
});

/* ───────────────────────── keys, encrypted at rest ───────────────────────── */

const secret = () => crypto.createHash("sha256").update(`gbt-social-ai:${process.env.JWT_KEY || ""}`).digest();
const seal = (text) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", secret(), iv);
    const data = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
    return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};
const unseal = (stored) => {
    try {
        const [v, iv, tag, data] = String(stored || "").split(":");
        if (v !== "v1") return "";
        const d = crypto.createDecipheriv("aes-256-gcm", secret(), Buffer.from(iv, "base64"));
        d.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
    } catch { return ""; }
};
const getVal = async (k) => (await excuteQuery("SELECT v FROM social_ai WHERE k = ?", [k]))?.[0]?.v || "";
const setVal = (k, v) => excuteQuery("INSERT INTO social_ai (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)", [k, v]);

/** { gemini: {key, source}, openai: {key, source} } */
const keys = async () => {
    await ensureTable();
    const gemini = unseal(await getVal("gemini_key"));
    let openai = unseal(await getVal("openai_key")), source = openai ? "saved here" : "";
    if (!openai) {
        try { const s = (await AI.settingsOf())?.chatgpt; if (s?.key) { openai = s.key; source = "the ChatGPT key in AI Hub"; } } catch { /* AI Hub not set up */ }
    }
    return { gemini: { key: gemini, source: gemini ? "saved here" : "" }, openai: { key: openai, source } };
};

/* ───────────────────────── the two providers ───────────────────────── */

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
const SHAPES = {
    square: { label: "Square (post)", ratio: "1:1", size: "1024x1024" },
    portrait: { label: "Portrait (feed)", ratio: "4:5", size: "1024x1536" },
    story: { label: "Tall (Story / Reel)", ratio: "9:16", size: "1024x1536" },
    wide: { label: "Wide (LinkedIn, X, YouTube)", ratio: "16:9", size: "1536x1024" },
};

// Friendly names for the models we know; any other picture model is shown by its id
const NAMES = {
    "gemini-nano-banana-2.1": "Nano Banana 2.1",
    "gemini-3.1-flash-image": "Nano Banana 2",
    "gemini-3.1-flash-lite-image": "Nano Banana 2 Lite (fastest, cheapest)",
    "gemini-3-pro-image": "Nano Banana Pro (best quality)",
    "gemini-2.5-flash-image": "Nano Banana (first version)",
    "gpt-image-2": "GPT Image 2",
    "gpt-image-1.5": "GPT Image 1.5",
    "gpt-image-1": "GPT Image 1",
    "gpt-image-1-mini": "GPT Image 1 Mini (cheapest)",
};
// The order models are offered in: first one found is picked by default
const ORDER = ["gemini-3.1-flash-image", "gemini-nano-banana-2.1", "gemini-3-pro-image", "gemini-3.1-flash-lite-image", "gemini-2.5-flash-image",
    "gpt-image-2", "gpt-image-1.5", "gpt-image-1", "gpt-image-1-mini"];
const rank = (id) => { const i = ORDER.indexOf(id); return i < 0 ? 99 : i; };
const sortModels = (ids) => [...new Set(ids)].sort((a, b) => rank(a) - rank(b) || b.localeCompare(a)).map((id) => ({ id, name: NAMES[id] || id }));

const cache = new Map(); // `${provider}:${keyHash}` → { at, models }
const hashOf = (k) => crypto.createHash("sha256").update(k).digest("hex").slice(0, 16);

const geminiModels = async (key) => {
    const ids = [];
    let token = "";
    for (let page = 0; page < 5; page++) {
        const r = await axios.get(`${GEMINI}/models`, { headers: { "x-goog-api-key": key }, params: { pageSize: 200, pageToken: token || undefined }, timeout: 20000 });
        for (const m of r.data?.models || []) {
            const id = String(m.name || "").replace(/^models\//, "");
            const methods = m.supportedGenerationMethods || [];
            if (/image/i.test(id) && !/imagen|embed|preview-tts/i.test(id) && (!methods.length || methods.includes("generateContent"))) ids.push(id);
        }
        token = r.data?.nextPageToken;
        if (!token) break;
    }
    return sortModels(ids);
};
const openaiModels = async (key) => {
    const r = await axios.get("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` }, timeout: 20000 });
    return sortModels((r.data?.data || []).map((m) => m.id).filter((id) => /^gpt-image/i.test(id)));
};

/** The models a key can use, or { problem } when the key does not work. Cached for 6 hours. */
const modelsFor = async (provider, key) => {
    if (!key) return { models: [], problem: "" };
    const ck = `${provider}:${hashOf(key)}`, hit = cache.get(ck);
    if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return hit.value;
    let value;
    try {
        const models = provider === "gemini" ? await geminiModels(key) : await openaiModels(key);
        value = { models, problem: models.length ? "" : "This key cannot use any picture model." };
    } catch (e) {
        const st = e.response?.status;
        const who = provider === "gemini" ? "Google" : "OpenAI";
        value = { models: [], problem: st === 400 || st === 401 || st === 403 ? `${who} did not accept this key.` : `Could not reach ${who} (${st || "network"}). Try again.` };
        if (!st) return value; // do not keep network trouble for 6 hours
    }
    cache.set(ck, { at: Date.now(), value });
    return value;
};

/** Turns a provider error into a sentence a person can act on. */
const why = (provider, e) => {
    const st = e.response?.status;
    const msg = String(e.response?.data?.error?.message || e.message || "");
    if (/safety|policy|moderation|blocked/i.test(msg)) return "The AI would not make this picture (its safety rules). Describe it in a different way.";
    if (provider === "openai" && /verif/i.test(msg)) return "OpenAI asks you to verify your organisation before this key can make pictures (platform.openai.com → Settings → Organization → Verify).";
    if (st === 401 || st === 403) return `${provider === "gemini" ? "Google" : "OpenAI"} did not accept the key, or it is not allowed to make pictures.`;
    if (st === 429) return /quota|billing|credit/i.test(msg) ? "The AI account has no credit or has reached its limit. Add billing to the account." : "Too many pictures at once. Wait a minute and try again.";
    if (st === 404) return "This model is not available any more. Pick another model.";
    return `The AI could not make the pictures${st ? ` (${st})` : ""}. Try again.`;
};

const fullPrompt = (text, shape) => {
    const company = clean(tenant.current()?.name, 80).replace(/[\r\n`"]/g, " ");
    return [
        `A picture for a social media post${company ? ` by the business "${company}"` : ""}.`,
        `Shape: ${SHAPES[shape].label}, aspect ratio ${SHAPES[shape].ratio}.`,
        `What it should show: ${text}`,
        "Any words written on the picture must be short and spelled exactly as given. No watermarks.",
    ].join("\n");
};

/** One Gemini picture. Returns { buffer, mime }. */
const geminiOne = async (key, model, prompt, shape) => {
    const call = (withShape) => axios.post(`${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ["TEXT", "IMAGE"], ...(withShape ? { imageConfig: { aspectRatio: SHAPES[shape].ratio } } : {}) },
    }, { headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, timeout: 150 * 1000, maxContentLength: 40 * 1024 * 1024 });
    let r;
    try { r = await call(true); } catch (e) {
        // older models do not know imageConfig: try once without it
        if (e.response?.status === 400 && /imageConfig|aspect/i.test(JSON.stringify(e.response?.data || ""))) r = await call(false); else throw e;
    }
    const parts = r.data?.candidates?.[0]?.content?.parts || [];
    const img = parts.find((p) => p.inlineData?.data || p.inline_data?.data);
    if (!img) {
        const reason = r.data?.candidates?.[0]?.finishReason || r.data?.promptFeedback?.blockReason || "";
        const err = new Error(/SAFETY|PROHIBITED|BLOCK/i.test(reason) ? "blocked by safety" : "no picture came back");
        throw err;
    }
    const d = img.inlineData || img.inline_data;
    return { buffer: Buffer.from(d.data, "base64"), mime: d.mimeType || d.mime_type || "image/png" };
};

/** Three OpenAI pictures in one call. Returns [{ buffer, mime }]. */
const openaiThree = async (key, model, prompt, shape) => {
    const call = (extra) => axios.post("https://api.openai.com/v1/images/generations",
        { model, prompt, n: 3, size: SHAPES[shape].size, ...extra },
        { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, timeout: 240 * 1000, maxContentLength: 60 * 1024 * 1024 });
    let r;
    try { r = await call({ quality: "medium", output_format: "jpeg" }); } catch (e) {
        // a model that does not know one of the extra settings: try once with only the basics
        if (e.response?.status === 400 && /quality|output_format|parameter/i.test(String(e.response?.data?.error?.message || ""))) r = await call({}); else throw e;
    }
    const out = [];
    for (const d of r.data?.data || []) {
        if (d.b64_json) out.push({ buffer: Buffer.from(d.b64_json, "base64"), mime: "image/jpeg" });
        else if (d.url && /^https:\/\/[^/]*(openai|oaiusercontent|azure|blob\.core)/i.test(d.url)) {
            const f = await axios.get(d.url, { responseType: "arraybuffer", timeout: 60 * 1000, maxContentLength: 30 * 1024 * 1024 });
            out.push({ buffer: Buffer.from(f.data), mime: "image/png" });
        }
    }
    return out;
};

const extOf = (buffer, mime) => {
    if (buffer[0] === 0xff && buffer[1] === 0xd8) return ".jpg";
    if (buffer[0] === 0x89 && buffer[1] === 0x50) return ".png";
    if (buffer.slice(0, 4).toString() === "RIFF") return ".webp";
    return /jpe?g/.test(mime) ? ".jpg" : /webp/.test(mime) ? ".webp" : ".png";
};

/* ───────────────────────── pictures waiting for a choice ───────────────────────── */

// url → { user, at }: the pictures made but not chosen yet. Unchosen ones are deleted after an hour.
const waiting = new Map();
const removeFile = (url) => { const p = publicFilePath(url); if (p) fs.promises.unlink(p).catch(() => { }); };
const sweep = () => {
    const old = Date.now() - 3600 * 1000;
    for (const [url, w] of waiting) if (w.at < old) { removeFile(url); waiting.delete(url); }
};
setInterval(sweep, 10 * 60 * 1000).unref();

/* ───────────────────────── endpoints ───────────────────────── */

const canUse = (u) => [1, 2, 3, 4].includes(u.type);

/** What the window needs: the providers, whether each is ready, and its models. */
const SocialImageInit = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Social is not available for your account.", 403);
    const k = await keys();
    const [g, o] = await Promise.all([modelsFor("gemini", k.gemini.key), modelsFor("openai", k.openai.key)]);
    return ok(reply, {
        shapes: Object.entries(SHAPES).map(([id, s]) => ({ id, label: s.label })),
        admin: u.type === 1,
        providers: [
            { id: "gemini", name: "Nano Banana (Google Gemini)", has_key: !!k.gemini.key, source: k.gemini.source, ...g, get_key: "aistudio.google.com/apikey" },
            { id: "openai", name: "ChatGPT pictures (OpenAI)", has_key: !!k.openai.key, source: k.openai.source, ...o, get_key: "platform.openai.com/api-keys" },
        ],
    });
};

/** Admin: save (or clear) the key of one provider. The key is checked before it is saved. */
const SocialImageKey = async (req, reply) => {
    const u = me(req);
    if (u.type !== 1) return fail(reply, "Only an Admin can change the AI picture keys.", 403);
    await ensureTable();
    const d = body(req);
    const provider = d.provider === "gemini" ? "gemini" : d.provider === "openai" ? "openai" : "";
    if (!provider) return fail(reply, "Pick Nano Banana or ChatGPT.");
    const key = clean(d.key, 300);
    if (!key) {
        await setVal(`${provider}_key`, "");
        return ok(reply, {}, "Key removed.");
    }
    if (/\s/.test(key) || key.length < 20) return fail(reply, "That does not look like an API key.");
    cache.delete(`${provider}:${hashOf(key)}`);
    const check = await modelsFor(provider, key);
    if (check.problem) return fail(reply, check.problem);
    await setVal(`${provider}_key`, seal(key));
    return ok(reply, {}, `Key saved. ${check.models.length} picture model${check.models.length === 1 ? "" : "s"} found.`);
};

/** Makes 3 pictures. Returns their urls; nothing is in the library until one is kept. */
const SocialImageMake = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Social is not available for your account.", 403);
    const d = body(req);
    const provider = d.provider === "openai" ? "openai" : "gemini";
    const text = clean(d.prompt, 2000);
    if (text.length < 5) return fail(reply, "Write a few words about the picture first.");
    const shape = SHAPES[d.shape] ? d.shape : "square";
    const k = (await keys())[provider].key;
    if (!k) return fail(reply, `${provider === "gemini" ? "Nano Banana" : "ChatGPT pictures"} needs a key first.${u.type === 1 ? " Add it in Keys." : " Ask an Admin to add it."}`);
    const list = (await modelsFor(provider, k)).models;
    const model = list.some((m) => m.id === d.model) ? d.model : list[0]?.id;
    if (!model) return fail(reply, "This key cannot use any picture model.");
    const prompt = fullPrompt(text, shape);
    let pics = [];
    try {
        if (provider === "openai") pics = await openaiThree(k, model, prompt, shape);
        else {
            const tries = await Promise.allSettled([0, 1, 2].map(() => geminiOne(k, model, prompt, shape)));
            pics = tries.filter((t) => t.status === "fulfilled").map((t) => t.value);
            if (!pics.length) throw tries[0].reason;
        }
    } catch (e) {
        req.log.error({ err: e.message, status: e.response?.status, provider, model }, "socialImageMake");
        if (/blocked by safety/.test(e.message)) return fail(reply, "The AI would not make this picture (its safety rules). Describe it in a different way.");
        if (/no picture came back/.test(e.message)) return fail(reply, "The AI answered without a picture. Try again, or describe the picture more clearly.");
        return fail(reply, why(provider, e));
    }
    sweep();
    const made = [];
    for (const [i, p] of pics.entries()) {
        try {
            const f = saveUpload(p.buffer, `ai-picture-${i + 1}${extOf(p.buffer, p.mime)}`);
            waiting.set(f.url, { user: `${tenant.current()?.id || ""}:${u.id}`, at: Date.now() });
            made.push({ url: f.url, name: f.name, bytes: f.bytes });
        } catch (e) { req.log.error({ err: e.message }, "socialImageMake save"); }
    }
    if (!made.length) return fail(reply, "The pictures could not be saved. Try again.");
    return ok(reply, { pictures: made, model, provider }, `${made.length} picture${made.length === 1 ? "" : "s"} ready.`);
};

/** Keeps the chosen picture (into the Media library) and deletes the ones not chosen. */
const SocialImageKeep = async (req, reply) => {
    const u = me(req);
    if (!canUse(u)) return fail(reply, "Social is not available for your account.", 403);
    const d = body(req);
    const owner = `${tenant.current()?.id || ""}:${u.id}`;
    const mine = (url) => waiting.get(url)?.user === owner;
    for (const url of Array.isArray(d.drop) ? d.drop.slice(0, 20) : []) {
        if (mine(url)) { removeFile(url); waiting.delete(url); }
    }
    const url = clean(d.url, 255);
    if (!url) return ok(reply, {}, "Removed.");
    if (!mine(url)) return fail(reply, "This picture has expired. Make the pictures again.");
    waiting.delete(url);
    const name = clean(d.name, 200) || "AI picture";
    await excuteQuery("INSERT INTO social_media (url, name, kind, tag, bytes, created_name, created_at) VALUES (?, ?, 'image', 'AI', ?, ?, UTC_TIMESTAMP())",
        [url, name, parseInt(d.bytes, 10) || null, u.name]);
    return ok(reply, { url, name, kind: "image" }, "Saved to the library and added to the post.");
};

module.exports = { SocialImageInit, SocialImageKey, SocialImageMake, SocialImageKeep };
