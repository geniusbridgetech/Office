export default class Backend {
  async init() {
    try {
      const res = await fetch("./config.json").catch(() => null);
      let config = {};
      if (res && res.ok) {
        config = await res.json();
      }

      const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
      const protocol = typeof window !== "undefined" ? window.location.protocol : "http:";

      // Exact match or subdomain match
      let domainConfig = config[host];
      if (!domainConfig) {
        const matchedKey = Object.keys(config).find(key => host.endsWith(key) || key.endsWith(host));
        if (matchedKey) {
          domainConfig = config[matchedKey];
        }
      }

      if (!domainConfig) {
        domainConfig = config["default"] || config["localhost"] || Object.values(config)[0] || {};
      }

      let targetApiUrl = domainConfig?.API_BASE_URL || "http://localhost:2100";

      // If accessed from another laptop over local network IP and config pointed to localhost, dynamically route to that host on port 2100
      if (host !== "localhost" && host !== "127.0.0.1") {
        if (targetApiUrl.includes("localhost") || targetApiUrl.includes("127.0.0.1")) {
          targetApiUrl = `${protocol}//${host}:2100`;
        }
      }

      this.api_link = targetApiUrl;
      if (typeof window !== "undefined") {
        window.API_BASE_URL = this.api_link;
      }
      this.EntryKey = domainConfig?.ENTRYKEY || (typeof window !== "undefined" && window.ENTRYKEY) || "bc21e6484530fc9d0313cb816b733396";
    } catch (e) {
      console.warn("Backend init config fetch failed, using fallback:", e);
      const host = typeof window !== "undefined" ? window.location.hostname : "localhost";
      const protocol = typeof window !== "undefined" ? window.location.protocol : "http:";
      this.api_link = host !== "localhost" && host !== "127.0.0.1" ? `${protocol}//${host}:2100` : "http://localhost:2100";
      if (typeof window !== "undefined") {
        window.API_BASE_URL = this.api_link;
      }
      this.EntryKey = "bc21e6484530fc9d0313cb816b733396";
    }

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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
    }).then((response) => response.json());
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
        .then((response) => response.json())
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
      .then((response) => response.json())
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
    }).then((response) => response.json());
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
    }).then((response) => response.json()).catch((err) => ({ success: false, message: err.message }));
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
    }).then((response) => response.json()).catch((err) => ({ success: false, message: err.message }));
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
    }).then((response) => response.json()).catch((err) => ({ success: false, message: err.message }));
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
    }).then((response) => response.json()).catch((err) => ({ success: false, message: err.message }));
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
    }).then((response) => response.json()).catch((err) => ({ error: "True", message: err.message, data: [], total: 0 }));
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
    }).then((response) => response.json()).catch((err) => ({ error: "True", message: err.message }));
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
    }).then((response) => response.json()).catch((err) => ({ error: "True", message: err.message }));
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
    }).then((response) => response.json()).catch((err) => ({ error: "True", data: { totalLogs: 0 } }));
  }
}



