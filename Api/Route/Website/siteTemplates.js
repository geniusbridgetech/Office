/**
 * Website builder: the starting designs an Admin can choose from.
 *
 * "original" is the website exactly as it was before the builder existed. The public site keeps a copy of it
 * (WebMain/src/site/defaultSite.json) and shows that copy whenever nothing has been made live, so the two
 * must stay the same. After changing the original design here, write the copy again:
 *
 *     node Api/tools/write-default-site.js
 *
 * The other designs use the same wording with a different look, layout and section order.
 */
const { cleanSite } = require("./siteSchema");

const to = (kind, value = "") => ({ kind, value, newTab: false });
const sec = (type, anchor, props, style = {}, name = "") => ({ type, anchor, props, style, name });
const btn = (label, link, style = "primary", arrow = false) => ({ label, link, style, arrow });

/* ───────────────────────── wording (shared by every design) ───────────────────────── */

const CAREER = [
    { icon: "FileText", title: "Resume Optimization", desc: "We rebuild your resume from the ground up so it passes applicant tracking systems and catches a recruiter's eye.", points: ["Keyword research", "Modern formatting", "LinkedIn makeover"] },
    { icon: "Users", title: "Interview Training", desc: "Role-specific mock interviews with people who have sat on the other side of the table, followed by clear feedback.", points: ["Live mock sessions", "Body language coaching", "Salary negotiation"] },
    { icon: "Briefcase", title: "Job Placement", desc: "Access to our network of hiring partners and direct referrals, with support through to your first day.", points: ["Direct referrals", "Roles matched to your profile", "End-to-end support"] },
];
const IT = [
    { icon: "Cpu", title: "Software & App Development", desc: "Custom web portals and cross-platform mobile apps, engineered for performance and scale.", points: ["Web and mobile engineering", "React, Node.js, Next.js, Python", "API integrations"] },
    { icon: "Cloud", title: "Cloud & DevOps", desc: "Reliable cloud setups with automated deployment pipelines and containers on AWS, Azure or Google Cloud.", points: ["Cloud migrations", "Kubernetes and Docker", "CI/CD pipelines"] },
    { icon: "Shield", title: "Cybersecurity & Compliance", desc: "Vulnerability analysis, penetration testing, security reviews and preparation for SOC 2 and GDPR.", points: ["Penetration testing", "Security audits", "Compliance preparation"] },
    { icon: "Server", title: "Managed IT Support", desc: "Server monitoring, network engineering, database administration and technology advice.", points: ["Operations support", "Database administration", "Technology advisory"] },
    { icon: "Brain", title: "AI & Machine Learning", desc: "Chatbots, document processing, analytics models and large language model integrations for your operations.", points: ["LLM integrations", "Automated analytics", "Intelligent chatbots"] },
    { icon: "Database", title: "Data Engineering & APIs", desc: "Data warehouses, secure ETL pipelines and fast REST or GraphQL APIs that keep your systems in sync.", points: ["Database tuning", "ETL pipelines", "REST and GraphQL APIs"] },
];
const NAV = [["services", "Services"], ["process", "Process"], ["about", "About"], ["reviews", "Reviews"], ["careers", "Careers"], ["insights", "Insights"], ["contact", "Contact"]];

const S = {
    hero: () => sec("hero", "top", {
        badge: "Careers and technology, bridged",
        title: "The bridge between *talent* and *opportunity*",
        text: "Resumes that pass the filters, interview training with people who hire, direct job placement, and enterprise IT services from one team.",
        buttons: [btn("Book a free consultation", to("consult"), "primary", true), btn("See what we do", to("section", "services"), "ghost")],
        showRating: true, layout: "center", height: "full", art: "bridge", artLeft: "Talent", artRight: "Opportunity", artFrom: "#8C46DC", artTo: "#EC3278",
        points: ["Resumes rebuilt to pass the filters", "Mock interviews with people who hire", "Direct referrals to hiring partners", "Career and IT services from one team"],
        grid: true, glow: true,
    }, {}, "Top banner"),
    stats: () => sec("stats", "", {
        items: [
            { value: "2,000+", label: "professionals supported since launch" },
            { value: "9", label: "career and IT services under one roof" },
            { value: "24h", label: "reply time on business days" },
        ],
    }, { bg: "custom", bgColor: "#07040D99", borderTop: true }),
    marquee: () => sec("marquee", "", {
        title: "Technologies we work with", speed: 38,
        items: ["AWS", "Azure", "Google Cloud", "Kubernetes", "Docker", "React", "Next.js", "Node.js", "Python", "React Native", "Snowflake", "dbt", "GraphQL", "CI/CD", "SOC 2", "GDPR"],
    }, { bg: "custom", bgColor: "#07040D99", borderTop: true, borderBottom: true }),
    services: () => sec("services", "services", {
        eyebrow: "What we do", cardLabel: "Talk to us about this", columns: "3",
        groups: [
            { label: "Career Bridging", title: "Everything you need to *get hired*", sub: "Career support that takes you from first resume draft to a signed offer.", items: CAREER },
            { label: "Enterprise IT", title: "IT and software services *for business*", sub: "Engineering, cloud, security and data work delivered by one accountable team.", items: IT },
        ],
    }),
    process: () => sec("process", "process", {
        eyebrow: "How it works", title: "From applicant to *employee*", sub: "Four steps, one team with you the whole way across.", line: true,
        steps: [
            { step: "01", title: "Assessment", desc: "We review your background, goals and current resume, then agree a plan." },
            { step: "02", title: "Refining", desc: "Your resume and LinkedIn profile are rebuilt around the roles you want." },
            { step: "03", title: "Training", desc: "Mock interviews and coaching until you answer with confidence." },
            { step: "04", title: "Placement", desc: "Referrals and applications, with support through offer and negotiation." },
        ],
    }, { bg: "alt", borderTop: true, borderBottom: true }),
    about: () => sec("about", "about", {
        eyebrow: "About us", title: "We are *Genius Bridge Technologies*",
        sub: "Based in Wyoming, USA, we are a team of technologists and career coaches changing how professionals enter the tech industry. We believe talent is universal, but opportunity is not.",
        storyTitle: "Why we started",
        story: [
            "Genius Bridge Technologies was founded on a simple realization: many brilliant engineers and designers were being filtered out by automated systems before they ever got the chance to speak to a person.",
            "So we combined resume optimization for applicant tracking systems with personal mentorship. Since our launch we have helped over 2,000 professionals bridge the gap to their next opportunity.",
        ],
        button: btn("Talk to the team", to("section", "contact"), "ghost", true),
        values: [
            { icon: "Target", title: "Our mission", desc: "Give every professional the tools and confidence to land the role they want." },
            { icon: "Lightbulb", title: "Expert led", desc: "Applicant tracking know-how combined with human career expertise." },
            { icon: "ShieldCheck", title: "Trust and integrity", desc: "Your data and your career goals are handled with care and kept secure." },
            { icon: "TrendingUp", title: "Growth focused", desc: "We don't just find jobs. We build long-term career paths." },
        ],
        stagger: true,
    }, { glow: "left" }),
    reviews: () => sec("reviews", "reviews", {
        eyebrow: "Reviews", title: "What our clients *say about us*",
        subLive: "Pulled live from our Google Business page, exactly as written.", subSaved: "In our clients' own words.", summary: true,
        saved: [
            { name: "Henry Oyenola", role: "DevOps Engineer", rating: 4, text: "I recently secured a job through Genius Bridge Technologies, and my experience with the team has been excellent. The entire staff is highly professional, and Badal has been incredibly supportive throughout the process. Every team member handled my profile with genuine care and efficiency, ensuring a smooth and successful placement experience.\n\nI truly appreciate their dedication, and I genuinely recommend Genius Bridge Technologies to anyone looking for reliable job placement support." },
            { name: "Michael Adewale", role: "Project Manager", rating: 5, text: "I had the absolute pleasure of working with Badal at Genius Bridge Technologies, and I can confidently commend his support and resources. I highly recommend Badal to anyone seeking to elevate their career with expert marketing and branding support." },
            { name: "Liam Smith", role: "Software Engineer", rating: 5, text: "I had the pleasure of working with Genius Bridge Technologies during my job search, and I can confidently say that its support made a significant difference in my journey. Genius Bridge Technologies brings a rare combination of deep industry knowledge, strategic insight, and genuine care for its clients.\n\nThey took the time to understand my background, strengths, and career goals, and quickly matched me with opportunities that aligned perfectly with my skill set. Communication was always prompt, transparent, and encouraging, helping me stay confident and focused throughout the process.\n\nThanks to Genius Bridge Technologies' guidance and network, I was able to land a role that I'm truly excited about. They are not just a recruiter, they're a true partner in your success." },
        ],
        write: true, writeTitle: "Worked with us? Tell others how it went.",
        writeText: "Tick what was true for you and our AI writing helper turns it into a draft. You edit it, you post it.", writeButton: "Write a review",
    }, { glow: "right" }),
    jobs: () => sec("jobs", "careers", {
        eyebrow: "Work with us", title: "Help us bridge the *opportunity gap*", sub: "Join a remote-first team building a better way into tech careers.",
        perks: [
            { icon: "Globe", title: "Remote first", desc: "Work from wherever you do your best work." },
            { icon: "Clock", title: "Flexible hours", desc: "An async-first culture built on trust." },
            { icon: "GraduationCap", title: "Learning stipend", desc: "We fund the courses that help you grow." },
        ],
        jobs: [
            { title: "Senior Full Stack Developer", department: "Engineering", location: "Wyoming / Remote", type: "Full-time", salary: "$100k - $400k" },
            { title: "Career Coach & Mentor", department: "Talent", location: "Remote", type: "Part-time", salary: "$70k - $300k" },
            { title: "UI/UX Designer", department: "Design", location: "Hybrid", type: "Full-time", salary: "$50k - $100k" },
            { title: "Technical Content Writer", department: "Marketing", location: "Remote", type: "Contract", salary: "$70k - $150k" },
            { title: "Cloud Infrastructure Engineer (AWS/DevOps)", department: "Engineering", location: "Remote", type: "Contract", salary: "$90k - $180k" },
            { title: "React Native Developer", department: "Engineering", location: "Remote", type: "Contract", salary: "$80k - $140k" },
            { title: "Cyber Security Analyst", department: "Security", location: "Hybrid", type: "Contract", salary: "$100k - $160k" },
            { title: "Data Engineer (Snowflake & dbt)", department: "Data & Analytics", location: "Remote", type: "Contract", salary: "$95k - $170k" },
        ],
        search: true, searchHint: "Search roles, e.g. React", applyLabel: "Apply",
        emptyText: "No roles match that search. Send us your resume anyway and we will keep it on file.",
        footText: "Don't see your role?", footLink: "Send us your resume",
    }, { bg: "alt", borderTop: true, borderBottom: true }),
    articles: () => sec("articles", "insights", {
        eyebrow: "Insights", title: "Career advice that *actually helps*", sub: "Short, practical guides from our coaches.", linkLabel: "Read the guide",
        items: [
            {
                title: "How to build a job-winning resume in 2026", tag: "Resume", minutes: 3,
                summary: "What applicant tracking systems look for, and how to pass them without writing for robots.",
                body: [
                    "Most large employers screen resumes with software before a person reads them. The software is not magic: it looks for the words in the job description and checks that it can read your file.",
                    "Start with the job posting. Copy the skills and tools it names and make sure the ones you really have appear in your resume in the same wording. \"Amazon Web Services\" and \"AWS\" are not always treated as the same thing, so use both once.",
                    "Keep the layout simple. One column, standard headings such as Experience, Education and Skills, and no text inside images or tables. Save as PDF unless the posting asks for Word.",
                    "Then write for the human. Lead each bullet with what changed because of your work: what you built, what got faster, what you saved. One strong line beats three vague ones.",
                ],
            },
            {
                title: "Ten interview questions and how to answer them", tag: "Interviews", minutes: 4,
                summary: "The questions that come up in almost every interview, with a structure for answering each one.",
                body: [
                    "\"Tell me about yourself\" is not a request for your life story. Give ninety seconds: where you are now, the two pieces of experience most relevant to this role, and why you want it.",
                    "For behavioural questions such as \"tell me about a conflict\" or \"a time you failed\", use the same shape every time: the situation, what you did, what happened, and what you would do differently.",
                    "\"Why this company?\" needs one specific thing you learned about them and how it connects to your work. Generic praise is easy to spot.",
                    "\"What are your salary expectations?\" is best answered with a researched range and a short reason. \"Do you have any questions?\" always gets a yes: ask what success looks like in the first ninety days.",
                ],
            },
            {
                title: "Why most developers fail technical interviews", tag: "Engineering", minutes: 3,
                summary: "It is rarely a lack of knowledge. These are the habits that cost candidates the offer.",
                body: [
                    "The most common mistake is coding in silence. Interviewers are grading how you think. Say what you are considering, including the options you reject.",
                    "The second is skipping the question. Spend the first two minutes restating the problem, asking about input sizes and edge cases, and agreeing an example. It prevents solving the wrong problem well.",
                    "The third is never testing. Walk through your code with a small input before you say you are done. Finding your own bug is a point in your favour.",
                    "Finally, practise out loud with another person. Solving problems alone and explaining them under pressure are different skills, and only one of them is being interviewed.",
                ],
            },
            {
                title: "A roadmap to becoming a full stack developer", tag: "Career path", minutes: 4,
                summary: "A practical order to learn things in, and what a job-ready portfolio looks like.",
                body: [
                    "Begin with the web itself: HTML, CSS and plain JavaScript. Build three small pages without a framework so that you understand what the frameworks do for you.",
                    "Add one front-end framework, such as React, and one back-end, such as Node.js, plus a relational database. Depth in one stack is worth more than a list of ten you have only tried.",
                    "Learn the tools around the code: Git, a testing library, and how to deploy to a cloud provider. Employers hire people who can ship.",
                    "Finish with two real projects that someone other than you can use, with a readable README. Be ready to explain every decision in them. That conversation is most of the interview.",
                ],
            },
        ],
    }),
    faq: () => sec("faq", "faq", {
        eyebrow: "Questions", title: "Frequently asked *questions*", sub: "", openFirst: true,
        items: [
            { q: "What is Genius Bridge Technologies?", a: "A career and technology company. We help professionals land jobs through resume optimization, interview training and job placement, and we deliver IT and software services to businesses." },
            { q: "Is this a free service?", a: "We offer free resources and a free first consultation. Coaching, resume work and placement support are paid services, explained up front before you commit." },
            { q: "Do you guarantee job placement?", a: "No. Nobody honestly can. What we do is improve your chances with expert guidance, a stronger resume, interview practice and direct referrals." },
            { q: "How long does the process take?", a: "Most people start seeing results within two to four weeks, depending on their profile, the roles they target and the effort they put in." },
            { q: "Can beginners apply?", a: "Yes. We work with people starting out as well as experienced professionals changing direction." },
            { q: "Where do the reviews on this site come from?", a: "From our public Google Business page, shown as Google provides them, and from clients who submit a review here. Reviews sent through this site are checked by our team before they appear." },
        ],
    }, { bg: "alt", borderTop: true }),
    contact: () => sec("contact", "contact", {
        eyebrow: "Contact", title: "Let's start a *conversation*", sub: "Questions, or want career advice? Tell us where you are and where you want to be.",
        form: "contact", subjects: ["Resume Optimization", "Interview Training", "Job Placement", "IT & Software Services", "General Inquiry"],
        buttonLabel: "Send message", showInfo: true, noteTitle: "Fast response", noteText: "We reply within 24 hours on business days.",
    }, { glow: "top" }),
    cta: () => sec("cta", "", {
        title: "Ready to take the next step?", text: "Book a free consultation and we will map out a plan with you.",
        buttons: [btn("Book a free consultation", to("consult"), "primary", true)], look: "band",
    }),
};

const settings = () => ({
    brand: { name: "Genius Bridge Technologies", logo: "/logo.png", logoBg: true, text: "Genius *Bridge* Technologies", textShort: "Genius *Bridge*", favicon: "" },
    seo: {
        title: "Genius Bridge Technologies | Build Your Career",
        description: "Genius Bridge Technologies: resume optimization, interview training, job placement and enterprise IT services. Based in Sheridan, Wyoming.",
    },
    contact: {
        email: "info@geniusbridgetech.com", phone: "+1 307 207 4374", address: "30 N Gould St Ste R, Sheridan, WY 82801",
        instagram: "https://www.instagram.com/gbtechnologiesinc", linkedin: "", facebook: "", x: "", youtube: "", whatsapp: "",
    },
    forms: {
        consultTitle: "Book a free consultation", consultButton: "Book consultation", applyTitle: "Apply for this role", applyButton: "Send application",
        privacy: "We use these details only to contact you about this request.",
    },
    colors: {
        bg: "#0C0716", bgAlt: "#07040D", panel: "#140C24", head: "#FFFFFF", text: "#E2E8F0", soft: "#CBD5E1", muted: "#94A3B8", faint: "#64748B", line: "#FFFFFF",
        primary: "#9C27B0", accent: "#E91E63", glow: "#C77DFF", dark: "#4A148C", onBrand: "#FFFFFF", gradient: true, angle: 100,
    },
    fonts: { heading: "Space Grotesk", body: "Inter", headWeight: "700", size: "normal" },
    buttons: { shape: "round", style: "gradient", shadow: true, caps: false },
    cards: { style: "glass", radius: 16 },
    effects: { reveal: true, spotlight: true },
    header: {
        style: "glass", progress: true,
        links: NAV.map(([id, label]) => ({ label, link: to("section", id) })),
        cta: btn("Book consultation", to("consult")),
    },
    footer: {
        show: true, text: "Career services and enterprise IT from one team. We bridge the gap between talent and opportunity.",
        columns: [
            { title: "Services", links: [...CAREER, ...IT].map((s) => ({ label: s.title, link: to("section", "services") })) },
            { title: "Company", links: [...NAV.map(([id, label]) => ({ label, link: to("section", id) })), { label: "FAQ", link: to("section", "faq") }] },
        ],
        news: true, newsTitle: "Stay updated", newsText: "Career tips and company news. No spam.", newsHint: "you@example.com", newsButton: "Subscribe",
        address: true, copyright: "© {year} Genius Bridge Technologies. Sheridan, Wyoming, USA.", topLabel: "Back to top",
    },
});

/* ───────────────────────── plain wording (for a workspace that is not GBT) ───────────────────────── */

/**
 * The same sections with wording any business can start from, carrying the workspace's own name.
 * Nothing here is a claim about the business: no numbers, no reviews, no job openings. The Admin fills those in.
 */
const plainProps = (name) => ({
    hero: {
        badge: "Welcome", title: `Welcome to *${name}*`,
        text: "Say in one or two lines what you do and who you do it for. You can change this text, the buttons and the picture in the designer.",
        buttons: [btn("Contact us", to("section", "contact"), "primary", true), btn("See what we do", to("section", "services"), "ghost")],
        showRating: false, artLeft: "", artRight: "",
        points: ["A first reason to choose you", "A second reason to choose you", "A third reason to choose you"],
    },
    stats: { items: [{ value: "10+", label: "years of experience (change this)" }, { value: "100+", label: "happy customers (change this)" }, { value: "24h", label: "reply time on working days" }] },
    marquee: { title: "What we work with", items: ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"] },
    services: {
        eyebrow: "What we do", cardLabel: "Ask about this", columns: "3",
        groups: [{
            label: "Services", title: "What we can do *for you*", sub: "A short line about your services.",
            items: [
                { icon: "Star", title: "First service", desc: "Describe this service in a sentence or two: what it is and what the customer gets.", points: ["A detail", "Another detail", "One more detail"] },
                { icon: "Briefcase", title: "Second service", desc: "Describe this service in a sentence or two: what it is and what the customer gets.", points: ["A detail", "Another detail", "One more detail"] },
                { icon: "Lightbulb", title: "Third service", desc: "Describe this service in a sentence or two: what it is and what the customer gets.", points: ["A detail", "Another detail", "One more detail"] },
            ],
        }],
    },
    process: {
        eyebrow: "How it works", title: "Simple *steps*", sub: "Tell visitors what happens after they contact you.",
        steps: [
            { step: "01", title: "Get in touch", desc: "Send us a message or call. We reply on the next working day." },
            { step: "02", title: "We agree a plan", desc: "We listen to what you need and tell you clearly what we will do." },
            { step: "03", title: "We do the work", desc: "We keep you informed until it is done." },
        ],
    },
    about: {
        eyebrow: "About us", title: `About *${name}*`, sub: "Write a few lines about who you are and where you work.",
        storyTitle: "Our story", story: ["Tell visitors how the business started and what matters to you. Two short paragraphs are enough.", "Add a second paragraph here, or remove it."],
        button: btn("Talk to us", to("section", "contact"), "ghost", true),
        values: [
            { icon: "Target", title: "What we aim for", desc: "One line about your goal." },
            { icon: "ShieldCheck", title: "Trust", desc: "One line about how you treat customers." },
            { icon: "Lightbulb", title: "Experience", desc: "One line about what you know well." },
            { icon: "TrendingUp", title: "Results", desc: "One line about what customers get." },
        ],
    },
    reviews: {
        eyebrow: "Reviews", title: "What our customers *say*", subLive: "In our customers' own words.", subSaved: "In our customers' own words.", summary: false, saved: [],
        write: true, writeTitle: "Worked with us? Tell others how it went.", writeText: "Tick what was true for you and a draft is written for you. You edit it, you post it.", writeButton: "Write a review",
    },
    jobs: {
        eyebrow: "Work with us", title: "Join *our team*", sub: "Open roles are listed here.",
        perks: [{ icon: "Users", title: "A good team", desc: "One line about working with you." }, { icon: "Clock", title: "Fair hours", desc: "One line about working hours." }, { icon: "GraduationCap", title: "Room to grow", desc: "One line about learning." }],
        jobs: [{ title: "A role you are hiring for", department: "Department", location: "Location", type: "Full-time", salary: "" }],
        search: false, searchHint: "Search roles", emptyText: "No roles match that search. Send us your resume anyway and we will keep it on file.",
    },
    articles: {
        eyebrow: "Articles", title: "Useful *reading*", sub: "Short guides and news.", linkLabel: "Read more",
        items: [{ title: "Your first article", tag: "News", minutes: 2, summary: "A one-line summary of the article.", body: ["Write the article here. Each paragraph is a separate item."] }],
    },
    faq: {
        eyebrow: "Questions", title: "Frequently asked *questions*", sub: "",
        items: [
            { q: "What do you do?", a: "Answer in two or three plain sentences." },
            { q: "How do I get started?", a: "Tell visitors the first step, for example sending the contact form below." },
            { q: "How much does it cost?", a: "Give a price, a range, or say how you quote." },
        ],
    },
    contact: {
        eyebrow: "Contact", title: "Get in *touch*", sub: "Send us a message and we will reply on the next working day.",
        subjects: ["General question", "Request a quote", "Something else"], noteTitle: "Quick reply", noteText: "We reply within one working day.",
    },
    cta: { title: "Ready to talk?", text: "Send us a message and we will get back to you.", buttons: [btn("Contact us", to("section", "contact"), "primary", true)] },
});

/** Swaps GBT's wording for plain wording with the workspace's name. The look, layout and section order stay. */
const forWorkspace = (site, who) => {
    const name = String(who.name || "").replace(/[*\u0000-\u001F]/g, " ").trim().slice(0, 80) || "Our business";
    const plain = plainProps(name);
    const st = site.settings;
    st.brand = { ...st.brand, name, logo: "", logoBg: false, text: name, textShort: name.length > 22 ? name.split(/\s+/)[0] : name, favicon: "" };
    st.seo = { title: name, description: `${name}: what we do and how to reach us.` };
    st.contact = { ...Object.fromEntries(Object.keys(st.contact).map((k) => [k, ""])), email: String(who.email || "") };
    st.forms = { ...st.forms, consultTitle: "Request a call back", consultButton: "Send request" };
    st.header.cta = btn("Contact us", to("section", "contact"));
    st.footer = {
        ...st.footer, text: "A line about your business for the bottom of every page.", copyright: `© {year} ${name}.`,
        columns: st.footer.columns.filter((c) => c.title !== "Services"),
    };
    for (const p of site.pages) {
        // Technology names and example articles mean nothing for another business; they can be added back in the designer
        p.sections = p.sections.filter((s) => !["marquee", "articles", "jobs"].includes(s.type));
        for (const s of p.sections) if (plain[s.type]) Object.assign(s.props, plain[s.type]);
    }
    const anchors = new Set(site.pages[0].sections.map((s) => s.anchor));
    const live = (l) => l.link.kind !== "section" || anchors.has(l.link.value);
    st.header.links = st.header.links.filter(live);
    st.footer.columns = st.footer.columns.map((c) => ({ ...c, links: c.links.filter(live) }));
    return cleanSite(site);
};

/* ───────────────────────── the designs ───────────────────────── */

const ORDER = ["hero", "stats", "marquee", "services", "process", "about", "reviews", "jobs", "articles", "faq", "contact"];
const build = (id, order, look = {}, tweak = () => { }) => {
    const st = settings();
    for (const [k, v] of Object.entries(look)) st[k] = { ...st[k], ...v };
    const sections = order.map((k) => S[k]());
    const by = (type) => sections.find((s) => s.type === type);
    tweak({ by, sections, settings: st });
    // Menu and footer links only point at sections this design has
    const anchors = new Set(sections.map((s) => s.anchor));
    const live = (l) => l.link.kind !== "section" || anchors.has(l.link.value);
    st.header.links = st.header.links.filter(live);
    st.footer.columns = st.footer.columns.map((c) => ({ ...c, links: c.links.filter(live) }));
    return cleanSite({ template: id, settings: st, pages: [{ title: "Home", slug: "", sections }] });
};
/** Alternate sections get the second background with a line above and below; the rest sit on the page colour. */
const bands = (sections, altTypes) => sections.forEach((s) => {
    if (s.type === "hero") return;
    s.style = altTypes.includes(s.type) ? { bg: "alt", borderTop: true, borderBottom: true } : {};
});

const DESIGNS = [
    {
        id: "original", name: "Midnight Bridge", about: "The current website: dark, purple and pink, with the animated bridge.",
        make: () => build("original", ORDER),
    },
    {
        id: "corporate", name: "Clean Corporate", about: "White and navy with blue buttons. Calm and businesslike.",
        make: () => build("corporate", ["hero", "stats", "services", "about", "process", "reviews", "jobs", "faq", "cta", "contact"], {
            colors: { bg: "#FFFFFF", bgAlt: "#EEF3FA", panel: "#FFFFFF", head: "#0B1F3A", text: "#1F2A3D", soft: "#334155", muted: "#52607A", faint: "#7A879B", line: "#0B1F3A",
                primary: "#1D4ED8", accent: "#0EA5E9", glow: "#1D4ED8", dark: "#BFD4FF", onBrand: "#FFFFFF", gradient: false },
            fonts: { heading: "Plus Jakarta Sans", body: "Inter", headWeight: "700" },
            buttons: { shape: "soft", style: "gradient", shadow: false }, cards: { style: "shadow", radius: 12 }, header: { style: "solid", progress: false },
        }, ({ by, sections }) => {
            bands(sections, ["stats", "process", "jobs", "faq"]);
            Object.assign(by("hero").props, { layout: "split", height: "auto", art: "none", grid: false, glow: false });
        }),
    },
    {
        id: "bold-blue", name: "Bold Blue", about: "Deep blue with bright cyan highlights and pill buttons. Confident and modern.",
        make: () => build("bold-blue", ["hero", "stats", "services", "process", "reviews", "about", "jobs", "articles", "faq", "cta", "contact"], {
            colors: { bg: "#06143A", bgAlt: "#040E2B", panel: "#0C2157", head: "#FFFFFF", text: "#DCE6FF", soft: "#C3D2F7", muted: "#9DB0E0", faint: "#6F84BA", line: "#FFFFFF",
                primary: "#2563EB", accent: "#22D3EE", glow: "#67E8F9", dark: "#1E3A8A", onBrand: "#FFFFFF", gradient: true, angle: 120 },
            fonts: { heading: "Sora", body: "Inter", headWeight: "700" },
            buttons: { shape: "pill", style: "gradient", shadow: true }, cards: { style: "glass", radius: 24 },
        }, ({ by, sections }) => {
            bands(sections, ["stats", "process", "jobs", "faq"]);
            Object.assign(by("hero").props, { height: "tall", art: "orbs", grid: true });
        }),
    },
    {
        id: "festive", name: "Warm Festive", about: "Cream, maroon and saffron with elegant headings. Warm and welcoming.",
        make: () => build("festive", ["hero", "marquee", "services", "about", "stats", "process", "reviews", "jobs", "faq", "cta", "contact"], {
            colors: { bg: "#FFF8EC", bgAlt: "#FBE9CC", panel: "#FFFFFF", head: "#5A1A12", text: "#4A2A20", soft: "#5C3A2E", muted: "#7A5A4C", faint: "#A08878", line: "#7A2E12",
                primary: "#B91C1C", accent: "#F59E0B", glow: "#C2410C", dark: "#FCD9A0", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "Playfair Display", body: "Poppins", headWeight: "700" },
            buttons: { shape: "pill", style: "gradient", shadow: true }, cards: { style: "solid", radius: 20 }, header: { style: "solid" },
        }, ({ by, sections }) => {
            bands(sections, ["marquee", "stats", "jobs", "faq"]);
            Object.assign(by("hero").props, { height: "tall", art: "orbs", grid: false });
        }),
    },
    {
        id: "minimal", name: "Minimal", about: "Black on white, square corners, nothing extra. Lets the words do the work.",
        make: () => build("minimal", ["hero", "services", "process", "about", "faq", "contact"], {
            colors: { bg: "#FFFFFF", bgAlt: "#F5F5F5", panel: "#FFFFFF", head: "#0A0A0A", text: "#262626", soft: "#404040", muted: "#666666", faint: "#8C8C8C", line: "#0A0A0A",
                primary: "#0A0A0A", accent: "#0A0A0A", glow: "#0A0A0A", dark: "#E5E5E5", onBrand: "#FFFFFF", gradient: false },
            fonts: { heading: "DM Sans", body: "DM Sans", headWeight: "600" },
            buttons: { shape: "square", style: "gradient", shadow: false, caps: true }, cards: { style: "outline", radius: 0 },
            effects: { reveal: false, spotlight: false }, header: { style: "solid", progress: false },
        }, ({ by, sections }) => {
            bands(sections, ["process", "faq"]);
            Object.assign(by("hero").props, { badge: "", layout: "left", height: "auto", art: "none", grid: false, glow: false, showRating: false });
            by("about").props.stagger = false;
        }),
    },
    {
        id: "fresh-green", name: "Fresh Green", about: "Soft mint with green buttons and rounded cards. Friendly and fresh.",
        make: () => build("fresh-green", ["hero", "services", "stats", "about", "process", "reviews", "jobs", "articles", "faq", "contact"], {
            colors: { bg: "#F3FBF6", bgAlt: "#DFF3E7", panel: "#FFFFFF", head: "#063B2A", text: "#1E3A30", soft: "#2F4F43", muted: "#4F6B60", faint: "#7C948A", line: "#064E3B",
                primary: "#059669", accent: "#65A30D", glow: "#047857", dark: "#A7F3D0", onBrand: "#FFFFFF", gradient: true, angle: 100 },
            fonts: { heading: "Outfit", body: "Nunito", headWeight: "700" },
            buttons: { shape: "round", style: "gradient", shadow: false }, cards: { style: "shadow", radius: 20 }, header: { style: "solid" },
        }, ({ by, sections }) => {
            bands(sections, ["stats", "process", "jobs", "faq"]);
            Object.assign(by("hero").props, { layout: "split", height: "auto", art: "none", grid: false });
        }),
    },
    {
        id: "charcoal-gold", name: "Charcoal and Gold", about: "Near-black with gold lines and classic serif headings. Premium and formal.",
        make: () => build("charcoal-gold", ["hero", "stats", "services", "about", "process", "reviews", "jobs", "faq", "cta", "contact"], {
            colors: { bg: "#101113", bgAlt: "#0A0B0C", panel: "#191B1E", head: "#F7F2E8", text: "#D9D4C8", soft: "#C4BEB0", muted: "#9A9588", faint: "#6E6A60", line: "#F7F2E8",
                primary: "#C9A24B", accent: "#E8CF8A", glow: "#D9B865", dark: "#5C4A1F", onBrand: "#14110A", gradient: true, angle: 100 },
            fonts: { heading: "Fraunces", body: "Manrope", headWeight: "600" },
            buttons: { shape: "soft", style: "outline", shadow: false }, cards: { style: "outline", radius: 6 },
        }, ({ by, sections }) => {
            bands(sections, ["stats", "process", "jobs", "faq"]);
            Object.assign(by("hero").props, { height: "full", artFrom: "#C9A24B", artTo: "#F2DFA6", grid: false });
        }),
    },
];

const cache = new Map();
/**
 * The full site of a design (a fresh copy every time), or null.
 * who = { name, email } gives it plain wording for that workspace; without it the wording is GBT's own.
 */
const template = (id, who = null) => {
    const d = DESIGNS.find((x) => x.id === id);
    if (!d) return null;
    if (!cache.has(id)) cache.set(id, JSON.stringify(d.make()));
    const site = JSON.parse(cache.get(id));
    return who ? forWorkspace(site, who) : site;
};
/** What the design picker shows: name, description and enough of the look to draw a small picture of it. */
const summaries = () => DESIGNS.map((d) => {
    const s = template(d.id);
    const hero = s.pages[0].sections.find((x) => x.type === "hero");
    return {
        id: d.id, name: d.name, about: d.about, colors: s.settings.colors, fonts: s.settings.fonts, buttons: s.settings.buttons, cards: s.settings.cards,
        hero: hero ? { layout: hero.props.layout, art: hero.props.art } : null, sections: s.pages[0].sections.length,
    };
});

/** Starting content for a section added by hand in the editor, one per section type. */
const starters = (who = null) => {
    const plain = who ? plainProps(String(who.name || "").replace(/[*\u0000-\u001F]/g, " ").trim().slice(0, 80) || "Our business") : {};
    const from = (k) => ({ ...S[k]().props, ...(plain[k] || {}) });
    return {
        hero: { ...from("hero"), showRating: false, art: "orbs", height: "tall", grid: false },
        stats: from("stats"), marquee: from("marquee"), services: from("services"), process: from("process"), about: from("about"), reviews: from("reviews"),
        jobs: from("jobs"), articles: from("articles"), faq: from("faq"), contact: from("contact"), cta: from("cta"),
        newsletter: { title: "Stay in the *loop*", text: "Tips and company news in your inbox. No spam.", placeholder: "you@example.com", buttonLabel: "Subscribe" },
        text: { eyebrow: "", title: "A title for this text", body: "Write your text here. Leave an empty line to start a new paragraph.\n\n- Start a line with a dash for a bullet point\n- Like this one", align: "left", width: "normal", buttons: [] },
        image: { image: "", alt: "", caption: "", width: "normal", rounded: true },
        imageText: { image: "", alt: "", side: "right", eyebrow: "", title: "A title beside the *picture*", text: "Write a few lines about this picture.", points: ["First point", "Second point"], buttons: [btn("Talk to us", to("consult"), "primary", true)] },
        gallery: { eyebrow: "", title: "Our *gallery*", sub: "", images: [], columns: "3", shape: "wide" },
    };
};

// build and forWorkspace are also used by the ready-made template library (siteLibrary.js)
module.exports = { template, summaries, starters, build, forWorkspace, DEFAULT_ID: "original" };
