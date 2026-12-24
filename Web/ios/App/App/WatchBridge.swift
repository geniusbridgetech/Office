import Foundation
import Capacitor
import WatchConnectivity

/// Hands this iPhone's GBT Office sign-in to the Apple Watch app (GBTWatch), and signs the Watch out with the phone.
/// JavaScript (src/Components/Utils/watchBridge.js): registerPlugin('WatchBridge').setLogin({ token, id, username, name, api, entryKey }) / .clear()
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    private let key = "gbt.watch.login"
    private var pending: [String: Any]?

    /// The last sign-in sent, kept so the Watch can ask for it again (new Watch, reinstall).
    private var saved: [String: Any] {
        get { (UserDefaults.standard.dictionary(forKey: key)) ?? ["signedOut": true] }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }

    func start() {
        guard WCSession.isSupported() else { return }
        let s = WCSession.default
        if s.delegate == nil { s.delegate = self }
        if s.activationState != .activated { s.activate() }
    }

    func publish(_ ctx: [String: Any]) {
        saved = ctx
        pending = ctx
        start()
        flush()
    }

    private func flush() {
        guard WCSession.isSupported(), let ctx = pending else { return }
        let s = WCSession.default
        guard s.activationState == .activated, s.isPaired, s.isWatchAppInstalled else { return }
        var c = ctx
        c["sent"] = Date().timeIntervalSince1970 // makes every update a change, so the Watch always gets it
        do { try s.updateApplicationContext(c); pending = nil } catch { /* tried again on the next change */ }
    }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if pending == nil { pending = saved }
        flush()
    }
    func sessionWatchStateDidChange(_ session: WCSession) {
        if session.isWatchAppInstalled { pending = saved; flush() }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() } // the person switched to another Watch

    /// The Watch asks "who is signed in?" when it opens without a sign-in.
    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        replyHandler(saved)
    }
}

@objc(WatchBridgePlugin)
public class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WatchBridgePlugin"
    public let jsName = "WatchBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setLogin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    @objc func setLogin(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), !token.isEmpty, let id = call.getString("id"), !id.isEmpty else {
            call.reject("Missing sign-in"); return
        }
        WatchLink.shared.publish([
            "token": token,
            "id": id,
            "username": call.getString("username") ?? "",
            "name": call.getString("name") ?? "",
            "api": call.getString("api") ?? "",
            "entryKey": call.getString("entryKey") ?? "",
        ])
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        WatchLink.shared.publish(["signedOut": true])
        call.resolve()
    }
}
