/**
 * Social: one connector per platform. Each connector talks to that platform's own official API and nothing else.
 *
 *   fields      what the Admin enters to connect (ids and access tokens made in the platform's developer console)
 *   check       proves the details work and returns the account's name (and follower count where the platform gives it)
 *   publish     sends one post: { text, link, media: [{ url (public address), path (file on disk), kind: image|video, name }] }
 *               returns { id, url } of the post on the platform
 *   stats       likes, comments, shares, views of a post we sent           (only where the platform's API offers it)
 *   comments    comments on a post we sent, and reply                     (only where the platform's API offers it)
 *
 * `io.http` does every network call, so tests can replace it. A connector throws an Error whose message is plain
 * enough to show to the Admin.
 */
const fs = require("fs");
const path = require("path");

const GRAPH = "https://graph.facebook.com/v21.0";
const TIMEOUT = 60 * 1000;

const io = {
    /** method, url, { headers, json, form, body } → parsed JSON (or {}). Throws with the platform's own message. */
    http: async (method, url, opt = {}) => {
        const headers = { ...(opt.headers || {}) };
        let body = opt.body;
        if (opt.json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opt.json); }
        if (opt.form) body = opt.form;
        const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(opt.timeout || TIMEOUT) });
        const text = await res.text();
        let data = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 300) }; }
        if (!res.ok || data.error || data.ok === false) {
            const m = data.error?.message || data.error_description || data.description || data.message || data.detail || data.title
                || (typeof data.error === "string" ? data.error : "") || data.raw || `The platform answered ${res.status}`;
            const err = new Error(String(m).slice(0, 400));
            err.status = res.status;
            throw err;
        }
        data.__headers = res.headers;
        return data;
    },
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};

const qs = (o) => new URLSearchParams(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""))).toString();
const withLink = (text, link) => (link && !String(text).includes(link) ? `${text}\n\n${link}`.trim() : String(text || ""));
const images = (p) => p.media.filter((m) => m.kind === "image");
const videos = (p) => p.media.filter((m) => m.kind === "video");
const fileBlob = (m) => new Blob([fs.readFileSync(m.path)]);
const need = (ok, message) => { if (!ok) throw new Error(message); };

/* ───────────────────────── Telegram (a bot that is admin of the channel or group) ───────────────────────── */

const tg = (c, method) => `https://api.telegram.org/bot${c.token}/${method}`;
const telegram = {
    id: "telegram", name: "Telegram", icon: "telegram", limit: 4096, media: "optional",
    about: "Posts to your channel or group through a bot.",
    steps: ["In Telegram, open @BotFather and send /newbot. It gives you a bot token.", "Add the bot to your channel or group as an administrator.", "The chat is your channel's @name (for example @mycompany) or the group's number."],
    fields: [{ key: "token", label: "Bot token", secret: true }, { key: "chat", label: "Channel or group (for example @mycompany)" }],
    check: async (c) => {
        await io.http("GET", tg(c, "getMe"));
        const chat = (await io.http("GET", `${tg(c, "getChat")}?${qs({ chat_id: c.chat })}`)).result;
        const count = (await io.http("GET", `${tg(c, "getChatMemberCount")}?${qs({ chat_id: c.chat })}`).catch(() => ({}))).result;
        return { name: chat.title || chat.username || String(c.chat), handle: chat.username ? `@${chat.username}` : "", followers: Number(count) || null };
    },
    publish: async (c, p) => {
        const text = withLink(p.text, p.link);
        const m = p.media[0];
        let r;
        if (!m) r = await io.http("POST", tg(c, "sendMessage"), { json: { chat_id: c.chat, text } });
        else {
            const form = new FormData();
            form.set("chat_id", String(c.chat));
            if (text) form.set("caption", text.slice(0, 1024));
            form.set(m.kind === "video" ? "video" : "photo", fileBlob(m), m.name || path.basename(m.path));
            r = await io.http("POST", tg(c, m.kind === "video" ? "sendVideo" : "sendPhoto"), { form });
        }
        const msg = r.result || {};
        const user = msg.chat?.username;
        return { id: String(msg.message_id || ""), url: user && msg.message_id ? `https://t.me/${user}/${msg.message_id}` : "" };
    },
};

/* ───────────────────────── Facebook page ───────────────────────── */

const facebook = {
    id: "facebook", name: "Facebook page", icon: "facebook", limit: 5000, media: "optional",
    about: "Posts to your Facebook page.",
    steps: ["Create an app at developers.facebook.com (type: Business).", "Give it the permissions pages_manage_posts, pages_read_engagement and pages_manage_engagement.", "Make a Page access token for your page (a long-lived one) and copy the Page ID from the page's About section."],
    fields: [{ key: "page", label: "Page ID" }, { key: "token", label: "Page access token", secret: true }],
    check: async (c) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(c.page)}?${qs({ fields: "name,followers_count,fan_count", access_token: c.token })}`);
        return { name: r.name || "Facebook page", handle: "", followers: Number(r.followers_count ?? r.fan_count) || null };
    },
    publish: async (c, p) => {
        const page = encodeURIComponent(c.page);
        const v = videos(p)[0], im = images(p)[0];
        let r, id;
        if (v) { r = await io.http("POST", `${GRAPH}/${page}/videos`, { json: { file_url: v.url, description: withLink(p.text, p.link), access_token: c.token } }); id = r.id; }
        else if (im) { r = await io.http("POST", `${GRAPH}/${page}/photos`, { json: { url: im.url, caption: withLink(p.text, p.link), access_token: c.token } }); id = r.post_id || r.id; }
        else { r = await io.http("POST", `${GRAPH}/${page}/feed`, { json: { message: p.text, link: p.link || undefined, access_token: c.token } }); id = r.id; }
        return { id: String(id), url: `https://www.facebook.com/${id}` };
    },
    stats: async (c, id) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(id)}?${qs({ fields: "likes.summary(true).limit(0),comments.summary(true).limit(0),shares", access_token: c.token })}`);
        return { likes: r.likes?.summary?.total_count || 0, comments: r.comments?.summary?.total_count || 0, shares: r.shares?.count || 0 };
    },
    comments: async (c, id) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(id)}/comments?${qs({ fields: "id,message,from,created_time", limit: 50, access_token: c.token })}`);
        return (r.data || []).map((x) => ({ id: x.id, from: x.from?.name || "Someone", text: x.message || "", at: x.created_time }));
    },
    reply: async (c, commentId, text) => { await io.http("POST", `${GRAPH}/${encodeURIComponent(commentId)}/comments`, { json: { message: text, access_token: c.token } }); },
};

/* ───────────────────────── Instagram (Business or Creator account linked to a Facebook page) ───────────────────────── */

const igWait = async (c, id) => {
    // A video is processed by Instagram before it can be published
    for (let i = 0; i < 30; i++) {
        const r = await io.http("GET", `${GRAPH}/${id}?${qs({ fields: "status_code", access_token: c.token })}`);
        if (r.status_code === "FINISHED") return;
        need(r.status_code !== "ERROR" && r.status_code !== "EXPIRED", "Instagram could not process this video. Use an MP4 (H.264) under 15 minutes.");
        await io.wait(4000);
    }
    throw new Error("Instagram is still processing the video. Try again in a few minutes.");
};
const instagram = {
    id: "instagram", name: "Instagram", icon: "instagram", limit: 2200, media: "required",
    about: "Posts photos and videos to your Instagram Business or Creator account.",
    steps: ["Your Instagram must be a Business or Creator account linked to a Facebook page.", "In your app at developers.facebook.com add the permissions instagram_basic, instagram_content_publish and instagram_manage_comments.", "Copy the Instagram account ID and make a long-lived access token."],
    fields: [{ key: "account", label: "Instagram account ID" }, { key: "token", label: "Access token", secret: true }],
    check: async (c) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(c.account)}?${qs({ fields: "username,followers_count", access_token: c.token })}`);
        return { name: r.username ? `@${r.username}` : "Instagram", handle: r.username ? `@${r.username}` : "", followers: Number(r.followers_count) || null };
    },
    publish: async (c, p) => {
        const acc = encodeURIComponent(c.account);
        need(p.media.length, "Instagram needs a photo or a video.");
        const caption = withLink(p.text, p.link).slice(0, 2200);
        const make = (m, extra = {}) => io.http("POST", `${GRAPH}/${acc}/media`, {
            json: { ...(m.kind === "video" ? { media_type: extra.is_carousel_item ? "VIDEO" : "REELS", video_url: m.url } : { image_url: m.url }), ...extra, access_token: c.token },
        });
        let creation;
        if (p.media.length === 1) {
            creation = (await make(p.media[0], { caption })).id;
            if (p.media[0].kind === "video") await igWait(c, creation);
        } else {
            const children = [];
            for (const m of p.media.slice(0, 10)) {
                const id = (await make(m, { is_carousel_item: true })).id;
                if (m.kind === "video") await igWait(c, id);
                children.push(id);
            }
            creation = (await io.http("POST", `${GRAPH}/${acc}/media`, { json: { media_type: "CAROUSEL", children: children.join(","), caption, access_token: c.token } })).id;
        }
        const r = await io.http("POST", `${GRAPH}/${acc}/media_publish`, { json: { creation_id: creation, access_token: c.token } });
        const link = await io.http("GET", `${GRAPH}/${r.id}?${qs({ fields: "permalink", access_token: c.token })}`).catch(() => ({}));
        return { id: String(r.id), url: link.permalink || "" };
    },
    stats: async (c, id) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(id)}?${qs({ fields: "like_count,comments_count", access_token: c.token })}`);
        return { likes: r.like_count || 0, comments: r.comments_count || 0 };
    },
    comments: async (c, id) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(id)}/comments?${qs({ fields: "id,text,username,timestamp", limit: 50, access_token: c.token })}`);
        return (r.data || []).map((x) => ({ id: x.id, from: x.username ? `@${x.username}` : "Someone", text: x.text || "", at: x.timestamp }));
    },
    reply: async (c, commentId, text) => { await io.http("POST", `${GRAPH}/${encodeURIComponent(commentId)}/replies`, { json: { message: text, access_token: c.token } }); },
};

/* ───────────────────────── LinkedIn (a company page or a person) ───────────────────────── */

// LinkedIn's API is versioned by month and keeps about a year of versions: use the month two months back
const liVersion = () => {
    if (/^\d{6}$/.test(process.env.LINKEDIN_API_VERSION || "")) return process.env.LINKEDIN_API_VERSION;
    const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 2);
    return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const liHead = (c) => ({ Authorization: `Bearer ${c.token}`, "LinkedIn-Version": liVersion(), "X-Restli-Protocol-Version": "2.0.0" });
const liAuthor = (c) => {
    const a = String(c.author || "").trim();
    if (/^urn:li:(organization|person):/.test(a)) return a;
    return /^\d+$/.test(a) ? `urn:li:organization:${a}` : `urn:li:person:${a}`;
};
// No page number: post as the person the token belongs to (their id comes from LinkedIn's sign-in details)
const liMe = async (c) => {
    const a = String(c.author || "").trim();
    // only a page number (digits) or a full urn:li:… counts; a name typed there means "post as yourself"
    if (/^\d+$/.test(a) || /^urn:li:(organization|person):\S+$/.test(a)) return c;
    c = { ...c, author: "" };
    const r = await io.http("GET", "https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${c.token}` } });
    need(r.sub, "LinkedIn: this token cannot read your profile. Make it with the openid and profile scopes too, or enter your company page number.");
    return { ...c, author: `urn:li:person:${r.sub}`, _name: r.name };
};
// LinkedIn often refuses with an empty 403: say which step and the usual reason
const liStep = async (step, fn, c) => {
    const who = c ? (liAuthor(c).startsWith("urn:li:organization:") ? ` (posting as company page ${liAuthor(c).split(":").pop()}: that needs w_organization_social; clear the page number to post as yourself)` : " (posting as your own profile)") : "";
    step += who;
    try { return await fn(); }
    catch (e) {
        const m = String(e?.message || e);
        if (/\b403\b|ACCESS_DENIED|permission/i.test(m)) throw new Error(`LinkedIn refused ${step}. Make a new token with w_member_social ticked (the app needs the product "Share on LinkedIn"), then reconnect. To post as the company page the token needs w_organization_social instead. LinkedIn said: ${m.slice(0, 300)}`);
        if (/\b401\b|expired|invalid.?token/i.test(m)) throw new Error(`LinkedIn: the token has expired or is wrong (${step}). Make a new one and reconnect.`);
        throw new Error(`LinkedIn (${step}): ${m}`);
    }
};
const liUpload = async (c, m) => {
    const kind = m.kind === "video" ? "videos" : "images";
    need(m.kind === "image", "LinkedIn: only photos can be attached from here for now. Post the video's link instead.");
    const init = await liStep("the photo upload", () => io.http("POST", `https://api.linkedin.com/rest/${kind}?action=initializeUpload`, { headers: liHead(c), json: { initializeUploadRequest: { owner: liAuthor(c) } } }), c);
    await liStep("the photo file", () => io.http("PUT", init.value.uploadUrl, { headers: { Authorization: `Bearer ${c.token}` }, body: fs.readFileSync(m.path) }));
    return init.value.image;
};
const linkedin = {
    id: "linkedin", name: "LinkedIn", icon: "linkedin", limit: 3000, media: "optional",
    about: "Posts to your LinkedIn company page (or your own profile).",
    steps: ["Create an app at linkedin.com/developers and link it to your company page.", "Add the products \"Share on LinkedIn\" and \"Sign In with LinkedIn using OpenID Connect\" (your own profile), or \"Community Management API\" (the company page; LinkedIn approves it).", "Make a token in the OAuth token generator with openid, profile and w_member_social (profile) or w_organization_social (page). Tokens last 60 days."],
    fields: [{ key: "author", label: "Company page number (empty: post as yourself)", optional: true }, { key: "token", label: "Access token", secret: true }],
    check: async (c0) => {
        const c = await liMe(c0);
        const author = liAuthor(c);
        if (author.startsWith("urn:li:organization:")) {
            const id = author.split(":").pop();
            const r = await io.http("GET", `https://api.linkedin.com/rest/organizations/${id}`, { headers: liHead(c) });
            return { name: r.localizedName || "LinkedIn page", handle: r.vanityName ? `linkedin.com/company/${r.vanityName}` : "", followers: null };
        }
        return { name: c._name || "LinkedIn profile", handle: "", followers: null };
    },
    publish: async (c0, p) => {
        const c = await liMe(c0);
        const post = {
            author: liAuthor(c), commentary: p.text, visibility: "PUBLIC", lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
            distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        };
        const im = images(p);
        if (im.length === 1) post.content = { media: { id: await liUpload(c, im[0]) } };
        else if (im.length > 1) { const ids = []; for (const m of im.slice(0, 9)) ids.push({ id: await liUpload(c, m) }); post.content = { multiImage: { images: ids } }; }
        else if (videos(p).length) need(false, "LinkedIn: only photos can be attached from here for now. Post the video's link instead.");
        else if (p.link) post.content = { article: { source: p.link, title: p.text.split("\n")[0].slice(0, 200) || p.link } };
        const r = await liStep("the post", () => io.http("POST", "https://api.linkedin.com/rest/posts", { headers: liHead(c), json: post }), c);
        const id = r.__headers?.get?.("x-restli-id") || r.id || "";
        return { id: String(id), url: id ? `https://www.linkedin.com/feed/update/${id}` : "" };
    },
};

/* ───────────────────────── X (Twitter) ───────────────────────── */

const x = {
    id: "x", name: "X (Twitter)", icon: "x", limit: 280, media: "none",
    about: "Posts text and links to your X account. Photos and videos are not sent to X yet.",
    steps: ["Create a project and app at developer.x.com.", "Switch on \"OAuth 2.0\" with the scopes tweet.read, tweet.write and users.read.", "Make a user access token for your account and paste it here. X tokens are short-lived unless you also allow offline.access."],
    fields: [{ key: "token", label: "User access token", secret: true }],
    check: async (c) => {
        const r = await io.http("GET", "https://api.x.com/2/users/me?user.fields=public_metrics", { headers: { Authorization: `Bearer ${c.token}` } });
        return { name: r.data?.name || "X account", handle: r.data?.username ? `@${r.data.username}` : "", followers: r.data?.public_metrics?.followers_count ?? null, user: r.data?.username || "" };
    },
    publish: async (c, p, info) => {
        const r = await io.http("POST", "https://api.x.com/2/tweets", { headers: { Authorization: `Bearer ${c.token}` }, json: { text: withLink(p.text, p.link).slice(0, 280) } });
        const id = r.data?.id || "";
        return { id: String(id), url: id ? `https://x.com/${info?.user || "i"}/status/${id}` : "" };
    },
    stats: async (c, id) => {
        const r = await io.http("GET", `https://api.x.com/2/tweets/${encodeURIComponent(id)}?tweet.fields=public_metrics`, { headers: { Authorization: `Bearer ${c.token}` } });
        const m = r.data?.public_metrics || {};
        return { likes: m.like_count || 0, comments: m.reply_count || 0, shares: m.retweet_count || 0, views: m.impression_count || 0 };
    },
};

/* ───────────────────────── Pinterest ───────────────────────── */

const pinterest = {
    id: "pinterest", name: "Pinterest", icon: "pinterest", limit: 500, media: "required",
    about: "Saves a photo as a pin on one of your boards.",
    steps: ["Create an app at developers.pinterest.com.", "Make an access token with pins:write and boards:read.", "Open your board; its number is in the app's board list (API → boards)."],
    fields: [{ key: "board", label: "Board ID" }, { key: "token", label: "Access token", secret: true }],
    check: async (c) => {
        const head = { Authorization: `Bearer ${c.token}` };
        const u = await io.http("GET", "https://api.pinterest.com/v5/user_account", { headers: head });
        const b = await io.http("GET", `https://api.pinterest.com/v5/boards/${encodeURIComponent(c.board)}`, { headers: head });
        return { name: `${u.username || "Pinterest"} / ${b.name || "board"}`, handle: u.username ? `@${u.username}` : "", followers: Number(u.follower_count) || null };
    },
    publish: async (c, p) => {
        const im = images(p)[0];
        need(im, "Pinterest needs a photo.");
        const lines = p.text.split("\n");
        const r = await io.http("POST", "https://api.pinterest.com/v5/pins", {
            headers: { Authorization: `Bearer ${c.token}` },
            json: { board_id: c.board, title: lines[0].slice(0, 100), description: p.text.slice(0, 500), link: p.link || undefined, media_source: { source_type: "image_url", url: im.url } },
        });
        return { id: String(r.id), url: r.id ? `https://www.pinterest.com/pin/${r.id}/` : "" };
    },
};

/* ───────────────────────── WhatsApp (Cloud API: a message to each number on a contact list) ───────────────────────── */

const waNumber = (n) => { const d = String(n || "").replace(/\D/g, ""); return d.length === 10 ? `91${d}` : d; };
const whatsapp = {
    id: "whatsapp", name: "WhatsApp Business", icon: "whatsapp", limit: 4096, media: "optional", needsList: true,
    about: "Sends the post as a message to each number on a contact list. WhatsApp has no public feed.",
    steps: ["In your app at developers.facebook.com add the product WhatsApp and connect your business number.", "Copy the Phone number ID and make a permanent access token (System user) with whatsapp_business_messaging.", "WhatsApp only delivers a free message to people who wrote to you in the last 24 hours. For everyone else, enter the name of an approved message template."],
    fields: [{ key: "phone", label: "Phone number ID" }, { key: "token", label: "Access token", secret: true }, { key: "template", label: "Approved template name (optional)", optional: true }, { key: "lang", label: "Template language (for example en)", optional: true }],
    check: async (c) => {
        const r = await io.http("GET", `${GRAPH}/${encodeURIComponent(c.phone)}?${qs({ fields: "display_phone_number,verified_name", access_token: c.token })}`);
        return { name: r.verified_name || "WhatsApp Business", handle: r.display_phone_number || "", followers: null };
    },
    /** p.numbers: the contact list. Returns how many were accepted; throws when none were. */
    publish: async (c, p) => {
        const numbers = [...new Set((p.numbers || []).map(waNumber).filter((n) => n.length >= 10))];
        need(numbers.length, "Choose a WhatsApp contact list with at least one number.");
        const text = withLink(p.text, p.link);
        const m = p.media[0];
        let sent = 0, last = "";
        for (const to of numbers) {
            let msg;
            if (c.template) {
                const header = m ? [{ type: "header", parameters: [{ type: m.kind, [m.kind]: { link: m.url } }] }] : [];
                msg = { type: "template", template: { name: c.template, language: { code: c.lang || "en" }, components: [...header, { type: "body", parameters: [{ type: "text", text: text.replace(/\s*\n\s*/g, " ").slice(0, 1000) }] }] } };
            } else if (m) msg = { type: m.kind, [m.kind]: { link: m.url, caption: text.slice(0, 1024) } };
            else msg = { type: "text", text: { body: text, preview_url: !!p.link } };
            try {
                await io.http("POST", `${GRAPH}/${encodeURIComponent(c.phone)}/messages`, { headers: { Authorization: `Bearer ${c.token}` }, json: { messaging_product: "whatsapp", to, ...msg } });
                sent++;
            } catch (e) { last = e.message; }
            await io.wait(120);
        }
        need(sent, `WhatsApp did not accept the message${last ? `: ${last}` : "."}`);
        return { id: "", url: "", note: `Sent to ${sent} of ${numbers.length} numbers${sent < numbers.length && last ? ` (last problem: ${last})` : ""}` };
    },
};

/* ───────────────────────── YouTube (videos and Shorts on the company channel) ───────────────────────── */

const YT = "https://www.googleapis.com/youtube/v3";
/** A fresh access token from the saved refresh token (Google access tokens live one hour). */
const ytToken = async (c) => {
    const r = await io.http("POST", "https://oauth2.googleapis.com/token", {
        form: new URLSearchParams({ client_id: c.client_id, client_secret: c.client_secret, refresh_token: c.refresh_token, grant_type: "refresh_token" }),
    });
    need(r.access_token, "Google did not give an access token. Make the refresh token again.");
    return { Authorization: `Bearer ${r.access_token}` };
};
const youtube = {
    id: "youtube", name: "YouTube", icon: "youtube", limit: 5000, media: "required",
    about: "Uploads a video to your channel. A tall video of up to 3 minutes shows as a Short.",
    steps: [
        "In console.cloud.google.com make a project and switch on \"YouTube Data API v3\".",
        "Under Credentials make an \"OAuth client ID\" (type: Web application) and add https://developers.google.com/oauthplayground as a redirect address.",
        "Open developers.google.com/oauthplayground, press the gear, tick \"Use your own OAuth credentials\" and enter the client ID and secret.",
        "Choose the scopes youtube.upload, youtube.readonly and youtube.force-ssl, sign in with the channel's Google account, and press \"Exchange authorization code for tokens\". Copy the refresh token.",
        "Until Google has checked your project, every video uploaded this way stays private on the channel.",
    ],
    fields: [{ key: "client_id", label: "Client ID" }, { key: "client_secret", label: "Client secret", secret: true }, { key: "refresh_token", label: "Refresh token", secret: true }],
    check: async (c) => {
        const r = await io.http("GET", `${YT}/channels?part=snippet,statistics&mine=true`, { headers: await ytToken(c) });
        const ch = r.items?.[0];
        need(ch, "This Google account has no YouTube channel.");
        const subs = ch.statistics?.hiddenSubscriberCount ? null : Number(ch.statistics?.subscriberCount);
        return { name: ch.snippet?.title || "YouTube channel", handle: ch.snippet?.customUrl || "", followers: Number.isFinite(subs) ? subs : null, channel: ch.id };
    },
    /** The first line of the text is the title; all of it is the description. Words that start with # become tags. */
    publish: async (c, p) => {
        const v = videos(p)[0];
        need(v, "YouTube needs a video.");
        const head = await ytToken(c);
        const text = withLink(p.text, p.link);
        const title = (String(p.text || "").split("\n").find((l) => l.trim()) || v.name || "Video").replace(/[<>]/g, "").trim().slice(0, 100);
        const tags = [...new Set((text.match(/#[\p{L}\p{N}_]+/gu) || []).map((t) => t.slice(1)))].slice(0, 15);
        const size = fs.statSync(v.path).size;
        const type = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" }[path.extname(v.path).toLowerCase()] || "video/*";
        // 1. say what the video is; YouTube answers with the address to send the file to
        const start = await io.http("POST", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
            headers: { ...head, "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": type },
            json: { snippet: { title, description: text.replace(/[<>]/g, "").slice(0, 5000), tags, categoryId: "22" }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } },
        });
        const to = start.__headers?.get?.("location");
        need(to, "YouTube did not open an upload. Try again.");
        // 2. send the file
        const r = await io.http("PUT", to, { headers: { ...head, "Content-Type": type }, body: fileBlob(v), timeout: 20 * 60 * 1000 });
        need(r.id, "YouTube did not confirm the upload.");
        const note = r.status?.privacyStatus && r.status.privacyStatus !== "public" ? `YouTube saved it as ${r.status.privacyStatus}. Google keeps uploads private until it has checked your project.` : "";
        return { id: String(r.id), url: `https://www.youtube.com/watch?v=${r.id}`, note };
    },
    stats: async (c, id) => {
        const r = await io.http("GET", `${YT}/videos?part=statistics&id=${encodeURIComponent(id)}`, { headers: await ytToken(c) });
        const m = r.items?.[0]?.statistics || {};
        return { likes: Number(m.likeCount) || 0, comments: Number(m.commentCount) || 0, shares: 0, views: Number(m.viewCount) || 0 };
    },
    comments: async (c, id) => {
        const r = await io.http("GET", `${YT}/commentThreads?part=snippet&maxResults=50&order=time&videoId=${encodeURIComponent(id)}`, { headers: await ytToken(c) });
        return (r.items || []).map((t) => { const s = t.snippet?.topLevelComment?.snippet || {}; return { id: t.snippet?.topLevelComment?.id || t.id, from: s.authorDisplayName || "", text: s.textOriginal || "", at: s.publishedAt || "" }; });
    },
    reply: async (c, commentId, text) => { await io.http("POST", `${YT}/comments?part=snippet`, { headers: await ytToken(c), json: { snippet: { parentId: commentId, textOriginal: text } } }); },
};

/* ───────────────────────── not built yet: shown in the list so the Admin knows they are planned ───────────────────────── */

const soon = (id, name, about) => ({ id, name, icon: id, soon: true, about, fields: [], steps: [], limit: 0, media: "optional" });

// Facebook, Instagram, LinkedIn, YouTube and WhatsApp are offered. The other connectors stay in this file, unused, in case one is wanted again.
const LIST = [facebook, instagram, linkedin, youtube, whatsapp];
const byId = Object.fromEntries(LIST.map((p) => [p.id, p]));

/** What Office shows: no functions. */
const view = (p) => ({ id: p.id, name: p.name, icon: p.icon, about: p.about, steps: p.steps, soon: !!p.soon, limit: p.limit, media: p.media, needsList: !!p.needsList,
    fields: p.fields, stats: !!p.stats, comments: !!p.comments });

module.exports = { io, LIST, byId, view, waNumber, liHead, liAuthor };
