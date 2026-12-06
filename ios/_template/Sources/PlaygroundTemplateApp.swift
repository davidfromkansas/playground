import SwiftUI

@main
struct PlaygroundTemplateApp: App {
    init() {
        Analytics.setup()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
