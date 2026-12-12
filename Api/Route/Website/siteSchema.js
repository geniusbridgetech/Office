/**
 * Website builder: the shape of a site (settings + pages + sections) and the cleaner that every site passes
 * through before it is stored or sent to the public website.
 *
 * A site is plain JSON. It never holds HTML or scripts: texts are shown as text, colours must be #hex,
 * pictures must be an uploaded file / a file of the site / an https address, and links are limited to
 * http, https, email, phone, a page or a section of the site, or one of the site's own forms.
 *
 * The same field lists are sent to GBT Office, which builds the editor forms from them, so a field added
 * here appears in the editor without more work.
 */

const ICONS = ["FileText", "Users", "Briefcase", "Cpu", "Cloud", "Shield", "Server", "Brain", "Database", "Target", "Lightbulb", "ShieldCheck",
    "TrendingUp", "Globe", "Clock", "GraduationCap", "Star", "Heart", "Rocket", "Zap", "Award", "Phone", "Mail", "MapPin", "Code", "Smartphone",
    "BarChart3", "Handshake", "Building2", "Sparkles", "CheckCircle2", "Search", "Settings", "Lock", "Headphones", "BookOpen", "Calendar",
    "DollarSign", "Truck", "Leaf", "Camera", "Wrench", "MessageCircle", "ThumbsUp", "Layers", "Compass", "Home", "ShoppingBag", "Stethoscope",
    "Scale", "Palette", "Plane", "Utensils", "Hammer"];

// Google Fonts the public site knows how to load
const FONTS = ["Inter", "Space Grotesk", "Plus Jakarta Sans", "Poppins", "Sora", "DM Sans", "Outfit", "Manrope", "Montserrat", "Nunito",
    "Roboto", "Open Sans", "Raleway", "Work Sans", "Playfair Display", "Fraunces", "DM Serif Display", "Lora", "Merriweather"];

/* ───────────────────────── field makers ───────────────────────── */

const text = (k, label, o = {}) => ({ k, t: "text", label, max: 200, d: "", ...o });
const long = (k, label, o = {}) => ({ k, t: "long", label, max: 3000, d: "", ...o });
const lines = (k, label, o = {}) => ({ k, t: "lines", label, max: 40, each: 300, d: [], ...o });
const color = (k, label, o = {}) => ({ k, t: "color", label, d: "", ...o });
const image = (k, label, o = {}) => ({ k, t: "image", label, d: "", ...o });
const bool = (k, label, d = false, o = {}) => ({ k, t: "bool", label, d, ...o });
const pick = (k, label, options, d, o = {}) => ({ k, t: "enum", label, options, d: d ?? options[0][0], ...o });
const int = (k, label, min, max, d, o = {}) => ({ k, t: "int", label, min, max, d, ...o });
const icon = (k, label = "Icon", d = "Star") => ({ k, t: "icon", label, d });
const font = (k, label, d) => ({ k, t: "font", label, d });
const link = (k, label = "Where it goes", d = { kind: "none", value: "", newTab: false }) => ({ k, t: "link", label, d });
const list = (k, label, of, o = {}) => ({ k, t: "list", label, of, max: 40, noun: "item", title: of[0].k, d: [], ...o });
const group = (k, label, fields) => ({ k, t: "group", label, fields });

const STAR_HINT = "Put *stars* around words to show them in the highlight colour.";
const head = (titleHint = STAR_HINT) => [
    text("eyebrow", "Small label above the title", { max: 60 }),
    text("title", "Title", { hint: titleHint }),
    long("sub", "Line under the title", { max: 500 }),
];

const BUTTON = [
    text("label", "Button text", { max: 60 }),
    link("link"),
    pick("style", "Look", [["primary", "Main button"], ["ghost", "Light button"], ["text", "Text link"], ["custom", "My own colours"]]),
    color("bg", "Button colour", { hint: "Used when the look is \"My own colours\".", when: ["style", "custom"] }),
    color("fg", "Text colour", { when: ["style", "custom"] }),
    bool("arrow", "Arrow after the text"),
];
const buttons = (k = "buttons", label = "Buttons", max = 4) => list(k, label, BUTTON, { max, noun: "button" });
const button = (k = "button", label = "Button") => group(k, label, BUTTON);

const CARD = [icon("icon"), text("title", "Title", { max: 120 }), long("desc", "Text", { max: 600 })];

/* ───────────────────────── section types ───────────────────────── */

const TYPES = {
    hero: {
        label: "Top banner", about: "The first thing visitors see: a big title, a line of text and buttons.", icon: "Sparkles",
        fields: [
            text("badge", "Small badge above the title", { max: 80 }),
            text("title", "Big title", { max: 240, hint: STAR_HINT }),
            long("text", "Text under the title", { max: 600 }),
            buttons(),
            bool("showRating", "Show the Google rating badge", false),
            pick("layout", "Layout", [["center", "Centred"], ["left", "Text on the left"], ["split", "Text left, picture or points right"]]),
            pick("height", "Height", [["full", "Fill the screen"], ["tall", "Tall"], ["auto", "Only as tall as the content"]]),
            pick("art", "Artwork", [["bridge", "Animated bridge"], ["orbs", "Soft colour shapes"], ["image", "My picture"], ["none", "None"]]),
            image("image", "Picture", { when: ["art", "image"] }),
            text("imageAlt", "What the picture shows (for screen readers)", { max: 160, when: ["art", "image"] }),
            lines("points", "Points card (one per line)", { max: 8, each: 120, hint: "Shown at the right in the \"Text left, picture or points right\" layout when there is no picture." }),
            text("artLeft", "Word at the left of the bridge", { max: 30, when: ["art", "bridge"] }),
            text("artRight", "Word at the right of the bridge", { max: 30, when: ["art", "bridge"] }),
            color("artFrom", "Bridge colour, left", { when: ["art", "bridge"] }),
            color("artTo", "Bridge colour, right", { when: ["art", "bridge"] }),
            bool("grid", "Faint grid in the background", false),
            bool("glow", "Colour glow in the background", true),
        ],
    },
    stats: {
        label: "Numbers", about: "A row of big numbers with a short label under each.", icon: "BarChart3",
        fields: [list("items", "Numbers", [text("value", "Number", { max: 20 }), text("label", "Label", { max: 120 })], { max: 6, noun: "number" })],
    },
    marquee: {
        label: "Scrolling words", about: "A line of words or names that scrolls sideways on its own.", icon: "Layers",
        fields: [text("title", "Small title", { max: 80 }), lines("items", "Words (one per line)", { max: 40, each: 40 }),
            int("speed", "Seconds for one full pass", 10, 120, 38)],
    },
    services: {
        label: "Services", about: "Cards for what you offer, in one or more tabs.", icon: "Briefcase",
        fields: [
            text("eyebrow", "Small label above the title", { max: 60 }),
            list("groups", "Tabs", [
                text("label", "Tab name", { max: 40 }),
                text("title", "Title", { hint: STAR_HINT }),
                long("sub", "Line under the title", { max: 500 }),
                list("items", "Service cards", [...CARD, lines("points", "Points (one per line)", { max: 8, each: 120 })], { max: 12, noun: "service", title: "title" }),
            ], { max: 5, noun: "tab", title: "label" }),
            text("cardLabel", "Link text on each card", { max: 60, hint: "Opens the consultation form for that service. Leave empty for no link." }),
            pick("columns", "Cards in a row", [["2", "2"], ["3", "3"], ["4", "4"]], "3"),
        ],
    },
    process: {
        label: "Steps", about: "How it works, as numbered steps.", icon: "Compass",
        fields: [...head(), list("steps", "Steps", [text("step", "Number", { max: 6 }), text("title", "Title", { max: 80 }), long("desc", "Text", { max: 400 })], { max: 8, noun: "step", title: "title" }),
            bool("line", "Line joining the steps", true)],
    },
    about: {
        label: "About", about: "Your story on one side, value cards on the other.", icon: "Users",
        fields: [...head(), text("storyTitle", "Story heading", { max: 120 }), lines("story", "Story (one paragraph per line)", { max: 8, each: 1500 }),
            button(), list("values", "Value cards", CARD, { max: 8, noun: "card", title: "title" }), bool("stagger", "Offset every second card", true)],
    },
    reviews: {
        label: "Reviews", about: "Google reviews and reviews written on the site, with a way to write one.", icon: "Star",
        fields: [
            text("eyebrow", "Small label above the title", { max: 60 }), text("title", "Title", { hint: STAR_HINT }),
            long("subLive", "Line under the title when Google reviews are showing", { max: 300 }),
            long("subSaved", "Line under the title otherwise", { max: 300 }),
            bool("summary", "Google rating summary card", true),
            list("saved", "Reviews to show when the live feed is not available", [text("name", "Name", { max: 80 }), text("role", "Job title", { max: 80 }),
                int("rating", "Stars", 1, 5, 5), long("text", "Review", { max: 1500 })], { max: 12, noun: "review", title: "name",
                hint: "Only real reviews from real clients. Live Google reviews replace these automatically." }),
            bool("write", "\"Write a review\" card", true),
            text("writeTitle", "Card title", { max: 120, when: ["write", true] }),
            long("writeText", "Card text", { max: 300, when: ["write", true] }),
            text("writeButton", "Card button", { max: 40, when: ["write", true] }),
        ],
    },
    jobs: {
        label: "Jobs", about: "Open roles with search and an Apply button that collects a resume.", icon: "Search",
        fields: [...head(),
            list("perks", "Perk cards", CARD, { max: 6, noun: "perk", title: "title" }),
            list("jobs", "Open roles", [text("title", "Job title", { max: 120 }), text("department", "Department", { max: 60 }), text("location", "Location", { max: 60 }),
                text("type", "Type (Full-time, Contract…)", { max: 30 }), text("salary", "Salary", { max: 40 })], { max: 60, noun: "role", title: "title" }),
            bool("search", "Search box and type filter", true),
            text("searchHint", "Text inside the search box", { max: 60 }),
            text("applyLabel", "Apply button", { max: 30 }),
            long("emptyText", "Shown when no role matches", { max: 300 }),
            text("footText", "Line under the list", { max: 120 }),
            text("footLink", "Link text in that line", { max: 60, hint: "Opens the application form for a general application." }),
        ],
    },
    articles: {
        label: "Articles", about: "Short guides that open in a pop-up to read.", icon: "BookOpen",
        fields: [...head(), list("items", "Articles", [text("title", "Title", { max: 160 }), text("tag", "Topic", { max: 30 }), int("minutes", "Minutes to read", 1, 60, 3),
            long("summary", "Summary", { max: 400 }), lines("body", "Article (one paragraph per line)", { max: 30, each: 2000 })], { max: 24, noun: "article", title: "title" }),
            text("linkLabel", "Link text on each card", { max: 40 })],
    },
    faq: {
        label: "Questions and answers", about: "A list of questions that open to show the answer.", icon: "MessageCircle",
        fields: [...head(), list("items", "Questions", [text("q", "Question", { max: 240 }), long("a", "Answer", { max: 1500 })], { max: 40, noun: "question", title: "q" }),
            bool("openFirst", "Open the first one", true)],
    },
    contact: {
        label: "Contact form", about: "A form that sends you a lead, beside your email, phone and address.", icon: "Mail",
        fields: [...head(),
            pick("form", "Form", [["contact", "Message form (name, email, topic, message)"], ["consultation", "Consultation form (name, email, phone, message, resume)"]]),
            lines("subjects", "Topics to choose from (one per line)", { max: 12, each: 60, when: ["form", "contact"] }),
            text("buttonLabel", "Send button", { max: 40 }),
            bool("showInfo", "Show email, phone and address cards", true),
            text("noteTitle", "Highlight box title", { max: 80 }),
            long("noteText", "Highlight box text", { max: 300 }),
        ],
    },
    newsletter: {
        label: "Newsletter sign-up", about: "One box for an email address and a Subscribe button.", icon: "Mail",
        fields: [text("title", "Title", { hint: STAR_HINT }), long("text", "Text", { max: 300 }), text("placeholder", "Text inside the box", { max: 60 }), text("buttonLabel", "Button", { max: 40 })],
    },
    text: {
        label: "Text", about: "A title and paragraphs. Good for any plain message.", icon: "FileText",
        fields: [text("eyebrow", "Small label above the title", { max: 60 }), text("title", "Title", { hint: STAR_HINT }),
            long("body", "Text", { max: 8000, hint: "Leave an empty line between paragraphs. Start a line with \"- \" for a bullet point." }),
            pick("align", "Alignment", [["left", "Left"], ["center", "Centre"]]),
            pick("width", "Width", [["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"]], "normal"), buttons("buttons", "Buttons", 3)],
    },
    image: {
        label: "Picture", about: "One picture with an optional caption.", icon: "Camera",
        fields: [image("image", "Picture"), text("alt", "What the picture shows (for screen readers)", { max: 160 }), text("caption", "Caption", { max: 200 }),
            pick("width", "Width", [["narrow", "Narrow"], ["normal", "Normal"], ["wide", "Wide"], ["full", "Edge to edge"]], "normal"),
            bool("rounded", "Rounded corners", true), link("link", "Where a click goes")],
    },
    imageText: {
        label: "Picture with text", about: "A picture on one side and text on the other.", icon: "Layers",
        fields: [image("image", "Picture"), text("alt", "What the picture shows (for screen readers)", { max: 160 }), pick("side", "Picture side", [["left", "Left"], ["right", "Right"]], "right"),
            text("eyebrow", "Small label above the title", { max: 60 }), text("title", "Title", { hint: STAR_HINT }), long("text", "Text", { max: 3000 }),
            lines("points", "Points (one per line)", { max: 10, each: 160 }), buttons("buttons", "Buttons", 3)],
    },
    cta: {
        label: "Call to action", about: "A short message with one or two buttons.", icon: "Zap",
        fields: [text("title", "Title", { hint: STAR_HINT }), long("text", "Text", { max: 400 }), buttons("buttons", "Buttons", 3),
            pick("look", "Look", [["band", "Colour band"], ["card", "Card"], ["plain", "Plain"]])],
    },
    gallery: {
        label: "Gallery", about: "A grid of pictures.", icon: "Camera",
        fields: [...head(), list("images", "Pictures", [image("image", "Picture"), text("alt", "What it shows", { max: 160 }), text("caption", "Caption", { max: 160 })], { max: 40, noun: "picture", title: "caption" }),
            pick("columns", "Pictures in a row", [["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"]], "3"),
            pick("shape", "Shape", [["square", "Square"], ["wide", "Wide"], ["tall", "Tall"], ["natural", "As uploaded"]], "wide")],
    },
};

// Background and spacing, the same for every section
const STYLE = [
    pick("bg", "Background", [["default", "Page colour"], ["alt", "Second page colour"], ["panel", "Panel colour"], ["brand", "Brand colour band"], ["custom", "My own colour"]]),
    color("bgColor", "My colour", { when: ["bg", "custom"] }),
    image("bgImage", "Background picture"),
    int("overlay", "Darken the picture (%)", 0, 90, 50),
    pick("tone", "Text colour", [["auto", "Automatic"], ["light", "Light text (for dark backgrounds)"], ["dark", "Dark text (for light backgrounds)"]]),
    pick("pad", "Space above and below", [["default", "Normal for this section"], ["none", "None"], ["small", "Small"], ["medium", "Medium"], ["large", "Large"]]),
    bool("borderTop", "Line above"),
    bool("borderBottom", "Line below"),
    pick("glow", "Colour glow", [["none", "None"], ["left", "Left"], ["right", "Right"], ["top", "Top centre"]]),
];

/* ───────────────────────── site settings ───────────────────────── */

const NAV_LINK = [text("label", "Text", { max: 40 }), link("link")];

const SETTINGS = [
    {
        k: "brand", label: "Name and logo", tab: "site", fields: [
            text("name", "Company name", { max: 80 }),
            image("logo", "Logo"),
            bool("logoBg", "White square behind the logo", true),
            text("text", "Name beside the logo", { max: 80, hint: STAR_HINT }),
            text("textShort", "Shorter name for phones", { max: 40, hint: "Leave empty to use the same name." }),
            image("favicon", "Small icon in the browser tab", { hint: "Leave empty to keep the current one." }),
        ],
    },
    {
        k: "seo", label: "Search engines", tab: "site", fields: [
            text("title", "Page title (browser tab, Google)", { max: 120 }),
            long("description", "Short description for Google", { max: 300 }),
        ],
    },
    {
        k: "contact", label: "Contact details", tab: "site", fields: [
            text("email", "Email", { max: 120 }), text("phone", "Phone", { max: 40 }), text("address", "Address", { max: 200 }),
            text("instagram", "Instagram page address", { max: 300, url: true }), text("linkedin", "LinkedIn page address", { max: 300, url: true }),
            text("facebook", "Facebook page address", { max: 300, url: true }), text("x", "X (Twitter) page address", { max: 300, url: true }),
            text("youtube", "YouTube channel address", { max: 300, url: true }), text("whatsapp", "WhatsApp number with country code", { max: 20 }),
        ],
    },
    {
        k: "forms", label: "Pop-up forms", tab: "site", fields: [
            text("consultTitle", "Consultation form title", { max: 80 }), text("consultButton", "Consultation form button", { max: 40 }),
            text("applyTitle", "Job application form title", { max: 80 }), text("applyButton", "Job application form button", { max: 40 }),
            text("privacy", "Small line under the forms", { max: 200 }),
        ],
    },
    {
        k: "colors", label: "Colours", tab: "look", fields: [
            color("bg", "Page background"), color("bgAlt", "Second background (alternate sections, footer)"), color("panel", "Panels (pop-ups, form boxes)"),
            color("head", "Headings"), color("text", "Text"), color("soft", "Softer text"), color("muted", "Muted text"), color("faint", "Faint text"),
            color("line", "Lines and card tint", { hint: "White on dark sites, a dark colour on light sites." }),
            color("primary", "Brand colour"), color("accent", "Second brand colour"), color("glow", "Highlight (links, icons)"), color("dark", "Deep brand colour (glows)"),
            color("onBrand", "Text on brand colour"),
            bool("gradient", "Blend the two brand colours on buttons and highlights", true),
            int("angle", "Blend direction (degrees)", 0, 360, 100),
        ],
    },
    {
        k: "fonts", label: "Fonts", tab: "look", fields: [
            font("heading", "Headings", "Space Grotesk"), font("body", "Text", "Inter"),
            pick("headWeight", "Heading thickness", [["500", "Medium"], ["600", "Semi-bold"], ["700", "Bold"], ["800", "Extra bold"]], "700"),
            pick("size", "Text size", [["small", "Smaller"], ["normal", "Normal"], ["large", "Larger"]], "normal"),
        ],
    },
    {
        k: "buttons", label: "Buttons", tab: "look", fields: [
            pick("shape", "Shape", [["square", "Square"], ["soft", "Slightly rounded"], ["round", "Rounded"], ["pill", "Pill"]], "round"),
            pick("style", "Main button look", [["gradient", "Brand colour (blended when on)"], ["outline", "Outline"], ["soft", "Soft tint"]], "gradient"),
            bool("shadow", "Glow under the main button", true),
            bool("caps", "CAPITAL LETTERS", false),
        ],
    },
    {
        k: "cards", label: "Cards", tab: "look", fields: [
            pick("style", "Look", [["glass", "Glass (see-through)"], ["solid", "Solid"], ["outline", "Outline only"], ["shadow", "Solid with shadow"]], "glass"),
            int("radius", "Corner roundness", 0, 32, 16),
        ],
    },
    {
        k: "effects", label: "Movement", tab: "look", fields: [
            bool("reveal", "Sections fade in as you scroll", true),
            bool("spotlight", "Cards light up under the mouse", true),
        ],
    },
    {
        k: "season", label: "Happy Christmas theme", tab: "look", fields: [
            pick("christmas", "Show it", [["auto", "From 1 December to 6 January"], ["on", "Always"], ["off", "Never"]], "auto"),
            text("greeting", "Greeting at the top", { max: 80, d: "Happy Christmas and a joyful New Year" }),
            bool("snow", "Falling snow", true),
            bool("lights", "String of lights under the top bar", true),
        ],
    },
    {
        k: "header", label: "Top bar", tab: "header", fields: [
            pick("style", "Look", [["glass", "See-through, turns solid on scroll"], ["solid", "Always solid"]]),
            list("links", "Menu links", NAV_LINK, { max: 12, noun: "link", title: "label" }),
            group("cta", "Button at the right", BUTTON),
            bool("progress", "Thin scroll-progress line", true),
        ],
    },
    {
        k: "footer", label: "Bottom of every page", tab: "footer", fields: [
            bool("show", "Show the footer", true),
            long("text", "Short text under the logo", { max: 400 }),
            list("columns", "Link columns", [text("title", "Column title", { max: 40 }), list("links", "Links", NAV_LINK, { max: 14, noun: "link", title: "label" })], { max: 3, noun: "column", title: "title" }),
            bool("news", "Newsletter sign-up", true),
            text("newsTitle", "Newsletter title", { max: 60, when: ["news", true] }),
            long("newsText", "Newsletter text", { max: 200, when: ["news", true] }),
            text("newsHint", "Text inside the email box", { max: 60, when: ["news", true] }),
            text("newsButton", "Newsletter button", { max: 40, when: ["news", true] }),
            bool("address", "Show address and email", true),
            text("copyright", "Bottom line", { max: 200, hint: "{year} becomes the current year." }),
            text("topLabel", "\"Back to top\" link text", { max: 40, hint: "Leave empty to hide it." }),
        ],
    },
];

/* ───────────────────────── cleaning ───────────────────────── */

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const strip = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max);
const oneLine = (v, max) => strip(String(v ?? "").replace(/[\r\n\t]+/g, " "), max);
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[^\s@<>"']{2,}$/;

/** http / https only. Returns "" for anything else (javascript:, data:, //host, …). */
const webUrl = (v, max = 600) => {
    const s = oneLine(v, max).trim();
    if (!/^https?:\/\//i.test(s)) return "";
    try { const u = new URL(s); return u.protocol === "http:" || u.protocol === "https:" ? u.href.slice(0, max) : ""; } catch { return ""; }
};
/** A path on the site itself: /logo.png, /public/office_uploads/f_1.png. No "//", no "..", no odd characters. */
const sitePath = (v) => {
    const s = oneLine(v, 300).trim();
    return /^\/[A-Za-z0-9_\-./]*$/.test(s) && !s.startsWith("//") && !s.includes("..") ? s : "";
};
const imageUrl = (v) => sitePath(v) || webUrl(v);

const LINK_KINDS = ["none", "section", "page", "url", "email", "phone", "consult", "apply", "review"];
const cleanLink = (v) => {
    const s = isObj(v) ? v : {};
    let kind = LINK_KINDS.includes(s.kind) ? s.kind : "none";
    let value = oneLine(s.value, 600).trim();
    if (kind === "url") {
        const m = value.match(/^(mailto|tel):(.*)$/i);
        if (m) { kind = m[1].toLowerCase() === "mailto" ? "email" : "phone"; value = m[2]; }
    }
    if (kind === "section" || kind === "page") value = /^[A-Za-z0-9_-]{0,40}$/.test(value) ? value : "";
    else if (kind === "url") value = webUrl(value) || sitePath(value);
    else if (kind === "email") value = EMAIL.test(value) ? value : "";
    else if (kind === "phone") value = value.replace(/[^+\d\s().-]/g, "").slice(0, 30);
    else if (kind === "consult" || kind === "apply") value = value.slice(0, 120);
    else value = "";
    if ((kind === "url" || kind === "email" || kind === "phone") && !value) kind = "none";
    return { kind, value, newTab: kind === "url" && !!s.newTab };
};

const cleanValue = (f, v) => {
    const missing = v === undefined || v === null;
    switch (f.t) {
        case "text": { const s = missing ? f.d : oneLine(v, f.max).trim(); return f.url && s ? webUrl(s, f.max) : s; }
        case "long": return missing ? f.d : strip(String(v).replace(/\r\n?/g, "\n"), f.max).trim();
        case "lines": return (Array.isArray(v) ? v : missing ? f.d : String(v).split("\n")).map((x) => oneLine(x, f.each).trim()).filter(Boolean).slice(0, f.max);
        case "color": return missing ? f.d : HEX.test(String(v).trim()) ? String(v).trim() : "";
        case "image": return missing ? f.d : imageUrl(v);
        case "bool": return missing ? f.d : v === true || v === 1 || v === "true";
        case "enum": return f.options.some((o) => o[0] === String(v)) ? String(v) : f.d;
        case "int": { const n = Math.round(Number(v)); return Number.isFinite(n) && !missing ? Math.min(f.max, Math.max(f.min, n)) : f.d; }
        case "icon": return ICONS.includes(v) ? v : f.d;
        case "font": return FONTS.includes(v) ? v : f.d;
        case "link": return cleanLink(missing ? f.d : v);
        case "list": return (Array.isArray(v) ? v : []).slice(0, f.max).map((item) => cleanFields(f.of, item));
        case "group": return cleanFields(f.fields, v);
        default: return null;
    }
};
function cleanFields(fields, src) {
    const s = isObj(src) ? src : {};
    const out = {};
    for (const f of fields) out[f.k] = cleanValue(f, s[f.k]);
    return out;
}

const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
const cleanId = (v, used) => {
    let id = /^[a-z0-9]{4,16}$/.test(String(v || "")) ? String(v) : newId();
    while (used.has(id)) id = newId();
    used.add(id);
    return id;
};
const slug = (v, max = 40) => String(v ?? "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max);

const MAX_PAGES = 20, MAX_SECTIONS = 60, MAX_BYTES = 900 * 1024;

const cleanSection = (s, used) => {
    if (!isObj(s) || !TYPES[s.type]) return null;
    return {
        id: cleanId(s.id, used), type: s.type, name: oneLine(s.name, 60).trim(), anchor: slug(s.anchor), hidden: !!s.hidden,
        style: cleanFields(STYLE, s.style), props: cleanFields(TYPES[s.type].fields, s.props),
    };
};

/** Returns a safe, complete site whatever it is given. Unknown keys are dropped, missing ones get their default. */
const cleanSite = (input) => {
    const src = isObj(input) ? input : {};
    const settings = {};
    for (const g of SETTINGS) settings[g.k] = cleanFields(g.fields, src.settings?.[g.k]);
    const used = new Set(), slugs = new Set();
    let pages = (Array.isArray(src.pages) ? src.pages : []).filter(isObj).slice(0, MAX_PAGES).map((p, i) => {
        let s = i === 0 ? "" : slug(p.slug || p.title) || `page-${i + 1}`;
        while (slugs.has(s)) s = `${s}-${i + 1}`.slice(0, 40);
        slugs.add(s);
        return {
            id: cleanId(p.id, used), slug: s, title: oneLine(p.title, 60).trim() || (i === 0 ? "Home" : `Page ${i + 1}`),
            sections: (Array.isArray(p.sections) ? p.sections : []).slice(0, MAX_SECTIONS).map((x) => cleanSection(x, used)).filter(Boolean),
        };
    });
    if (!pages.length) pages = [{ id: cleanId("", used), slug: "", title: "Home", sections: [] }];
    return { v: 1, template: slug(src.template, 30), settings, pages };
};

/** A new section of a type, filled with the type's defaults (or the given starting content). */
const makeSection = (type, props = {}, extra = {}) => cleanSection({ type, props, ...extra }, new Set());

// What GBT Office needs to draw the editor
const editorSchema = () => ({
    types: Object.entries(TYPES).map(([id, t]) => ({ id, label: t.label, about: t.about, icon: t.icon, fields: t.fields })),
    style: STYLE, settings: SETTINGS, icons: ICONS, fonts: FONTS, linkKinds: LINK_KINDS,
    limits: { pages: MAX_PAGES, sections: MAX_SECTIONS },
});

module.exports = { TYPES, STYLE, SETTINGS, ICONS, FONTS, cleanSite, cleanSection, makeSection, editorSchema, slug, MAX_BYTES };
