import Foundation
import Security
import WatchConnectivity

/// The sign-in the iPhone app hands over (App/WatchBridge.swift). The Watch never asks for a password.
struct Login: Codable, Equatable {
    var token: String
    var id: String
    var username: String
    var name: String
    var api: String
    var entryKey: String
}

/// Keeps the sign-in in the Watch's keychain, and listens to the iPhone for sign-in and sign-out.
final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
    static let shared = PhoneLink()
    @Published private(set) var login: Login?

    override init() {
        super.init()
        login = Keychain.read()
        #if DEBUG
        // Debug builds only (screenshots, testing without a paired iPhone):
        // xcrun simctl launch <watch> com.gbtoffice.watchkitapp with SIMCTL_CHILD_GBT_DEBUG_LOGIN='{"token":…}'
        if let raw = ProcessInfo.processInfo.environment["GBT_DEBUG_LOGIN"], let data = raw.data(using: .utf8),
           let l = try? JSONDecoder().decode(Login.self, from: data) {
            Keychain.save(l)
            login = l
        }
        #endif
    }

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// No sign-in yet: ask the iPhone (works while GBT Office or the iPhone is nearby).
    func askPhone() {
        let s = WCSession.default
        guard s.activationState == .activated, s.isReachable else { return }
        s.sendMessage(["want": "login"], replyHandler: { [weak self] ctx in self?.apply(ctx) }, errorHandler: nil)
    }

    /// The server said this sign-in is no longer valid (signed out elsewhere, password changed).
    func signOut() { apply(["signedOut": true]) }

    private func apply(_ ctx: [String: Any]) {
        let next: Login?
        if ctx["signedOut"] as? Bool == true {
            next = nil
        } else if let token = ctx["token"] as? String, !token.isEmpty, let id = ctx["id"] as? String, !id.isEmpty {
            next = Login(token: token, id: id,
                         username: ctx["username"] as? String ?? "",
                         name: ctx["name"] as? String ?? "",
                         api: ctx["api"] as? String ?? "",
                         entryKey: ctx["entryKey"] as? String ?? "")
        } else { return }
        if let next { Keychain.save(next) } else { Keychain.remove() }
        DispatchQueue.main.async { self.login = next }
    }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if !session.receivedApplicationContext.isEmpty { apply(session.receivedApplicationContext) }
        if Keychain.read() == nil { askPhone() }
    }
    func session(_ session: WCSession, didReceiveApplicationContext ctx: [String: Any]) { apply(ctx) }
    func sessionReachabilityDidChange(_ session: WCSession) {
        if session.isReachable && login == nil { askPhone() }
    }
}

/// One keychain item holding the sign-in, readable only on this Watch.
enum Keychain {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.gbtoffice.watch",
        kSecAttrAccount as String: "login",
    ]
    static func save(_ login: Login) {
        guard let data = try? JSONEncoder().encode(login) else { return }
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }
    static func read() -> Login? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(Login.self, from: data)
    }
    static func remove() { SecItemDelete(query as CFDictionary) }
}
