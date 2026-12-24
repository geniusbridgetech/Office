import UserNotifications

/// Adds the picture of a chat message to its notification (the server sends a link to it in "img").
class NotificationService: UNNotificationServiceExtension {
    private var handler: ((UNNotificationContent) -> Void)?
    private var content: UNMutableNotificationContent?

    override func didReceive(_ request: UNNotificationRequest, withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        handler = contentHandler
        content = request.content.mutableCopy() as? UNMutableNotificationContent
        guard let content = content else { contentHandler(request.content); return }
        guard let link = request.content.userInfo["img"] as? String, let url = URL(string: link) else { contentHandler(content); return }
        let task = URLSession.shared.downloadTask(with: url) { file, response, _ in
            defer { contentHandler(content) }
            guard let file = file, (response as? HTTPURLResponse)?.statusCode == 200 else { return }
            let type = (response?.mimeType ?? "image/jpeg")
            let ext = type.contains("png") ? "png" : type.contains("gif") ? "gif" : type.contains("webp") ? "webp" : "jpg"
            let dest = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + "." + ext)
            do {
                try FileManager.default.moveItem(at: file, to: dest)
                content.attachments = [try UNNotificationAttachment(identifier: "picture", url: dest, options: nil)]
            } catch { /* shown without the picture */ }
        }
        task.resume()
    }

    // iOS is about to give up: show what there is
    override func serviceExtensionTimeWillExpire() {
        if let handler = handler, let content = content { handler(content) }
    }
}
