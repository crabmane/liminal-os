// Historical diagnostic only. App-window-only ScreenCaptureKit, bounded AX,
// no pixels persisted, no display capture, no final file selection/open input.
import AppKit
import ApplicationServices
import CoreGraphics
import CoreFoundation
import Darwin
import Foundation
import ScreenCaptureKit
import Vision

private enum Block: String, Error { case owner, capture, nativeAX = "native-ax", input, field, parent, focus, route, modal }
private let bundle = "io.github.crabmane.liminalos.godot"
private let allowedActions = ["f6", "tab", "route-return", "chooser-return", "cancel", "goto", "type-parent", "parent-return"]

private func ax(_ item: AXUIElement, _ attr: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(item, attr as CFString, &value) == .success ? value : nil
}
private func element(_ value: CFTypeRef?) -> AXUIElement? {
    guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)
}
private func owner(_ item: AXUIElement, _ pid: pid_t) -> Bool {
    var actual: pid_t = 0
    return AXUIElementGetPid(item, &actual) == .success && actual == pid
}
private func text(_ item: AXUIElement, _ attr: String) -> String? {
    guard let value = ax(item, attr) as? String, value.utf16.count <= 2048 else { return nil }
    return value
}
private func focused(_ app: AXUIElement, _ pid: pid_t) -> (AXUIElement, AXUIElement, [AXUIElement])? {
    guard let root = element(ax(app, "AXFocusedWindow")), owner(root,pid),
          text(root,"AXRole") == "AXWindow",
          let focus = element(ax(app, "AXFocusedUIElement")), owner(focus,pid) else { return nil }
    var cursor = focus, chain = [focus]
    for _ in 0..<12 {
        if CFEqual(cursor, root) { return (root,focus,chain) }
        guard let parent = element(ax(cursor,"AXParent")), owner(parent,pid),
              !chain.contains(where: { CFEqual($0,parent) }) else { return nil }
        cursor = parent; chain.append(parent)
    }
    return nil
}
private func axFrame(_ win: AXUIElement) -> CGRect? {
    guard let p = ax(win,"AXPosition"), CFGetTypeID(p) == AXValueGetTypeID(),
          let s = ax(win,"AXSize"), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
    var origin = CGPoint.zero, size = CGSize.zero
    guard AXValueGetValue(p as! AXValue,.cgPoint,&origin),
          AXValueGetValue(s as! AXValue,.cgSize,&size) else { return nil }
    return CGRect(origin: origin,size:size)
}
private func frameKey(_ frame: CGRect) -> [Int]? {
    let values = [frame.minX,frame.minY,frame.width,frame.height]
    guard values.allSatisfy({$0.isFinite && abs($0) <= 32768}),
          frame.width >= 200, frame.width <= 4096, frame.height >= 200, frame.height <= 4096 else { return nil }
    return values.map { Int($0.rounded()) }
}
@MainActor
private func launchStamp(_ pid: pid_t, _ executable: String) -> Int64? {
    guard let running = NSRunningApplication(processIdentifier:pid),
          running.bundleIdentifier == bundle, !running.isTerminated,
          running.executableURL?.resolvingSymlinksInPath().path == executable,
          let date = running.launchDate else { return nil }
    let millis = date.timeIntervalSince1970 * 1000
    guard millis.isFinite, millis > 0, millis < 9_007_199_254_740_992 else { return nil }
    return Int64(millis.rounded())
}
@MainActor
private func front(_ pid: pid_t, _ executable: String) -> Bool {
    return launchStamp(pid,executable) != nil && NSWorkspace.shared.frontmostApplication?.processIdentifier == pid
}
private func held() -> Bool {
    let flags = CGEventSource.flagsState(.combinedSessionState)
    return !flags.intersection([.maskShift,.maskControl,.maskAlternate,.maskCommand]).isEmpty
}
@MainActor
private func ownedWindow(_ pid: pid_t, _ executable: String) async throws -> SCWindow {
    // Never request access. Refuse if the OS has not already authorized this runner.
    guard CGPreflightScreenCaptureAccess(), front(pid,executable) else { throw Block.capture }
    let content = try await SCShareableContent.excludingDesktopWindows(true,onScreenWindowsOnly:true)
    let windows = content.windows.filter {
        $0.owningApplication?.processID == pid && $0.isOnScreen
    }
    // A separately drawn/remote chooser is not assumed to belong to this app.
    guard windows.count == 1, windows[0].windowLayer == 0, frameKey(windows[0].frame) != nil else { throw Block.owner }
    return windows[0]
}
private func seen(_ observations: [VNRecognizedTextObservation], _ label: String) -> Bool {
    // A weak or duplicate exact foreign/modal witness is still a veto.
    return observations.contains {
        $0.topCandidates(1).first?.string.trimmingCharacters(in:.whitespacesAndNewlines).lowercased() == label.lowercased()
    }
}
private func exact(_ observations: [VNRecognizedTextObservation], _ label: String) -> Bool {
    let matches = observations.compactMap { row -> VNRecognizedText? in
        guard let candidate = row.topCandidates(1).first,
              candidate.string.trimmingCharacters(in:.whitespacesAndNewlines).lowercased() == label.lowercased() else { return nil }
        return candidate
    }
    return matches.count == 1 && matches[0].confidence >= 0.65
}
private func knownDirectory(_ chain: [AXUIElement], _ parent: String) -> Bool {
    // Optional actual native AX directory URL; no URL guess or a generic folder-title fallback.
    var matches = 0
    let expected = URL(fileURLWithPath: parent,isDirectory:true).path
    for item in chain {
        guard let observed = ax(item,"AXDirectoryURL") else { continue }
        var path: String?
        if let url = observed as? URL, url.isFileURL { if url.path == url.resolvingSymlinksInPath().path { path = url.path } }
        else if let raw = observed as? String, raw.utf16.count <= 2048,
                let url = URL(string: raw), url.isFileURL { if url.path == url.resolvingSymlinksInPath().path { path = url.path } }
        guard path == expected else { return false }
        matches += 1
    }
    return matches > 0
}

private struct Observation {
    let window: UInt32
    let frame: [Int]
    let launch: Int64
    let phase: String
    let focus: String
    let fieldExact: Bool
    let directoryExact: Bool
    // Private in-process references only, never serialized to the controller.
    let axRoot: AXUIElement
    let axFocus: AXUIElement
    let axChain: [AXUIElement]
    let axRoles: [String]
    let axTitle: String?
    let fieldValue: String?
    var json: [String:Any] { ["window":window,"frame":frame,"launch":launch,"phase":phase,"focus":focus,
        "fieldExact":fieldExact,"directoryExact":directoryExact,"nativeAX":true,
        "capture":true,"held":false,"owner":true] }
}
@available(macOS 14.0, *)
@MainActor
private func observe(_ pid: pid_t, _ parent: String, _ executable: String) async throws -> Observation {
    guard front(pid,executable), !held(), let launch = launchStamp(pid,executable) else { throw Block.owner }
    guard AXIsProcessTrusted() else { throw Block.nativeAX }
    let app = AXUIElementCreateApplication(pid)
    guard let (root,focus,chain) = focused(app,pid), let bounds = axFrame(root), let key = frameKey(bounds) else { throw Block.nativeAX }
    let roles = chain.compactMap { text($0,"AXRole") }
    guard roles.count == chain.count, let role = roles.first else { throw Block.nativeAX }
    let label = text(focus,"AXTitle")
    let fieldValue = ["AXTextField","AXComboBox"].contains(role) && roles.contains("AXSheet") ? text(focus,"AXValue") : nil
    let win = try await ownedWindow(pid,executable)
    guard frameKey(win.frame) == key else { throw Block.owner }
    let config = SCStreamConfiguration()
    config.width = key[2]; config.height = key[3]; config.showsCursor = false
    // An independent window filter; never a display filter or full-screen image.
    let filter = SCContentFilter(desktopIndependentWindow:win)
    let image = try await SCScreenshotManager.captureImage(contentFilter:filter,configuration:config)
    guard image.width == key[2], image.height == key[3] else { throw Block.capture }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate; request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage:image,options:[:]).perform([request])
    guard let rows = request.results, rows.count <= 500 else { throw Block.capture }
    // Verify exact same owner and window after capture and OCR; focus ancestry
    // must still lead to the same observed focused window, not another process.
    let after = try await ownedWindow(pid,executable)
    guard front(pid,executable), launchStamp(pid,executable) == launch, !held(), after.windowID == win.windowID, frameKey(after.frame) == key,
          let (root2,focus2,chain2) = focused(app,pid), CFEqual(root,root2), CFEqual(focus,focus2),
          let b2 = axFrame(root2), frameKey(b2) == key,
          chain.count == chain2.count, zip(chain,chain2).allSatisfy({ CFEqual($0.0,$0.1) }),
          chain2.compactMap({ text($0,"AXRole") }) == roles, text(focus2,"AXTitle") == label,
          (!["AXTextField","AXComboBox"].contains(role) || !roles.contains("AXSheet") || text(focus2,"AXValue") == fieldValue)
          else { throw Block.owner }
    let sheets = roles.filter { $0 == "AXSheet" }
    var phase = "unknown", focusKind = "other"
    if sheets.count == 0 {
        if exact(rows,"01 The Nexus") && exact(rows,"Nexus station") && exact(rows,"Comfort and display") && exact(rows,"Offline scripted sample check")
            && !seen(rows,"Multiverse World Directory") && !seen(rows,"Open") && !seen(rows,"Cancel") { phase = "initial" }
        else if exact(rows,"Multiverse World Directory") && !seen(rows,"DEAD SIGNAL · Local Review") && !seen(rows,"Open") && !seen(rows,"Cancel") { phase = "directory" }
        else if exact(rows,"DEAD SIGNAL · Local Review") && exact(rows,"Choose one local source file")
            && !seen(rows,"Open") && !seen(rows,"Cancel") { phase = "review" }
        if role == "AXButton" && label == "DEAD SIGNAL local review terminal" && exact(rows,"DEAD SIGNAL local review terminal") { focusKind = "dead-signal" }
        if role == "AXButton" && label == "Choose one local source file" { focusKind = "choose" }
    } else if sheets.count == 1 && exact(rows,"Open") && exact(rows,"Cancel") && !seen(rows,"Go to Folder") {
        phase = "chooser"
        if chain.contains(where: { ["AXTable","AXOutline","AXList"].contains(text($0,"AXRole") ?? "") }) { focusKind = "list" }
    } else if sheets.count == 2 && exact(rows,"Go to Folder") && ["AXTextField","AXComboBox"].contains(role) {
        phase = "goto"; focusKind = "field"
    }
    let fieldExact = phase == "goto" && fieldValue == parent
    let dirExact = phase == "chooser" && focusKind == "list" && knownDirectory(chain,parent)
    return Observation(window:win.windowID,frame:key,launch:launch,phase:phase,focus:focusKind,
                       fieldExact:fieldExact,directoryExact:dirExact,axRoot:root2,axFocus:focus2,
                       axChain:chain2,axRoles:roles,axTitle:label,fieldValue:fieldValue)
}
// Synchronous metadata only (no screenshot). Re-bind the actual CG window immediately
// before the key; no other app's window contents are read, logged or captured.
private func sameCGWindow(_ pid: pid_t, _ observed: Observation) -> Bool {
    guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID)
            as? [[String:Any]] else { return false }
    let own = list.filter { ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid }
    guard own.count == 1, let row = own.first,
          (row[kCGWindowNumber as String] as? NSNumber)?.uint32Value == observed.window,
          (row[kCGWindowLayer as String] as? NSNumber)?.intValue == 0,
          let bounds = row[kCGWindowBounds as String] as? [String:Any],
          let frame = CGRect(dictionaryRepresentation:bounds as CFDictionary) else { return false }
    return frameKey(frame) == observed.frame
}

// No async suspension or fallback after this live AX proof. A same-PID focus
// change, sheet dismissal, field change, root replacement or geometry drift
// is a refusal, not a reason to send the key again.
@MainActor
private func reproveForPost(_ pid: pid_t, _ executable: String, _ observed: Observation,
                            _ action: String, _ parent: String) throws {
    guard CGPreflightPostEventAccess(), CGPreflightScreenCaptureAccess(), AXIsProcessTrusted(),
          front(pid,executable), launchStamp(pid,executable) == observed.launch, !held(),
          sameCGWindow(pid,observed) else { throw Block.owner }
    let app = AXUIElementCreateApplication(pid)
    guard let (root,focus,chain) = focused(app,pid),
          CFEqual(root,observed.axRoot), CFEqual(focus,observed.axFocus),
          chain.count == observed.axChain.count,
          zip(chain,observed.axChain).allSatisfy({ CFEqual($0.0,$0.1) }),
          let frame = axFrame(root), frameKey(frame) == observed.frame else { throw Block.nativeAX }
    let roles = chain.compactMap { text($0,"AXRole") }
    guard roles.count == chain.count, roles == observed.axRoles, let role = roles.first,
          text(focus,"AXTitle") == observed.axTitle else { throw Block.focus }
    let sheets = roles.filter { $0 == "AXSheet" }.count
    switch action {
    case "f6":
        guard observed.phase == "initial", sheets == 0 else { throw Block.route }
    case "tab":
        guard ["directory","review"].contains(observed.phase), sheets == 0 else { throw Block.route }
    case "route-return":
        guard observed.phase == "directory", observed.focus == "dead-signal", sheets == 0,
              role == "AXButton", text(focus,"AXTitle") == "DEAD SIGNAL local review terminal" else { throw Block.focus }
    case "chooser-return":
        guard observed.phase == "review", observed.focus == "choose", sheets == 0,
              role == "AXButton", text(focus,"AXTitle") == "Choose one local source file" else { throw Block.focus }
    case "cancel", "goto":
        guard observed.phase == "chooser", sheets == 1 else { throw Block.modal }
    case "type-parent":
        guard observed.phase == "goto", observed.focus == "field", sheets == 2,
              ["AXTextField","AXComboBox"].contains(role), let value = observed.fieldValue,
              text(focus,"AXValue") == value else { throw Block.field }
    case "parent-return":
        // Require the live field itself and two live sheets. Prior OCR/field
        // observations alone cannot authorize Return after sheet dismissal.
        guard observed.phase == "goto", observed.focus == "field", sheets == 2,
              ["AXTextField","AXComboBox"].contains(role), observed.fieldExact,
              observed.fieldValue == parent, text(focus,"AXValue") == parent else { throw Block.field }
    default: throw Block.input
    }
    // Last synchronous reproof after the action-specific query; still no
    // await, focus assignment, window reacquisition or second input.
    guard sameCGWindow(pid,observed), front(pid,executable),
          launchStamp(pid,executable) == observed.launch, !held(),
          let (rootNow,focusNow,chainNow) = focused(app,pid),
          CFEqual(rootNow,root), CFEqual(focusNow,focus),
          chainNow.count == chain.count, zip(chainNow,chain).allSatisfy({ CFEqual($0.0,$0.1) }),
          chainNow.compactMap({ text($0,"AXRole") }) == roles,
          text(focusNow,"AXTitle") == observed.axTitle,
          let lastFrame = axFrame(rootNow), frameKey(lastFrame) == observed.frame else { throw Block.owner }
    if action == "parent-return" {
        guard text(focusNow,"AXValue") == parent else { throw Block.field }
    } else if action == "type-parent" {
        guard text(focusNow,"AXValue") == observed.fieldValue else { throw Block.field }
    }
    guard front(pid,executable), launchStamp(pid,executable) == observed.launch, !held() else { throw Block.owner }
}
@MainActor
private func post(_ pid: pid_t, _ executable: String, _ observed: Observation, _ action: String,
                  _ parent: String, _ code: CGKeyCode, _ flags: CGEventFlags = [], _ value: String? = nil) throws {
    guard let source = CGEventSource(stateID:.combinedSessionState),
          let down = CGEvent(keyboardEventSource:source,virtualKey:code,keyDown:true),
          let up = CGEvent(keyboardEventSource:source,virtualKey:code,keyDown:false) else { throw Block.input }
    down.flags = flags; up.flags = flags
    if let value {
        let chars = Array(value.utf16)
        chars.withUnsafeBufferPointer { ptr in
            down.keyboardSetUnicodeString(stringLength:chars.count,unicodeString:ptr.baseAddress)
            up.keyboardSetUnicodeString(stringLength:chars.count,unicodeString:ptr.baseAddress)
        }
    }
    // Immediate synchronous live AX/CG reproof before posting one down/up
    // to the exact own PID. Never post to the display/global event tap.
    try reproveForPost(pid,executable,observed,action,parent)
    down.postToPid(pid); up.postToPid(pid)
    guard front(pid,executable), launchStamp(pid,executable) == observed.launch else { throw Block.owner }
}
private func emit(_ value: [String:Any]) {
    if let data = try? JSONSerialization.data(withJSONObject:value),let out = String(data:data,encoding:.utf8) { print(out) }
}
@main struct ChosenParentWindow {
    @MainActor static func main() async {
        do {
            guard #available(macOS 14.0, *) else { throw Block.capture }
            let args = CommandLine.arguments
            guard args.count == 5 || args.count == 11,
                  let pid = pid_t(args[1]),pid > 1,
                  args[2].hasPrefix("/"),args[2].hasSuffix("/Files/"),args[2].utf8.count <= 512,
                  args[2].range(of:"^[A-Za-z0-9_./-]+$",options:.regularExpression) != nil else { throw Block.input }
            let parent = args[2], executable = args[3], action = args[4]
            guard executable.hasPrefix("/"), executable.utf8.count <= 2048,
                  let home = ProcessInfo.processInfo.environment["HOME"] else { throw Block.owner }
            let expectedParent = URL(fileURLWithPath:home,isDirectory:true).deletingLastPathComponent().appendingPathComponent("Files",isDirectory:true)
            let expectedPath = expectedParent.path.hasSuffix("/") ? expectedParent.path : expectedParent.path + "/"
            guard expectedPath == parent,
                  expectedParent.resolvingSymlinksInPath().path == expectedParent.path else { throw Block.parent }
            if action == "observe" && args.count == 5 {
                emit(try await observe(pid,parent,executable).json); return
            }
            guard args.count == 11, allowedActions.contains(action),
                  let expectedWindow = UInt32(args[5]), let expectedLaunch = Int64(args[7]) else { throw Block.input }
            let current = try await observe(pid,parent,executable)
            let frameParts = args[6].split(separator:",",omittingEmptySubsequences:false)
            let expectedFrame = frameParts.compactMap { Int($0) }
            guard frameParts.count == 4, expectedFrame.count == 4, expectedWindow == current.window, expectedFrame == current.frame, expectedLaunch == current.launch,
                  args[8] == current.phase, (args[9] == "-" || args[9] == current.focus),
                  (args[10] == "-" || (args[10] == "fieldExact" && current.fieldExact)) else { throw Block.owner }
            // Focus and exact-field condition are also enforced by the action
            // whitelist below; no general Return, Arrow, or arbitrary typing.
            switch action {
            case "f6": guard current.phase == "initial" else { throw Block.route }; try post(pid,executable,current,action,parent,97)
            case "tab": guard ["directory","review"].contains(current.phase) else { throw Block.route }; try post(pid,executable,current,action,parent,48)
            case "route-return": guard current.phase == "directory",current.focus == "dead-signal" else { throw Block.focus }; try post(pid,executable,current,action,parent,36)
            case "chooser-return": guard current.phase == "review",current.focus == "choose" else { throw Block.focus }; try post(pid,executable,current,action,parent,36)
            case "cancel": guard current.phase == "chooser" else { throw Block.modal }; try post(pid,executable,current,action,parent,53)
            case "goto": guard current.phase == "chooser" else { throw Block.modal }; try post(pid,executable,current,action,parent,5,[.maskCommand,.maskShift])
            case "type-parent": guard current.phase == "goto",current.focus == "field" else { throw Block.field }; try post(pid,executable,current,action,parent,0,[],parent)
            case "parent-return": guard current.phase == "goto",current.focus == "field",current.fieldExact else { throw Block.field }; try post(pid,executable,current,action,parent,36)
            default: throw Block.input
            }
            emit(["sent":true])
        } catch let blocked as Block {
            emit(["blocked":blocked.rawValue])
        } catch {
            emit(["blocked":"capture"])
        }
    }
}
