/**
 * AI Hub: AI agents (Claude by Anthropic, ChatGPT by OpenAI) that people chat with inside GBT Office.
 *
 * The Admin installs an agent with the company's API key (kept on the server, encrypted, never sent back to the
 * browser), picks the model, who may use it and how many messages each person may send a day. Each person's chats
 * are their own: only they can read them. What someone types is sent to the agent's company (Anthropic / OpenAI)
 * to get the answer; the install screen says so.
 *
 *   ai_agent_settings   one row per agent: installed, key (encrypted), model, roles, daily limit
 *   ai_agent_chats      a person's conversations with an agent
 *   ai_agent_messages   the messages in them (with token counts)
 */
const crypto = require("crypto");
const CT = require("../../../Utils/CompanyTime");
const axios = require("axios");
const Anthropic = require("@anthropic-ai/sdk").default || require("@anthropic-ai/sdk");
const { excuteQuery } = require("../../../Database/db");
const once = require("../../../Utils/once");
const { ROLES } = require("../../../Utils/Security");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const isAdmin = (u) => Number(u?.type) === ROLES.ADMIN;
const ROLE_NAME = { 1: "Admin", 2: "HR", 3: "Manager", 4: "Recruiter", 5: "Candidate" };
const STAFF_ROLES = [1, 2, 3, 4]; // candidates never get agents

// The agents GBT Office knows how to talk to
const CATALOG = {
    claude: {
        id: "claude",
        name: "Claude",
        maker: "Anthropic",
        description: "Anthropic's AI assistant. Writes, explains, summarises, plans and helps with code.",
        keyHint: "sk-ant-…",
        keyPattern: /^sk-ant-[A-Za-z0-9_-]{20,}$/,
        models: [
            { id: "claude-opus-5-5", label: "Claude Opus 5.5 (best answers)" },
            { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (balanced)" },
            { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest, lowest cost)" },
        ],
        defaultModel: "claude-opus-5-5",
    },
    chatgpt: {
        id: "chatgpt",
        name: "ChatGPT",
        maker: "OpenAI",
        description: "OpenAI's assistant. Work, write and code with it.",
        keyHint: "sk-…",
        keyPattern: /^sk-[A-Za-z0-9_-]{20,}$/,
        models: null, // any chat model the key can use; typed by the Admin
        defaultModel: "gpt-5",
    },
    // A free model on your own server (Ollama). No key; nothing leaves the server.
    local: {
        id: "local",
        name: "GBT Local AI",
        maker: "your own server",
        description: "A free AI model that runs on your own server with Ollama. No API key, no cost per message, and nothing leaves your server.",
        keyHint: "",
        local: true,
        models: null, // any model pulled into Ollama, e.g. qwen2.5:3b
        defaultModel: "qwen2.5:3b",
    },
};
const LOCAL_URL = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
const BOT_CHOICES = ["auto", "claude", "chatgpt", "local"];
const MAX_TEXT = 20000;        // characters in one message
const HISTORY = 40;            // earlier messages sent along with a question
const MAX_LIMIT = 1000;        // highest daily limit the Admin can set
const DEFAULT_LIMIT = 50;

const ensureTables = once(async () => {
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_agent_settings (
        provider VARCHAR(20) NOT NULL PRIMARY KEY,
        installed TINYINT NOT NULL DEFAULT 0,
        api_key TEXT NULL,
        model VARCHAR(80) NULL,
        roles VARCHAR(40) NOT NULL DEFAULT '1,2,3,4',
        daily_limit INT NOT NULL DEFAULT ${DEFAULT_LIMIT},
        updated_by INT NULL,
        date_updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_agent_chats (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        provider VARCHAR(20) NOT NULL,
        title VARCHAR(200) NOT NULL DEFAULT 'New chat',
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        date_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_aac_user (user_id, date_updated)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_agent_messages (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        chat_id INT NOT NULL,
        user_id INT NOT NULL,
        role VARCHAR(10) NOT NULL,
        content MEDIUMTEXT NOT NULL,
        model VARCHAR(80) NULL,
        input_tokens INT NOT NULL DEFAULT 0,
        output_tokens INT NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'OK',
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_aam_chat (chat_id, id),
        INDEX idx_aam_user (user_id, date_created)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // added later: where the local AI (Ollama) runs
    const col = await excuteQuery("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_agent_settings' AND COLUMN_NAME = 'base_url'");
    if (!col?.length) await excuteQuery("ALTER TABLE ai_agent_settings ADD COLUMN base_url VARCHAR(255) NULL");
});

// ---------- the API keys: encrypted at rest with a key made from the server secret ----------
const secret = () => crypto.createHash("sha256").update(`gbt-agents:${process.env.JWT_KEY || ""}`).digest();
const seal = (plain) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", secret(), iv);
    const data = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
    return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};
const unseal = (stored) => {
    try {
        const [v, iv, tag, data] = String(stored || "").split(":");
        if (v !== "v1") return "";
        const d = crypto.createDecipheriv("aes-256-gcm", secret(), Buffer.from(iv, "base64"));
        d.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
    } catch (e) {
        return ""; // the server secret changed: the Admin enters the key again
    }
};
const tail = (key) => (key ? `…${String(key).slice(-4)}` : "");

/** The Claude key the Apply Assistant already uses (server setting or saved in Applications → AI), if any. */
const applyKey = async () => {
    if (process.env.ANTHROPIC_API_KEY) return { key: process.env.ANTHROPIC_API_KEY, source: "server environment" };
    try {
        const row = (await excuteQuery("SELECT v FROM apply_settings WHERE k = 'ai_api_key'"))?.[0];
        if (row?.v) return { key: row.v, source: "Apply Assistant key" };
    } catch (e) { /* no Apply settings in this workspace */ }
    return { key: "", source: "" };
};

const settingsOf = async () => {
    const rows = await excuteQuery("SELECT * FROM ai_agent_settings");
    const by = Object.fromEntries((rows || []).map((r) => [r.provider, r]));
    const fromApply = await applyKey();
    const out = {};
    for (const a of Object.values(CATALOG)) {
        const r = by[a.id] || {};
        if (a.local) {
            // the local AI has no key: its "key" is the server address, so the checks below work the same
            const url = r.base_url || LOCAL_URL;
            const roles = String(r.roles || "1,2,3,4").split(",").map(Number).filter((n) => STAFF_ROLES.includes(n));
            out[a.id] = { installed: Number(r.installed) === 1, key: url, url, source: "your server", model: r.model || a.defaultModel, roles, daily_limit: Number(r.daily_limit ?? DEFAULT_LIMIT) };
            continue;
        }
        let key = unseal(r.api_key);
        let source = key ? "saved in AI Hub" : "";
        if (!key && a.id === "claude" && fromApply.key) { key = fromApply.key; source = fromApply.source; }
        const roles = String(r.roles || "1,2,3,4").split(",").map(Number).filter((n) => STAFF_ROLES.includes(n));
        const model = a.models ? (a.models.some((m) => m.id === r.model) ? r.model : a.defaultModel) : (r.model || a.defaultModel);
        out[a.id] = { installed: Number(r.installed) === 1, key, source, model, roles, daily_limit: Number(r.daily_limit ?? DEFAULT_LIMIT) };
    }
    out.bot = BOT_CHOICES.includes(by.gbtbot?.model) ? by.gbtbot.model : "auto"; // which agent runs GBT Bot
    return out;
};

/** Messages a person sent today to the agents and to GBT Bot (one daily limit for both). */
const sentToday = async (userId) => {
    const n = Number((await excuteQuery(
        `SELECT COUNT(*) n FROM ai_agent_messages WHERE user_id = ? AND role = 'user' AND date_created >= ${await CT.sqlDayStart()}`, [userId]))?.[0]?.n || 0);
    const bot = await excuteQuery(
        `SELECT COUNT(*) n FROM ai_bot_messages WHERE user_id = ? AND role = 'user' AND date_created >= ${await CT.sqlDayStart()}`, [userId]).catch(() => null);
    return n + Number(bot?.[0]?.n || 0);
};

// ---------- talking to the agents ----------
let claudeCache = { key: null, client: null };
const claudeClient = (key) => {
    if (claudeCache.key !== key) claudeCache = { key, client: new Anthropic({ apiKey: key, maxRetries: 2, timeout: 180 * 1000 }) };
    return claudeCache.client;
};

/** Is this key real? (Listing models costs nothing.) Returns an error message, or "" when it works. */
const checkKey = async (agent, key, model) => {
    if (agent === "local") {
        try {
            const r = await axios.get(`${key}/api/tags`, { timeout: 10000 });
            const names = (r.data?.models || []).map((m) => m.name);
            if (!names.length) return "Ollama is running but has no models. On the server run: ollama pull qwen2.5:3b";
            if (model && !names.includes(model) && !names.includes(`${model}:latest`)) return `Ollama does not have the model "${model}". It has: ${names.join(", ")}. Or on the server run: ollama pull ${model}`;
            return "";
        } catch (err) {
            return `Could not reach Ollama at ${key}. Is it installed and running on the server (ollama serve)?`;
        }
    }
    if (agent === "claude") {
        try {
            await claudeClient(key).models.list({ limit: 1 });
            return "";
        } catch (err) {
            if (err instanceof Anthropic.AuthenticationError) return "Anthropic did not accept this API key.";
            if (err instanceof Anthropic.PermissionDeniedError) return "This Anthropic key is not allowed to use the API.";
            if (err instanceof Anthropic.APIError) return `Could not check the key with Anthropic (${err.status || "network"}). Try again.`;
            throw err;
        }
    }
    try {
        const r = await axios.get("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` }, timeout: 20000 });
        const ids = (r.data?.data || []).map((m) => m.id);
        if (model && ids.length && !ids.includes(model)) {
            const chat = ids.filter((id) => /^(gpt|o\d|chatgpt)/i.test(id)).sort().slice(-12);
            return `This key cannot use the model "${model}". Models it can use include: ${chat.join(", ") || "none found"}.`;
        }
        return "";
    } catch (err) {
        const st = err.response?.status;
        if (st === 401) return "OpenAI did not accept this API key.";
        if (st === 403) return "This OpenAI key is not allowed to list models.";
        return `Could not check the key with OpenAI (${st || "network"}). Try again.`;
    }
};

const systemPrompt = (user, agentName) => {
    const ws = user.workspace?.name || "GeniusBridgeTech";
    const today = new Date().toISOString().slice(0, 10);
    return [
        `You are ${agentName}, an AI assistant inside GBT Office, the work app of ${ws} (a staffing and recruiting company).`,
        `You are helping ${user.name || user.username || "a team member"} (${ROLE_NAME[Number(user.type)] || "staff"}). Today is ${today}.`,
        "Answer clearly and to the point. Use short paragraphs and lists where they help. Put code in fenced code blocks.",
        "You cannot see or change anything in GBT Office itself (candidates, sales, chats, files); if asked to, say so and help with what they paste in.",
    ].join("\n");
};

/** One answer from Claude. Returns { text, input_tokens, output_tokens, status, model }. */
const askClaude = async (key, model, system, messages) => {
    const client = claudeClient(key);
    const params = { model, max_tokens: 16000, system, messages };
    // Opus / Sonnet: if the model declines, the server tries a fallback model (as in the Apply Assistant)
    const response = model === "claude-haiku-5-5"
        ? await client.messages.create(params)
        : await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
    const text = (response.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim();
    const usage = { input_tokens: response.usage?.input_tokens || 0, output_tokens: response.usage?.output_tokens || 0, model: response.model || model };
    if (response.stop_reason === "refusal") return { ...usage, status: "REFUSED", text: text || "Claude declined to answer this. Try asking in a different way." };
    if (response.stop_reason === "max_tokens") return { ...usage, status: "CUT_OFF", text: `${text}\n\n_(The answer was too long and was cut off. Ask me to continue.)_` };
    return { ...usage, status: "OK", text: text || "(No answer.)" };
};

/** One answer from the local AI (Ollama's own chat API, which lets us give it a bigger context). */
const LOCAL_OPTIONS = { num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 16384 };
const askLocal = async (url, model, system, messages) => {
    const r = await axios.post(`${url}/api/chat`, {
        model, stream: false, options: LOCAL_OPTIONS,
        messages: [{ role: "system", content: system }, ...messages],
    }, { timeout: 300 * 1000 });
    const text = String(r.data?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    const usage = { input_tokens: r.data?.prompt_eval_count || 0, output_tokens: r.data?.eval_count || 0, model };
    if (r.data?.done_reason === "length") return { ...usage, status: "CUT_OFF", text: `${text}\n\n_(The answer was cut off. Ask me to continue.)_` };
    return { ...usage, status: "OK", text: text || "(No answer.)" };
};

/** One answer from ChatGPT (OpenAI Chat Completions over HTTPS). */
const askChatGPT = async (key, model, system, messages) => {
    const r = await axios.post("https://api.openai.com/v1/chat/completions", {
        model,
        messages: [{ role: "system", content: system }, ...messages],
    }, { headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, timeout: 180 * 1000 });
    const choice = r.data?.choices?.[0];
    const text = String(choice?.message?.content || choice?.message?.refusal || "").trim();
    const usage = { input_tokens: r.data?.usage?.prompt_tokens || 0, output_tokens: r.data?.usage?.completion_tokens || 0, model: r.data?.model || model };
    if (choice?.message?.refusal) return { ...usage, status: "REFUSED", text };
    if (choice?.finish_reason === "length") return { ...usage, status: "CUT_OFF", text: `${text}\n\n_(The answer was too long and was cut off. Ask me to continue.)_` };
    return { ...usage, status: "OK", text: text || "(No answer.)" };
};

const agentError = (agent, err) => {
    if (agent === "claude") {
        if (err instanceof Anthropic.AuthenticationError) return "The Claude API key stopped working. Ask the Admin to update it in AI Hub.";
        if (err instanceof Anthropic.RateLimitError) return "Claude is busy right now (rate limit). Try again in a minute.";
        if (err instanceof Anthropic.BadRequestError) { console.error("Agents: Claude bad request:", err.message); return "Claude could not read this request. Start a new chat and try again."; }
        if (err instanceof Anthropic.APIError) { console.error("Agents: Claude API error:", err.status, err.message); return `Claude had a problem (${err.status || "network"}). Try again.`; }
        return null;
    }
    const st = err.response?.status;
    if (!err.isAxiosError) return null;
    if (agent === "local") {
        if (!err.response) return err.code === "ECONNABORTED" ? "The local AI took too long to answer. Try a shorter question, or ask the Admin for a smaller model." : "The local AI is not running on the server. Ask the Admin to start Ollama.";
        if (st === 404) return "The local AI model is not on the server. Ask the Admin to pull it (ollama pull <model>).";
        console.error("Agents: Ollama error:", st, err.response?.data?.error || err.message);
        return `The local AI had a problem (${st}). Try again.`;
    }
    if (st === 401) return "The ChatGPT API key stopped working. Ask the Admin to update it in AI Hub.";
    if (st === 429) return "ChatGPT is busy or the OpenAI account is out of credit. Try again later.";
    if (st === 404) return "The ChatGPT model set in AI Hub is not available to this key. Ask the Admin to change it.";
    console.error("Agents: OpenAI error:", st, err.response?.data?.error?.message || err.message);
    return `ChatGPT had a problem (${st || "network"}). Try again.`;
};

// ---------- endpoints ----------
/** The agent library: what each agent is, whether it is installed, and (Admin) its settings. Never the key. */
const GetAgents = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const s = await settingsOf();
        const admin = isAdmin(me);
        const agents = Object.values(CATALOG).map((a) => {
            const x = s[a.id];
            const usable = x.installed && !!x.key && x.roles.includes(Number(me.type));
            return {
                id: a.id, name: a.name, maker: a.maker, description: a.description, local: !!a.local,
                installed: x.installed, usable,
                model: x.model,
                ...(admin ? {
                    models: a.models, key_set: !a.local && !!x.key, key_tail: a.local ? "" : tail(x.key), key_source: x.source, key_hint: a.keyHint,
                    roles: x.roles, daily_limit: x.daily_limit, ...(a.local ? { base_url: x.url } : {}),
                } : {}),
            };
        });
        const limit = Math.max(0, ...agents.filter((a) => a.usable).map((a) => s[a.id].daily_limit));
        return ok(reply, { agents, can_manage: admin, used_today: await sentToday(me.id), daily_limit: limit, ...(admin ? { bot_agent: s.bot } : {}) });
    } catch (err) {
        console.error("GetAgents error:", err);
        return fail(reply, "Could not load the agents.");
    }
};

/** Admin: install / update / uninstall an agent. A new key is checked with the agent's company first. */
const SaveAgent = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        if (!isAdmin(me)) return fail(reply, "Only an Admin can install agents.", 403);
        const d = body(req);
        if (d.id === "gbtbot") { // which agent runs GBT Bot
            const choice = String(d.bot_agent || "");
            if (!BOT_CHOICES.includes(choice)) return fail(reply, "Pick an agent for GBT Bot.");
            await excuteQuery(`INSERT INTO ai_agent_settings (provider, installed, model, updated_by) VALUES ('gbtbot', 0, ?, ?)
                ON DUPLICATE KEY UPDATE model = VALUES(model), updated_by = VALUES(updated_by)`, [choice, me.id]);
            return ok(reply, { bot_agent: choice }, "GBT Bot updated");
        }
        const a = CATALOG[String(d.id || "")];
        if (!a) return fail(reply, "Unknown agent.");
        const cur = (await settingsOf())[a.id];
        const row = (await excuteQuery("SELECT * FROM ai_agent_settings WHERE provider = ?", [a.id]))?.[0];

        let model = cur.model;
        if (d.model !== undefined) {
            const m = String(d.model || "").trim();
            if (a.models) {
                if (!a.models.some((x) => x.id === m)) return fail(reply, "Pick one of the listed models.");
            } else if (!/^[A-Za-z0-9._:-]{2,80}$/.test(m)) return fail(reply, "Type a model name, for example gpt-5.");
            model = m;
        }
        let roles = cur.roles;
        if (d.roles !== undefined) {
            roles = (Array.isArray(d.roles) ? d.roles : []).map(Number).filter((n) => STAFF_ROLES.includes(n));
            if (!roles.includes(1)) roles.unshift(1); // Admins always can
        }
        let limit = cur.daily_limit;
        if (d.daily_limit !== undefined) {
            limit = Math.round(Number(d.daily_limit));
            if (!Number.isFinite(limit) || limit < 1 || limit > MAX_LIMIT) return fail(reply, `The daily limit must be 1 to ${MAX_LIMIT} messages.`);
        }

        if (a.local) {
            let url = cur.url;
            if (d.base_url !== undefined) {
                url = String(d.base_url || "").trim().replace(/\/+$/, "") || LOCAL_URL;
                if (!/^https?:\/\/[^\s/]+(:\d+)?$/.test(url)) return fail(reply, "Type the Ollama address, for example http://127.0.0.1:11434");
            }
            const installed = d.installed === undefined ? cur.installed : !!d.installed;
            if (installed) {
                const problem = await checkKey("local", url, model);
                if (problem) return fail(reply, problem);
            }
            await excuteQuery(`INSERT INTO ai_agent_settings (provider, installed, base_url, model, roles, daily_limit, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE installed = VALUES(installed), base_url = VALUES(base_url), model = VALUES(model), roles = VALUES(roles),
                daily_limit = VALUES(daily_limit), updated_by = VALUES(updated_by)`,
            [a.id, installed ? 1 : 0, url, model, roles.join(","), limit, me.id]);
            return ok(reply, { id: a.id, installed }, installed ? `${a.name} is installed` : `${a.name} is not installed`);
        }
        let stored = row?.api_key || null;
        let key = cur.key;
        if (d.remove_key) { stored = null; key = a.id === "claude" ? (await applyKey()).key : ""; }
        if (d.api_key) {
            const k = String(d.api_key).trim();
            if (!a.keyPattern.test(k)) return fail(reply, `That does not look like an ${a.maker} API key (it starts with ${a.keyHint.replace("…", "")}).`);
            const problem = await checkKey(a.id, k, model);
            if (problem) return fail(reply, problem);
            stored = seal(k);
            key = k;
        } else if (!a.models && key && d.model !== undefined && model !== cur.model) {
            const problem = await checkKey(a.id, key, model); // ChatGPT: check a new model name with the saved key
            if (problem) return fail(reply, problem);
        }
        const installed = d.installed === undefined ? cur.installed : !!d.installed;
        if (installed && !key) return fail(reply, `Add an ${a.maker} API key to install ${a.name}.`);

        await excuteQuery(`INSERT INTO ai_agent_settings (provider, installed, api_key, model, roles, daily_limit, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE installed = VALUES(installed), api_key = VALUES(api_key), model = VALUES(model), roles = VALUES(roles),
            daily_limit = VALUES(daily_limit), updated_by = VALUES(updated_by)`,
        [a.id, installed ? 1 : 0, stored, model, roles.join(","), limit, me.id]);
        return ok(reply, { id: a.id, installed }, installed ? `${a.name} is installed` : `${a.name} is not installed`);
    } catch (err) {
        console.error("SaveAgent error:", err);
        return fail(reply, "Could not save the agent.");
    }
};

/** My chats with the agents, newest first. */
const GetAgentChats = async (req, reply) => {
    try {
        await ensureTables();
        const rows = await excuteQuery("SELECT id, provider, title, date_created, date_updated FROM ai_agent_chats WHERE user_id = ? ORDER BY date_updated DESC LIMIT 200", [req.userdata.id]);
        return ok(reply, { chats: rows || [] });
    } catch (err) {
        console.error("GetAgentChats error:", err);
        return fail(reply, "Could not load your chats.");
    }
};

/** An answer still "waiting" after 10 minutes will not come (the server restarted): mark it failed. */
const expireStuck = (chatId) => excuteQuery(`UPDATE ai_agent_messages SET status = 'ERROR', content = 'No answer came back. Try again.'
    WHERE chat_id = ? AND status = 'PENDING' AND date_created < NOW() - INTERVAL 10 MINUTE`, [chatId]);

const myChat = async (userId, id) => (await excuteQuery("SELECT * FROM ai_agent_chats WHERE id = ? AND user_id = ?", [Number(id) || 0, userId]))?.[0] || null;

/** One of my chats with its messages. */
const GetAgentChat = async (req, reply) => {
    try {
        await ensureTables();
        const chat = await myChat(req.userdata.id, body(req).id);
        if (!chat) return fail(reply, "Chat not found.", 404);
        await expireStuck(chat.id);
        const messages = await excuteQuery("SELECT id, role, content, status, date_created FROM ai_agent_messages WHERE chat_id = ? ORDER BY id", [chat.id]);
        return ok(reply, { chat, messages: messages || [] });
    } catch (err) {
        console.error("GetAgentChat error:", err);
        return fail(reply, "Could not load this chat.");
    }
};

const DeleteAgentChat = async (req, reply) => {
    try {
        await ensureTables();
        const chat = await myChat(req.userdata.id, body(req).id);
        if (!chat) return fail(reply, "Chat not found.", 404);
        await excuteQuery("DELETE FROM ai_agent_messages WHERE chat_id = ?", [chat.id]);
        await excuteQuery("DELETE FROM ai_agent_chats WHERE id = ?", [chat.id]);
        return ok(reply, { id: chat.id }, "Chat deleted");
    } catch (err) {
        console.error("DeleteAgentChat error:", err);
        return fail(reply, "Could not delete this chat.");
    }
};

/** Gets the agent's answer and puts it in the waiting message (runs after the reply has gone back). */
const answerInBackground = async (a, s, me, chatId, pendingId, history) => {
    let answer;
    try {
        answer = a.id === "claude"
            ? await askClaude(s.key, s.model, systemPrompt(me, a.name), history)
            : a.id === "local"
                ? await askLocal(s.key, s.model, systemPrompt(me, a.name), history)
                : await askChatGPT(s.key, s.model, systemPrompt(me, a.name), history);
    } catch (err) {
        const msg = agentError(a.id, err);
        if (!msg) console.error("AskAgent error:", err);
        answer = { text: msg || "Could not get an answer. Try again.", status: "ERROR", model: s.model, input_tokens: 0, output_tokens: 0 };
    }
    try {
        await excuteQuery("UPDATE ai_agent_messages SET content = ?, model = ?, input_tokens = ?, output_tokens = ?, status = ? WHERE id = ?",
            [answer.text, answer.model, answer.input_tokens, answer.output_tokens, answer.status, pendingId]);
        await excuteQuery("UPDATE ai_agent_chats SET date_updated = NOW() WHERE id = ?", [chatId]);
    } catch (err) {
        console.error("AskAgent save error:", err);
    }
};

/**
 * Send a message to an agent (in a chat of mine, or a new one). Answers can take a minute or more, longer than a
 * web request may stay open, so this saves the message and a waiting answer and returns at once; the page reads
 * the chat again (getAgentChat) until the answer is there.
 */
const AskAgent = async (req, reply) => {
    try {
        await ensureTables();
        const me = req.userdata;
        const d = body(req);
        const a = CATALOG[String(d.agent || "")];
        if (!a) return fail(reply, "Unknown agent.");
        const text = String(d.text || "").trim();
        if (!text) return fail(reply, "Type a message first.");
        if (text.length > MAX_TEXT) return fail(reply, `That message is too long (${MAX_TEXT.toLocaleString()} characters at most).`);
        const s = (await settingsOf())[a.id];
        if (!s.installed || !s.key) return fail(reply, `${a.name} is not installed. Ask the Admin to install it in AI Hub.`);
        if (!s.roles.includes(Number(me.type))) return fail(reply, `${a.name} is not turned on for your role.`, 403);
        if (await sentToday(me.id) >= s.daily_limit) return fail(reply, `You have used today's ${s.daily_limit} messages. More tomorrow.`);

        let chat = d.chat_id ? await myChat(me.id, d.chat_id) : null;
        if (d.chat_id && !chat) return fail(reply, "Chat not found.", 404);
        if (chat && chat.provider !== a.id) return fail(reply, "This chat belongs to another agent.");
        if (chat) {
            await expireStuck(chat.id);
            const busy = (await excuteQuery("SELECT id FROM ai_agent_messages WHERE chat_id = ? AND status = 'PENDING' LIMIT 1", [chat.id]))?.[0];
            if (busy) return fail(reply, `${a.name} is still answering your last message.`);
        } else {
            const title = text.replace(/\s+/g, " ").slice(0, 80) || "New chat";
            const r = await excuteQuery("INSERT INTO ai_agent_chats (user_id, provider, title) VALUES (?, ?, ?)", [me.id, a.id, title]);
            chat = { id: r.insertId, provider: a.id, title };
        }
        // the conversation so far (only answers that worked), then the new message
        const earlier = (await excuteQuery(
            `SELECT role, content FROM (SELECT id, role, content FROM ai_agent_messages WHERE chat_id = ? AND (role = 'user' OR status IN ('OK','CUT_OFF'))
             ORDER BY id DESC LIMIT ${HISTORY}) t ORDER BY id`, [chat.id])) || [];
        const userMsg = await excuteQuery("INSERT INTO ai_agent_messages (chat_id, user_id, role, content) VALUES (?, ?, 'user', ?)", [chat.id, me.id, text]);
        const pending = await excuteQuery("INSERT INTO ai_agent_messages (chat_id, user_id, role, content, model, status) VALUES (?, ?, 'assistant', '', ?, 'PENDING')", [chat.id, me.id, s.model]);
        await excuteQuery("UPDATE ai_agent_chats SET date_updated = NOW() WHERE id = ?", [chat.id]);
        // the history must start with the person and alternate; drop a leading answer and merge repeats
        const history = [];
        for (const m of [...earlier, { role: "user", content: text }]) {
            const role = m.role === "assistant" ? "assistant" : "user";
            if (!history.length && role !== "user") continue;
            const last = history[history.length - 1];
            if (last && last.role === role) last.content += `\n\n${m.content}`;
            else history.push({ role, content: String(m.content) });
        }
        answerInBackground(a, s, me, chat.id, pending.insertId, history); // not awaited on purpose
        return ok(reply, { chat_id: chat.id, title: chat.title, user_message_id: userMsg.insertId, answer_id: pending.insertId });
    } catch (err) {
        console.error("AskAgent error:", err);
        return fail(reply, "Could not send the message. Try again.");
    }
};

module.exports = {
    GetAgents, SaveAgent, GetAgentChats, GetAgentChat, DeleteAgentChat, AskAgent,
    // for GBT Bot (Bot.js)
    CATALOG, ROLE_NAME, ensureTables, settingsOf, sentToday, claudeClient, agentError, LOCAL_OPTIONS,
};
