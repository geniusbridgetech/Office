import Foundation

/// What /watchToday returns (Api/Route/Api/Attendance/Watch.js).
struct Today: Decodable {
    struct Punch: Decodable { let action: String; let label: String }
    struct Break: Decodable { let n: Int; let start: String?; let end: String? }
    struct Checklist: Decodable { let done: Int; let total: Int }
    struct Entry: Decodable, Hashable { let kind: String; let title: String }

    let name: String
    let date: String
    let server_time: String
    let punch_in: String?
    let punch_out: String?
    let breaks: [Break]
    let on_break: Bool
    let worked_mins: Int
    let break_mins: Int
    let target_mins: Int
    let pending_mins: Int
    let next: Punch?
    let next_break: Punch?
    let start_on_phone: Bool
    let checklist: Checklist?
    let today: [Entry]
}

enum ApiError: LocalizedError {
    case signedOut
    case server(String)
    var errorDescription: String? {
        switch self {
        case .signedOut: return "Signed out. Open GBT Office on your iPhone."
        case .server(let m): return m
        }
    }
}

/// Talks to the same GBT Office server as the iPhone app, with the iPhone's sign-in.
enum Api {
    static let liveServer = "https://office.geniusbridgetech.com:2100"
    static let liveEntryKey = "bc21e6484530fc9d0313cb816b733396"

    private struct Reply<T: Decodable>: Decodable {
        let error: String?
        let message: String?
        let logout: Int?
        let data: T?
    }
    private struct Nothing: Decodable {}

    static func today(_ login: Login) async throws -> Today {
        guard let t: Today = try await post("watchToday", [:], login) else { throw ApiError.server("Could not load today.") }
        return t
    }

    /// Same punch as the phone app, with every rule kept on the server. platform "watch": Start day for staff
    /// who need the photo and location check is refused here and done on the phone.
    static func punch(_ action: String, _ login: Login) async throws {
        let _: Nothing? = try await post("punchAttendance", ["action": action, "platform": "watch"], login)
    }

    private static func post<T: Decodable>(_ path: String, _ data: [String: Any], _ login: Login) async throws -> T? {
        let base = login.api.isEmpty ? liveServer : login.api
        guard let url = URL(string: "\(base)/\(path)") else { throw ApiError.server("Bad server address.") }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "accept")
        req.setValue(login.entryKey.isEmpty ? liveEntryKey : login.entryKey, forHTTPHeaderField: "EntryKey")
        req.setValue(login.token, forHTTPHeaderField: "token")
        req.setValue(login.id, forHTTPHeaderField: "id")
        req.setValue(login.username, forHTTPHeaderField: "username")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["data": data])

        let (body, response) = try await URLSession.shared.data(for: req)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let reply = try? JSONDecoder().decode(Reply<T>.self, from: body)
        if status == 401 || reply?.logout == 1 { throw ApiError.signedOut }
        if reply?.error == "False" { return reply?.data }
        throw ApiError.server(reply?.message ?? "Cannot reach the server. Check the connection.")
    }
}
