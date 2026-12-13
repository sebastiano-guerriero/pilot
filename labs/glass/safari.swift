// Renders a page with the Mac's own WebKit (Safari's engine) in an offscreen window and saves a PNG at 2x.
// Playwright's WebKit doesn't place nor draw SVG filters as Safari does: Safari's look and speed are checked here.
//   swiftc -O safari.swift -o /tmp/safari
//   /tmp/safari <url> <out.png> [width] [height] [seconds] [script: an async function's body, its return printed]
// The PNG is what the window shows, as on screen; SNAPSHOT=1 takes WebKit's snapshot instead, which draws the
// page in one go and hides what Safari's compositor draws apart (an animation, and a filter it then drops).
// e.g. /tmp/safari 'http://127.0.0.1:5196/' lab.png 1280 1000 3 'return document.title'
import Cocoa
import WebKit

let args = CommandLine.arguments
let url = URL(string: args[1])!
let out = args[2]
let width = args.count > 3 ? Double(args[3])! : 1280
let height = args.count > 4 ? Double(args[4])! : 1000
let wait = args.count > 5 ? Double(args[5])! : 3
let script = args.count > 6 ? args[6] : ""

class Delegate: NSObject, NSApplicationDelegate, WKNavigationDelegate {
  var window: NSWindow!
  var web: WKWebView!
  func applicationDidFinishLaunching(_ n: Notification) {
    let rect = NSRect(x: -20000, y: -20000, width: width, height: height)
    window = NSWindow(contentRect: rect, styleMask: [.borderless], backing: .buffered, defer: false)
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: config)
    web.navigationDelegate = self
    // an offscreen window counts as hidden, and a hidden page gets no frames: WebKit is told not to check
    web.setValue(false, forKey: "windowOcclusionDetectionEnabled")
    window.contentView = web
    window.setFrameOrigin(NSPoint(x: -20000, y: -20000))
    window.orderFrontRegardless()
    web.load(URLRequest(url: url))
    DispatchQueue.main.asyncAfter(deadline: .now() + 60) { print("timed out"); exit(1) }
  }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
      w.callAsyncJavaScript(script.isEmpty ? "return navigator.userAgent" : script, arguments: [:], in: nil, in: .page) { result in
        switch result { case .success(let v): print(v); case .failure(let e): print("script error", e) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
          if ProcessInfo.processInfo.environment["SNAPSHOT"] != "1" {
            // what the window server shows: composited layers included, as on screen
            guard let cg = CGWindowListCreateImage(.null, .optionIncludingWindow, CGWindowID(self.window.windowNumber), [.boundsIgnoreFraming, .bestResolution]) else { print("no window image"); exit(1) }
            let rep = NSBitmapImageRep(cgImage: cg)
            try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: out))
            print("window", cg.width, cg.height)
            exit(0)
          }
          w.takeSnapshot(with: nil) { image, error in
            guard let image = image, let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                  let png = rep.representation(using: .png, properties: [:]) else { print("no image", error as Any); exit(1) }
            try! png.write(to: URL(fileURLWithPath: out))
            exit(0)
          }
        }
      }
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = Delegate()
app.delegate = delegate
app.run()
