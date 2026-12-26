// Native test-only OCR of an actual unscaled disposable desktop screenshot.
// No accessibility privilege, pointer injection or app inspection.
import Foundation
import Darwin
import CoreGraphics
import ImageIO
import Vision

guard CommandLine.arguments.count == 2,
      let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { exit(2) }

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
