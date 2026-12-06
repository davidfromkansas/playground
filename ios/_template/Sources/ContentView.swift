import SwiftUI

struct ContentView: View {
    @State private var count = 0

    var body: some View {
        NavigationStack {
            VStack(spacing: 24) {
                Image(systemName: "sparkles")
                    .font(.system(size: 56))
                    .foregroundStyle(.tint)
                Text("Tapped \(count) times")
                    .font(.title2.weight(.semibold))
                Button("Tap me") {
                    count += 1
                    Analytics.capture("button_tapped", ["count": count])
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
            }
            .padding()
            .navigationTitle("Template Display Name")
        }
        .postHogScreenView("Home")
    }
}

#Preview {
    ContentView()
}
