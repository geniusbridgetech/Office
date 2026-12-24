import SwiftUI

@main
struct GBTWatchApp: App {
    @StateObject private var link = PhoneLink.shared
    init() { PhoneLink.shared.start() }

    var body: some Scene {
        WindowGroup {
            if let login = link.login {
                TodayView(login: login)
            } else {
                SignInHint()
            }
        }
    }
}

/// No sign-in yet: the iPhone app sends it when GBT Office is open there.
struct SignInHint: View {
    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: "iphone.and.arrow.forward")
                .font(.system(size: 34))
                .foregroundStyle(.tint)
            Text("Open GBT Office on your iPhone")
                .font(.headline)
                .multilineTextAlignment(.center)
            Text("Sign in there and your Watch signs in too.")
                .font(.footnote)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button("Try again") { PhoneLink.shared.askPhone() }
                .padding(.top, 4)
        }
        .padding()
    }
}
