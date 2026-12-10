import appConfig from "../config/appConfig";
import { sealField, openFields, FIELD_LOCKED } from "../Utils/e2e";

// End-to-end encryption of private fields: the fields below are locked on this device before they are sent, and every
// locked field in an answer is opened here, so the screens work with plain text. (See Utils/e2e.js.)
const LOCK_FIELDS = {
  saveUserSalary: ["bank_name", "bank_account", "bank_ifsc", "upi_id", "pan_no", "notes"],
  saveLeaveRequest: ["reason"], decideLeaveRequest: ["note"], saveResignation: ["reason"], decideResignation: ["note"],
  createPipelineCandidate: ["notes"], updatePipelineCandidate: ["notes"], movePipelineCandidate: ["note"],
  addPipelinePayment: ["reference", "note"], savePipelineBgc: ["notes"],
  createSale: ["notes"], editSale: ["notes"],
};
const plainFetch = (...a) => globalThis.fetch(...a);
// every request of this file goes through here
const fetch = async (url, opts) => {
  const fields = LOCK_FIELDS[String(url).split("/").pop()];
  if (fields && opts && typeof opts.body === "string") {
    try {
      const b = JSON.parse(opts.body);
      const d = b && b.data;
      if (d && typeof d === "object") {
        for (const f of fields) {
          if (typeof d[f] !== "string") continue;
          // this device could not open the field, so what is in the form is not the real text: never save over it
          if (d[f].includes(FIELD_LOCKED)) return new Response(JSON.stringify({ error: "True", status: 0, message: "This device is still opening the encrypted details. Reload the page in a moment, then try again." }));
          d[f] = await sealField(d[f]);
        }
        opts = { ...opts, body: JSON.stringify(b) };
      }
    } catch { /* sent as it is */ }
  }
  return plainFetch(url, opts);
};

/** Sign out on this device only (keeps the server address, recent accounts and seen tips). `reason` shows on the sign-in page. */
export const localLogout = (reason = "") => {
  const keep = { server: localStorage.getItem("server"), recent: localStorage.getItem("recentAccounts"), tour: localStorage.getItem("helpTourSeen"), att: localStorage.getItem("attendanceHelpSeen") };
  localStorage.clear();
  if (keep.server) localStorage.setItem("server", keep.server);
  if (keep.recent) localStorage.setItem("recentAccounts", keep.recent);
  if (keep.tour) localStorage.setItem("helpTourSeen", keep.tour);
  if (keep.att) localStorage.setItem("attendanceHelpSeen", keep.att);
  if (reason) localStorage.setItem("signedOutReason", reason);
  localStorage.setItem("IsLoggedIn", "0");
  window.dispatchEvent(new Event("auth_state_changed"));
};

/**
 * Pressing Sign out: tell the server so this device's session ends and its sign-out time shows in Users → History.
 * Reads the session now (before the app clears it) and does not wait for the answer.
 */
export const tellServerSignOut = () => {
  try {
    const headers = {
      token: localStorage.getItem("token") || "", id: localStorage.getItem("id") || "", username: localStorage.getItem("username") || "",
      EntryKey: appConfig.ENTRYKEY, "Content-Type": "application/json", accept: "application/json",
    };
    if (!headers.token || !headers.id) return;
    fetch(`${appConfig.API_BASE_URL}/signOut`, { method: "POST", headers, body: JSON.stringify({ data: {} }), keepalive: true }).catch(() => {});
  } catch { /* signing out still works on this device */ }
};

// Parse every API response; if the server says the session is invalid/expired, log out locally.
const handleResponse = async (response) => {
  const text = await response.text();
  let data = JSON.parse(text);
  if (text.includes('"e2c1:') && !/E2E/.test(response.url || "")) { try { data = await openFields(data); } catch { /* shown as it came */ } }
  if (data && (data.logout === 1 || data.logout === "1") && localStorage.getItem("IsLoggedIn") === "1") localLogout();
  return data;
};

export default class Backend {
  async init() {
    this.api_link = appConfig.API_BASE_URL;
    this.EntryKey = appConfig.ENTRYKEY;
    if (typeof window !== "undefined") window.API_BASE_URL = this.api_link;
    return this; // allow chaining
  }

  // ---------------- AUTHENTICATION APIS ----------------
  login(data) {
    return fetch(this.api_link + "/login", {
      method: "POST",
      headers: {
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  signup_send_otp(data) {
    return fetch(this.api_link + "/signup_send_otp", {
      method: "POST",
      headers: {
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  signup_register(data) {
    return fetch(this.api_link + "/signup_register", {
      method: "POST",
      headers: {
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  cpassword_send_otp(data) {
    return fetch(this.api_link + "/cpassword_send_otp", {
      method: "POST",
      headers: {
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  cpassword_verify_otp(data) {
    return fetch(this.api_link + "/cpassword_verify_otp", {
      method: "POST",
      headers: {
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  cpassword_update(data) {
    return fetch(this.api_link + "/cpassword_update", {
      method: "POST",
      headers: {
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  home(data) {
    return fetch(this.api_link + "/home", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token"),
        id: localStorage.getItem("id"),
        username: localStorage.getItem("username"),
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // ---------------- USER MANAGEMENT APIS ----------------
  getUsers(data) {
    return fetch(this.api_link + "/getUsers", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  createUser(data) {
    return fetch(this.api_link + "/createUser", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  editUser(data) {
    return fetch(this.api_link + "/editUser", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  toggleUserStatus(data) {
    return fetch(this.api_link + "/toggleUserStatus", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  deleteUser(data) {
    return fetch(this.api_link + "/deleteUser", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  updateUserVerification(data) {
    return fetch(this.api_link + "/updateUserVerification", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  getUserDocumentLogs(data) {
    return fetch(this.api_link + "/getUserDocumentLogs", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  getUserSalary(data) {
    return fetch(this.api_link + "/getUserSalary", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  saveUserSalary(data) {
    return fetch(this.api_link + "/saveUserSalary", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  getUserAttendance(data) {
    return fetch(this.api_link + "/getUserAttendance", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // Punch with the server's clock: { action: 'punch_in' | 'break1_out' | … | 'punch_out' }
  punchAttendance(data = {}) {
    return fetch(this.api_link + "/punchAttendance", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // The server's clock, shown on punch screens instead of the device's
  getServerTime(data = {}) {
    return fetch(this.api_link + "/getServerTime", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  saveUserAttendance(data) {
    return fetch(this.api_link + "/saveUserAttendance", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  getAttendance(data) {
    return this.getUserAttendance(data);
  }

  saveAttendance(data) {
    return this.saveUserAttendance(data);
  }

  markAttendance(data) {
    return this.saveUserAttendance(data);
  }

  importAttendanceSheet(data) {
    return fetch(this.api_link + "/importAttendanceSheet", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  deleteAttendanceRecord(data) {
    return fetch(this.api_link + "/deleteAttendanceRecord", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  parsePunchPdf(data) {
    return fetch(this.api_link + "/parsePunchPdf", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  recalculateAttendance(data = {}) {
    return fetch(this.api_link + "/recalculateAttendance", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  getAttendanceStats(data = {}) {
    return fetch(this.api_link + "/getAttendanceStats", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // ---------------- SALES APIS ----------------
  getSales(data = {}) {
    return fetch(this.api_link + "/getSales", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  createSale(data) {
    return fetch(this.api_link + "/createSale", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  getSalesFollowUps(data) {
    return fetch(this.api_link + "/getSalesFollowUps", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  createCandidateFromSale(data) {
    return fetch(this.api_link + "/createCandidateFromSale", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  checkSaleDuplicate(data) {
    return fetch(this.api_link + "/checkSaleDuplicate", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  editSale(data) {
    return fetch(this.api_link + "/editSale", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  deleteSale(data) {
    return fetch(this.api_link + "/deleteSale", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // Backward-compatible Lead aliases
  getLeads(data = {}) {
    return this.getSales(data);
  }

  createLead(data) {
    return this.createSale(data);
  }

  editLead(data) {
    return this.editSale(data);
  }

  deleteLead(data) {
    return this.deleteSale(data);
  }

  // ---------------- CANDIDATES & RESUMES APIS ----------------
  getCandidates(data = {}) {
    return fetch(this.api_link + "/getCandidates", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  createCandidate(data) {
    return fetch(this.api_link + "/createCandidate", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  addCandidate(data) {
    return this.createCandidate(data);
  }

  editCandidate(data) {
    return fetch(this.api_link + "/editCandidate", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  updateCandidate(data) {
    return this.editCandidate(data);
  }

  deleteCandidate(data) {
    return fetch(this.api_link + "/deleteCandidate", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // ---------------- RESUME MARKETING APIS ----------------
  getMarketingHistory(data = {}) {
    return fetch(this.api_link + "/getMarketingHistory", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  createMarketingEntry(data) {
    return fetch(this.api_link + "/createMarketingEntry", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  marketResume(data) {
    return this.createMarketingEntry(data);
  }

  editMarketingEntry(data) {
    return fetch(this.api_link + "/editMarketingEntry", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  updateMarketingEntry(data) {
    return this.editMarketingEntry(data);
  }

  deleteMarketingEntry(data) {
    return fetch(this.api_link + "/deleteMarketingEntry", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse);
  }

  // ---------------- GBTCONNECT CHAT APIS ----------------
  getChatConversations(data = {}) {
    return fetch(this.api_link + "/getChatConversations", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
          currentName: localStorage.getItem("name") || localStorage.getItem("username"),
          currentUserType: localStorage.getItem("userType") || 4,
        },
      }),
    }).then(handleResponse);
  }

  getChatMessages(data = {}) {
    return fetch(this.api_link + "/getChatMessages", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
          currentName: localStorage.getItem("name") || localStorage.getItem("username"),
          currentUserType: localStorage.getItem("userType") || 4,
        },
      }),
    }).then(handleResponse);
  }

  sendChatMessage(data = {}) {
    return fetch(this.api_link + "/sendChatMessage", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
          currentName: localStorage.getItem("name") || localStorage.getItem("username"),
          currentUserType: localStorage.getItem("userType") || 4,
        },
      }),
    }).then(handleResponse);
  }

  createDirectChat(data = {}) {
    return fetch(this.api_link + "/createDirectChat", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
          currentName: localStorage.getItem("name") || localStorage.getItem("username"),
          currentUserType: localStorage.getItem("userType") || 4,
        },
      }),
    }).then(handleResponse);
  }

  createGroupChat(data = {}) {
    return fetch(this.api_link + "/createGroupChat", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
          currentName: localStorage.getItem("name") || localStorage.getItem("username"),
          currentUserType: localStorage.getItem("userType") || 4,
        },
      }),
    }).then(handleResponse);
  }

  createBroadcastMessage(data = {}) {
    return fetch(this.api_link + "/createBroadcastMessage", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
          currentName: localStorage.getItem("name") || localStorage.getItem("username"),
          currentUserType: localStorage.getItem("userType") || 4,
        },
      }),
    }).then(handleResponse);
  }

  getChatUsers(data = {}) {
    return fetch(this.api_link + "/getChatUsers", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
        },
      }),
    }).then(handleResponse);
  }

  uploadChatAttachment(data) {
    if (data instanceof FormData) {
      return fetch(this.api_link + "/uploadChatAttachment", {
        method: "POST",
        headers: {
          token: localStorage.getItem("token") || "",
          id: localStorage.getItem("id") || "",
          username: localStorage.getItem("username") || "",
          EntryKey: this.EntryKey,
        },
        body: data,
      })
        .then(handleResponse)
        .catch((err) => ({ success: false, message: err.message }));
    }
    return fetch(this.api_link + "/uploadChatAttachment", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    })
      .then(handleResponse)
      .catch((err) => ({ success: false, message: err.message }));
  }

  updateGroupParticipants(data = {}) {
    return fetch(this.api_link + "/updateGroupParticipants", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
        },
      }),
    }).then(handleResponse);
  }

  deleteChatMessage(data = {}) {
    return fetch(this.api_link + "/deleteChatMessage", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
        },
      }),
    }).then(handleResponse).catch((err) => ({ success: false, message: err.message }));
  }

  editChatMessage(data = {}) {
    return fetch(this.api_link + "/editChatMessage", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
        },
      }),
    }).then(handleResponse).catch((err) => ({ success: false, message: err.message }));
  }

  pinChatMessage(data = {}) {
    return fetch(this.api_link + "/pinChatMessage", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
        },
      }),
    }).then(handleResponse).catch((err) => ({ success: false, message: err.message }));
  }

  starChatMessage(data = {}) {
    return fetch(this.api_link + "/starChatMessage", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          currentUserId: localStorage.getItem("id"),
          currentUsername: localStorage.getItem("username"),
        },
      }),
    }).then(handleResponse).catch((err) => ({ success: false, message: err.message }));
  }

  // ---------------- SYSTEM LOGS & TELEMETRY APIS ----------------
  getSystemLogs(data = {}) {
    return fetch(this.api_link + "/system_logs", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse).catch((err) => ({ error: "True", message: err.message, data: [], total: 0 }));
  }

  storeSystemLog(data = {}) {
    return fetch(this.api_link + "/system_log_store", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: {
          ...data,
          user_id: localStorage.getItem("id"),
          username: localStorage.getItem("username") || "Guest",
          user_type: localStorage.getItem("userType") || "1",
        },
      }),
    }).then(handleResponse).catch((err) => ({ error: "True", message: err.message }));
  }

  clearSystemLogs(data = {}) {
    return fetch(this.api_link + "/system_logs_clear", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse).catch((err) => ({ error: "True", message: err.message }));
  }

  getSystemLogStats(data = {}) {
    return fetch(this.api_link + "/system_logs_stats", {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        usertype: localStorage.getItem("userType") || "1",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        data: data,
      }),
    }).then(handleResponse).catch((err) => ({ error: "True", data: { totalLogs: 0 } }));
  }

  // ---------------- GENERIC AUTHENTICATED CALL ----------------
  call(endpoint, data = {}) {
    return fetch(this.api_link + "/" + endpoint, {
      method: "POST",
      headers: {
        token: localStorage.getItem("token") || "",
        id: localStorage.getItem("id") || "",
        username: localStorage.getItem("username") || "",
        EntryKey: this.EntryKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ data }),
    })
      .then(handleResponse)
      .catch((err) => ({ error: "True", message: "Cannot reach the server: " + (err?.message || "network error") }));
  }

  // ---------------- SHIFTS ----------------
  getShifts(data = {}) { return this.call("getShifts", data); }
  getMyShift(data = {}) { return this.call("getMyShift", data); }
  saveShift(data = {}) { return this.call("saveShift", data); }
  saveDefaultShift(data = {}) { return this.call("saveDefaultShift", data); }
  deleteShift(data = {}) { return this.call("deleteShift", data); }
  assignShift(data = {}) { return this.call("assignShift", data); }

  // ---------------- CANDIDATE PIPELINE ----------------
  getPipeline(data = {}) { return this.call("getPipeline", data); }
  getPipelineCandidate(data = {}) { return this.call("getPipelineCandidate", data); }
  createPipelineCandidate(data = {}) { return this.call("createPipelineCandidate", data); }
  updatePipelineCandidate(data = {}) { return this.call("updatePipelineCandidate", data); }
  movePipelineCandidate(data = {}) { return this.call("movePipelineCandidate", data); }
  assignRecruiter(data = {}) { return this.call("assignRecruiter", data); }
  assignCandidates(data = {}) { return this.call("assignCandidates", data); }
  getCandidateAssignment(data = {}) { return this.call("getCandidateAssignment", data); }
  setCandidateAssignees(data = {}) { return this.call("setCandidateAssignees", data); }
  getRecruiters(data = {}) { return this.call("getRecruiters", data); }
  addPipelinePayment(data = {}) { return this.call("addPipelinePayment", data); }
  deletePipelinePayment(data = {}) { return this.call("deletePipelinePayment", data); }
  addPipelineSubmission(data = {}) { return this.call("addPipelineSubmission", data); }
  savePipelineBgc(data = {}) { return this.call("savePipelineBgc", data); }
  getPipelineBgc(data = {}) { return this.call("getPipelineBgc", data); }
}



