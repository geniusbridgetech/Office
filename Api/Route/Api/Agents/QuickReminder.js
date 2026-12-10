/**
 * "Remind me…" without the AI: GBT Bot spots a reminder in plain words (English, Hindi or Hinglish), works out
 * the time and saves it at once. It is quick, and it works for everyone, even when the AI is not turned on for
 * their role.
 *
 *   "शाम 5 बजे क्लाइंट को कॉल करना याद दिलाना"   → today 17:00, "क्लाइंट को कॉल करना"
 *   "remind me tomorrow at 10:30 am to send the invoice"
 *   "kal subah 9 baje meeting yaad dilana"
 *   "10 मिनट बाद पानी पीना याद दिलाना"
 */

// a reminder request: these words say "remind me" / "remember this" / "add a to-do"
const ASK = /(remind\s*me|reminder|remember\s+(to|that)|add\s+(a\s+)?(to-?do|task)|note\s+down|याद\s*(दिला|दिलवा|रख|रखना|करा)|रिमाइंड|रिमाइंडर|yaad\s*(dila|dilwa|rakh|kara)|remind\s*kar)/i;
// a question about reminders, not a new one: leave those to the full bot
const QUESTION = /(what|which|show|list|kya|क्या|कौन|दिखा|बता).{0,25}(reminder|to-?do|रिमाइंडर|याद)|(reminders?|to-?dos?)\s*\?/i;

const DIGITS = { "०": 0, "१": 1, "२": 2, "३": 3, "४": 4, "५": 5, "६": 6, "७": 7, "८": 8, "९": 9 };
const WORDS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12,
    ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12,
};
const NUM = `(\\d{1,2}|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|")})`;
const num = (s) => (/^\d+$/.test(s) ? Number(s) : WORDS[String(s).toLowerCase()]);

const pad = (n) => String(n).padStart(2, "0");
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

// parts of the day: they turn "5" into 5 am or 5 pm
const PART = [
    { re: /(सुबह|सवेरे|subah|savere|morning)/i, pm: false },
    { re: /(दोपहर|dopahar|dopehar|afternoon|noon)/i, pm: "noon" },
    { re: /(शाम|sham|shaam|evening)/i, pm: true },
    { re: /(रात|raat|rat\b|night|tonight)/i, pm: true },
];

/** Reads a reminder out of a message. Returns null when the message is not a reminder. */
const parse = (raw, now = new Date()) => {
    let text = String(raw || "").replace(/[०-९]/g, (c) => DIGITS[c]).trim();
    if (!text || text.length > 400 || !ASK.test(text) || QUESTION.test(text)) return null;
    const cut = (re) => { text = text.replace(re, " "); };

    let due = null;
    let dayShift = null;

    // "in 10 minutes", "10 मिनट बाद / में", "2 ghante baad"
    const rel = text.match(new RegExp(`(?:in|after)?\\s*${NUM}\\s*(minutes?|mins?|मिनट|minute|hours?|hrs?|घंटे|घंटा|ghante|ghanta)\\s*(?:बाद|में|mein|me|baad|later|from now)?`, "i"));
    if (rel && num(rel[1])) {
        const n = num(rel[1]);
        const mins = /^(h|घ|g)/i.test(rel[2]) ? n * 60 : n;
        due = new Date(now.getTime() + mins * 60000);
        cut(rel[0]);
    } else {
        // the day
        if (/(परसों|parso|parson|day after tomorrow)/i.test(text)) { dayShift = 2; cut(/(परसों|parso[n]?|day after tomorrow)/gi); }
        else if (/(\bकल\b|(^|\s)कल(\s|$)|\bkal\b|tomorrow)/i.test(text)) { dayShift = 1; cut(/((^|\s)कल(?=\s|$)|\bkal\b|tomorrow)/gi); }
        else if (/(आज|\baaj\b|today|tonight)/i.test(text)) { dayShift = 0; cut(/(आज|\baaj\b|today)/gi); }

        // the part of the day
        let part = null;
        for (const p of PART) if (p.re.test(text)) { part = p; cut(new RegExp(p.re.source, "gi")); break; }

        // the time: "5", "5:30", "5.30", "5 pm", "5 बजे", "साढ़े 5", "17:00"
        let h = null; let m = 0; let ampm = null;
        const half = text.match(new RegExp(`(साढ़े|साढे|sadhe|saadhe|half past)\\s*${NUM}`, "i"));
        const t = text.match(new RegExp(`(?:at|@|को)?\\s*${NUM}(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.|बजे|बजकर|baje|bje|o'?clock)?`, "i"));
        if (half && num(half[2])) { h = num(half[2]); m = 30; cut(half[0]); cut(/(^|\s)(बजे|बजकर|baje|bje)(?=\s|$)/i); }
        else if (t && num(t[1]) != null && (t[2] || t[3] || part)) {
            h = num(t[1]); m = t[2] ? Number(t[2]) : 0;
            if (t[3] && /^p/i.test(t[3])) ampm = "pm"; else if (t[3] && /^a/i.test(t[3])) ampm = "am";
            cut(t[0]);
        }
        if (h != null && h <= 23 && m <= 59) {
            if (ampm === "pm" && h < 12) h += 12;
            else if (ampm === "am" && h === 12) h = 0;
            else if (!ampm && part) {
                if (part.pm === true && h < 12 && !(/(रात|raat|night)/i.test(part.re.source) && h <= 4)) h += 12;
                else if (part.pm === "noon" && h < 7) h += 12;
            } else if (!ampm && !part && h >= 1 && h <= 7) h += 12; // "5 बजे" in office talk is 5 pm
            due = new Date(now); due.setSeconds(0, 0); due.setHours(h, m);
            if (dayShift != null) due.setDate(due.getDate() + dayShift);
            else if (due <= now) due.setDate(due.getDate() + 1); // that time has passed today: tomorrow
        } else if (dayShift != null && dayShift > 0) {
            // a day but no time: that morning at 10
            due = new Date(now); due.setDate(due.getDate() + dayShift); due.setHours(part?.pm === true ? 18 : 10, 0, 0, 0);
        } else if (part) {
            due = new Date(now); due.setHours(part.pm === true ? 18 : part.pm === "noon" ? 13 : 9, 0, 0, 0);
            if (due <= now) due.setDate(due.getDate() + 1);
        }
    }

    // what to do: the message without the reminder words and the time
    cut(/(please|pls|plz|कृपया|zara|ज़रा|जरा)/gi);
    cut(/(remind\s*me\s*(to|that|about)?|set\s+(a\s+)?reminder\s*(to|for)?|reminder|remember\s+(to|that)|add\s+(a\s+)?(to-?do|task)\s*(to|for)?|note\s+down)/gi);
    cut(/(मुझे\s*)?(याद\s*(दिलाना|दिला\s*देना|दिलाओ|दिला\s*दो|दिलवाना|दिलाइए|दिलाएं|दिला|रखना|रख\s*लो|रखो|कराना|करा\s*देना))(\s*है)?/g);
    cut(/(mujhe\s*)?(yaad\s*(dilana|dila\s*dena|dilao|dila\s*do|dilwana|dila|rakhna|rakh\s*lo|rakho|karana|kara\s*dena))(\s*hai)?/gi);
    cut(/(रिमाइंड\s*(करना|कर\s*देना|करो|कर\s*दो)?|रिमाइंडर\s*(लगाना|लगा\s*दो|सेट\s*करो)?|remind\s*kar(na|o|\s*dena|\s*do)?)/gi);
    cut(/^\s*(me|मुझे|mujhe|to|को|ko|that|about)\s+/i);
    let what = text.replace(/\s+/g, " ").replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "").replace(/^(to|को|ko|about)\s+/i, "").trim();
    if (!what || what.length < 2) what = String(raw).trim();
    return { text: what.slice(0, 500), due_at: due ? stamp(due) : null };
};

/** The bot's answer, in the language the person used. */
const answer = (raw, r, lang) => {
    const hindi = lang ? /^hi/i.test(lang) : /[ऀ-ॿ]/.test(raw);
    if (!r.due_at) return hindi ? `ठीक है, आपकी टू-डू लिस्ट में जोड़ दिया: “${r.text}”. यह आपके होम पेज पर सबसे ऊपर दिखेगा।` : `Done. I added “${r.text}” to your to-dos. You'll see it at the top of Home.`;
    const d = new Date(r.due_at.replace(" ", "T"));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - today) / 86400000);
    const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?(am|pm)/i, (x) => ` ${x.trim().toUpperCase()}`);
    if (hindi) {
        const day = days === 0 ? "आज" : days === 1 ? "कल" : days === 2 ? "परसों" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        return `ठीक है, ${day} ${time} पर याद दिला दूँगा: “${r.text}”.`;
    }
    const day = days === 0 ? "today" : days === 1 ? "tomorrow" : d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
    return `Done. I'll remind you ${day} at ${time}: “${r.text}”.`;
};

module.exports = { parse, answer };
