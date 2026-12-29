// Native test-only OCR of an actual unscaled disposable desktop screenshot.
// No accessibility privilege, pointer injection or app inspection.
import Foundation
import Darwin
import CoreGraphics
import CoreFoundation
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
    let allowed: Set<String> = ["Cancel", "Open", "HUGEDATA.txt", "files", "Files", "Go to Folder", "Go To Folder", "New Folder", "Show Options"]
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
          right > left, top > bottom else { return nil }
    let w = CGFloat(frame.width), h = CGFloat(frame.height)
    // Very small padding around actual label bounds includes background, not
    // a neighboring icon or another row. Sample original screenshot pixels.
    let rect = CGRect(x: (left - 0.0015) * w, y: (1 - top - 0.0015) * h,
        width: (right - left + 0.003) * w, height: (top - bottom + 0.003) * h).integral
    return blueCoverage(frame, rect)
}

func blueCoverage(_ frame: CGImage, _ rect: CGRect) -> Double? {
    guard let rgb = CGColorSpace(name: CGColorSpace.sRGB),
          let crop = frame.cropping(to: rect), crop.width > 0, crop.height > 0 else { return nil }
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

// A separate, bounded observer for tiny selected-row text. Find actual
// contiguous sRGB blue areas first; their pixels, not a guessed filename
// rectangle, determine the OCR crops. Nothing executes or selects files.
func blueBands(_ frame: CGImage) -> [[String: Any]] {
    let w = min(frame.width, 1600)
    let h = max(1, Int((Double(frame.height) * Double(w) / Double(frame.width)).rounded()))
    guard w > 0, h <= 1600, w * h <= 2560000,
          let rgb = CGColorSpace(name: CGColorSpace.sRGB) else { return [] }
    var rgba = [UInt8](repeating: 0, count: w * h * 4)
    let ok = rgba.withUnsafeMutableBytes { raw -> Bool in
        guard let ctx = CGContext(data: raw.baseAddress, width: w, height: h, bitsPerComponent: 8,
            bytesPerRow:w*4, space:rgb, bitmapInfo:CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.interpolationQuality = .high
        ctx.draw(frame, in:CGRect(x:0,y:0,width:CGFloat(w),height:CGFloat(h)))
        return true
    }
    guard ok else { return [] }
    var mask = [UInt8](repeating:0,count:w*h)
    // Bounded center only. The same blue definition as blueFraction.
    for y in Int(Double(h)*0.15)..<Int(Double(h)*0.85) {
        for x in Int(Double(w)*0.15)..<Int(Double(w)*0.85) {
            let i = (y*w+x)*4
            let r=Int(rgba[i]), g=Int(rgba[i+1]), b=Int(rgba[i+2])
            if b>=150 && b-r>=75 && g-r>=20 && b-g>=25 { mask[y*w+x]=1 }
        }
    }
    var bands = [[String:Any]]()
    var stack = [Int]()
    for index in mask.indices {
        if mask[index] != 1 { continue }
        stack.removeAll(keepingCapacity:true)
        stack.append(index); mask[index]=0
        var x0=w, x1=0, y0=h, y1=0, count=0
        while let i=stack.popLast() {
            let x=i%w, y=i/w
            x0=min(x0,x); x1=max(x1,x); y0=min(y0,y); y1=max(y1,y); count+=1
            // No diagonal wrap: every neighbor must share a grid edge.
            if x>0 && mask[i-1]==1 { mask[i-1]=0; stack.append(i-1) }
            if x+1<w && mask[i+1]==1 { mask[i+1]=0; stack.append(i+1) }
            if y>0 && mask[i-w]==1 { mask[i-w]=0; stack.append(i-w) }
            if y+1<h && mask[i+w]==1 { mask[i+w]=0; stack.append(i+w) }
        }
        let bw=CGFloat(x1-x0+1)/CGFloat(w), bh=CGFloat(y1-y0+1)/CGFloat(h)
        let occupancy=Double(count)/Double((x1-x0+1)*(y1-y0+1))
        guard bw>=0.04, bw<=0.25, bh>=0.006, bh<=0.045, bw>=3*bh, occupancy>=0.55 else { continue }
        // Verify against original screenshot pixels below, not just a
        // resampled raster. Try both storage orientations; only a real
        // original blue rectangle can survive, and ambiguity fails later.
        let low=CGFloat(y0)/CGFloat(h), high=CGFloat(y1+1)/CGFloat(h)
        for pair in [(1-high,1-low),(low,high)] {
            let band:[String:Any]=["left":CGFloat(x0)/CGFloat(w),"right":CGFloat(x1+1)/CGFloat(w),
                                   "bottom":pair.0,"top":pair.1,"occupancy":occupancy]
            guard let blue=blueFraction(frame,band), blue>=0.55 else { continue }
            if !bands.contains(where:{ old in
                ["left","right","bottom","top"].allSatisfy { k in
                    (old[k] as? CGFloat)==(band[k] as? CGFloat)
                }
            }) {
                var accepted=band; accepted["blue"]=blue; bands.append(accepted)
            }
            if bands.count>16 { return [] }
        }
    }
    return bands
}

// Crop is derived from the actual detected band. Enlarge at most 6x
// without inventing information. For white lettering on blue, the second
// view simply inverts the red channel: source white glyphs become dark,
// source blue background becomes light; no new characters are drawn.
private enum LocalizedObservationFailure: Error { case unavailable }

func localizedLabels(_ frame:CGImage, _ region:CGRect, _ allowed:Set<String>, _ contrast:Bool, _ view:Int, preserveConflict:Bool=false) throws -> [[String:Any]] {
    let sw=CGFloat(frame.width), sh=CGFloat(frame.height)
    let screen=CGRect(x:0,y:0,width:sw,height:sh)
    let bounds=region.integral.intersection(screen)
    guard bounds.width>0, bounds.height>0, let crop=frame.cropping(to:bounds) else { throw LocalizedObservationFailure.unavailable }
    let scale=min(6.0,2400.0/Double(max(crop.width,crop.height)))
    let w=Int((Double(crop.width)*scale).rounded()), h=Int((Double(crop.height)*scale).rounded())
    guard w>0,h>0,w<=2400,h<=2400, let rgb=CGColorSpace(name:CGColorSpace.sRGB) else { throw LocalizedObservationFailure.unavailable }
    var pixels=[UInt8](repeating:0,count:w*h*4)
    let ok=pixels.withUnsafeMutableBytes { raw -> Bool in
        guard let ctx=CGContext(data:raw.baseAddress,width:w,height:h,bitsPerComponent:8,
            bytesPerRow:w*4,space:rgb,bitmapInfo:CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
        ctx.interpolationQuality = .high
        ctx.draw(crop,in:CGRect(x:0,y:0,width:CGFloat(w),height:CGFloat(h)))
        return true
    }
    guard ok else { throw LocalizedObservationFailure.unavailable }
    if contrast {
        for i in stride(from:0,to:pixels.count,by:4) {
            let value=UInt8(255-Int(pixels[i]))
            pixels[i]=value; pixels[i+1]=value; pixels[i+2]=value; pixels[i+3]=255
        }
    }
    guard let provider=CGDataProvider(data:Data(pixels) as CFData),
          let image=CGImage(width:w,height:h,bitsPerComponent:8,bitsPerPixel:32,bytesPerRow:w*4,space:rgb,
            bitmapInfo:CGBitmapInfo(rawValue:CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.premultipliedLast.rawValue),
            provider:provider,decode:nil,shouldInterpolate:false,intent:.defaultIntent) else { throw LocalizedObservationFailure.unavailable }
    var rows=[[String:Any]]()
    for observation in try recognize(image) {
        guard let candidate=observation.topCandidates(1).first else { throw LocalizedObservationFailure.unavailable }
        // Preserve weak localized name observations as a refusal, never as absence.
        if candidate.confidence < 0.65 && !preserveConflict { continue }
        let text=candidate.string.trimmingCharacters(in:.whitespacesAndNewlines)
        if !allowed.contains(text) && !preserveConflict { continue }
        let b=observation.boundingBox
        // Closed category only, never expose another recognized string.
        rows.append(["text":allowed.contains(text) ? text : "other-visible-text","confidence":candidate.confidence,
            "left":(bounds.minX+b.minX*bounds.width)/sw, "right":(bounds.minX+b.maxX*bounds.width)/sw,
            "bottom":1-(bounds.minY+(1-b.minY)*bounds.height)/sh, "top":1-(bounds.minY+(1-b.maxY)*bounds.height)/sh,
            "view":view])
    }
    return rows
}

// Diagnostic only, never a positive selection witness. Prepare pixels
// solely from a strong exact synthetic filename glyph box in this exact
// loaded frame, with a weak conflicting view confined inside that box.
// The runner still requires all existing independent scope checks before
// disclosing the bounded PNG; no further screenshot or input is involved.
func glyphDiagnosticPNG(_ frame:CGImage, _ band:CGRect, _ names:[[String:Any]]) -> [String:Any]? {
    guard names.count == 2,
          let exact=names.first(where:{ $0["text"] as? String == "HUGEDATA.txt" && ($0["confidence"] as? Float ?? 0)>=0.65 }),
          let weak=names.first(where:{ $0["text"] as? String == "other-visible-text" && ($0["confidence"] as? Float ?? 1)<0.65 }),
          let ev=exact["view"] as? Int,let wv=weak["view"] as? Int,Set([ev,wv])==Set([0,1]) else { return nil }
    let w=CGFloat(frame.width),h=CGFloat(frame.height)
    func box(_ row:[String:Any]) -> CGRect? {
        guard let l=row["left"] as? CGFloat,let r=row["right"] as? CGFloat,
              let b=row["bottom"] as? CGFloat,let t=row["top"] as? CGFloat,
              [l,r,b,t].allSatisfy({$0.isFinite && $0>=0 && $0<=1}),l<r,b<t else { return nil }
        return CGRect(x:l*w,y:(1-t)*h,width:r*w-l*w,height:(1-b)*h-(1-t)*h)
    }
    guard let glyph=box(exact),let other=box(weak),band.contains(glyph),glyph.contains(other) else { return nil }
    let left=ceil(glyph.minX),top=ceil(glyph.minY),right=floor(glyph.maxX),bottom=floor(glyph.maxY)
    guard right>left,bottom>top,left>=0,top>=0,right<=w,bottom<=h,
          right-left<=512,bottom-top<=128,(right-left)*(bottom-top)<=32768 else { return nil }
    let rect=CGRect(x:left,y:top,width:right-left,height:bottom-top)
    guard let crop=frame.cropping(to:rect),crop.width==Int(rect.width),crop.height==Int(rect.height) else { return nil }
    guard let data=CFDataCreateMutable(nil,0),
          let destination=CGImageDestinationCreateWithData(data,"public.png" as CFString,1,nil) else { return nil }
    CGImageDestinationAddImage(destination,crop,nil)
    guard CGImageDestinationFinalize(destination) else { return nil }
    let length=CFDataGetLength(data)
    guard length>0,length<=65536,let bytes=CFDataGetBytePtr(data) else { return nil }
    return ["frameWidth":frame.width,"frameHeight":frame.height,"png":Data(bytes:bytes,count:length).base64EncodedString()]
}

// Search only around the right edge of the single square icon cell.
// Work on original pixels, before either independent OCR transformation.
func fileLabelRegion(_ image: CGImage, _ row: CGRect) throws -> CGRect {
    let bounds = row.integral
    guard bounds.height >= 8, bounds.width >= 5 * bounds.height else { return row }
    let start = Int(ceil(bounds.height * 0.85))
    let end = Int(floor(bounds.height * 1.10))
    guard start <= end else { return row }
    let margin = floor(bounds.height * 0.15)
    for offset in start...end {
        let x = bounds.minX + CGFloat(offset)
        let strip = CGRect(x:x, y:bounds.minY+margin, width:1, height:bounds.height-2*margin)
        guard let blue = blueCoverage(image,strip) else { throw LocalizedObservationFailure.unavailable }
        if blue == 1.0 {
            return CGRect(x:x, y:bounds.minY, width:bounds.maxX-x, height:bounds.height)
        }
    }
    return row
}

func selectedBandEvidence(_ after:CGImage,_ modal:CGImage) throws -> [[String:Any]] {
    let w=CGFloat(after.width), h=CGFloat(after.height)
    var result=[[String:Any]]()
    for var band in blueBands(after) {
        guard let left=band["left"] as? CGFloat,let right=band["right"] as? CGFloat,
              let bottom=band["bottom"] as? CGFloat,let top=band["top"] as? CGFloat,
              let dim=blueFraction(modal,band) else { throw LocalizedObservationFailure.unavailable }
        band["modalBlue"]=dim
        // Report a non-transition band as evidence of ambiguity, but
        // do not spend OCR time when its original pixels cannot pass.
        guard let current=band["blue"] as? Double,dim<=0.25,current-dim>=0.30 else {
            band["names"] = [[String:Any]]()
            band["titles"] = [[String:Any]]()
            result.append(band)
            continue
        }
        let row=CGRect(x:left*w,y:(1-top)*h,width:(right-left)*w,height:(top-bottom)*h)
        // The Finder document icon beside the label is also white on blue.
        // Separate it from text only when a column of solid selection blue
        // divides the leading icon cell from the rest of the row. Never
        // truncate the trailing filename or change the original band bounds.
        let label = try fileLabelRegion(after, row)
        var names=try localizedLabels(after,label,["HUGEDATA.txt"],false,0,preserveConflict:true)
        names.append(contentsOf:try localizedLabels(after,label,["HUGEDATA.txt"],true,1,preserveConflict:true))
        for i in names.indices {
            if let blue=blueFraction(after,names[i]) { names[i]["blue"]=blue }
            if let blue=blueFraction(modal,names[i]) { names[i]["modalBlue"]=blue }
        }
        // Bound the actual toolbar search to the column above this
        // detected row, using the existing relative geometry contract.
        let toolbar=CGRect(x:(left-0.09)*w,y:(1-top-0.24)*h,
                           width:(right-left+0.16)*w,height:0.225*h)
        var titles=try localizedLabels(after,toolbar,["Files","files"],false,2)
        // Vision sometimes groups the folder icon and title on the wide
        // toolbar. Only on an empty observation isolate the text beside
        // the icon in the SAME frame. Preserve all ambiguous observations.
        // The receiving code still requires one exact, positioned label.
        if titles.isEmpty {
            let inset=CGRect(x:row.midX-0.019*w,y:row.minY-0.145*h,
                             width:0.070*w,height:0.116*h).intersection(toolbar)
            titles=try localizedLabels(after,inset,["Files","files"],false,3)
        }
        band["names"]=names; band["titles"]=titles
        // Both filename passes and the title pass completed; a true empty
        // filename result may now be distinguished from failed capture/OCR.
        band["localizedComplete"]=true
        if let diagnostic=glyphDiagnosticPNG(after,row,names) {
            band["diagnostic"]=diagnostic
        }
        result.append(band)
    }
    return result
}

if CommandLine.arguments.count == 4 && CommandLine.arguments[1] == "--selected-long-band" {
    guard let modal=loadImage(CommandLine.arguments[2]),let after=loadImage(CommandLine.arguments[3]),
          modal.width==after.width,modal.height==after.height else { exit(2) }
    do {
        let evidence=try selectedBandEvidence(after,modal)
        FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject:evidence))
        exit(0)
    } catch { exit(3) }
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
