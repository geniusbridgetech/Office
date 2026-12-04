import UIKit
import Capacitor
import AVFoundation

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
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
