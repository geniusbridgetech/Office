const { excuteQuery } = require("../../../Database/db");
const CT = require("../../../Utils/CompanyTime");
const once = require("../../../Utils/once");
const { ROLES } = require("../../../Utils/Security");

/**
 * LinkedIn Sales Automation & Seat Tracker.
 * Strictly accessible ONLY to Sales user accounts (type === 4, team === 'SALES').
 */

const WORKER_URL = (process.env.AUTOMATION_WORKER_URL || "http://127.0.0.1:2105").replace(/\/$/, "");
const PRESET_KEYWORDS = ["Data Science", "Backend Developer", "Full Stack Developer", "Cybersecurity"];

const DEFAULT_TEMPLATES = [
  {
    title: "1. Direct Open-to-Work Outreach",
    body: "Hi {firstName}, I noticed you are open to new opportunities in {role}. At Genius Bridge Technologies (GBT), we help tech professionals with CV marketing, profile positioning, and direct recruiter outreach to land interviews faster. Would you be open to a quick chat?",
  },
  {
    title: "2. CV Marketing & Recruiter Reach",
    body: "Hello {firstName}, your background in {role} caught my attention. We work with IT professionals at GBT to optimize resumes and market their profiles directly to hiring managers and US recruiters. Are you currently exploring new roles?",
  },
  {
    title: "3. Job Placement Support",
    body: "Hi {firstName}, hope your week is going well! I'm reaching out from GBT—we specialize in dedicated job search support, resume marketing, and interview scheduling for {role} professionals. Let me know if you'd like to hear how our process works.",
  },
  {
    title: "4. Short & Friendly Intro",
    body: "Hi {firstName}, great profile! I help {role} specialists get more recruiter visibility through targeted CV marketing and job placement support at GBT. Open to connecting and sharing a quick overview?",
  },
  {
    title: "5. Interview Acceleration",
    body: "Hello {firstName}, I saw you're open to {role} roles. Many strong engineers struggle to get past ATS filters—at GBT we handle resume marketing and daily recruiter submissions on your behalf. Would you like more details?",
  },
  {
    title: "6. US IT Staffing & Bench Marketing",
    body: "Hi {firstName}, I'm with Genius Bridge Technologies. We provide end-to-end profile marketing and placement support for {role} candidates looking for their next role. Happy to connect if you are actively interviewing!",
  },
  {
    title: "7. Personalized Role Highlight",
    body: "Hi {firstName}, your experience in {role} looks solid. Our team at GBT partners with professionals like you to revamp their CV, market their profile to active recruiters, and line up interviews. Interested in a brief chat?",
  },
  {
    title: "8. Quick Check-In",
    body: "Hello {firstName}, I noticed you're exploring {role} opportunities. We help candidates stand out to hiring teams with full CV marketing and job placement assistance. Would you like me to share how we can help you land your next offer?",
  },
  {
    title: "9. Dedicated Career Marketing",
    body: "Hi {firstName}, reaching out from GBT! If you're actively looking for {role} positions, our team can market your CV to hundreds of relevant recruiters and manage outreach for you. Let me know if you'd like to discuss!",
  },
  {
    title: "10. Fast-Track Job Search",
    body: "Hi {firstName}, saw your {role} profile and wanted to connect. At GBT, we support candidates with professional CV marketing and recruiter outreach so you can focus on cracking interviews. Are you open to learning more?",
  },
];

const isSalesUser = (user) =>
  Number(user?.type) === ROLES.USER && String(user?.team || "").toUpperCase() === "SALES";

const body = (req) => req.body?.data || req.body || {};
const ok = (reply, data, message = "OK") => reply.send({ error: "False", status: 1, message, data });
const fail = (reply, message, code = 200) => reply.code(code).send({ error: "True", status: 0, message });

const ensureTables = once(async () => {
  await excuteQuery(`
    CREATE TABLE IF NOT EXISTS linkedin_seats (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL UNIQUE,
      user_name VARCHAR(120) NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'STOPPED',
      current_step VARCHAR(255) NULL,
      keywords TEXT NULL,
      open_to_work_only TINYINT(1) NOT NULL DEFAULT 1,
      daily_limit INT NOT NULL DEFAULT 25,
      sent_today INT NOT NULL DEFAULT 0,
      replies_today INT NOT NULL DEFAULT 0,
      interested_today INT NOT NULL DEFAULT 0,
      stats_date DATE NULL,
      last_error TEXT NULL,
      last_heartbeat DATETIME NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await excuteQuery(`
    CREATE TABLE IF NOT EXISTS linkedin_templates (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      title VARCHAR(150) NOT NULL,
      body TEXT NOT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      sort_order INT NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_lt_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await excuteQuery(`
    CREATE TABLE IF NOT EXISTS linkedin_runs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      user_name VARCHAR(120) NULL,
      keywords TEXT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'RUNNING',
      profiles_scanned INT NOT NULL DEFAULT 0,
      messages_sent INT NOT NULL DEFAULT 0,
      replies_found INT NOT NULL DEFAULT 0,
      current_step VARCHAR(255) NULL,
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ended_at DATETIME NULL,
      INDEX idx_lr_user (user_id, started_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await excuteQuery(`
    CREATE TABLE IF NOT EXISTS linkedin_run_logs (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      run_id INT NOT NULL,
      user_id INT NOT NULL,
      level VARCHAR(20) NOT NULL DEFAULT 'INFO',
      message VARCHAR(500) NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_lrl_run (run_id, id),
      INDEX idx_lrl_user (user_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Ensure reply tracking columns exist on linkedin_leads
  await excuteQuery("ALTER TABLE linkedin_leads ADD COLUMN last_reply TEXT NULL").catch(() => {});
  await excuteQuery("ALTER TABLE linkedin_leads ADD COLUMN replied_at DATETIME NULL").catch(() => {});
});

async function ensureUserSeatAndTemplates(user) {
  await ensureTables();
  const [seat] = await excuteQuery("SELECT * FROM linkedin_seats WHERE user_id = ? LIMIT 1", [user.id]);
  if (!seat) {
    await excuteQuery(
      `INSERT INTO linkedin_seats (user_id, user_name, status, keywords, open_to_work_only, daily_limit, stats_date)
       VALUES (?, ?, 'STOPPED', ?, 1, 25, ${await CT.sqlToday()})`,
      [user.id, user.name || user.username, JSON.stringify(PRESET_KEYWORDS)]
    );
  } else {
    // Reset daily counters if stats_date is from an earlier day
    await excuteQuery(
      `UPDATE linkedin_seats
       SET sent_today = 0, replies_today = 0, interested_today = 0, stats_date = ${await CT.sqlToday()}
       WHERE user_id = ? AND (stats_date IS NULL OR stats_date < ${await CT.sqlToday()})`,
      [user.id]
    );
  }

  const existingTemplates = await excuteQuery(
    "SELECT id FROM linkedin_templates WHERE user_id = ? LIMIT 1",
    [user.id]
  );
  if (!existingTemplates || existingTemplates.length === 0) {
    for (let idx = 0; idx < DEFAULT_TEMPLATES.length; idx++) {
      const t = DEFAULT_TEMPLATES[idx];
      await excuteQuery(
        "INSERT INTO linkedin_templates (user_id, title, body, is_active, sort_order) VALUES (?, ?, ?, 1, ?)",
        [user.id, t.title, t.body, idx + 1]
      );
    }
  }
}

async function callWorker(endpoint, payload) {
  try {
    const res = await fetch(`${WORKER_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok && json.ok !== false, data: json };
  } catch (err) {
    return {
      ok: false,
      error: `Automation worker offline (${err.message}). Start it in /Automation with "npm start".`,
    };
  }
}

const parseKeywords = (raw) => {
  try {
    const arr = JSON.parse(raw || "[]");
    return Array.isArray(arr) && arr.length ? arr : PRESET_KEYWORDS;
  } catch {
    return PRESET_KEYWORDS;
  }
};

const emitSeatUpdate = (userId, payload) => {
  try {
    if (global.io) {
      global.io.to(`user_${userId}`).emit("linkedin_automation_update", payload);
    }
  } catch { /* ignore */ }
};

/* ------------------------------------------------------------------ Sales-only endpoints */

const GetAutomationState = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureUserSeatAndTemplates(me);

    const [seat] = await excuteQuery("SELECT * FROM linkedin_seats WHERE user_id = ? LIMIT 1", [me.id]);
    const templates = await excuteQuery(
      "SELECT id, title, body, is_active, sort_order FROM linkedin_templates WHERE user_id = ? ORDER BY sort_order ASC, id ASC",
      [me.id]
    );
    const runs = await excuteQuery(
      "SELECT * FROM linkedin_runs WHERE user_id = ? ORDER BY id DESC LIMIT 15",
      [me.id]
    );
    const activeRunId = runs?.[0]?.id || 0;
    const logs = activeRunId
      ? await excuteQuery(
          "SELECT id, run_id, level, message, created_at FROM linkedin_run_logs WHERE user_id = ? ORDER BY id DESC LIMIT 60",
          [me.id]
        )
      : [];
    const replies = await excuteQuery(
      `SELECT id, profile_url, name, headline, location, status, note_sent, last_reply, replied_at, date_updated, sale_id
       FROM linkedin_leads
       WHERE owner_id = ? AND (status IN ('REPLIED', 'INTERESTED', 'JOINED') OR last_reply IS NOT NULL)
       ORDER BY COALESCE(replied_at, date_updated) DESC LIMIT 50`,
      [me.id]
    );

    return ok(reply, {
      seat: { ...seat, keywords: parseKeywords(seat?.keywords) },
      preset_keywords: PRESET_KEYWORDS,
      templates: templates || [],
      runs: runs || [],
      logs: (logs || []).reverse(),
      replies: replies || [],
    });
  } catch (e) {
    console.error("[Automation] getState:", e.message);
    return fail(reply, "Could not load automation state.");
  }
};

const SaveAutomationSettings = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureUserSeatAndTemplates(me);
    const d = body(req);

    if (Array.isArray(d.keywords)) {
      const cleaned = d.keywords.map((k) => String(k || "").trim()).filter(Boolean).slice(0, 15);
      const dailyLimit = Math.max(1, Math.min(60, Number(d.daily_limit) || 25));
      const openOnly = d.open_to_work_only === false || d.open_to_work_only === 0 ? 0 : 1;
      await excuteQuery(
        "UPDATE linkedin_seats SET keywords = ?, open_to_work_only = ?, daily_limit = ? WHERE user_id = ?",
        [JSON.stringify(cleaned.length ? cleaned : PRESET_KEYWORDS), openOnly, dailyLimit, me.id]
      );
    }

    if (d.template && d.template.id) {
      const title = String(d.template.title || "").trim().slice(0, 150);
      const tplBody = String(d.template.body || "").trim().slice(0, 1500);
      const isActive = d.template.is_active === false || d.template.is_active === 0 ? 0 : 1;
      if (title && tplBody) {
        await excuteQuery(
          "UPDATE linkedin_templates SET title = ?, body = ?, is_active = ? WHERE id = ? AND user_id = ?",
          [title, tplBody, isActive, Number(d.template.id), me.id]
        );
      }
    }

    return ok(reply, {}, "Settings saved.");
  } catch (e) {
    console.error("[Automation] saveSettings:", e.message);
    return fail(reply, "Could not save settings.");
  }
};

const StartSeat = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureUserSeatAndTemplates(me);

    const [seat] = await excuteQuery("SELECT * FROM linkedin_seats WHERE user_id = ? LIMIT 1", [me.id]);
    const keywords = parseKeywords(seat?.keywords);
    const templates = await excuteQuery(
      "SELECT id, title, body FROM linkedin_templates WHERE user_id = ? AND is_active = 1 ORDER BY sort_order ASC",
      [me.id]
    );

    if (!templates || templates.length === 0) {
      return fail(reply, "Enable at least one approach message template before starting.");
    }

    // Close any stale running run for this user
    await excuteQuery(
      "UPDATE linkedin_runs SET status = 'STOPPED', ended_at = NOW() WHERE user_id = ? AND status IN ('RUNNING', 'PAUSED')",
      [me.id]
    );

    const runRes = await excuteQuery(
      "INSERT INTO linkedin_runs (user_id, user_name, keywords, status, current_step) VALUES (?, ?, ?, 'RUNNING', 'Starting LinkedIn seat...')",
      [me.id, me.name || me.username, JSON.stringify(keywords)]
    );
    const runId = runRes.insertId;

    await excuteQuery(
      "UPDATE linkedin_seats SET status = 'RUNNING', current_step = 'Starting LinkedIn seat...', last_error = NULL, last_heartbeat = NOW() WHERE user_id = ?",
      [me.id]
    );
    await excuteQuery(
      "INSERT INTO linkedin_run_logs (run_id, user_id, level, message) VALUES (?, ?, 'INFO', ?)",
      [runId, me.id, `Started automation run #${runId} for: ${keywords.join(", ")}`]
    );

    const workerRes = await callWorker("/start", {
      userId: me.id,
      userName: me.name || me.username,
      runId,
      keywords,
      openToWorkOnly: Boolean(seat?.open_to_work_only),
      dailyLimit: Number(seat?.daily_limit || 25),
      sentToday: Number(seat?.sent_today || 0),
      templates,
      auth: {
        id: req.headers.id,
        token: req.headers.token,
        username: req.headers.username,
        entrykey: req.headers.entrykey,
      },
    });

    if (!workerRes.ok) {
      await excuteQuery(
        "UPDATE linkedin_seats SET status = 'ERROR', current_step = 'Worker offline', last_error = ? WHERE user_id = ?",
        [workerRes.error, me.id]
      );
      await excuteQuery(
        "UPDATE linkedin_runs SET status = 'ERROR', current_step = 'Worker offline', ended_at = NOW() WHERE id = ?",
        [runId]
      );
      return fail(reply, workerRes.error);
    }

    emitSeatUpdate(me.id, { status: "RUNNING", runId });
    return ok(reply, { runId }, "Automation started.");
  } catch (e) {
    console.error("[Automation] start:", e.message);
    return fail(reply, "Could not start automation.");
  }
};

const PauseSeat = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureTables();
    await callWorker("/pause", { userId: me.id });
    await excuteQuery("UPDATE linkedin_seats SET status = 'PAUSED', current_step = 'Paused by user' WHERE user_id = ?", [me.id]);
    await excuteQuery("UPDATE linkedin_runs SET status = 'PAUSED', current_step = 'Paused by user' WHERE user_id = ? AND status = 'RUNNING'", [me.id]);
    return ok(reply, {}, "Automation paused.");
  } catch (e) {
    return fail(reply, "Could not pause automation.");
  }
};

const ResumeSeat = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureTables();
    await callWorker("/resume", { userId: me.id });
    await excuteQuery("UPDATE linkedin_seats SET status = 'RUNNING', current_step = 'Resuming...' WHERE user_id = ?", [me.id]);
    await excuteQuery("UPDATE linkedin_runs SET status = 'RUNNING', current_step = 'Resuming...' WHERE user_id = ? AND status = 'PAUSED'", [me.id]);
    return ok(reply, {}, "Automation resumed.");
  } catch (e) {
    return fail(reply, "Could not resume automation.");
  }
};

const StopSeat = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureTables();
    await callWorker("/stop", { userId: me.id });
    await excuteQuery("UPDATE linkedin_seats SET status = 'STOPPED', current_step = 'Stopped' WHERE user_id = ?", [me.id]);
    await excuteQuery("UPDATE linkedin_runs SET status = 'STOPPED', current_step = 'Stopped', ended_at = NOW() WHERE user_id = ? AND status IN ('RUNNING', 'PAUSED')", [me.id]);
    return ok(reply, {}, "Automation stopped.");
  } catch (e) {
    return fail(reply, "Could not stop automation.");
  }
};

const LoginSeat = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Only Sales users can access LinkedIn Automation.", 403);
    await ensureUserSeatAndTemplates(me);
    await excuteQuery("UPDATE linkedin_seats SET status = 'LOGGING_IN', current_step = 'Waiting for LinkedIn login in Chrome...', last_error = NULL WHERE user_id = ?", [me.id]);

    const workerRes = await callWorker("/login", {
      userId: me.id,
      userName: me.name || me.username,
      auth: {
        id: req.headers.id,
        token: req.headers.token,
        username: req.headers.username,
        entrykey: req.headers.entrykey,
      },
    });
    if (!workerRes.ok) {
      await excuteQuery("UPDATE linkedin_seats SET status = 'ERROR', last_error = ? WHERE user_id = ?", [workerRes.error, me.id]);
      return fail(reply, workerRes.error);
    }
    return ok(reply, {}, "Chrome opened for LinkedIn login. Sign in once and your seat will be ready.");
  } catch (e) {
    return fail(reply, "Could not open LinkedIn login window.");
  }
};

/* ------------------------------------------------------------------ Worker callbacks */

const WorkerHeartbeat = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Forbidden", 403);
    await ensureTables();
    const d = body(req);

    const status = String(d.status || "RUNNING").slice(0, 30);
    const step = String(d.currentStep || "").slice(0, 255);
    const runId = Number(d.runId || 0);

    await excuteQuery(
      "UPDATE linkedin_seats SET status = ?, current_step = ?, last_error = ?, last_heartbeat = NOW() WHERE user_id = ?",
      [status, step || null, d.error ? String(d.error).slice(0, 500) : null, me.id]
    );

    if (runId > 0) {
      const ended = ["COMPLETED", "STOPPED", "ERROR", "NEEDS_LOGIN"].includes(status);
      await excuteQuery(
        `UPDATE linkedin_runs
         SET status = ?, current_step = ?,
             profiles_scanned = COALESCE(?, profiles_scanned),
             messages_sent = COALESCE(?, messages_sent),
             replies_found = COALESCE(?, replies_found),
             ended_at = ${ended ? "NOW()" : "ended_at"}
         WHERE id = ? AND user_id = ?`,
        [status, step || null, d.profilesScanned ?? null, d.messagesSent ?? null, d.repliesFound ?? null, runId, me.id]
      );
      if (d.logMessage) {
        await excuteQuery(
          "INSERT INTO linkedin_run_logs (run_id, user_id, level, message) VALUES (?, ?, ?, ?)",
          [runId, me.id, String(d.logLevel || "INFO").slice(0, 20), String(d.logMessage).slice(0, 500)]
        );
      }
    }

    emitSeatUpdate(me.id, { status, currentStep: step, runId });
    return ok(reply, {});
  } catch (e) {
    console.error("[Automation] worker heartbeat:", e.message);
    return fail(reply, "Heartbeat error");
  }
};

const WorkerLead = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Forbidden", 403);
    await ensureTables();
    const d = body(req);
    const url = String(d.profileUrl || "").split("?")[0].toLowerCase().slice(0, 500);
    if (!url) return fail(reply, "Missing profileUrl");

    const [existing] = await excuteQuery("SELECT id FROM linkedin_leads WHERE owner_id = ? AND profile_url = ?", [me.id, url]);
    if (!existing) {
      await excuteQuery(
        `INSERT INTO linkedin_leads (owner_id, owner_name, profile_url, name, headline, location, status, note_sent, follow_up)
         VALUES (?, ?, ?, ?, ?, ?, 'REQUESTED', ?, DATE_ADD(${await CT.sqlToday()}, INTERVAL 3 DAY))`,
        [me.id, me.name || me.username, url, String(d.name || "LinkedIn User").slice(0, 150), String(d.headline || "").slice(0, 300), String(d.location || "").slice(0, 150), String(d.message || "").slice(0, 1000)]
      );
      await excuteQuery(`UPDATE linkedin_seats SET sent_today = sent_today + 1, stats_date = ${await CT.sqlToday()} WHERE user_id = ?`, [me.id]);
    }
    return ok(reply, { already: Boolean(existing) });
  } catch (e) {
    console.error("[Automation] worker lead:", e.message);
    return fail(reply, "Lead save error");
  }
};

const WorkerReply = async (req, reply) => {
  try {
    const me = req.userdata;
    if (!isSalesUser(me)) return fail(reply, "Forbidden", 403);
    await ensureTables();
    const d = body(req);
    const name = String(d.name || "").trim().slice(0, 150);
    const url = d.profileUrl ? String(d.profileUrl).split("?")[0].toLowerCase().slice(0, 500) : null;
    const replyText = String(d.replyText || "").trim().slice(0, 2000);
    const status = d.interested ? "INTERESTED" : "REPLIED";
    if (!replyText) return fail(reply, "Missing replyText");

    let lead = null;
    if (url) {
      [lead] = await excuteQuery("SELECT id, name FROM linkedin_leads WHERE owner_id = ? AND profile_url = ? LIMIT 1", [me.id, url]);
    }
    if (!lead && name) {
      [lead] = await excuteQuery("SELECT id, name FROM linkedin_leads WHERE owner_id = ? AND LOWER(name) = LOWER(?) ORDER BY id DESC LIMIT 1", [me.id, name]);
    }

    if (lead) {
      await excuteQuery(
        "UPDATE linkedin_leads SET status = ?, last_reply = ?, replied_at = NOW() WHERE id = ?",
        [status, replyText, lead.id]
      );
    } else if (url || name) {
      await excuteQuery(
        `INSERT INTO linkedin_leads (owner_id, owner_name, profile_url, name, status, last_reply, replied_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`,
        [me.id, me.name || me.username, url || `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(name)}`, name || "Candidate", status, replyText]
      );
    }

    await excuteQuery(
      `UPDATE linkedin_seats SET replies_today = replies_today + 1, interested_today = interested_today + ?, stats_date = ${await CT.sqlToday()} WHERE user_id = ?`,
      [d.interested ? 1 : 0, me.id]
    );

    if (global.io) {
      global.io.to(`user_${me.id}`).emit("linkedin_candidate_reply", {
        name: lead?.name || name,
        replyText,
        status,
      });
    }
    return ok(reply, {});
  } catch (e) {
    console.error("[Automation] worker reply:", e.message);
    return fail(reply, "Reply save error");
  }
};

module.exports = {
  GetAutomationState,
  SaveAutomationSettings,
  StartSeat,
  PauseSeat,
  ResumeSeat,
  StopSeat,
  LoginSeat,
  WorkerHeartbeat,
  WorkerLead,
  WorkerReply,
};
