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

func rightPane(_ original: CGImage) -> (CGImage, CGRect)? {
    let width = CGFloat(original.width), height = CGFloat(original.height)
    // The fixed packaged app normally appears centered; this broad region
    // includes the right-side heading, keyboard focus caption, scrolled
    // controls and surrounding UI. The original full frame is still checked
    // for competing panel titles and modal/duplicate focus evidence.
    // If the window is positioned otherwise the full-frame proof may still
    // work; never guess or force a window position.
    let region = CGRect(x: width * 0.50, y: height * 0.10,
                        width: width * 0.40, height: height * 0.75).integral
        .intersection(CGRect(x: 0, y: 0, width: width, height: height))
    guard let crop = original.cropping(to: region), crop.width > 0, crop.height > 0 else { return nil }
    let scale = min(3.0, 2400.0 / Double(max(crop.width, crop.height)))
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

guard CommandLine.arguments.count == 2, let image = boundedImage(CommandLine.arguments[1]) else { exit(2) }
do {
    let screen = CGRect(x: 0, y: 0, width: CGFloat(image.width), height: CGFloat(image.height))
    let full = try recognize(image, region: screen, original: image)
    guard let (pane, region) = rightPane(image) else { exit(2) }
    let localized = try recognize(pane, region: region, original: image)
    let data = try JSONSerialization.data(withJSONObject: ["full": full, "pane": localized])
    FileHandle.standardOutput.write(data)
} catch { exit(3) }
