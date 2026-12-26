// Native test-only OCR of an actual unscaled disposable desktop screenshot.
// No accessibility privilege, pointer injection or app inspection.
import Foundation
import Darwin
import CoreGraphics
import ImageIO
import Vision

func loadImage(_ path: String) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
}

// The full frame retains its native coordinates and luminance observations.
func recognize(_ frame: CGImage) throws -> [VNRecognizedTextObservation] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0.004
    try VNImageRequestHandler(cgImage: frame, options: [:]).perform([request])
    return request.results ?? []
}

func isPlaceholder(_ text: String) -> Bool {
    return text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "go to folder"
}

// Small light-grey placeholder text can disappear in an accurate full-screen
// OCR pass. A second recognition pass examines the central half of the SAME
// screenshot, enlarged (bounded to at most 3x and 2400px on one axis).
// Crop pixels do not become screen coordinates: remap every observation back
// through the original crop. Only the exact placeholder may be contributed;
// Never use this pass for the Cancel/Open/filename or dimming observations.
func centeredPlaceholder(_ frame: CGImage) -> [[String: Any]] {
    let width = CGFloat(frame.width), height = CGFloat(frame.height)
    let screen = CGRect(x: 0, y: 0, width: width, height: height)
    let region = CGRect(x: width * 0.25, y: height * 0.25,
                        width: width * 0.5, height: height * 0.5).integral.intersection(screen)
    guard let crop = frame.cropping(to: region), crop.width > 0, crop.height > 0 else { return [] }
    let scale = min(3.0, 2400.0 / Double(max(crop.width, crop.height)))
    guard scale >= 1.0 else { return [] }
    let w = Int((Double(crop.width) * scale).rounded()), h = Int((Double(crop.height) * scale).rounded())
    guard w > 0, h > 0, w <= 2400, h <= 2400,
          let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return [] }
    context.interpolationQuality = .high
    context.draw(crop, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
    guard let enlarged = context.makeImage(), let observations = try? recognize(enlarged) else { return [] }
    var rows = [[String: Any]]()
    for observation in observations {
        guard let candidate = observation.topCandidates(1).first, isPlaceholder(candidate.string) else { continue }
        let b = observation.boundingBox
        let x = (region.minX + b.midX * region.width) / width
        let y = 1 - (region.minY + (1 - b.midY) * region.height) / height
        rows.append(["text": candidate.string, "confidence": candidate.confidence, "x": x, "y": y])
    }
    return rows
}

// Independent proof of an ordinary chooser's selected long-file row. The
// three original screenshots retain the same pixel dimensions. Recognize
// only fixed labels in a bounded enlarged center; map the actual boxes back
// before sampling sRGB pixels. Never recognize a path or inspect app state.
func chooserLabels(_ frame: CGImage, baselineOnly: Bool = false) throws -> [[String: Any]] {
    let width = CGFloat(frame.width), height = CGFloat(frame.height)
    let screen = CGRect(x: 0, y: 0, width: width, height: height)
    let allowed: Set<String> = ["Cancel", "Open", "long.txt", "files", "Files", "Go to Folder", "Go To Folder", "New Folder", "Show Options"]
    // A full-window pass can group native controls or miss small disabled
    // text. Independent bounded crops isolate the toolbar, row and footer.
    // Every view remaps to original pixels; no guessed positions supplied.
    let views: [CGRect] = [
        CGRect(x: 0.15, y: 0.15, width: 0.70, height: 0.70),
        CGRect(x: 0.25, y: 0.20, width: 0.50, height: 0.15),
        CGRect(x: 0.30, y: 0.27, width: 0.36, height: 0.24),
        CGRect(x: 0.25, y: 0.53, width: 0.50, height: 0.20),
        CGRect(x: 0.58, y: 0.53, width: 0.17, height: 0.20),
    ]
    var rows = [[String: Any]]()
    for (viewIndex, view) in views.enumerated() {
        if baselineOnly && (viewIndex == 1 || viewIndex == 2) { continue }
        let region = CGRect(x: view.minX * width, y: view.minY * height,
                            width: view.width * width, height: view.height * height).integral.intersection(screen)
        guard let crop = frame.cropping(to: region), crop.width > 0, crop.height > 0 else { continue }
        let scale = min(3.0, 2400.0 / Double(max(crop.width, crop.height)))
        let w = Int((Double(crop.width) * scale).rounded()), h = Int((Double(crop.height) * scale).rounded())
        guard w > 0, h > 0, w <= 2400, h <= 2400,
              let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8,
                bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { continue }
        context.interpolationQuality = .high
        context.draw(crop, in: CGRect(x: 0, y: 0, width: CGFloat(w), height: CGFloat(h)))
        guard let enlarged = context.makeImage() else { continue }
        for observation in try recognize(enlarged) {
            guard let candidate = observation.topCandidates(1).first, candidate.confidence >= 0.65 else { continue }
            let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
            guard allowed.contains(text) else { continue }
            let b = observation.boundingBox
            let left = (region.minX + b.minX * region.width) / width
            let right = (region.minX + b.maxX * region.width) / width
            let bottom = 1 - (region.minY + (1 - b.minY) * region.height) / height
            let top = 1 - (region.minY + (1 - b.maxY) * region.height) / height
            // Retain view identity so the testable Python verifier merges
            // only overlapping observations from DISTINCT views. Native
            // same-view duplicates are never collapsed.
            rows.append(["text": text, "confidence": candidate.confidence,
                         "left": left, "right": right, "bottom": bottom, "top": top,
                         "view": viewIndex])
        }
    }
    return rows
}

func blueFraction(_ frame: CGImage, _ row: [String: Any]) -> Double? {
    guard let left = row["left"] as? CGFloat, let right = row["right"] as? CGFloat,
          let bottom = row["bottom"] as? CGFloat, let top = row["top"] as? CGFloat,
          left >= 0.002, right <= 0.998, bottom >= 0.002, top <= 0.998,
          right > left, top > bottom,
          let rgb = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
    let w = CGFloat(frame.width), h = CGFloat(frame.height)
    // Very small padding around actual label bounds includes background, not
    // a neighboring icon or another row. Sample original screenshot pixels.
    let rect = CGRect(x: (left - 0.0015) * w, y: (1 - top - 0.0015) * h,
        width: (right - left + 0.003) * w, height: (top - bottom + 0.003) * h).integral
    guard let crop = frame.cropping(to: rect), crop.width > 0, crop.height > 0 else { return nil }
    var bytes = [UInt8](repeating: 0, count: 16 * 16 * 4)
    let ok = bytes.withUnsafeMutableBytes { raw -> Bool in
        guard let ctx = CGContext(data: raw.baseAddress, width: 16, height: 16, bitsPerComponent: 8,
            bytesPerRow: 16 * 4, space: rgb,
            bitmapInfo: CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.interpolationQuality = .high
        ctx.draw(crop, in: CGRect(x: 0, y: 0, width: 16, height: 16))
        return true
    }
    guard ok else { return nil }
    var blue = 0
    for i in stride(from: 0, to: bytes.count, by: 4) {
        let r = Int(bytes[i]), g = Int(bytes[i+1]), b = Int(bytes[i+2])
        if b >= 150 && b-r >= 75 && g-r >= 20 && b-g >= 25 { blue += 1 }
    }
    return Double(blue) / 256
}

if CommandLine.arguments.count == 5 && CommandLine.arguments[1] == "--selected-long-file" {
    guard let before = loadImage(CommandLine.arguments[2]), let modal = loadImage(CommandLine.arguments[3]),
          let after = loadImage(CommandLine.arguments[4]),
          before.width == after.width, modal.width == after.width,
          before.height == after.height, modal.height == after.height else { exit(2) }
    do {
        let baseline = try chooserLabels(before, baselineOnly: true)
        var current = try chooserLabels(after)
        for i in current.indices {
            let row = current[i]
            if let blue = blueFraction(after, row) { current[i]["blue"] = blue }
            if let blue = blueFraction(modal, row) { current[i]["modalBlue"] = blue }
        }
        let data = try JSONSerialization.data(withJSONObject: ["before": baseline, "after": current])
        FileHandle.standardOutput.write(data)
        exit(0)
    } catch { exit(3) }
}
guard CommandLine.arguments.count == 2, let image = loadImage(CommandLine.arguments[1]) else { exit(2) }

do {
    let observations = try recognize(image)
    var rows = [[String: Any]]()
    for observation in observations {
        guard let candidate = observation.topCandidates(1).first else { continue }
        let b = observation.boundingBox
        // Observe the actual background near the recognized label. Expand its
        // rectangle, then sample a small grid to compare the same stable
        // control before, during and after the modal dimming.
        let padded = b.insetBy(dx: -0.004, dy: -0.006)
        let cropRect = CGRect(x: padded.minX * CGFloat(image.width),
                              y: (1 - padded.maxY) * CGFloat(image.height),
                              width: padded.width * CGFloat(image.width),
                              height: padded.height * CGFloat(image.height)).integral
        var luminance: Double? = nil
        if let cropped = image.cropping(to: cropRect) {
            var bytes = [UInt8](repeating: 0, count: 16 * 16 * 4)
            let ok = bytes.withUnsafeMutableBytes { raw -> Bool in
                guard let ctx = CGContext(data: raw.baseAddress, width: 16, height: 16, bitsPerComponent: 8,
                    bytesPerRow: 16 * 4, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
                ctx.interpolationQuality = .high
                ctx.draw(cropped, in: CGRect(x: 0, y: 0, width: 16, height: 16))
                return true
            }
            if ok {
                var total = 0.0
                for i in stride(from: 0, to: bytes.count, by: 4) {
                    total += 0.2126 * Double(bytes[i]) + 0.7152 * Double(bytes[i+1]) + 0.0722 * Double(bytes[i+2])
                }
                luminance = total / (256 * 255)
            }
        }
        var row: [String: Any] = ["text": candidate.string, "confidence": candidate.confidence,
            "x": b.midX, "y": b.midY]
        if let value = luminance { row["luminance"] = value }
        rows.append(row)
    }
    // Preserve existing thresholds: the additional pass is used only if the
    // original frame has no exact confident centered placeholder observation.
    let found = observations.contains { observation in
        guard let candidate = observation.topCandidates(1).first else { return false }
        let b = observation.boundingBox
        return isPlaceholder(candidate.string) && candidate.confidence >= 0.65 &&
               b.midX > 0.25 && b.midX < 0.75 && b.midY > 0.25 && b.midY < 0.75
    }
    if !found { rows.append(contentsOf: centeredPlaceholder(image)) }
    let data = try JSONSerialization.data(withJSONObject: rows)
    FileHandle.standardOutput.write(data)
} catch { exit(3) }
