import Foundation
import PostHog

/// PostHog for this app. Only Release builds (TestFlight and App Store) send data:
/// Debug builds get an empty token from ios/Shared/Debug.xcconfig and skip setup.
enum Analytics {
    static let prototype = "template"

    static func setup() {
        let info = Bundle.main.infoDictionary ?? [:]
        let token = (info["PostHogProjectToken"] as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard !token.isEmpty else {
            #if DEBUG
            print("PostHog is off in Debug builds. Only Release builds (TestFlight and App Store) send data.")
            #endif
            return
        }
        let host = info["PostHogHost"] as? String ?? "https://us.i.posthog.com"
        let config = PostHogConfig(projectToken: token, host: host)
        config.captureApplicationLifecycleEvents = true
        config.captureScreenViews = true
        config.captureElementInteractions = true
        config.sessionReplay = true
        // The owner chose visible typing. Secure (password) fields stay masked by the SDK.
        config.sessionReplayConfig.maskAllTextInputs = false
        config.sessionReplayConfig.maskAllImages = false
        config.errorTrackingConfig.autoCapture = true
        PostHogSDK.shared.setup(config)
        PostHogSDK.shared.register(["prototype": prototype, "platform": "ios"])
    }

    /// Records one of the app's meaningful actions as `<slug>_<action>`.
    static func capture(_ action: String, _ properties: [String: Any] = [:]) {
        PostHogSDK.shared.capture("\(prototype)_\(action)", properties: properties)
    }
}
