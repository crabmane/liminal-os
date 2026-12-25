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

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.recognitionLanguages = ["en-US"]
request.usesLanguageCorrection = false
request.minimumTextHeight = 0.004
do {
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    var rows = [[String: Any]]()
    for observation in request.results ?? [] {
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
    let data = try JSONSerialization.data(withJSONObject: rows)
    FileHandle.standardOutput.write(data)
} catch { exit(3) }
