import SwiftUI

/// The Watch app's one screen: today's work ring, the next punch, a break button, the checklist and leave / holiday.
struct TodayView: View {
    let login: Login
    @Environment(\.scenePhase) private var phase
    @State private var today: Today?
    @State private var busy = false
    @State private var errorText: String?
    @State private var confirmEnd = false
    @State private var updated: Date?

    private let tick = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    var body: some View {
        ScrollViewReader { reader in
        ScrollView {
            VStack(spacing: 10) {
                if let t = today {
                    header(t).id("top")
                    ring(t)
                    Text(statusLine(t))
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                        .id("status")
                    actions(t).id("actions")
                    extras(t).id("extras")
                } else if errorText == nil {
                    ProgressView().padding(.top, 30)
                }
                if let e = errorText {
                    Text(e)
                        .font(.footnote)
                        .foregroundStyle(.red)
                        .multilineTextAlignment(.center)
                }
                if let u = updated {
                    Button {
                        Task { await load() }
                    } label: {
                        Label("Updated \(u.formatted(date: .omitted, time: .shortened))", systemImage: "arrow.clockwise")
                            .font(.caption2)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(.secondary)
                    .padding(.top, 4)
                }
            }
            .padding(.horizontal, 4)
        }
        #if DEBUG
        // Debug builds only (App Store screenshots): SIMCTL_CHILD_GBT_DEBUG_SCROLL=status|extras opens scrolled to that part
        .onChange(of: updated) { _, _ in
            if let to = ProcessInfo.processInfo.environment["GBT_DEBUG_SCROLL"] {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { reader.scrollTo(to, anchor: UnitPoint(x: 0.5, y: 0.22)) }
            }
        }
        #endif
        }
        .task { await load() }
        .onReceive(tick) { _ in if phase == .active { Task { await load() } } }
        .onChange(of: phase) { _, p in if p == .active { Task { await load() } } }
        .confirmationDialog("End your day?", isPresented: $confirmEnd, titleVisibility: .visible) {
            Button("End day", role: .destructive) { Task { await punch("punch_out") } }
            Button("Cancel", role: .cancel) {}
        }
    }

    // MARK: parts

    private func header(_ t: Today) -> some View {
        VStack(spacing: 0) {
            Text(t.name.isEmpty ? login.name : t.name)
                .font(.headline)
                .lineLimit(1)
            Text(dayTitle(t.date))
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    private func ring(_ t: Today) -> some View {
        let target = max(t.target_mins, 1)
        let part = min(Double(t.worked_mins) / Double(target), 1)
        return ZStack {
            Circle().stroke(Color.accentColor.opacity(0.22), lineWidth: 9)
            Circle()
                .trim(from: 0, to: part)
                .stroke(t.on_break ? Color.orange : Color.accentColor, style: StrokeStyle(lineWidth: 9, lineCap: .round))
                .rotationEffect(.degrees(-90))
            VStack(spacing: 0) {
                Text(hm(t.worked_mins))
                    .font(.system(.title3, design: .rounded).weight(.bold))
                Text(t.target_mins > 0 ? "of \(hm(t.target_mins))" : "worked")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(width: 96, height: 96)
        .padding(.vertical, 2)
    }

    @ViewBuilder
    private func actions(_ t: Today) -> some View {
        if t.start_on_phone {
            Label("Start your day in GBT Office on your iPhone. It takes a photo and your location.", systemImage: "iphone")
                .font(.footnote)
                .multilineTextAlignment(.leading)
                .padding(8)
                .background(RoundedRectangle(cornerRadius: 10).fill(Color.accentColor.opacity(0.18)))
        } else if let next = t.next {
            let ending = next.action == "punch_out"
            let locked = ending && t.pending_mins > 0
            Button {
                if ending { confirmEnd = true } else { Task { await punch(next.action) } }
            } label: {
                Label(next.label, systemImage: icon(next.action))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .tint(ending ? .red : (next.action.hasPrefix("break") ? .orange : .accentColor))
            .disabled(busy || locked)
            if locked {
                Text("\(hm(t.pending_mins)) of work still to go before you can end your day.")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        if let b = t.next_break {
            Button {
                Task { await punch(b.action) }
            } label: {
                Label(b.label, systemImage: "cup.and.saucer.fill")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .disabled(busy)
        }
    }

    @ViewBuilder
    private func extras(_ t: Today) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let i = t.punch_in { row("sunrise.fill", "Started", i) }
            ForEach(t.breaks, id: \.n) { b in
                row("cup.and.saucer", "Break \(b.n)", "\(b.start ?? "–") – \(b.end ?? "now")")
            }
            if let o = t.punch_out { row("moon.fill", "Ended", o) }
            if let c = t.checklist {
                row(c.done == c.total ? "checkmark.circle.fill" : "checklist", "Checklist", "\(c.done) of \(c.total)")
            }
            ForEach(t.today, id: \.self) { e in
                row(e.kind == "Holiday" ? "sparkles" : "airplane", e.kind, e.title)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 4)
    }

    private func row(_ symbol: String, _ title: String, _ value: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: symbol).foregroundStyle(.tint).frame(width: 18)
            Text(title).font(.caption)
            Spacer(minLength: 4)
            Text(value).font(.caption).foregroundStyle(.secondary).lineLimit(2).multilineTextAlignment(.trailing)
        }
    }

    // MARK: work

    private func load() async {
        do {
            let t = try await Api.today(login)
            today = t
            errorText = nil
            updated = Date()
        } catch ApiError.signedOut {
            PhoneLink.shared.signOut()
        } catch {
            errorText = error.localizedDescription
        }
    }

    private func punch(_ action: String) async {
        busy = true
        defer { busy = false }
        do {
            try await Api.punch(action, login)
            WKHaptic.success()
            await load()
        } catch ApiError.signedOut {
            PhoneLink.shared.signOut()
        } catch {
            WKHaptic.failure()
            errorText = error.localizedDescription
            await load()
        }
    }

    // MARK: text

    private func statusLine(_ t: Today) -> String {
        if let o = t.punch_out { return "Day ended at \(o)" }
        if t.on_break, let b = t.breaks.last, let s = b.start { return "On break since \(s)" }
        if let i = t.punch_in { return "Working since \(i)" }
        return "Your day hasn't started"
    }

    private func icon(_ action: String) -> String {
        switch action {
        case "punch_in": return "play.fill"
        case "punch_out": return "stop.fill"
        default: return "arrow.uturn.backward"
        }
    }

    private func hm(_ m: Int) -> String { m >= 60 ? "\(m / 60)h \(m % 60)m" : "\(m)m" }

    private func dayTitle(_ ymd: String) -> String {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        guard let d = f.date(from: ymd) else { return ymd }
        return d.formatted(.dateTime.weekday(.wide).day().month(.abbreviated))
    }
}

import WatchKit
enum WKHaptic {
    static func success() { WKInterfaceDevice.current().play(.success) }
    static func failure() { WKInterfaceDevice.current().play(.failure) }
}
