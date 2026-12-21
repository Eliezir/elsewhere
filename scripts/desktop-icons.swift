// Run "swift scripts/desktop-icons.swift" from the repo root on macOS.
// Package the same Retro 03 artwork for Finder, the Dock and Windows.
import AppKit

let desktop = URL(fileURLWithPath: "apps/desktop", isDirectory: true)
let source = desktop.appendingPathComponent("src/renderer/src/assets/retro.png")
guard let artwork = NSImage(contentsOf: source)?.cgImage(forProposedRect: nil, context: nil, hints: nil)
else { fatalError("Cannot load \(source.path)") }

func iconPNG(_ size: Int, inset: CGFloat = 0) -> Data {
    let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
        bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let bounds = CGRect(x: 0, y: 0, width: size, height: size)
    let padding = (bounds.width * inset).rounded()
    let rect = bounds.insetBy(dx: padding, dy: padding)
    let radius = rect.width * 0.24
    context.clear(bounds)
    context.addPath(CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil))
    context.clip()
    context.interpolationQuality = .high
    context.draw(artwork, in: rect)
    return NSBitmapImageRep(cgImage: context.makeImage()!).representation(using: .png, properties: [:])!
}

let files = FileManager.default
let icons = files.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".iconset")
try files.createDirectory(at: icons, withIntermediateDirectories: false)
defer { try? files.removeItem(at: icons) }

// Keep the macOS optical margin, including when Electron sets the Dock icon.
for points in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let suffix = scale == 2 ? "@2x" : ""
        let name = "icon_\(points)x\(points)\(suffix).png"
        let png = iconPNG(points * scale, inset: 0.1)
        try png.write(to: icons.appendingPathComponent(name))
        if points * scale == 1024 {
            try png.write(to: desktop.appendingPathComponent("resources/icon.png"))
        }
    }
}
let tool = Process()
tool.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
tool.arguments = ["-c", "icns", icons.path, "-o", desktop.appendingPathComponent("build/icon.icns").path]
try tool.run()
tool.waitUntilExit()
guard tool.terminationStatus == 0 else { fatalError("iconutil failed") }

// ICO directory entries point at individual PNG frames. A zero dimension means 256.
let sizes = [16, 24, 32, 48, 64, 128, 256]
var directory = Data([0, 0, 1, 0, UInt8(sizes.count), 0])
var frames = Data()
for size in sizes {
    let png = iconPNG(size)
    let edge = UInt8(truncatingIfNeeded: size)
    directory.append(contentsOf: [edge, edge, 0, 0, 1, 0, 32, 0])
    let offset = 6 + 16 * sizes.count + frames.count
    for field in [png.count, offset] {
        withUnsafeBytes(of: UInt32(field).littleEndian) { directory.append(contentsOf: $0) }
    }
    frames.append(png)
}
try (directory + frames).write(to: desktop.appendingPathComponent("build/icon.ico"))
