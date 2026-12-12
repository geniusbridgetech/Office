/**
 * GBT Bot: an AI assistant people simply message. It looks things up and does work in GBT Office for them,
 * using the agent the Admin installed in AI Hub (Claude first, else ChatGPT).
 *
 * How it stays safe:
 *  - Every tool calls the app's own API with the person's own login (fastify.inject with their headers), so the
 *    bot sees and does only what that person could see and do on the screens. No tool reads the database directly
 *    except the bot's own reminders.
 *  - Anything that sends, creates, changes or deletes is not done straight away: the bot stops, the page shows a
 *    "Do this?" card, and it runs only when the person clicks Confirm.
 *  - Answers are worked out in the background (they can take longer than a web request may stay open); the page
 *    reads the conversation again until the bot is done.
 *
 *   ai_bot_messages   the conversation: the person's messages, the bot's steps (with the tools it asked for), tool results
 *   ai_bot_reminders  the person's to-dos and reminders
 */
const axios = require("axios");
const { excuteQuery } = require("../../../Database/db");
const tenant = require("../../../Database/tenant");
const once = require("../../../Utils/once");
const A = require("./Agents");
const Checkin = require("../Attendance/Checkin");
const QuickReminder = require("./QuickReminder");

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });
const MAX_TEXT = 30000; // room for an attached text file
const MAX_STEPS = 8;         // model calls for one message (look up → look up → answer…)
const HISTORY_ROWS = 60;
const RESULT_CHARS = 12000;  // what one tool may hand back to the model
const pad = (n) => String(n).padStart(2, "0");
const localStamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parse = (s, dflt) => { try { return JSON.parse(s); } catch { return dflt; } };

const ensureTables = once(async () => {
    await A.ensureTables();
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_bot_messages (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        thread INT NOT NULL DEFAULT 1,
        role VARCHAR(10) NOT NULL,
        text MEDIUMTEXT NULL,
        data MEDIUMTEXT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'OK',
        provider VARCHAR(20) NULL,
        input_tokens INT NOT NULL DEFAULT 0,
        output_tokens INT NOT NULL DEFAULT 0,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_abm_user (user_id, thread, id),
        INDEX idx_abm_day (user_id, date_created)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_bot_threads (
        user_id INT NOT NULL,
        thread INT NOT NULL,
        title VARCHAR(120) NOT NULL DEFAULT 'New chat',
        pinned TINYINT NOT NULL DEFAULT 0,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        date_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, thread)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const pcol = await excuteQuery("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_bot_threads' AND COLUMN_NAME = 'project_id'");
    if (!pcol?.length) await excuteQuery("ALTER TABLE ai_bot_threads ADD COLUMN project_id INT NULL");
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_bot_projects (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        name VARCHAR(80) NOT NULL,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_abp_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await excuteQuery(`CREATE TABLE IF NOT EXISTS ai_bot_reminders (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        text VARCHAR(500) NOT NULL,
        due_at DATETIME NULL,
        done TINYINT NOT NULL DEFAULT 0,
        notified TINYINT NOT NULL DEFAULT 0,
        date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_abr_user (user_id, done, due_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
});

// ---------- calling the app's own API as the person ----------
class ToolError extends Error {}
let server = null; // the Fastify instance (set on the first request)

/** POST /<endpoint> with the person's own login. Returns `data`; throws ToolError with the app's message. */
const callApi = async (ctx, endpoint, data = {}) => {
    const res = await server.inject({
        method: "POST",
        url: `/${endpoint}`,
        headers: { ...ctx.headers, "content-type": "application/json" },
        payload: { data },
    });
    const j = parse(res.body, null);
    if (!j) throw new ToolError(`The app could not do this (${res.statusCode}).`);
    if (String(j.error) === "True" || res.statusCode >= 400) throw new ToolError(j.message || `Not allowed (${res.statusCode}).`);
    return j.data;
};
const authHeaders = (req) => {
    const h = req.headers || {};
    return { id: String(h.id || ""), token: String(h.token || ""), username: String(h.username || ""), entrykey: String(h.entrykey || "") };
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Plain text (with "# heading" and "- item" lines) → simple document HTML. */
const textToHtml = (text) => {
    const out = [];
    let list = null;
    const flush = () => { if (list) { out.push(`<ul>${list.map((li) => `<li>${esc(li)}</li>`).join("")}</ul>`); list = null; } };
    for (const raw of String(text || "").split(/\r?\n/)) {
        const line = raw.trimEnd();
        const li = line.match(/^\s*[-*•]\s+(.*)$/);
        if (li) { (list = list || []).push(li[1]); continue; }
        flush();
        const h = line.match(/^(#{1,3})\s+(.*)$/);
        if (h) out.push(`<h${h[1].length}>${esc(h[2])}</h${h[1].length}>`);
        else if (line.trim()) out.push(`<p>${esc(line)}</p>`);
    }
    flush();
    return out.join("") || "<p></p>";
};
const when = (s) => {
    const m = String(s || "").trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
    return m ? `${m[1]} ${m[2]}:${m[3]}:00` : null;
};
const nameOf = async (ctx, userId) => {
    const people = await callApi(ctx, "getChatUsers").catch(() => []);
    const p = (people || []).find((u) => Number(u.id) === Number(userId));
    return p ? (p.name || p.username) : null;
};
const chatName = async (ctx, convId) => {
    const convs = await callApi(ctx, "getChatConversations").catch(() => []);
    const c = (convs || []).find((x) => Number(x.id) === Number(convId));
    return c ? (c.title || c.other_user?.name || c.other_user?.username || `chat ${convId}`) : null;
};

// ---------- the tools ----------
const S = (properties, required = []) => ({ type: "object", properties, required });
const TOOLS = [
    {
        name: "search_people", label: "Looked up people",
        description: "Find people in this workspace by name, username, email, department or team. Gives their user id, which other tools need. Only people the user is allowed to see are returned.",
        schema: S({ query: { type: "string", description: "Part of a name, username, email, department or team. Empty lists everyone." } }),
        run: async (ctx, i) => {
            const q = String(i.query || "").toLowerCase().trim();
            const list = (await callApi(ctx, "getChatUsers")) || [];
            const hit = list.filter((u) => !q || [u.name, u.username, u.email, u.department, u.team].some((v) => String(v || "").toLowerCase().includes(q)));
            return { count: hit.length, people: hit.slice(0, 25).map((u) => ({ user_id: u.id, name: u.name, username: u.username, role: A.ROLE_NAME[Number(u.type)] || "", department: u.department || undefined, team: u.team || undefined, email: u.email || undefined, online: !!u.online })) };
        },
    },
    {
        name: "list_my_chats", label: "Looked at your chats",
        description: "The user's chat conversations (direct messages, groups, channels) with unread counts and the last message. Use it to find a conversation id.",
        schema: S({ query: { type: "string", description: "Only chats whose name contains this (optional)." } }),
        run: async (ctx, i) => {
            const q = String(i.query || "").toLowerCase().trim();
            const convs = (await callApi(ctx, "getChatConversations")) || [];
            const rows = convs.map((c) => ({
                conversation_id: c.id, type: c.type, name: c.title || c.other_user?.name || c.other_user?.username || "",
                unread: Number(c.unread_count ?? c.unread ?? 0), last_message: String(c.last_message || "").slice(0, 140), last_message_at: c.last_message_time || undefined,
            })).filter((c) => !q || c.name.toLowerCase().includes(q));
            return { count: rows.length, chats: rows.slice(0, 40) };
        },
    },
    {
        name: "read_chat", label: "Read a chat",
        description: "Read the latest messages of one of the user's chats (to summarise it or answer questions about it).",
        schema: S({ conversation_id: { type: "integer" }, limit: { type: "integer", description: "How many recent messages, 1-100 (default 50)." } }, ["conversation_id"]),
        run: async (ctx, i) => {
            const limit = Math.min(100, Math.max(1, Number(i.limit) || 50));
            const d = await callApi(ctx, "getChatMessages", { conversation_id: Number(i.conversation_id), limit });
            const msgs = Array.isArray(d) ? d : (d?.messages || []);
            return { messages: msgs.map((m) => ({ from: m.sender_name || m.sender_username, at: m.date_created || m.created_at, text: String(m.message ?? m.text ?? "").slice(0, 1000), type: m.message_type !== "text" ? m.message_type : undefined, file: m.attachment_name || undefined })) };
        },
    },
    {
        name: "search_files", label: "Searched files",
        description: "Find Docs and Sheets the user can open, by title.",
        schema: S({ query: { type: "string" }, kind: { type: "string", enum: ["doc", "sheet"], description: "Only docs or only sheets (optional)." } }),
        run: async (ctx, i) => {
            const d = await callApi(ctx, "listOfficeFiles", { q: String(i.query || ""), kind: i.kind, filter: "recent" });
            const files = Array.isArray(d) ? d : (d?.files || []);
            return { count: files.length, files: files.slice(0, 30).map((f) => ({ file_id: f.id, kind: f.kind, title: f.title, owner: f.owner_name, updated: f.date_updated })) };
        },
    },
    {
        name: "search_candidates", label: "Searched candidates",
        description: "Find candidates (people being placed) the user is allowed to see, by name or job role. Gives their stage in the pipeline.",
        schema: S({ query: { type: "string" } }),
        run: async (ctx, i) => {
            const d = await callApi(ctx, "searchProgressCandidates", { q: String(i.query || "") });
            const c = d?.candidates || [];
            return { count: c.length, candidates: c.slice(0, 30) };
        },
    },
    {
        name: "get_attendance", label: "Checked attendance",
        description: "Attendance records (punch in/out, status) for a month. Without user_id it is the user's own; Admin, HR and Managers may ask for someone else's.",
        schema: S({ user_id: { type: "integer" }, month: { type: "integer", description: "1-12" }, year: { type: "integer" } }),
        run: async (ctx, i) => {
            const now = new Date();
            const d = await callApi(ctx, "getUserAttendance", { user_id: Number(i.user_id) || ctx.user.id, month: Number(i.month) || now.getMonth() + 1, year: Number(i.year) || now.getFullYear() });
            const rows = Array.isArray(d) ? d : (d?.records || d?.rows || []);
            return {
                days: rows.length,
                records: rows.slice(0, 62).map((r) => ({
                    name: r.name, date: r.attendance_date, status: r.status, punch_in: r.punch_in, punch_out: r.punch_out,
                    hours: r.total_hours, work_mins: r.actual_work_mins ?? r.total_work_mins, break_mins: r.total_break_mins, due_mins: r.due_mins || undefined,
                })),
            };
        },
    },
    {
        name: "get_leave_calendar", label: "Checked leave and holidays",
        description: "Holidays, leave and days worked for a month. Without user_id it is the user's own; Admin, HR and Managers may ask for someone else's.",
        schema: S({ user_id: { type: "integer" }, month: { type: "integer" }, year: { type: "integer" } }),
        run: async (ctx, i) => callApi(ctx, "getCalendar", { user_id: Number(i.user_id) || ctx.user.id, month: i.month, year: i.year }),
    },
    {
        name: "list_meetings", label: "Looked at your meetings",
        description: "The user's GBT Meet meetings (hosted or invited), with time and join code.",
        schema: S({}),
        run: async (ctx) => ({ meetings: ((await callApi(ctx, "getMyMeetings")) || []).slice(0, 30) }),
    },
    {
        name: "list_reminders", label: "Looked at your to-dos",
        description: "The user's open to-dos and reminders.",
        schema: S({ include_done: { type: "boolean" } }),
        run: async (ctx, i) => ({
            reminders: (await excuteQuery(`SELECT id, text, due_at, done FROM ai_bot_reminders WHERE user_id = ? ${i.include_done ? "" : "AND done = 0"} ORDER BY done, due_at IS NULL, due_at, id LIMIT 100`, [ctx.user.id])) || [],
        }),
    },

    {
        name: "my_overview", label: "Looked at your dashboard",
        description: "The user's dashboard for today and this month: attendance, tasks, numbers for their role. Good for 'how am I doing' or 'what is on today'.",
        schema: S({}),
        run: async (ctx) => callApi(ctx, "getMyDashboard"),
    },
    {
        name: "list_my_tasks", label: "Looked at your tasks",
        description: "The user's open project tasks (title, project, due date, status) and the projects they can see.",
        schema: S({}),
        run: async (ctx) => { const d = await callApi(ctx, "getProjects"); return { my_tasks: d.my_tasks, projects: d.projects }; },
    },
    {
        name: "get_checklist", label: "Looked at your checklist",
        description: "The user's daily checklist for today: each item and whether it is ticked.",
        schema: S({}),
        run: async (ctx) => callApi(ctx, "getMyChecklist"),
    },
    {
        name: "read_mail", label: "Looked at your mail",
        description: "The user's GBT Mail: list threads in a folder (inbox, sent, drafts, starred, spam, trash), optionally matching a search.",
        schema: S({ folder: { type: "string", description: "inbox (default), sent, drafts, starred, spam or trash" }, query: { type: "string" } }),
        run: async (ctx, i) => {
            const d = await callApi(ctx, "getMailbox", { folder: String(i.folder || "inbox"), q: String(i.query || "") });
            const pick = (t) => Object.fromEntries(Object.entries(t).filter(([k, v]) => v !== null && v !== "" && /subject|from|to_|snippet|preview|date|unread|starred|count|thread_key|labels/i.test(k)));
            return { total: d?.total, threads: (d?.threads || []).slice(0, 25).map(pick) };
        },
    },
    {
        name: "get_work_report", label: "Looked at your daily report",
        description: "The user's daily work report: today's (if submitted), the form for their team, their candidates and recent reports.",
        schema: S({}),
        run: async (ctx) => {
            const d = await callApi(ctx, "getMyWorkReport");
            return { today: d?.today, can_submit: d?.can_submit, team: d?.team, form: d?.form, todays_report: d?.report, my_candidates: (d?.my_candidates || []).slice(0, 40), recent: (d?.recent || []).slice(0, 7) };
        },
    },
    {
        name: "get_candidate", label: "Opened a candidate",
        description: "Full details of one candidate (from search_candidates), if the user may see them: stage, recruiter, interviews, submissions, payments.",
        schema: S({ candidate_id: { type: "integer" } }, ["candidate_id"]),
        run: async (ctx, i) => callApi(ctx, "getPipelineCandidate", { id: Number(i.candidate_id) }),
    },
    {
        name: "search_sales", label: "Searched sales",
        description: "Sales (signed candidates) the user may see, by name/search and month (YYYY-MM). Only Sales staff and management can see sales.",
        schema: S({ query: { type: "string" }, month: { type: "string", description: "YYYY-MM (optional)" } }),
        run: async (ctx, i) => {
            const d = await callApi(ctx, "getSales", { search: String(i.query || ""), ...(i.month ? { month: String(i.month) } : {}) });
            const rows = Array.isArray(d) ? d : (d?.sales || d?.rows || []);
            return { count: rows.length, sales: rows.slice(0, 30) };
        },
    },

    // ---- these change something: the person confirms first ----
    {
        name: "send_message", write: true,
        description: "Send a chat message as the user, either to a person (to_user_id, opens the direct chat) or into an existing chat (conversation_id). The user is asked to confirm before it is sent.",
        schema: S({ to_user_id: { type: "integer" }, conversation_id: { type: "integer" }, text: { type: "string" } }, ["text"]),
        describe: async (ctx, i) => {
            const who = i.to_user_id ? await nameOf(ctx, i.to_user_id) : await chatName(ctx, i.conversation_id);
            return `Send a message to ${who || "this chat"}:\n“${String(i.text || "").slice(0, 2000)}”`;
        },
        run: async (ctx, i) => {
            const text = String(i.text || "").trim();
            if (!text) throw new ToolError("The message is empty.");
            let convId = Number(i.conversation_id) || 0;
            if (!convId) {
                if (!Number(i.to_user_id)) throw new ToolError("Say who to send it to.");
                const c = await callApi(ctx, "createDirectChat", { target_user_id: Number(i.to_user_id) });
                convId = Number(c?.id || c?.conversation_id || c?.conversation?.id);
                if (!convId) throw new ToolError("Could not open the chat with this person.");
            }
            await callApi(ctx, "sendChatMessage", { conversation_id: convId, message: text });
            return { sent: true, conversation_id: convId };
        },
    },
    {
        name: "create_doc", write: true,
        description: "Create a new GBT Doc owned by the user. text is plain text; lines starting with '# ' become headings and '- ' bullet points.",
        schema: S({ title: { type: "string" }, text: { type: "string" } }, ["title", "text"]),
        describe: async (ctx, i) => `Create a document “${String(i.title || "Untitled").slice(0, 150)}” (${String(i.text || "").length.toLocaleString()} characters).`,
        run: async (ctx, i) => {
            const d = await callApi(ctx, "createOfficeFile", { kind: "doc", title: String(i.title || "Untitled").slice(0, 200), content: JSON.stringify({ html: textToHtml(i.text) }) });
            return { created: true, file_id: d?.id, title: d?.title, open_in_app: `#/Docs/${d?.id}` };
        },
    },
    {
        name: "schedule_meeting", write: true,
        description: "Schedule a GBT Meet video meeting and send the join link to the invited people by direct message. starts_at is local time 'YYYY-MM-DD HH:mm'.",
        schema: S({ title: { type: "string" }, starts_at: { type: "string" }, invite_user_ids: { type: "array", items: { type: "integer" } } }, ["title", "starts_at"]),
        describe: async (ctx, i) => {
            const ids = (i.invite_user_ids || []).slice(0, 20);
            const names = [];
            for (const id of ids) names.push((await nameOf(ctx, id)) || `user ${id}`);
            return `Schedule the meeting “${String(i.title || "Meeting").slice(0, 150)}” at ${String(i.starts_at || "").replace("T", " ")}${names.length ? ` and send the link to ${names.join(", ")}` : ""}.`;
        },
        run: async (ctx, i) => {
            const at = when(i.starts_at);
            if (!at) throw new ToolError("Give the start as YYYY-MM-DD HH:mm.");
            const d = await callApi(ctx, "createMeeting", { title: String(i.title || "").slice(0, 255), scheduled_for: at.replace(" ", "T") });
            const code = d?.code;
            const invited = [];
            const failed = [];
            for (const uid of (i.invite_user_ids || []).slice(0, 20)) {
                try {
                    const c = await callApi(ctx, "createDirectChat", { target_user_id: Number(uid) });
                    const convId = Number(c?.id || c?.conversation_id || c?.conversation?.id);
                    await callApi(ctx, "sendChatMessage", { conversation_id: convId, message: `You're invited: ${i.title || "Meeting"} at ${at.slice(0, 16)}. Join my GBT meeting: #/Meet/${code}` });
                    invited.push(uid);
                } catch (e) { failed.push({ user_id: uid, why: e.message }); }
            }
            return { scheduled: true, code, starts_at: at.slice(0, 16), join: `#/Meet/${code}`, invited, failed };
        },
    },
    {
        name: "add_reminder", write: true,
        description: "Add a to-do for the user, optionally with a reminder time (local 'YYYY-MM-DD HH:mm'). GBT Office pops it up when it is due.",
        schema: S({ text: { type: "string" }, due_at: { type: "string" } }, ["text"]),
        describe: async (ctx, i) => `Add the to-do “${String(i.text || "").slice(0, 300)}”${when(i.due_at) ? `, reminding you at ${when(i.due_at).slice(0, 16)}` : ""}.`,
        run: async (ctx, i) => {
            const text = String(i.text || "").trim().slice(0, 500);
            if (!text) throw new ToolError("The to-do is empty.");
            const r = await excuteQuery("INSERT INTO ai_bot_reminders (user_id, text, due_at) VALUES (?, ?, ?)", [ctx.user.id, text, when(i.due_at)]);
            return { added: true, reminder_id: r.insertId };
        },
    },
    {
        name: "set_task_status", write: true,
        description: "Mark one of the user's project tasks as TODO, DOING or DONE. Find the task with list_my_tasks first.",
        schema: S({ task_id: { type: "integer" }, title: { type: "string" }, status: { type: "string", enum: ["TODO", "DOING", "DONE"] } }, ["task_id", "status"]),
        describe: async (ctx, i) => `Mark the task “${String(i.title || `number ${i.task_id}`).slice(0, 200)}” as ${i.status === "DONE" ? "done" : i.status === "DOING" ? "being worked on" : "to do"}.`,
        run: async (ctx, i) => { await callApi(ctx, "setTaskStatus", { id: i.task_id, status: i.status }); return { saved: true }; },
    },
    {
        // runs at once, with no Confirm step: "call Devang" should ring Devang straight away (a call is only a pop-up
        // they answer, nothing is changed or sent outside the office)
        name: "call_someone", label: "Called someone",
        description: "Call a colleague to come or to call back: a pop-up with a chime on their screen. It is placed at once, with no confirm step, so use it only when the person clearly asks to call someone. Find the person with search_people first; if more than one person matches the name, ask which one and do not call. message is short, e.g. 'Please come here' (use the person's own words when they give a reason). Afterwards say in one short sentence who you are calling.",
        schema: S({ user_id: { type: "integer" }, message: { type: "string" } }, ["user_id"]),
        describe: async (ctx, i) => `Call ${await nameOf(ctx, i.user_id)}: “${String(i.message || "Please come here").slice(0, 200)}”.`,
        run: async (ctx, i) => { await callApi(ctx, "callSomeone", { user_ids: [i.user_id], message: i.message || "Please come here" }); return { called: true }; },
    },
    {
        name: "complete_reminder", write: true,
        description: "Mark one of the user's to-dos as done.",
        schema: S({ reminder_id: { type: "integer" } }, ["reminder_id"]),
        describe: async (ctx, i) => {
            const r = (await excuteQuery("SELECT text FROM ai_bot_reminders WHERE id = ? AND user_id = ?", [Number(i.reminder_id) || 0, ctx.user.id]))?.[0];
            return `Mark the to-do “${r?.text || i.reminder_id}” as done.`;
        },
        run: async (ctx, i) => {
            const r = await excuteQuery("UPDATE ai_bot_reminders SET done = 1 WHERE id = ? AND user_id = ?", [Number(i.reminder_id) || 0, ctx.user.id]);
            if (!r.affectedRows) throw new ToolError("That to-do was not found.");
            return { done: true };
        },
    },
    {
        name: "send_email", write: true,
        description: "Send an email from the user's GBT Mail. to and cc are comma-separated addresses. The user confirms first.",
        schema: S({ to: { type: "string" }, cc: { type: "string" }, subject: { type: "string" }, text: { type: "string" } }, ["to", "subject", "text"]),
        describe: async (ctx, i) => `Email ${i.to}${i.cc ? ` (cc ${i.cc})` : ""}\nSubject: ${String(i.subject || "").slice(0, 200)}\n“${String(i.text || "").slice(0, 1500)}”`,
        run: async (ctx, i) => {
            const html = String(i.text || "").split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
            await callApi(ctx, "sendMail", { to: String(i.to || ""), cc: String(i.cc || ""), subject: String(i.subject || "").slice(0, 500), html });
            return { sent: true };
        },
    },
    {
        name: "submit_work_report", write: true,
        description: "Submit (or update) the user's daily work report for today: what they did, issues, plan for tomorrow. Use get_work_report first to see the form.",
        schema: S({ summary: { type: "string" }, issues: { type: "string" }, tomorrow: { type: "string" } }, ["summary"]),
        describe: async (ctx, i) => `Submit today's work report:\n“${String(i.summary || "").slice(0, 1500)}”${i.tomorrow ? `\nTomorrow: ${String(i.tomorrow).slice(0, 300)}` : ""}`,
        run: async (ctx, i) => {
            await callApi(ctx, "saveWorkReport", { summary: String(i.summary || ""), issues: String(i.issues || ""), tomorrow: String(i.tomorrow || "") });
            return { submitted: true };
        },
    },
    {
        name: "punch", write: true,
        description: "Punch the user's attendance: punch_in, punch_out, or a break (break1_out / break1_in … break5_in).",
        schema: S({ action: { type: "string", enum: ["punch_in", "punch_out", "break1_out", "break1_in", "break2_out", "break2_in", "break3_out", "break3_in"] } }, ["action"]),
        describe: async (ctx, i) => ({ punch_in: "Punch you in now.", punch_out: "Punch you out now." }[i.action] || `Record ${String(i.action || "").replace(/_/g, " ")} now.`),
        run: async (ctx, i) => {
            // Phone app: "Start my day" needs a live photo and location, which only the Attendance screen takes
            if (ctx.phoneApp && Checkin.needsCheckin(ctx.user?.type, String(i.action || ""), "ios")) {
                throw new ToolError("In the phone app, start your day from the Attendance screen: it takes your photo and location. I can record your breaks and the end of your day here.");
            }
            const d = await callApi(ctx, "punchAttendance", { action: String(i.action || ""), platform: "web" });
            return { done: true, record: d };
        },
    },
    {
        name: "add_leave", write: true,
        description: "Admin, HR and Managers only: record leave for people (dates YYYY-MM-DD). leave_type e.g. Sick, Casual, Paid, Other.",
        schema: S({ user_ids: { type: "array", items: { type: "integer" } }, date_from: { type: "string" }, date_to: { type: "string" }, leave_type: { type: "string" }, note: { type: "string" } }, ["user_ids", "date_from"]),
        describe: async (ctx, i) => {
            const names = [];
            for (const id of (i.user_ids || []).slice(0, 20)) names.push((await nameOf(ctx, id)) || `user ${id}`);
            return `Record ${i.leave_type || ""} leave for ${names.join(", ")} from ${i.date_from}${i.date_to && i.date_to !== i.date_from ? ` to ${i.date_to}` : ""}.`;
        },
        run: async (ctx, i) => callApi(ctx, "saveCalendarEntry", { kind: "LEAVE", user_ids: i.user_ids || [], date_from: i.date_from, date_to: i.date_to || i.date_from, leave_type: i.leave_type, note: i.note || "" }),
    },
    {
        name: "create_sheet", write: true,
        description: "Create a new GBT Sheet owned by the user from rows of values (the first row is the header).",
        schema: S({ title: { type: "string" }, rows: { type: "array", items: { type: "array", items: { type: "string" } } } }, ["title", "rows"]),
        describe: async (ctx, i) => `Create a spreadsheet “${String(i.title || "Untitled").slice(0, 150)}” with ${(i.rows || []).length} rows.`,
        run: async (ctx, i) => {
            const cells = {};
            const col = (c) => (c < 26 ? String.fromCharCode(65 + c) : String.fromCharCode(64 + Math.floor(c / 26)) + String.fromCharCode(65 + (c % 26)));
            (i.rows || []).slice(0, 2000).forEach((row, r) => (Array.isArray(row) ? row : []).slice(0, 52).forEach((v, c) => {
                if (v === null || v === undefined || v === "") return;
                cells[`${col(c)}${r + 1}`] = r === 0 ? { v: String(v), s: { b: 1 } } : { v: String(v) };
            }));
            const content = { sheets: [{ id: "s1", name: "Sheet1", cells, colW: {}, rowH: {}, frozen: { r: 1, c: 0 } }], active: "s1" };
            const d = await callApi(ctx, "createOfficeFile", { kind: "sheet", title: String(i.title || "Untitled").slice(0, 200), content: JSON.stringify(content) });
            return { created: true, file_id: d?.id, open_in_app: `#/Sheets/${d?.id}` };
        },
    },
];
const TOOL = Object.fromEntries(TOOLS.map((t) => [t.name, t]));

const runTool = async (ctx, call) => {
    const t = TOOL[call.name];
    if (!t) return { id: call.id, content: `Unknown tool ${call.name}.`, is_error: true };
    try {
        const out = await t.run(ctx, call.input || {});
        let s = JSON.stringify(out ?? null);
        if (s.length > RESULT_CHARS) s = `${s.slice(0, RESULT_CHARS)}… (cut, ask for less)`;
        return { id: call.id, content: s };
    } catch (err) {
        if (!(err instanceof ToolError)) console.error(`Bot tool ${call.name} error:`, err);
        return { id: call.id, content: err instanceof ToolError ? err.message : "Something went wrong running this.", is_error: true };
    }
};

// ---------- the model ----------
const systemPrompt = (user, voice, lang) => {
    const ws = user.workspace?.name || "GeniusBridgeTech";
    const d = new Date();
    return [
        `You are GBT Bot, the assistant inside GBT Office, the work app of ${ws} (a staffing and recruiting company).`,
        `You are helping ${user.name || user.username} (user id ${user.id}, ${A.ROLE_NAME[Number(user.type)] || "staff"}). Now it is ${localStamp(d)} (${d.toLocaleDateString("en-US", { weekday: "long" })}).`,
        "You do work by message: look things up with the tools and act with them. Never make up people, ids, chats, files or numbers; look them up.",
        "Tools that send, create or change something are confirmed by the user in the app: just call the tool (no need to ask 'shall I?' first). The app shows them a confirm card. Do one change at a time.",
        "If a name matches several people or chats, ask which one. If the user only wants a draft, write the draft in your reply and do not send it.",
        "The tools only return what this user is allowed to see. If something is not allowed, say so plainly.",
        "Keep replies short and friendly. Use short lists where they help. Times are local. Dates as YYYY-MM-DD.",
        "When a tool gives a link like #/Docs/12 or #/Meet/abc, include it as is: the app turns it into a button.",
        "When a message contains \"Attached file\", the whole file text is right there in the message: read it and answer from it directly (count, sum, summarise, rewrite). Do not say you need to open or load it.",
        "Talk like a helpful colleague, never like a program. Never mention tools, functions, APIs, code, JSON, databases or ids (user id, reminder id, file id, conversation id) in your reply.",
        "Instead of saying how you would do something, offer it in plain words, for example: 'Want me to submit it?' or 'Shall I send it?'.",
        "Answer in the language the user used: Hindi in Devanagari for Hindi, Hinglish for Hinglish, English for English.",
        ...(/^hi/i.test(lang || "") ? ["The user chose Hindi: always reply in simple Hindi (Devanagari script)."] : /^en/i.test(lang || "") ? ["The user chose English: always reply in simple English, even when they write in Hindi."] : []),
        ...(voice ? ["This conversation is by voice: your reply is read aloud. Answer in one to three short spoken sentences. No lists, no symbols, no links, no markdown. Say times the way people say them."] : []),
    ].join("\n");
};

/** Last line of defence: keep code details out of what the person reads. */
const TOOL_NAMES = () => TOOLS.map((t) => t.name);
const TECH = /\b(functions?|tool calls?|tools?|api|apis|endpoints?|json|database|schema|parameters?|user_id|conversation_id|reminder_id|file_id|candidate_id|to_user_id)\b/i;
const cleanReply = (text) => {
    let t = String(text || "");
    t = t.replace(/```(?:json)?\s*[\[{][\s\S]*?```/gi, ""); // raw data dumps
    const names = TOOL_NAMES();
    const nameRe = new RegExp(`\`?\\b(${names.join("|")})\\b\`?`, "i");
    // "I used the search_people tool and found…" → "I found…"
    const verb = "(?:used|called|ran|run|use|using|call|calling|via|with|through)";
    t = t.replace(new RegExp(`\\b(I\\s+)?${verb}\\s+(the\\s+)?\`?(${names.join("|")})\`?(\\s+(function|tool))?\\s+and\\s+`, "gi"), (m, i) => (i ? "I " : ""));
    t = t.replace(/\bI\s+I\b/g, "I");
    const out = [];
    for (const line of t.split("\n")) {
        // drop sentences that talk about tools, functions or ids
        const parts = line.split(/(?<=[.!?])\s+/).filter((sen) => !nameRe.test(sen) && !TECH.test(sen) && !/\bID\b\s*(is|:|#)?\s*\d+/i.test(sen));
        if (parts.length || !line.trim()) out.push(parts.join(" "));
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
};

/** Conversation rows → the model's message list (provider neutral first). */
const toTurns = (rows) => {
    // start at the person's first message in the window
    const start = rows.findIndex((r) => r.role === "user");
    const turns = [];
    let open = []; // tool calls still waiting for a result
    const closeOpen = () => {
        if (open.length) turns.push({ role: "tool", results: open.map((c) => ({ id: c.id, content: "Not done: the user moved on without confirming.", is_error: true })) });
        open = [];
    };
    for (const r of start < 0 ? [] : rows.slice(start)) {
        const data = parse(r.data, {}) || {};
        if (r.role === "user") { closeOpen(); turns.push({ role: "user", text: r.text || "" }); }
        else if (r.role === "assistant") {
            closeOpen();
            if (r.status === "ERROR" && !(data.calls || []).length) continue; // our own error notes are not the model's words
            turns.push({ role: "assistant", text: r.text || "", calls: data.calls || [], raw: data.raw || null, provider: r.provider });
            open = [...(data.calls || [])];
        } else if (r.role === "tool") {
            const results = data.results || [];
            const got = new Set(results.map((x) => x.id));
            const missing = open.filter((c) => !got.has(c.id)).map((c) => ({ id: c.id, content: "Not done.", is_error: true }));
            turns.push({ role: "tool", results: [...results, ...missing] });
            open = [];
        }
    }
    closeOpen();
    return turns;
};

const claudeMessages = (turns) => {
    const out = [];
    const push = (role, content) => {
        const last = out[out.length - 1];
        if (last && last.role === role) last.content.push(...content);
        else out.push({ role, content: [...content] });
    };
    for (const t of turns) {
        if (t.role === "user") push("user", [{ type: "text", text: t.text || "(empty)" }]);
        else if (t.role === "tool") push("user", t.results.map((x) => ({ type: "tool_result", tool_use_id: x.id, content: String(x.content), is_error: !!x.is_error })));
        else {
            const content = t.provider === "claude" && Array.isArray(t.raw) && t.raw.length
                ? t.raw
                : [...(t.text ? [{ type: "text", text: t.text }] : []), ...t.calls.map((c) => ({ type: "tool_use", id: c.id, name: c.name, input: c.input || {} }))];
            if (content.length) push("assistant", content);
        }
    }
    // tool results must come before any text in a user turn
    for (const m of out) if (m.role === "user") m.content.sort((a, b) => (a.type === "tool_result" ? 0 : 1) - (b.type === "tool_result" ? 0 : 1));
    return out;
};

const openaiMessages = (system, turns) => {
    const out = [{ role: "system", content: system }];
    for (const t of turns) {
        const last = out[out.length - 1];
        if (t.role === "user") {
            if (last.role === "user") last.content += `\n\n${t.text}`;
            else out.push({ role: "user", content: t.text || "(empty)" });
        } else if (t.role === "tool") {
            for (const x of t.results) out.push({ role: "tool", tool_call_id: x.id, content: String(x.content) });
        } else {
            out.push({
                role: "assistant", content: t.text || null,
                ...(t.calls.length ? { tool_calls: t.calls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.input || {}) } })) } : {}),
            });
        }
    }
    return out;
};

/** One model call. Returns { text, calls:[{id,name,input}], raw, usage }. */
const modelStep = async (ctx, rows) => {
    const turns = toTurns(rows);
    const system = systemPrompt(ctx.user, ctx.voice, ctx.lang);
    if (ctx.agent === "claude") {
        const client = A.claudeClient(ctx.key);
        const params = {
            model: ctx.model, max_tokens: 8000, system, messages: claudeMessages(turns),
            tools: TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })),
        };
        const r = ctx.model === "claude-haiku-5-5"
            ? await client.messages.create(params)
            : await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
        const text = (r.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim();
        const calls = (r.content || []).filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, input: b.input || {} }));
        let shown = text;
        if (r.stop_reason === "refusal") shown = text || "I can't help with that one.";
        if (r.stop_reason === "max_tokens" && !calls.length) shown = `${text}\n\n_(That answer was cut off. Ask me to continue.)_`;
        return { text: shown, calls, raw: r.content, usage: { in: r.usage?.input_tokens || 0, out: r.usage?.output_tokens || 0 } };
    }
    if (ctx.agent === "local") {
        // Ollama's own chat API: tool arguments are objects and there are no call ids, so we make them
        const msgs = openaiMessages(system, turns).map((m) => (m.tool_calls
            ? { ...m, content: m.content || "", tool_calls: m.tool_calls.map((c) => ({ function: { name: c.function.name, arguments: parse(c.function.arguments, {}) } })) }
            : m.role === "tool" ? { role: "tool", content: m.content } : m));
        const r = await axios.post(`${ctx.key}/api/chat`, {
            model: ctx.model, stream: false, options: A.LOCAL_OPTIONS, messages: msgs,
            tools: TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })),
        }, { timeout: 300 * 1000 });
        const m = r.data?.message || {};
        const calls = (m.tool_calls || []).map((c, i) => ({
            id: `local_${Date.now().toString(36)}_${i}`, name: c.function?.name,
            input: typeof c.function?.arguments === "string" ? parse(c.function.arguments, {}) : (c.function?.arguments || {}),
        })).filter((c) => c.name);
        let text = String(m.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        const usage = { in: r.data?.prompt_eval_count || 0, out: r.data?.eval_count || 0 };
        if (!text && !calls.length) {
            // small local models sometimes answer with nothing when they have tools but need none: ask once more without tools
            const again = await axios.post(`${ctx.key}/api/chat`, { model: ctx.model, stream: false, options: A.LOCAL_OPTIONS, messages: msgs }, { timeout: 300 * 1000 });
            text = String(again.data?.message?.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
            usage.in += again.data?.prompt_eval_count || 0; usage.out += again.data?.eval_count || 0;
        }
        return { text, calls, raw: null, usage };
    }
    const r = await axios.post("https://api.openai.com/v1/chat/completions", {
        model: ctx.model,
        messages: openaiMessages(system, turns),
        tools: TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })),
    }, { headers: { Authorization: `Bearer ${ctx.key}`, "Content-Type": "application/json" }, timeout: 180 * 1000 });
    const m = r.data?.choices?.[0]?.message || {};
    const calls = (m.tool_calls || []).filter((c) => c.type === "function").map((c) => ({ id: c.id, name: c.function.name, input: parse(c.function.arguments || "{}", {}) }));
    return { text: String(m.content || m.refusal || "").trim(), calls, raw: null, usage: { in: r.data?.usage?.prompt_tokens || 0, out: r.data?.usage?.completion_tokens || 0 } };
};

// ---------- running a conversation ----------
const busy = new Map(); // "<workspace>:<user>" → true while the bot works (one process)
const busyKey = (userId) => `${tenant.current().id}:${userId}`;

/** The chat to use: the one asked for (if it is mine), else my latest. */
const threadOf = async (userId, wanted) => {
    const w = Number(wanted) || 0;
    if (w > 0) {
        const mine = await excuteQuery("SELECT 1 FROM ai_bot_threads WHERE user_id = ? AND thread = ? UNION SELECT 1 FROM ai_bot_messages WHERE user_id = ? AND thread = ? LIMIT 1", [userId, w, userId, w]);
        if (mine?.length) return w;
    }
    const r = await excuteQuery(`SELECT MAX(t) t FROM (SELECT MAX(thread) t FROM ai_bot_messages WHERE user_id = ?
        UNION ALL SELECT MAX(thread) t FROM ai_bot_threads WHERE user_id = ?) x`, [userId, userId]);
    return Number(r?.[0]?.t || 1);
};
const nextThread = async (userId) => (await threadOf(userId, 0)) + 1;
const titleFrom = (text) => String(text || "").split("\n\nAttached file \u201c")[0].replace(/\s+/g, " ").trim().slice(0, 80) || "New chat";
const touchThread = async (userId, thread, text) => {
    await excuteQuery("INSERT IGNORE INTO ai_bot_threads (user_id, thread, title) VALUES (?, ?, ?)", [userId, thread, titleFrom(text)]);
    await excuteQuery("UPDATE ai_bot_threads SET date_updated = NOW(), title = IF(title = 'New chat', ?, title) WHERE user_id = ? AND thread = ?", [titleFrom(text), userId, thread]);
};
const threadRows = async (userId, thread) => (await excuteQuery(
    `SELECT * FROM (SELECT * FROM ai_bot_messages WHERE user_id = ? AND thread = ? ORDER BY id DESC LIMIT ${HISTORY_ROWS}) t ORDER BY id`, [userId, thread])) || [];
const addRow = (ctx, role, text, data, status = "OK", usage = null) => excuteQuery(
    "INSERT INTO ai_bot_messages (user_id, thread, role, text, data, status, provider, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [ctx.user.id, ctx.thread, role, text ?? "", data ? JSON.stringify(data) : null, status, ctx.agent, usage?.in || 0, usage?.out || 0]);

/** Which agent runs the bot for this person. */
const botAgent = async (user) => {
    const s = await A.settingsOf();
    // the Admin's choice in AI Hub, else the best one installed
    const order = s.bot && s.bot !== "auto" ? [s.bot] : ["claude", "chatgpt", "local"];
    for (const id of order) {
        const x = s[id];
        if (x?.installed && x.key && x.roles.includes(Number(user.type))) return { agent: id, name: A.CATALOG[id].name, key: x.key, model: x.model, daily_limit: x.daily_limit };
    }
    const anyInstalled = order.some((id) => s[id]?.installed && s[id]?.key);
    return { agent: null, reason: anyInstalled ? "GBT Bot is not turned on for your role." : "GBT Bot needs an AI agent. Ask your Admin to install Claude or ChatGPT in AI Hub." };
};

/** Model → tools → model… until it answers, or stops to ask the person to confirm a change. */
const runLoop = async (ctx) => {
    const key = busyKey(ctx.user.id);
    busy.set(key, true);
    try {
        for (let step = 0; step < MAX_STEPS; step++) {
            let res;
            try {
                res = await modelStep(ctx, await threadRows(ctx.user.id, ctx.thread));
            } catch (err) {
                const known = A.agentError(ctx.agent, err);
                if (!known) console.error("Bot model error:", err);
                await addRow(ctx, "assistant", known || "Something went wrong. Try again.", null, "ERROR");
                return;
            }
            const writes = res.calls.filter((c) => TOOL[c.name]?.write);
            const reads = res.calls.filter((c) => !TOOL[c.name]?.write);
            const shown = cleanReply(res.text) || (res.text && !res.calls.length ? "Done." : "") || (!res.calls.length ? "Sorry, I didn’t get an answer that time. Please ask again." : "");
            const row = await addRow(ctx, "assistant", shown, { calls: res.calls, raw: res.raw }, writes.length ? "CONFIRM" : "OK", res.usage);
            if (!res.calls.length) return;
            const results = [];
            for (const c of reads) results.push(await runTool(ctx, c));
            if (writes.length) {
                const actions = [];
                for (const c of writes) {
                    let summary;
                    try { summary = await TOOL[c.name].describe(ctx, c.input || {}); } catch { summary = c.name.replace(/_/g, " "); }
                    actions.push({ id: c.id, name: c.name, summary });
                }
                await excuteQuery("UPDATE ai_bot_messages SET data = ? WHERE id = ?", [JSON.stringify({ calls: res.calls, raw: res.raw, ready: results, actions }), row.insertId]);
                return; // waits for Confirm / Cancel
            }
            await addRow(ctx, "tool", "", { results });
        }
        await addRow(ctx, "assistant", "I stopped there because it was taking many steps. Tell me what to do next.", null, "OK");
    } catch (err) {
        console.error("Bot run error:", err);
        await addRow(ctx, "assistant", "Something went wrong. Try again.", null, "ERROR").catch(() => {});
    } finally {
        busy.delete(key);
    }
};

/** A change the bot asked for is waiting: settle it as "not done" (used when the person moves on). */
const settlePending = async (ctx, reason) => {
    const rows = await excuteQuery("SELECT * FROM ai_bot_messages WHERE user_id = ? AND thread = ? AND status = 'CONFIRM'", [ctx.user.id, ctx.thread]);
    for (const r of rows || []) {
        const data = parse(r.data, {}) || {};
        const results = [...(data.ready || []), ...(data.actions || []).map((a) => ({ id: a.id, content: reason, is_error: true }))];
        await addRow(ctx, "tool", "", { results });
        data.actions = (data.actions || []).map((a) => ({ ...a, result: "Not done", ok: false }));
        await excuteQuery("UPDATE ai_bot_messages SET status = 'CANCELLED', data = ? WHERE id = ?", [JSON.stringify(data), r.id]);
    }
};

/** Is this request from the iPhone / Android app? Its pages are served from capacitor://localhost (iPhone) or https://localhost (Android). */
const fromPhoneApp = (req) => {
    const origin = String(req.headers?.origin || "").toLowerCase();
    const platform = String(body(req).platform || "").toLowerCase();
    return origin.startsWith("capacitor://") || origin === "https://localhost" || origin === "http://localhost" || platform === "ios" || platform === "android";
};
const context = async (req) => {
    server = server || req.server;
    const user = req.userdata;
    const a = await botAgent(user);
    return { user, headers: authHeaders(req), phoneApp: fromPhoneApp(req), thread: await threadOf(user.id, body(req).thread), ...a };
};

// ---------- endpoints ----------
const LABELS = Object.fromEntries(TOOLS.map((t) => [t.name, t.label]));
/** The current conversation, ready to show. */
const GetBot = async (req, reply) => {
    try {
        await ensureTables();
        const ctx = await context(req);
        const rows = await threadRows(ctx.user.id, ctx.thread);
        const messages = [];
        for (const r of rows) {
            if (r.role === "tool") continue;
            const data = parse(r.data, {}) || {};
            if (r.role === "user") { messages.push({ id: r.id, role: "user", text: r.text, at: r.date_created }); continue; }
            const used = [...new Set((data.calls || []).filter((c) => !TOOL[c.name]?.write).map((c) => LABELS[c.name]).filter(Boolean))];
            const actions = (data.actions || []).map((a) => ({ summary: a.summary, result: a.result, ok: a.ok }));
            if (!r.text && !actions.length && !used.length) continue;
            messages.push({ id: r.id, role: "assistant", text: r.text, status: r.status, used, actions, at: r.date_created });
        }
        const t = await excuteQuery("SELECT title FROM ai_bot_threads WHERE user_id = ? AND thread = ?", [ctx.user.id, ctx.thread]);
        return ok(reply, {
            thread: ctx.thread, title: t?.[0]?.title || "", agent: ctx.agent ? { id: ctx.agent, name: ctx.name } : null, reason: ctx.reason || "",
            busy: busy.has(busyKey(ctx.user.id)), messages,
            used_today: await A.sentToday(ctx.user.id), daily_limit: ctx.daily_limit || 0,
        });
    } catch (err) {
        console.error("GetBot error:", err);
        return fail(reply, "Could not load GBT Bot.");
    }
};

/** The name in "call Devang" ("called Devang": how speech-to-text often writes it), "please ring Priti", "Devang ko call karo", "देवांग को कॉल करो"; else null. */
const quickCallName = (text) => {
    const t = String(text || "").trim().replace(/[.!?।]+$/, "").replace(/\s+/g, " ");
    if (t.length > 60) return null;
    const m = /^(?:please |pls |hey |ok )?(?:call|called|ring|phone)(?: up)? (.+?)(?: please| now| for me)?$/i.exec(t)
        || /^(.+?) (?:ko|को) (?:call|phone|bulao|bula lo|bulana|कॉल|फोन|बुलाओ|बुला लो)(?: karo| kar do| lagao| करो| कर दो| लगाओ)?$/i.exec(t);
    const name = m && m[1].trim();
    if (!name || /^(me|him|her|them|back|the |a |my |client|mujhe|मुझे)/i.test(name)) return null;
    return name.slice(0, 40);
};

/** Message the bot. It answers in the background; the page reads getBot until it is done. */
const AskBot = async (req, reply) => {
    try {
        await ensureTables();
        const ctx = await context(req);
        const text = String(body(req).text || "").trim();
        ctx.voice = !!body(req).voice; // asked by voice: the answer is read aloud, so it must be short and plain
        ctx.lang = String(body(req).lang || "").slice(0, 10); // the language the person picked (en-IN / hi-IN)
        if (!text) return fail(reply, "Type a message first.");
        // "remind me…": saved at once, without the AI, for everyone
        const quick = QuickReminder.parse(text);
        if (quick) {
            if (busy.has(busyKey(ctx.user.id))) return fail(reply, "GBT Bot is still working on your last message.");
            await settlePending(ctx, "Not done: the user sent a new message instead of confirming.");
            const saved = await excuteQuery("INSERT INTO ai_bot_reminders (user_id, text, due_at) VALUES (?, ?, ?)", [ctx.user.id, quick.text, quick.due_at]);
            const said = QuickReminder.answer(text, quick, ctx.lang);
            const u = await addRow(ctx, "user", text, null);
            await addRow(ctx, "assistant", said, null, "OK");
            await touchThread(ctx.user.id, ctx.thread, text);
            return ok(reply, { id: u.insertId, reminder: { id: saved.insertId, ...quick }, reply: { role: "assistant", text: said, status: "OK" } });
        }
        // "call Devang" / "Devang ko bulao": rung at once, without the AI (instant, and works with any model)
        const callName = quickCallName(text);
        if (callName) {
            if (busy.has(busyKey(ctx.user.id))) return fail(reply, "GBT Bot is still working on your last message.");
            const list = ((await callApi(ctx, "getChatUsers").catch(() => [])) || []).filter((u) => Number(u.id) !== Number(ctx.user.id));
            const q = callName.toLowerCase();
            const low = (v) => String(v || "").toLowerCase().trim();
            let hit = list.filter((u) => low(u.name) === q || low(u.username) === q);
            if (!hit.length) hit = list.filter((u) => low(u.name).split(/\s+/)[0] === q || low(u.name).startsWith(`${q} `));
            if (!hit.length) hit = list.filter((u) => low(u.name).includes(q));
            if (hit.length) {
                const hi = /^hi/i.test(ctx.lang || "");
                let said;
                if (hit.length === 1) {
                    const to = hit[0];
                    try {
                        await callApi(ctx, "callSomeone", { user_ids: [to.id], message: "Please call me" });
                        said = hi ? `${to.name} को कॉल कर रहा हूँ।` : `Calling ${to.name} now.`;
                    } catch (e) { said = `Could not call ${to.name}: ${e.message || "try again"}`; }
                } else {
                    const names = hit.slice(0, 5).map((u) => u.name);
                    said = hi ? `${names.join(", ")} में से किसे कॉल करूँ?` : `Which one shall I call: ${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}?`;
                }
                await settlePending(ctx, "Not done: the user sent a new message instead of confirming.");
                const u = await addRow(ctx, "user", text, null);
                await addRow(ctx, "assistant", said, null, "OK");
                await touchThread(ctx.user.id, ctx.thread, text);
                return ok(reply, { id: u.insertId, reply: { role: "assistant", text: said, status: "OK" } });
            }
            // no colleague by that name ("call the client"): the AI answers as usual
        }
        if (!ctx.agent) return fail(reply, ctx.reason);
        if (text.length > MAX_TEXT) return fail(reply, `That message is too long (${MAX_TEXT.toLocaleString()} characters at most).`);
        if (busy.has(busyKey(ctx.user.id))) return fail(reply, "GBT Bot is still working on your last message.");
        if (await A.sentToday(ctx.user.id) >= ctx.daily_limit) return fail(reply, `You have used today's ${ctx.daily_limit} messages. More tomorrow.`);
        await settlePending(ctx, "Not done: the user sent a new message instead of confirming.");
        const r = await addRow(ctx, "user", text, null);
        await touchThread(ctx.user.id, ctx.thread, text);
        busy.set(busyKey(ctx.user.id), true);
        runLoop(ctx); // not awaited on purpose
        return ok(reply, { id: r.insertId });
    } catch (err) {
        console.error("AskBot error:", err);
        return fail(reply, "Could not send the message. Try again.");
    }
};

/** Confirm (or cancel) the change the bot asked for. */
const ConfirmBot = async (req, reply) => {
    try {
        await ensureTables();
        const ctx = await context(req);
        const d = body(req);
        const row = (await excuteQuery("SELECT * FROM ai_bot_messages WHERE id = ? AND user_id = ? AND status = 'CONFIRM'", [Number(d.id) || 0, ctx.user.id]))?.[0];
        if (!row) return fail(reply, "This request was already answered.");
        if (busy.has(busyKey(ctx.user.id))) return fail(reply, "GBT Bot is still working.");
        const data = parse(row.data, {}) || {};
        ctx.thread = row.thread;
        ctx.voice = !!d.voice;
        ctx.lang = String(d.lang || "").slice(0, 10);
        // take the row first so a double click cannot run it twice
        const took = await excuteQuery("UPDATE ai_bot_messages SET status = 'RUNNING' WHERE id = ? AND status = 'CONFIRM'", [row.id]);
        if (!took.affectedRows) return fail(reply, "This request was already answered.");

        const results = [...(data.ready || [])];
        if (d.approve) {
            for (const a of data.actions || []) {
                const call = (data.calls || []).find((c) => c.id === a.id) || { id: a.id, name: a.name, input: {} };
                const res = await runTool(ctx, call);
                results.push(res);
                a.ok = !res.is_error;
                a.result = res.is_error ? res.content : "Done";
            }
        } else {
            for (const a of data.actions || []) {
                results.push({ id: a.id, content: "The user chose Cancel. Nothing was done.", is_error: true });
                a.ok = false;
                a.result = "Cancelled";
            }
        }
        await excuteQuery("UPDATE ai_bot_messages SET status = ?, data = ? WHERE id = ?", [d.approve ? "DONE" : "CANCELLED", JSON.stringify(data), row.id]);
        await addRow(ctx, "tool", "", { results });
        if (d.approve && ctx.agent) {
            busy.set(busyKey(ctx.user.id), true);
            runLoop(ctx); // the bot tells the person how it went
        } else {
            await addRow(ctx, "assistant", "Okay, I didn't do that.", null, "OK");
        }
        return ok(reply, { id: row.id, approved: !!d.approve, actions: data.actions });
    } catch (err) {
        console.error("ConfirmBot error:", err);
        return fail(reply, "Could not finish this. Try again.");
    }
};

/** Start a fresh conversation (the old one is kept, the bot just stops reading it). */
const NewBotThread = async (req, reply) => {
    try {
        await ensureTables();
        const ctx = await context(req);
        if (busy.has(busyKey(ctx.user.id))) return fail(reply, "GBT Bot is still working.");
        await settlePending(ctx, "Not done: the user started a new conversation.");
        const project = await myProject(ctx.user.id, body(req).project_id);
        // the open chat is still empty: use it rather than leaving empty chats behind
        const used = await excuteQuery("SELECT 1 FROM ai_bot_messages WHERE user_id = ? AND thread = ? LIMIT 1", [ctx.user.id, ctx.thread]);
        const thread = used?.length ? await nextThread(ctx.user.id) : ctx.thread;
        await excuteQuery("INSERT IGNORE INTO ai_bot_threads (user_id, thread, title) VALUES (?, ?, 'New chat')", [ctx.user.id, thread]);
        await excuteQuery("UPDATE ai_bot_threads SET project_id = ?, date_updated = NOW() WHERE user_id = ? AND thread = ?", [project, ctx.user.id, thread]);
        return ok(reply, { thread });
    } catch (err) {
        console.error("NewBotThread error:", err);
        return fail(reply, "Could not start a new conversation.");
    }
};

/** My chats with GBT Bot (pinned first, then newest), optionally only those whose title or messages match `q`. */
const GetBotThreads = async (req, reply) => {
    try {
        await ensureTables();
        const uid = req.userdata.id;
        // chats from before the list existed get a row (titled by their first message)
        const old = await excuteQuery(`SELECT m.thread, (SELECT x.text FROM ai_bot_messages x WHERE x.user_id = m.user_id AND x.thread = m.thread AND x.role = 'user' ORDER BY x.id LIMIT 1) first
            FROM ai_bot_messages m LEFT JOIN ai_bot_threads t ON t.user_id = m.user_id AND t.thread = m.thread
            WHERE m.user_id = ? AND t.thread IS NULL GROUP BY m.thread`, [uid]);
        for (const o of old || []) if (o.first) await excuteQuery("INSERT IGNORE INTO ai_bot_threads (user_id, thread, title) VALUES (?, ?, ?)", [uid, o.thread, titleFrom(o.first)]);
        const q = String(body(req).q || "").trim().slice(0, 100);
        const params = [uid];
        let where = "t.user_id = ?";
        if (q) {
            where += " AND (t.title LIKE ? OR EXISTS (SELECT 1 FROM ai_bot_messages s WHERE s.user_id = t.user_id AND s.thread = t.thread AND s.role IN ('user','assistant') AND s.text LIKE ?))";
            params.push(`%${q}%`, `%${q}%`);
        }
        const rows = await excuteQuery(`SELECT t.thread, t.title, t.pinned, t.project_id, t.date_updated,
            (SELECT COUNT(*) FROM ai_bot_messages c WHERE c.user_id = t.user_id AND c.thread = t.thread AND c.role = 'user') messages
            FROM ai_bot_threads t WHERE ${where} ORDER BY t.pinned DESC, t.date_updated DESC LIMIT 300`, params);
        const projects = await excuteQuery("SELECT id, name FROM ai_bot_projects WHERE user_id = ? ORDER BY name", [uid]);
        return ok(reply, { threads: (rows || []).filter((r) => r.messages > 0), projects: projects || [] });
    } catch (err) {
        console.error("GetBotThreads error:", err);
        return fail(reply, "Could not load your chats.");
    }
};

/** A project id only if it is mine (else no project). */
const myProject = async (uid, id) => {
    const n = Number(id) || 0;
    if (!n) return null;
    const r = await excuteQuery("SELECT id FROM ai_bot_projects WHERE id = ? AND user_id = ?", [n, uid]);
    return r?.length ? n : null;
};

/** Projects: folders that group my chats. Create, rename or delete (its chats stay, just leave the project). */
const SaveBotProject = async (req, reply) => {
    try {
        await ensureTables();
        const uid = req.userdata.id;
        const d = body(req);
        const id = Number(d.id) || 0;
        if (id && !(await myProject(uid, id))) return fail(reply, "Project not found.", 404);
        if (id && d.delete) {
            await excuteQuery("UPDATE ai_bot_threads SET project_id = NULL WHERE user_id = ? AND project_id = ?", [uid, id]);
            await excuteQuery("DELETE FROM ai_bot_projects WHERE id = ? AND user_id = ?", [id, uid]);
            return ok(reply, { id }, "Project deleted");
        }
        const name = String(d.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
        if (!name) return fail(reply, "Give the project a name.");
        if (id) {
            await excuteQuery("UPDATE ai_bot_projects SET name = ? WHERE id = ? AND user_id = ?", [name, id, uid]);
            return ok(reply, { id, name }, "Saved");
        }
        const count = await excuteQuery("SELECT COUNT(*) n FROM ai_bot_projects WHERE user_id = ?", [uid]);
        if (Number(count?.[0]?.n) >= 50) return fail(reply, "You can have up to 50 projects.");
        const r = await excuteQuery("INSERT INTO ai_bot_projects (user_id, name) VALUES (?, ?)", [uid, name]);
        return ok(reply, { id: r.insertId, name }, "Project created");
    } catch (err) {
        console.error("SaveBotProject error:", err);
        return fail(reply, "Could not save the project.");
    }
};

/** Rename, pin / unpin or delete one of my chats. */
const UpdateBotThread = async (req, reply) => {
    try {
        await ensureTables();
        const uid = req.userdata.id;
        const d = body(req);
        const thread = Number(d.thread) || 0;
        const row = (await excuteQuery("SELECT * FROM ai_bot_threads WHERE user_id = ? AND thread = ?", [uid, thread]))?.[0];
        if (!row) return fail(reply, "Chat not found.", 404);
        if (d.delete) {
            if (busy.has(busyKey(uid))) return fail(reply, "GBT Bot is still working. Try again in a moment.");
            await excuteQuery("DELETE FROM ai_bot_messages WHERE user_id = ? AND thread = ?", [uid, thread]);
            await excuteQuery("DELETE FROM ai_bot_threads WHERE user_id = ? AND thread = ?", [uid, thread]);
            return ok(reply, { thread }, "Chat deleted");
        }
        if (d.title !== undefined) {
            const title = String(d.title || "").replace(/\s+/g, " ").trim().slice(0, 120);
            if (!title) return fail(reply, "Give the chat a name.");
            await excuteQuery("UPDATE ai_bot_threads SET title = ? WHERE user_id = ? AND thread = ?", [title, uid, thread]);
        }
        if (d.pinned !== undefined) await excuteQuery("UPDATE ai_bot_threads SET pinned = ? WHERE user_id = ? AND thread = ?", [d.pinned ? 1 : 0, uid, thread]);
        if (d.project_id !== undefined) await excuteQuery("UPDATE ai_bot_threads SET project_id = ? WHERE user_id = ? AND thread = ?", [await myProject(uid, d.project_id), uid, thread]);
        return ok(reply, { thread }, "Saved");
    } catch (err) {
        console.error("UpdateBotThread error:", err);
        return fail(reply, "Could not update the chat.");
    }
};

/** My open to-dos; ones that just fell due come back once in `due_now` (the app pops them up). */
const GetBotReminders = async (req, reply) => {
    try {
        await ensureTables();
        const uid = req.userdata.id;
        // only the full-screen alert takes the reminders that fell due (claim), so a list on some screen cannot swallow them
        const due = body(req).claim ? ((await excuteQuery("SELECT id, text, due_at FROM ai_bot_reminders WHERE user_id = ? AND done = 0 AND notified = 0 AND due_at IS NOT NULL AND due_at <= NOW()", [uid])) || []) : [];
        if (due.length) await excuteQuery(`UPDATE ai_bot_reminders SET notified = 1 WHERE id IN (${due.map(() => "?").join(",")})`, due.map((r) => r.id));
        const open = (await excuteQuery("SELECT id, text, due_at FROM ai_bot_reminders WHERE user_id = ? AND done = 0 ORDER BY due_at IS NULL, due_at, id LIMIT 100", [uid])) || [];
        return ok(reply, { reminders: open, due_now: due });
    } catch (err) {
        console.error("GetBotReminders error:", err);
        return fail(reply, "Could not load your to-dos.");
    }
};

/** Set a reminder straight from the top bar, no AI: { text, in_minutes }. Minutes from now, so the server's clock and time zone decide. */
const AddBotReminder = async (req, reply) => {
    try {
        await ensureTables();
        const d = body(req);
        const text = String(d.text || "").replace(/\s+/g, " ").trim().slice(0, 300);
        const mins = parseInt(d.in_minutes);
        if (!text) return fail(reply, "Write what to remind you about.");
        if (!(mins >= 1 && mins <= 60 * 24 * 366)) return fail(reply, "Pick a time from 1 minute to a year from now.");
        const r = await excuteQuery("INSERT INTO ai_bot_reminders (user_id, text, due_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))", [req.userdata.id, text, mins]);
        const row = (await excuteQuery("SELECT id, text, due_at FROM ai_bot_reminders WHERE id = ?", [r.insertId]))[0];
        return ok(reply, { reminder: row }, "Reminder set");
    } catch (err) {
        console.error("AddBotReminder error:", err);
        return fail(reply, "Could not set the reminder.");
    }
};

/** Remind me again later: { id, minutes } (5 to 1440). */
const SnoozeBotReminder = async (req, reply) => {
    try {
        await ensureTables();
        const d = body(req);
        const mins = Math.min(1440, Math.max(5, parseInt(d.minutes) || 10));
        const r = await excuteQuery("UPDATE ai_bot_reminders SET due_at = DATE_ADD(NOW(), INTERVAL ? MINUTE), notified = 0 WHERE id = ? AND user_id = ? AND done = 0", [mins, Number(d.id) || 0, req.userdata.id]);
        if (!r.affectedRows) return fail(reply, "To-do not found.", 404);
        return ok(reply, { id: Number(d.id), minutes: mins }, "Snoozed");
    } catch (err) {
        console.error("SnoozeBotReminder error:", err);
        return fail(reply, "Could not snooze the reminder.");
    }
};

/** The person ticks a to-do off (or deletes it) themselves. */
const DoneBotReminder = async (req, reply) => {
    try {
        await ensureTables();
        const d = body(req);
        const sql = d.remove ? "DELETE FROM ai_bot_reminders WHERE id = ? AND user_id = ?" : "UPDATE ai_bot_reminders SET done = 1 WHERE id = ? AND user_id = ?";
        const r = await excuteQuery(sql, [Number(d.id) || 0, req.userdata.id]);
        if (!r.affectedRows) return fail(reply, "To-do not found.", 404);
        return ok(reply, { id: Number(d.id) }, d.remove ? "Deleted" : "Done");
    } catch (err) {
        console.error("DoneBotReminder error:", err);
        return fail(reply, "Could not update the to-do.");
    }
};

module.exports = { GetBot, AskBot, ConfirmBot, NewBotThread, GetBotThreads, UpdateBotThread, SaveBotProject, GetBotReminders, DoneBotReminder, SnoozeBotReminder, AddBotReminder, _test: { cleanReply, toTurns, claudeMessages, openaiMessages, textToHtml, TOOLS } };
