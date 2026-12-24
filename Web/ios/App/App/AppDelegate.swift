import UIKit
import Capacitor
import AVFoundation
import UserNotifications
import PushKit
import CallKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        WatchLink.shared.start() // WatchBridge.swift: answers the Apple Watch app even before the page loads
        ChatReply.shared.install() // the Reply button of chat notifications (works even before the page loads)
        VoipCalls.shared.start()   // incoming calls ring full screen (Apple's call screen), even when the app is closed
        #if DEBUG
        // test only: launched with -gbtTestCall, rings a pretend call after 15 seconds (time to lock the phone);
        // the app is kept awake meanwhile so the ring still comes when the phone is locked
        if ProcessInfo.processInfo.arguments.contains("-gbtTestCall") {
            var task = UIBackgroundTaskIdentifier.invalid
            task = application.beginBackgroundTask { application.endBackgroundTask(task) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) {
                VoipCalls.shared.ring(["call_id": "test-\(Int(Date().timeIntervalSince1970))", "from": "Test caller", "kind": "audio"]) {}
                application.endBackgroundTask(task)
            }
        }
        #endif
        return true
    }

    // Push notifications: hand Apple's device token (or the error) to @capacitor/push-notifications
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// The app's main screen. Same as Capacitor's, with iOS 26+'s automatic top / bottom "scroll edge" fade turned off:
/// that grey shading under the clock and above the home bar is not wanted over the app's own header and tab bar.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(AppPermissionsPlugin())
        bridge?.registerPluginInstance(CallAudioPlugin())
        bridge?.registerPluginInstance(VoipCallsPlugin())   // the page and the full-screen call screen work together
        bridge?.registerPluginInstance(WatchBridgePlugin()) // WatchBridge.swift: sign the Apple Watch app in and out
        bridge?.registerPluginInstance(FilesPlugin())       // Download buttons: the file in the share sheet (Save to Files)
        ChatReply.shared.install() // Capacitor just made itself the notification delegate: Reply goes first, the rest to Capacitor
        hideEdgeEffects()
    }

    // WebKit can switch the fade back on when the page lays out again, so turn it off every time.
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        hideEdgeEffects()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        hideEdgeEffects()
    }

    private func hideEdgeEffects() {
        if #available(iOS 26.0, *) {
            guard let scrollView = webView?.scrollView else { return }
            for effect in [scrollView.topEdgeEffect, scrollView.bottomEdgeEffect, scrollView.leftEdgeEffect, scrollView.rightEdgeEffect] where !effect.isHidden {
                effect.isHidden = true
            }
        }
    }
}


/// Reads the real camera setting from iOS (Settings → GBT Office → Camera), which web pages cannot see.
/// JavaScript: registerPlugin('AppPermissions').camera() → { camera: 'granted' | 'denied' | 'prompt' }
@objc(AppPermissionsPlugin)
public class AppPermissionsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppPermissionsPlugin"
    public let jsName = "AppPermissions"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "camera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    /// Opens Settings → GBT Office (camera / location switches): iOS never lets an app re-ask after "Don't Allow".
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { call.reject("No settings URL"); return }
            UIApplication.shared.open(url) { ok in ok ? call.resolve() : call.reject("Could not open Settings") }
        }
    }

    @objc func camera(_ call: CAPPluginCall) {
        let state: String
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: state = "granted"
        case .denied, .restricted: state = "denied"
        default: state = "prompt"
        }
        call.resolve(["camera": state])
    }
}


/// Phone calls (Calling users' phone app): send the call's sound to the loudspeaker or back to the earpiece.
/// Web pages cannot choose this on iPhone. JavaScript: registerPlugin('CallAudio').setSpeaker({ on: true }) → { speaker }
@objc(CallAudioPlugin)
public class CallAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CallAudioPlugin"
    public let jsName = "CallAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setSpeaker", returnType: CAPPluginReturnPromise)
    ]

    @objc func setSpeaker(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            let session = AVAudioSession.sharedInstance()
            do {
                // A call: microphone and sound together, headsets and car Bluetooth allowed
                if session.category != .playAndRecord {
                    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .allowBluetoothA2DP])
                }
                try session.overrideOutputAudioPort(on ? .speaker : .none)
                try session.setActive(true)
                let speaker = session.currentRoute.outputs.contains { $0.portType == .builtInSpeaker }
                call.resolve(["speaker": speaker])
            } catch {
                call.reject("Could not change the speaker: \(error.localizedDescription)")
            }
        }
    }
}


/**
 * Download buttons in the iPhone app (the web view ignores <a download>, and its own share sheet needs a tap that
 * is still fresh, which is gone once a file has been fetched and opened): the file is written to a temporary folder
 * and shown in the system share sheet, where "Save to Files", "Save Image" and every other app are.
 * Same name as the Android plugin (GbtImage), so the web code calls one plugin on both phones.
 */
@objc(FilesPlugin)
public class FilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FilesPlugin"
    public let jsName = "GbtImage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "download", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    private func write(_ call: CAPPluginCall) -> URL? {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters) else { return nil }
        var name = (call.getString("name") ?? "file").components(separatedBy: CharacterSet(charactersIn: "/\\:")).joined(separator: "_")
        if name.isEmpty { name = "file" }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("downloads", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        // files shared more than an hour ago are cleared away
        if let old = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey]) {
            for f in old {
                if let d = try? f.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate, d.timeIntervalSinceNow < -3600 { try? FileManager.default.removeItem(at: f) }
            }
        }
        let url = dir.appendingPathComponent(name)
        try? FileManager.default.removeItem(at: url)
        do { try data.write(to: url) } catch { return nil }
        return url
    }

    private func present(_ call: CAPPluginCall) {
        guard let url = write(call) else { call.reject("Could not save the file."); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("Could not save the file."); return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let pop = sheet.popoverPresentationController {   // iPad: the sheet points at the middle of the screen
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, done, _, _ in call.resolve(["name": url.lastPathComponent, "saved": done]) }
            vc.present(sheet, animated: true)
        }
    }

    @objc func download(_ call: CAPPluginCall) { present(call) }
    @objc func open(_ call: CAPPluginCall) { present(call) }
    @objc func share(_ call: CAPPluginCall) { present(call) }
}


/**
 * Chat notifications: a Reply button (the server sends them with category GBT_CHAT, a signed reply link "rt" and the
 * address "ru"). The typed reply is sent from here, so the app does not have to open. Every other notification and
 * tap goes on to Capacitor, which hands it to the page as before.
 */
final class ChatReply: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ChatReply()
    private weak var next: UNUserNotificationCenterDelegate?

    func install() {
        let center = UNUserNotificationCenter.current()
        if let current = center.delegate, current !== self { next = current }
        center.delegate = self
        let reply = UNTextInputNotificationAction(identifier: "GBT_REPLY", title: "Reply", options: [], textInputButtonTitle: "Send", textInputPlaceholder: "Message")
        // when the phone hides previews, still show who wrote (the name), not just "Notification"
        let chat = UNNotificationCategory(identifier: "GBT_CHAT", actions: [reply], intentIdentifiers: [],
                                          hiddenPreviewsBodyPlaceholder: "New message", options: [.hiddenPreviewsShowTitle, .hiddenPreviewsShowSubtitle])
        // an incoming call (the app was closed): Answer opens the app into the call, Decline tells the caller no
        let answer = UNNotificationAction(identifier: "GBT_ANSWER", title: "Answer", options: [.foreground])
        let decline = UNNotificationAction(identifier: "GBT_DECLINE", title: "Decline", options: [.destructive])
        let call = UNNotificationCategory(identifier: "GBT_CALL", actions: [answer, decline], intentIdentifiers: [], options: [])
        center.setNotificationCategories([chat, call])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if let next = next, next.responds(to: #selector(UNUserNotificationCenterDelegate.userNotificationCenter(_:willPresent:withCompletionHandler:))) {
            next.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler)
        } else {
            completionHandler([]) // the app is open: it shows its own pop-up
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.actionIdentifier == "GBT_DECLINE" {
            let info = response.notification.request.content.userInfo
            guard let dt = info["dt"] as? String, let du = info["du"] as? String, let url = URL(string: du) else { completionHandler(); return }
            var task: UIBackgroundTaskIdentifier = .invalid
            task = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(task) }
            var req = URLRequest(url: url, timeoutInterval: 15)
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try? JSONSerialization.data(withJSONObject: ["data": ["t": dt]])
            URLSession.shared.dataTask(with: req) { _, _, _ in
                DispatchQueue.main.async {
                    completionHandler()
                    if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
                }
            }.resume()
            return
        }
        guard response.actionIdentifier == "GBT_REPLY", let typed = response as? UNTextInputNotificationResponse else {
            if let next = next, next.responds(to: #selector(UNUserNotificationCenterDelegate.userNotificationCenter(_:didReceive:withCompletionHandler:))) {
                next.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler)
            } else { completionHandler() }
            return
        }
        let info = response.notification.request.content.userInfo
        let text = typed.userText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, let rt = info["rt"] as? String, let ru = info["ru"] as? String, let url = URL(string: ru) else { completionHandler(); return }
        let thread = response.notification.request.content.threadIdentifier
        // iOS gives a little time in the background to send it
        var task: UIBackgroundTaskIdentifier = .invalid
        task = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(task) }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["data": ["t": rt, "text": text]])
        URLSession.shared.dataTask(with: req) { data, res, err in
            var problem: String? = nil
            if err != nil { problem = "No connection. Open the app to send your reply." }
            else if let data = data, let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any], (json["error"] as? String) == "True" {
                problem = (json["message"] as? String) ?? "Could not send. Open the app."
            } else if let code = (res as? HTTPURLResponse)?.statusCode, code >= 400 { problem = "Could not send. Open the app." }
            if let problem = problem {
                // say so, in a notification of the same chat
                let c = UNMutableNotificationContent()
                c.title = response.notification.request.content.title
                c.body = "Not sent: \(problem)"
                c.threadIdentifier = thread
                c.userInfo = info
                center.add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil))
            }
            DispatchQueue.main.async {
                completionHandler()
                if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
            }
        }.resume()
    }
}


/**
 * Incoming calls while the app is closed or in the background ring full screen, with Apple's own call screen
 * (CallKit), like WhatsApp: the server sends a VoIP push (PushKit) for each call, and an "end" push when it is
 * answered somewhere else or the caller gives up.
 *  - Answer: the call is kept on Apple's screen and the app opens into it (the page joins the call)
 *  - Decline: the server is told at once (a signed link in the push), the app does not have to open
 * The page (CallProvider.js) asks `VoipCalls.takeAnswer()` when it starts, and calls `VoipCalls.end()` when the
 * call ends in the app, so Apple's screen goes away too.
 */
final class VoipCalls: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
    static let shared = VoipCalls()
    static let tokenKey = "gbtVoipToken", answerKey = "gbtVoipAnswer"
    private var registry: PKPushRegistry?
    private let controller = CXCallController()
    private lazy var provider: CXProvider = {
        let cfg = CXProviderConfiguration()
        cfg.supportsVideo = true
        cfg.maximumCallsPerCallGroup = 1
        cfg.maximumCallGroups = 1
        cfg.supportedHandleTypes = [.generic]
        cfg.includesCallsInRecents = false
        let p = CXProvider(configuration: cfg)
        p.setDelegate(self, queue: nil)
        return p
    }()
    /// GBT call id → Apple's call id, and what the push said
    private var calls: [String: (uuid: UUID, info: [String: Any], answered: Bool)] = [:]
    /// calls the page already shows on its own screen (the app was open): Apple's screen is not needed for them
    private var shownInApp = Set<String>()
    weak var plugin: VoipCallsPlugin?

    func start() {
        let r = PKPushRegistry(queue: .main)
        r.delegate = self
        r.desiredPushTypes = [.voIP]
        registry = r
        _ = provider
    }

    // MARK: PushKit
    func pushRegistry(_ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials, for type: PKPushType) {
        let token = credentials.token.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(token, forKey: VoipCalls.tokenKey)
        plugin?.notifyListeners("token", data: ["token": token])
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
        let d = payload.dictionaryPayload as? [String: Any] ?? [:]
        if (d["gbt"] as? String) == "call_end" { endFromServer(d["call_id"] as? String ?? "", completion: completion) }
        else { ring(d, completion: completion) }
    }

    /// Shows Apple's incoming call screen. iOS requires one for every VoIP push.
    func ring(_ d: [String: Any], completion: @escaping () -> Void) {
        let callId = d["call_id"] as? String ?? UUID().uuidString
        if calls[callId] != nil { completion(); return } // the same call again
        let uuid = UUID()
        if shownInApp.contains(callId) {
            // iOS wants a call for every VoIP push: show it and take it away at once
            let u = CXCallUpdate()
            u.remoteHandle = CXHandle(type: .generic, value: d["from"] as? String ?? "GBT Office")
            provider.reportNewIncomingCall(with: uuid, update: u) { [weak self] _ in
                self?.provider.reportCall(with: uuid, endedAt: Date(), reason: .answeredElsewhere)
                completion()
            }
            return
        }
        calls[callId] = (uuid, d, false)
        let update = CXCallUpdate()
        let from = (d["from"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "GBT Office"
        let group = d["grp"] as? String ?? ""
        update.remoteHandle = CXHandle(type: .generic, value: from)
        update.localizedCallerName = group.isEmpty ? from : "\(from) · \(group)"
        update.hasVideo = (d["kind"] as? String) == "video"
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        update.supportsDTMF = false
        provider.reportNewIncomingCall(with: uuid, update: update) { [weak self] error in
            if error != nil { self?.calls.removeValue(forKey: callId) } // e.g. Do Not Disturb blocked it
            completion()
        }
        // the caller hung up or someone else answered: the server sends no push for that (Apple stops delivering call
        // pushes to an app that gets one without a new call), so ask it every 3 seconds while this rings
        watch(callId, uuid, d)
        // nobody answered: stop ringing (the caller's side gives up after 45 seconds too)
        DispatchQueue.main.asyncAfter(deadline: .now() + 46) { [weak self] in
            guard let self = self, let c = self.calls[callId], !c.answered else { return }
            self.provider.reportCall(with: c.uuid, endedAt: Date(), reason: .unanswered)
            self.calls.removeValue(forKey: callId)
        }
    }

    private func watch(_ callId: String, _ uuid: UUID, _ d: [String: Any]) {
        guard let dt = d["dt"] as? String, let du = d["du"] as? String,
              let url = URL(string: du.replacingOccurrences(of: "/pushCallDecline", with: "/pushCallStatus")) else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
            guard let self = self, let c = self.calls[callId], c.uuid == uuid, !c.answered else { return }
            var req = URLRequest(url: url, timeoutInterval: 8)
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try? JSONSerialization.data(withJSONObject: ["data": ["t": dt]])
            URLSession.shared.dataTask(with: req) { data, _, _ in
                let ringing = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any])?["ringing"] as? Bool
                DispatchQueue.main.async {
                    guard let c = self.calls[callId], c.uuid == uuid, !c.answered else { return }
                    if ringing == false {
                        self.provider.reportCall(with: uuid, endedAt: Date(), reason: .remoteEnded)
                        self.calls.removeValue(forKey: callId)
                    } else {
                        self.watch(callId, uuid, d) // still ringing (or no answer from the server): ask again
                    }
                }
            }.resume()
        }
    }

    private func endFromServer(_ callId: String, completion: @escaping () -> Void) {
        if let c = calls[callId] {
            provider.reportCall(with: c.uuid, endedAt: Date(), reason: c.answered ? .remoteEnded : .answeredElsewhere)
            calls.removeValue(forKey: callId)
            plugin?.notifyListeners("ended", data: ["call_id": callId])
            completion()
            return
        }
        // iOS still wants a call for this push: show one and end it at once
        let uuid = UUID()
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: "GBT Office")
        provider.reportNewIncomingCall(with: uuid, update: update) { [weak self] _ in
            self?.provider.reportCall(with: uuid, endedAt: Date(), reason: .remoteEnded)
            completion()
        }
    }

    /// The page ended the call (or answered / declined it on its own screen): Apple's screen goes too.
    func end(_ callId: String?) {
        if let callId = callId { shownInApp.insert(callId) }
        let ids = callId.map { [$0] } ?? Array(calls.keys)
        for id in ids {
            guard let c = calls[id] else { continue }
            calls[id] = (c.uuid, c.info, true) // not a Decline: the page already told the server
            controller.request(CXTransaction(action: CXEndCallAction(call: c.uuid))) { _ in }
        }
    }

    private func id(of uuid: UUID) -> String? { calls.first { $0.value.uuid == uuid }?.key }

    // MARK: CallKit
    func providerDidReset(_ provider: CXProvider) { calls.removeAll() }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard let callId = id(of: action.callUUID), let c = calls[callId] else { action.fail(); return }
        calls[callId] = (c.uuid, c.info, true)
        // the page joins the call when it starts (or now, if it is running)
        let answer: [String: Any] = ["call_id": callId, "kind": c.info["kind"] as? String ?? "audio", "at": Date().timeIntervalSince1970]
        UserDefaults.standard.set(answer, forKey: VoipCalls.answerKey)
        plugin?.notifyListeners("answer", data: answer)
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        action.fulfill()
        guard let callId = id(of: action.callUUID), let c = calls.removeValue(forKey: callId) else { return }
        if c.answered {
            plugin?.notifyListeners("ended", data: ["call_id": callId]) // hung up on Apple's screen: the page leaves the call
            return
        }
        // Decline: tell the server (works with the app closed)
        guard let dt = c.info["dt"] as? String, let du = c.info["du"] as? String, let url = URL(string: du) else { return }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["data": ["t": dt]])
        URLSession.shared.dataTask(with: req).resume()
    }

    // the page's WebRTC plays and records the sound; CallKit only switches the phone into call mode
    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {}
    func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {}
}

/// JavaScript: registerPlugin('VoipCalls').token() → { token }, .takeAnswer() → { call_id, kind } | {}, .end({ call_id })
/// events: "token", "answer", "ended"
@objc(VoipCallsPlugin)
public class VoipCallsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VoipCallsPlugin"
    public let jsName = "VoipCalls"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "token", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeAnswer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise)
    ]
    override public func load() { VoipCalls.shared.plugin = self }

    @objc func token(_ call: CAPPluginCall) {
        call.resolve(["token": UserDefaults.standard.string(forKey: VoipCalls.tokenKey) ?? ""])
    }
    @objc func takeAnswer(_ call: CAPPluginCall) {
        let d = UserDefaults.standard.dictionary(forKey: VoipCalls.answerKey) ?? [:]
        UserDefaults.standard.removeObject(forKey: VoipCalls.answerKey)
        if let at = d["at"] as? Double, Date().timeIntervalSince1970 - at < 120 { call.resolve(d) } else { call.resolve([:]) }
    }
    @objc func end(_ call: CAPPluginCall) {
        let id = call.getString("call_id")
        DispatchQueue.main.async { VoipCalls.shared.end(id) }
        call.resolve()
    }
}
