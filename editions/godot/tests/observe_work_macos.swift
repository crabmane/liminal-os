// Work-only test observer. Read one actual desktop screenshot, independently
// recognize the full frame and an enlarged right pane. Both sets of real
// normalized screen coordinates are returned separately; do not assemble a
// proof by combining incomplete text across recognitions.
import Foundation
import Darwin
import CoreGraphics
import ImageIO
import Vision

func boundedImage(_ path: String) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let frame = CGImageSourceCreateImageAtIndex(source, 0, nil),
          frame.width > 0, frame.height > 0, frame.width <= 8192, frame.height <= 8192,
          frame.width * frame.height <= 40_000_000 else { return nil }
    return frame
}

func recognize(_ frame: CGImage, region: CGRect, original: CGImage) throws -> [[String: Any]] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0.004
    try VNImageRequestHandler(cgImage: frame, options: [:]).perform([request])
    guard let observations = request.results, observations.count <= 500 else { throw NSError(domain: "WorkRecognition", code: 1) }
    return observations.compactMap { observation in
        guard let candidate = observation.topCandidates(1).first else { return nil }
        let b = observation.boundingBox
        // Vision is lower-left normalized; CoreGraphics image cropping uses
        // top-left pixel coordinates. Preserve the original screen geometry.
        let x = (region.minX + b.midX * region.width) / CGFloat(original.width)
        let y = 1 - (region.minY + (1 - b.midY) * region.height) / CGFloat(original.height)
        return ["text": candidate.string, "confidence": candidate.confidence, "x": x, "y": y]
    }
}

// Observe a unique normal window belonging to the checked foreground PID.
// Screenshot and Quartz logical geometry must describe one display with
// consistent aspect/scale. Refuse ambiguous, offscreen, or tiny windows.
func windowRegion(_ original: CGImage, pid: Int) -> (CGRect, UInt32)? {
    var displayCount: UInt32 = 0
    guard CGGetActiveDisplayList(0, nil, &displayCount) == .success, displayCount == 1 else { return nil }
    let display = CGDisplayBounds(CGMainDisplayID())
    let sx = CGFloat(original.width) / display.width
    let sy = CGFloat(original.height) / display.height
    guard sx >= 0.5, sx <= 4, sy >= 0.5, sy <= 4, abs(sx-sy) <= 0.01,
          let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                  kCGNullWindowID) as? [[String: Any]] else { return nil }
    let own = windows.filter {
        ($0[kCGWindowOwnerPID as String] as? NSNumber)?.intValue == pid &&
        ($0[kCGWindowLayer as String] as? NSNumber)?.intValue == 0
    }
    guard own.count == 1, let info = own.first,
          let number = info[kCGWindowNumber as String] as? NSNumber, number.uint32Value != 0,
          let bounds = info[kCGWindowBounds as String] as? [String: CGFloat],
          let x = bounds["X"], let y = bounds["Y"],
          let w = bounds["Width"], let h = bounds["Height"],
          [x,y,w,h].allSatisfy({ $0.isFinite }), w >= 500, h >= 350 else { return nil }
    let window = CGRect(x:x,y:y,width:w,height:h)
    // The native Work launch explicitly requested maximized mode. A
    // centered default-size window is not evidence of this supported layout.
    guard display.contains(window), w/display.width >= 0.80, h/display.height >= 0.65 else { return nil }
    // Crop the app-relative right pane, not a fixed screen percentage.
    // Include the complete scroll area and focus caption on both centered
    // and screen-filling windows. Do not move/resize the app.
    return (CGRect(x: (x-display.minX+w*0.60)*sx,
                  y:(y-display.minY+h*0.06)*sy,
                  width:w*0.40*sx,height:h*0.90*sy).integral, number.uint32Value)
}

func enlargedView(_ original: CGImage, region: CGRect, maximumScale: Double) -> (CGImage, CGRect)? {
    guard CGRect(x:0,y:0,width:CGFloat(original.width),height:CGFloat(original.height)).contains(region) else { return nil }
    guard let crop = original.cropping(to: region), crop.width > 0, crop.height > 0 else { return nil }
    let scale = min(maximumScale, 2400.0 / Double(max(crop.width, crop.height)))
    guard scale >= 1 else { return nil }
    let w = Int((Double(crop.width) * scale).rounded()), h = Int((Double(crop.height) * scale).rounded())
    guard w > 0, h > 0, w <= 2400, h <= 2400,
          let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
    context.interpolationQuality = .high
    context.draw(crop, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
    guard let enlarged = context.makeImage() else { return nil }
    return (enlarged, region)
}

guard CommandLine.arguments.count == 3, let image = boundedImage(CommandLine.arguments[1]),
      let pid = Int(CommandLine.arguments[2]), pid > 0, let (crop,windowNumber) = windowRegion(image,pid:pid) else { exit(2) }
do {
    let screen = CGRect(x: 0, y: 0, width: CGFloat(image.width), height: CGFloat(image.height))
    // Small hosted displays leave only a few pixels for the picker digits.
    // Enlarge the entire frame before recognition, including all veto labels.
    // Keep a single full pass and a separate pane pass in screen coordinates.
    let fullImage: CGImage
    if image.width < 1440 {
        guard let (scaled, _) = enlargedView(image, region: screen, maximumScale: 2) else { exit(2) }
        fullImage = scaled
    } else {
        fullImage = image
    }
    let full = try recognize(fullImage, region: screen, original: image)
    guard let (pane, region) = enlargedView(image, region: crop, maximumScale: 3) else { exit(2) }
    let localized = try recognize(pane, region: region, original: image)
    guard let (currentCrop,currentWindow) = windowRegion(image,pid:pid),
          currentCrop == crop, currentWindow == windowNumber else { exit(2) }
    let result: [String: Any] = ["full": full, "pane": localized,
        "crop": ["left": Double(region.minX / screen.width), "right": Double(region.maxX / screen.width),
                 "bottom": Double(1-region.maxY / screen.height), "top": Double(1-region.minY / screen.height)]]
    let data = try JSONSerialization.data(withJSONObject: result)
    FileHandle.standardOutput.write(data)
} catch { exit(3) }
