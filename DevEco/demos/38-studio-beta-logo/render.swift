import AppKit
import CoreText
import Foundation

let canvas = 1280
let root = "/Users/cindy/Desktop/01_DevEco/DevEco-repo/demos/38-studio-beta-logo"
let srcPath = root + "/assets/source-lockup.png"
let outDir = root + "/assets"

struct Pix {
  var r: Float = 0, g: Float = 0, b: Float = 0, a: Float = 0
}

final class Buf {
  let w: Int
  let h: Int
  var p: [Pix]
  init(_ w: Int, _ h: Int) {
    self.w = w
    self.h = h
    self.p = Array(repeating: Pix(), count: w * h)
  }
  func idx(_ x: Int, _ y: Int) -> Int { y * w + x }
  func clone() -> Buf {
    let b = Buf(w, h)
    b.p = p
    return b
  }
}

func srgbToLin(_ c: Float) -> Float {
  c <= 0.04045 ? c / 12.92 : powf((c + 0.055) / 1.055, 2.4)
}
func linToSrgb(_ c: Float) -> Float {
  let x = max(0, c)
  return x <= 0.0031308 ? 12.92 * x : 1.055 * powf(x, 1 / 2.4) - 0.055
}

struct OKL {
  var L: Float, a: Float, b: Float
  var h: Float { atan2(b, a) }
  var C: Float { hypot(a, b) }
}

func toOKL(_ r: Float, _ g: Float, _ b: Float) -> OKL {
  let R = srgbToLin(r), G = srgbToLin(g), B = srgbToLin(b)
  let l = 0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B
  let m = 0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B
  let s = 0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B
  let l_ = cbrtf(max(l, 0)), m_ = cbrtf(max(m, 0)), s_ = cbrtf(max(s, 0))
  return OKL(
    L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
  )
}

func fromOKL(_ o: OKL) -> (Float, Float, Float) {
  let l_ = o.L + 0.3963377774 * o.a + 0.2158037573 * o.b
  let m_ = o.L - 0.1055613458 * o.a - 0.0638541728 * o.b
  let s_ = o.L - 0.0894841775 * o.a - 1.2914855480 * o.b
  let l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_
  let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
  let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
  let b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  return (min(1, max(0, linToSrgb(r))), min(1, max(0, linToSrgb(g))), min(1, max(0, linToSrgb(b))))
}

func withHue(_ o: OKL, _ deg: Float, chromaScale: Float = 1, lShift: Float = 0) -> (Float, Float, Float) {
  let rad = deg * .pi / 180
  var n = o
  let c = o.C * chromaScale
  n.a = cos(rad) * c
  n.b = sin(rad) * c
  n.L = min(0.98, max(0, o.L + lShift))
  return fromOKL(n)
}

func sat(_ q: Pix) -> Float {
  let mx = max(q.r, max(q.g, q.b)), mn = min(q.r, min(q.g, q.b))
  return mx - mn
}
func lum(_ q: Pix) -> Float { 0.2126 * q.r + 0.7152 * q.g + 0.0722 * q.b }

func hsvH(_ q: Pix) -> Float {
  let r = q.r, g = q.g, b = q.b
  let mx = max(r, max(g, b)), mn = min(r, min(g, b))
  let d = mx - mn
  if d < 1e-5 { return 0 }
  var h: Float
  if mx == r { h = (g - b) / d }
  else if mx == g { h = 2 + (b - r) / d }
  else { h = 4 + (r - g) / d }
  h *= 60
  if h < 0 { h += 360 }
  return h
}

enum Layer { case clear, whiteD, shadow, back, mid, front }

func classify(_ q: Pix) -> Layer {
  if q.a < 0.04 { return .clear }
  let s = sat(q), L = lum(q)
  if s < 0.09 && L >= 0.90 { return .whiteD }
  if s < 0.09 { return .shadow }
  let h = hsvH(q)
  if h >= 200 && h < 248 { return .back }
  if h >= 248 && h < 278 { return .mid }
  return .front
}

func writePNG(_ buf: Buf, _ path: String) {
  var data = [UInt8](repeating: 0, count: buf.w * buf.h * 4)
  for i in 0..<buf.p.count {
    let q = buf.p[i]
    let a = min(1, max(0, q.a))
    data[i * 4] = UInt8(min(255, max(0, q.r * a * 255)))
    data[i * 4 + 1] = UInt8(min(255, max(0, q.g * a * 255)))
    data[i * 4 + 2] = UInt8(min(255, max(0, q.b * a * 255)))
    data[i * 4 + 3] = UInt8(min(255, max(0, a * 255)))
  }
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(
    data: &data, width: buf.w, height: buf.h, bitsPerComponent: 8, bytesPerRow: buf.w * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let img = ctx.makeImage()!
  let url = URL(fileURLWithPath: path) as CFURL
  let dest = CGImageDestinationCreateWithURL(url, "public.png" as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, img, nil)
  if !CGImageDestinationFinalize(dest) { fatalError("write \(path)") }
}

func scaleDown(_ src: Buf, _ n: Int) -> Buf {
  var data = [UInt8](repeating: 0, count: src.w * src.h * 4)
  for i in 0..<src.p.count {
    let q = src.p[i]
    let a = min(1, max(0, q.a))
    data[i * 4] = UInt8(min(255, q.r * a * 255))
    data[i * 4 + 1] = UInt8(min(255, q.g * a * 255))
    data[i * 4 + 2] = UInt8(min(255, q.b * a * 255))
    data[i * 4 + 3] = UInt8(min(255, a * 255))
  }
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let srcCtx = CGContext(
    data: &data, width: src.w, height: src.h, bitsPerComponent: 8, bytesPerRow: src.w * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let img = srcCtx.makeImage()!
  var cur = img
  var cw = src.w, ch = src.h
  while cw > n * 2 && ch > n * 2 {
    let nw = max(n, cw / 2), nh = max(n, ch / 2)
    var step = [UInt8](repeating: 0, count: nw * nh * 4)
    let c2 = CGContext(
      data: &step, width: nw, height: nh, bitsPerComponent: 8, bytesPerRow: nw * 4,
      space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    c2.interpolationQuality = .high
    c2.draw(cur, in: CGRect(x: 0, y: 0, width: nw, height: nh))
    cur = c2.makeImage()!
    cw = nw
    ch = nh
  }
  var final = [UInt8](repeating: 0, count: n * n * 4)
  let c3 = CGContext(
    data: &final, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  c3.interpolationQuality = .high
  c3.draw(cur, in: CGRect(x: 0, y: 0, width: n, height: n))
  let out = Buf(n, n)
  for i in 0..<(n * n) {
    let a = Float(final[i * 4 + 3]) / 255
    if a < 0.004 { continue }
    out.p[i] = Pix(
      r: min(1, Float(final[i * 4]) / 255 / a),
      g: min(1, Float(final[i * 4 + 1]) / 255 / a),
      b: min(1, Float(final[i * 4 + 2]) / 255 / a),
      a: a
    )
  }
  return out
}

func loadCG() -> CGImage {
  let img = NSImage(contentsOf: URL(fileURLWithPath: srcPath))!
  var rect = NSRect(origin: .zero, size: img.size)
  return img.cgImage(forProposedRect: &rect, context: nil, hints: nil)!
}

func raster(_ cg: CGImage, width: Int) -> (Int, Int, [UInt8]) {
  let w = width
  let h = max(1, Int((Double(cg.height) / Double(cg.width) * Double(w)).rounded()))
  var data = [UInt8](repeating: 0, count: w * h * 4)
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(
    data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  ctx.translateBy(x: 0, y: CGFloat(h))
  ctx.scaleBy(x: 1, y: -1)
  ctx.interpolationQuality = .high
  ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
  return (w, h, data)
}

func spansOf(_ data: [UInt8], _ aw: Int, _ ah: Int) -> [(Int, Int, Int)] {
  func content(_ i: Int) -> Bool {
    let r = data[i], g = data[i + 1], b = data[i + 2]
    return r < 250 || g < 250 || b < 250
  }
  var rowC = [Int](repeating: 0, count: ah)
  for y in 0..<ah {
    for x in 0..<aw where content((y * aw + x) * 4) { rowC[y] += 1 }
  }
  var spans: [(Int, Int, Int)] = []
  var y = 0
  while y < ah {
    if rowC[y] > 12 {
      let y0 = y
      while y < ah && rowC[y] > 6 { y += 1 }
      var chroma = 0
      for yy in y0..<y {
        for x in stride(from: 0, to: aw, by: 2) {
          let i = (yy * aw + x) * 4
          let r = Float(data[i]) / 255, g = Float(data[i + 1]) / 255, b = Float(data[i + 2]) / 255
          if max(r, g, b) - min(r, g, b) > 0.18 { chroma += 1 }
        }
      }
      spans.append((y0, y - 1, chroma))
    } else { y += 1 }
  }
  return spans
}

func extractMark(_ cg: CGImage) -> Buf {
  // One bitmap, one coordinate space. Width 1800 keeps the mark sharp enough to scale to 1280.
  var (aw, ah, data) = raster(cg, width: 1800)
  var spans = spansOf(data, aw, ah)
  print("spans", spans.map { "y \($0.0)-\($0.1) chroma \($0.2)" })
  guard let logo = spans.max(by: { $0.2 < $1.2 }),
        let text = spans.filter({ $0.2 < logo.2 / 4 }).max(by: { $0.0 < $1.0 }) ?? spans.min(by: { $0.2 < $1.2 })
  else { fatalError("no spans") }
  // Lockup is mark above wordmark. If the colorful span sits lower, the bitmap is upside down.
  if logo.0 > text.0 {
    print("raster was upside down — flipping")
    var flipped = [UInt8](repeating: 0, count: data.count)
    let row = aw * 4
    for y in 0..<ah {
      flipped.replaceSubrange((y * row)..<((y + 1) * row), with: data[((ah - 1 - y) * row)..<((ah - y) * row)])
    }
    data = flipped
    spans = spansOf(data, aw, ah)
    print("spans after flip", spans.map { "y \($0.0)-\($0.1) chroma \($0.2)" })
  }
  guard let markSpan = spans.max(by: { $0.2 < $1.2 }) else { fatalError("no mark") }
  var x0 = aw, x1 = 0
  let y0 = markSpan.0, y1 = markSpan.1
  for yy in y0...y1 {
    for x in 0..<aw {
      let i = (yy * aw + x) * 4
      if data[i] < 250 || data[i + 1] < 250 || data[i + 2] < 250 {
        if x < x0 { x0 = x }
        if x > x1 { x1 = x }
      }
    }
  }
  let pad = 12
  x0 = max(0, x0 - pad); x1 = min(aw - 1, x1 + pad)
  let cy0 = max(0, y0 - pad), cy1 = min(ah - 1, y1 + pad)
  print("mark pixels", x0, cy0, x1, cy1)

  var piece = [UInt8](repeating: 255, count: (x1 - x0 + 1) * (cy1 - cy0 + 1) * 4)
  let pw = x1 - x0 + 1, ph = cy1 - cy0 + 1
  for yy in 0..<ph {
    for x in 0..<pw {
      let s = ((cy0 + yy) * aw + (x0 + x)) * 4
      let d = (yy * pw + x) * 4
      piece[d] = data[s]
      piece[d + 1] = data[s + 1]
      piece[d + 2] = data[s + 2]
      piece[d + 3] = 255
    }
  }
  let buf = Buf(canvas, canvas)
  for i in 0..<buf.p.count { buf.p[i] = Pix(r: 1, g: 1, b: 1, a: 1) }
  let side = Int(Float(canvas) * 0.80)
  let ox = (canvas - side) / 2
  let oy = (canvas - side) / 2
  for y in 0..<side {
    let sy = (Float(y) + 0.5) / Float(side) * Float(ph) - 0.5
    let y0 = min(ph - 1, max(0, Int(floor(sy))))
    let y1 = min(ph - 1, y0 + 1)
    let fy = sy - Float(y0)
    for x in 0..<side {
      let sx = (Float(x) + 0.5) / Float(side) * Float(pw) - 0.5
      let x0 = min(pw - 1, max(0, Int(floor(sx))))
      let x1 = min(pw - 1, x0 + 1)
      let fx = sx - Float(x0)
      func sample(_ xx: Int, _ yy: Int) -> (Float, Float, Float) {
        let i = (yy * pw + xx) * 4
        return (Float(piece[i]) / 255, Float(piece[i + 1]) / 255, Float(piece[i + 2]) / 255)
      }
      let a = sample(x0, y0), b = sample(x1, y0), c = sample(x0, y1), d = sample(x1, y1)
      func mix(_ p: Float, _ q: Float, _ r: Float, _ s: Float) -> Float {
        let u = p + (q - p) * fx
        let v = r + (s - r) * fx
        return u + (v - u) * fy
      }
      let i = buf.idx(ox + x, oy + y)
      buf.p[i] = Pix(
        r: mix(a.0, b.0, c.0, d.0),
        g: mix(a.1, b.1, c.1, d.1),
        b: mix(a.2, b.2, c.2, d.2),
        a: 1
      )
    }
  }
  knockoutWhite(buf)
  if markIsUpsideDown(buf) {
    print("flipping master vertically")
    let copy = buf.p
    for y in 0..<canvas {
      for x in 0..<canvas {
        buf.p[buf.idx(x, y)] = copy[buf.idx(x, canvas - 1 - y)]
      }
    }
  }
  return buf
}

func markIsUpsideDown(_ buf: Buf) -> Bool {
  var topB: Float = 0, botB: Float = 0, topN: Float = 0, botN: Float = 0
  for y in 0..<canvas {
    for x in 0..<canvas {
      let q = buf.p[buf.idx(x, y)]
      if q.a < 0.5 || sat(q) < 0.2 { continue }
      if y < canvas / 2 { topB += q.b - q.r; topN += 1 }
      else { botB += q.b - q.r; botN += 1 }
    }
  }
  if topN < 10 || botN < 10 { return false }
  return (botB / botN) > (topB / topN) + 0.08
}

func knockoutWhite(_ buf: Buf) {
  let n = buf.w * buf.h
  var bg = [UInt8](repeating: 0, count: n)
  var stack = [Int]()
  func nearWhite(_ q: Pix) -> Bool {
    q.r > 0.965 && q.g > 0.965 && q.b > 0.965 && sat(q) < 0.045
  }
  func push(_ i: Int) {
    if bg[i] == 1 { return }
    if !nearWhite(buf.p[i]) { return }
    bg[i] = 1
    stack.append(i)
  }
  let w = buf.w, h = buf.h
  for x in 0..<w {
    push(x)
    push((h - 1) * w + x)
  }
  for y in 0..<h {
    push(y * w)
    push(y * w + w - 1)
  }
  while let i = stack.popLast() {
    let x = i % w, y = i / w
    if x > 0 { push(i - 1) }
    if x + 1 < w { push(i + 1) }
    if y > 0 { push(i - w) }
    if y + 1 < h { push(i + w) }
  }
  for i in 0..<n where bg[i] == 1 { buf.p[i].a = 0 }

  // Unmix the white fringe on the outer silhouette so dark docks don't pick up a halo.
  var fringe = [Int]()
  for y in 1..<(h - 1) {
    for x in 1..<(w - 1) {
      let i = y * w + x
      if buf.p[i].a < 0.5 { continue }
      let touches =
        buf.p[i - 1].a < 0.05 || buf.p[i + 1].a < 0.05 || buf.p[i - w].a < 0.05 || buf.p[i + w].a < 0.05
      if touches { fringe.append(i) }
    }
  }
  for i in fringe {
    let q = buf.p[i]
    let mn = min(q.r, min(q.g, q.b))
    let a = min(1, max(0, (1 - mn) / 0.22))
    if a < 0.04 {
      buf.p[i].a = 0
      continue
    }
    buf.p[i].r = min(1, max(0, (q.r - (1 - a)) / a))
    buf.p[i].g = min(1, max(0, (q.g - (1 - a)) / a))
    buf.p[i].b = min(1, max(0, (q.b - (1 - a)) / a))
    buf.p[i].a = a
  }

  // Neutral contact shadow → transparent black, so it works on light and dark stages.
  for i in 0..<n {
    let q = buf.p[i]
    if q.a < 0.2 { continue }
    if sat(q) < 0.08 && lum(q) < 0.90 {
      let darkness = 1 - lum(q)
      buf.p[i] = Pix(r: 0.05, g: 0.06, b: 0.08, a: min(0.45, darkness * 1.15))
    }
  }
}

func retint(_ buf: Buf, _ body: (Pix, Layer, OKL) -> (Float, Float, Float)?) {
  for i in 0..<buf.p.count {
    let q = buf.p[i]
    let layer = classify(q)
    if layer == .clear || layer == .whiteD { continue }
    let o = toOKL(q.r, q.g, q.b)
    if let rgb = body(q, layer, o) {
      buf.p[i].r = rgb.0
      buf.p[i].g = rgb.1
      buf.p[i].b = rgb.2
    }
  }
}

func paintBackGrid(_ buf: Buf, from src: Buf) {
  // Grid follows the back slab edges, not the screen. Mask from the original
  // so hue remaps (night especially) do not break layer classification.
  let w = buf.w, h = buf.h, n = w * h
  var back = [UInt8](repeating: 0, count: n)
  var clear = [UInt8](repeating: 0, count: n)
  for i in 0..<n {
    let q = src.p[i]
    if q.a < 0.2 { clear[i] = 1; continue }
    if classify(q) == .back { back[i] = 1 }
  }
  back = fillHoles(largestComponent(back, w: w, h: h), w: w, h: h)
  let top = edgeSlope(back, clear, w: w, h: h, edge: "top") ?? 0
  let left = edgeSlope(back, clear, w: w, h: h, edge: "left") ?? 0
  let tLen = sqrt(1 + top * top)
  let lLen = sqrt(1 + left * left)
  let tdx = 1 / tLen, tdy = top / tLen
  let ldx = left / lLen, ldy = 1 / lLen
  let det = tdx * ldy - tdy * ldx
  let outside = chamferDist({ back[$0] == 0 }, w: w, h: h)
  let spacing: Float = 148
  let thickness: Float = 5
  let inset = 10
  for y in 0..<h {
    for x in 0..<w {
      let i = y * w + x
      if back[i] != 1 || outside[i] <= inset { continue }
      let px = Double(x), py = Double(y)
      let u = Float((px * ldy - py * ldx) / det)
      let v = Float((py * tdx - px * tdy) / det)
      func onAxis(_ t: Float) -> Bool {
        var m = t.truncatingRemainder(dividingBy: spacing)
        if m < 0 { m += spacing }
        return m < thickness || m > spacing - thickness
      }
      if !(onAxis(u) || onAxis(v)) { continue }
      let o = toOKL(buf.p[i].r, buf.p[i].g, buf.p[i].b)
      var nOK = o
      nOK.L = min(0.88, o.L + 0.18)
      nOK.a = o.a * 0.40
      nOK.b = o.b * 0.55
      let rgb = fromOKL(nOK)
      buf.p[i].r = rgb.0
      buf.p[i].g = rgb.1
      buf.p[i].b = rgb.2
    }
  }
}

func makeAurora(_ src: Buf) -> Buf {
  let buf = src.clone()
  // Insiders logic, ice-cyan family: sits next to Harmony blue without
  // matching the official pink stack, and leaves the old green aside.
  // Back → deep cyan, mid → sky cyan, front → ice.
  retint(buf) { q, layer, o in
    let h = hsvH(q)
    switch layer {
    case .back:
      let wobble = (h - 236) * 0.18
      return withHue(o, 208 + wobble, chromaScale: 0.94)
    case .mid:
      let wobble = (h - 262) * 0.16
      return withHue(o, 196 + wobble, chromaScale: 0.95)
    case .front:
      let wobble = (h - 300) * 0.08
      return withHue(o, 184 + wobble, chromaScale: 0.96, lShift: -0.04)
    case .shadow:
      return withHue(o, 200, chromaScale: 0.35)
    default:
      return nil
    }
  }
  paintBackGrid(buf, from: src)
  return buf
}

func makeNight(_ src: Buf) -> Buf {
  let buf = src.clone()
  retint(buf) { q, layer, o in
    switch layer {
    case .shadow:
      var n = o
      n.a = 0
      n.b = 0
      n.L = min(0.34, o.L * 0.45)
      return fromOKL(n)
    case .back, .mid, .front:
      var n = o
      let scale: Float = layer == .back ? 0.40 : (layer == .mid ? 0.50 : 0.60)
      let lift: Float = layer == .back ? 0.08 : (layer == .mid ? 0.12 : 0.20)
      n.L = min(0.74, lift + o.L * scale)
      let c = min(0.016, 0.008 + o.C * 0.04)
      let hue: Float = 232
      n.a = cos(hue * .pi / 180) * c
      n.b = sin(hue * .pi / 180) * c
      return fromOKL(n)
    default:
      return nil
    }
  }
  paintBackGrid(buf, from: src)
  // Gold rides the existing bright folds — a few soft pools, not one red spark.
  for i in 0..<buf.p.count {
    let s = src.p[i]
    if s.a < 0.55 { continue }
    let layer = classify(s)
    if layer != .front && layer != .mid { continue }
    let L0 = lum(s)
    if L0 < 0.55 { continue }
    let x = Float(i % buf.w), y = Float(i / buf.w)
    let corner = max(0, min(1, ((x / Float(buf.w) - 0.42) * 1.4 + (0.55 - y / Float(buf.h)) * 1.1)))
    let t = min(1, (L0 - 0.55) / 0.32)
    let gain: Float = layer == .front ? 0.78 : 0.42
    let mix = t * t * gain * (0.45 + 0.55 * corner)
    if mix < 0.05 { continue }
    let o = toOKL(buf.p[i].r, buf.p[i].g, buf.p[i].b)
    var n = o
    let gold: Float = 72
    let c = 0.03 + 0.09 * mix
    n.L = min(0.88, o.L + 0.10 * mix)
    n.a = cos(gold * .pi / 180) * c
    n.b = sin(gold * .pi / 180) * c
    let rgb = fromOKL(n)
    let keep = 1 - mix
    buf.p[i].r = rgb.0 * mix + buf.p[i].r * keep
    buf.p[i].g = rgb.1 * mix + buf.p[i].g * keep
    buf.p[i].b = rgb.2 * mix + buf.p[i].b * keep
  }
  return buf
}

func chamferDist(_ seed: (Int) -> Bool, w: Int, h: Int) -> [Int] {
  let n = w * h
  let inf = 1_000_000
  var d = [Int](repeating: inf, count: n)
  for i in 0..<n where seed(i) { d[i] = 0 }
  for y in 0..<h {
    for x in 0..<w {
      let i = y * w + x
      if x > 0 { d[i] = min(d[i], d[i - 1] + 3) }
      if y > 0 { d[i] = min(d[i], d[i - w] + 3) }
      if x > 0 && y > 0 { d[i] = min(d[i], d[i - w - 1] + 4) }
      if x + 1 < w && y > 0 { d[i] = min(d[i], d[i - w + 1] + 4) }
    }
  }
  for y in stride(from: h - 1, through: 0, by: -1) {
    for x in stride(from: w - 1, through: 0, by: -1) {
      let i = y * w + x
      if x + 1 < w { d[i] = min(d[i], d[i + 1] + 3) }
      if y + 1 < h { d[i] = min(d[i], d[i + w] + 3) }
      if x + 1 < w && y + 1 < h { d[i] = min(d[i], d[i + w + 1] + 4) }
      if x > 0 && y + 1 < h { d[i] = min(d[i], d[i + w - 1] + 4) }
    }
  }
  return d
}

func largestComponent(_ mask: [UInt8], w: Int, h: Int) -> [UInt8] {
  let n = w * h
  var seen = [UInt8](repeating: 0, count: n)
  var best = [UInt8](repeating: 0, count: n)
  var bestN = 0
  for start in 0..<n where mask[start] == 1 && seen[start] == 0 {
    var stack = [start]
    var comp = [Int]()
    seen[start] = 1
    var head = 0
    while head < stack.count {
      let i = stack[head]; head += 1
      comp.append(i)
      let x = i % w, y = i / w
      let next = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
      for (nx, ny) in next where nx >= 0 && ny >= 0 && nx < w && ny < h {
        let j = ny * w + nx
        if mask[j] == 1 && seen[j] == 0 {
          seen[j] = 1
          stack.append(j)
        }
      }
    }
    if comp.count > bestN {
      bestN = comp.count
      for i in 0..<n { best[i] = 0 }
      for i in comp { best[i] = 1 }
    }
  }
  return best
}

func fillHoles(_ mask: [UInt8], w: Int, h: Int) -> [UInt8] {
  let n = w * h
  var reach = [UInt8](repeating: 0, count: n)
  var stack = [Int]()
  func seed(_ i: Int) {
    if mask[i] == 0 && reach[i] == 0 {
      reach[i] = 1
      stack.append(i)
    }
  }
  for x in 0..<w {
    seed(x)
    seed((h - 1) * w + x)
  }
  for y in 0..<h {
    seed(y * w)
    seed(y * w + w - 1)
  }
  var head = 0
  while head < stack.count {
    let i = stack[head]; head += 1
    let x = i % w, y = i / w
    let next = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
    for (nx, ny) in next where nx >= 0 && ny >= 0 && nx < w && ny < h {
      let j = ny * w + nx
      if mask[j] == 0 && reach[j] == 0 {
        reach[j] = 1
        stack.append(j)
      }
    }
  }
  var out = mask
  for i in 0..<n where mask[i] == 0 && reach[i] == 0 { out[i] = 1 }
  return out
}

func dilateMask(_ mask: [UInt8], radius: Int, w: Int, h: Int) -> [UInt8] {
  let lim = radius * 3
  let dist = chamferDist({ mask[$0] == 1 }, w: w, h: h)
  return dist.map { $0 <= lim ? 1 : 0 }
}

func erodeMask(_ mask: [UInt8], radius: Int, w: Int, h: Int) -> [UInt8] {
  let lim = radius * 3
  let dist = chamferDist({ mask[$0] == 0 }, w: w, h: h)
  var out = [UInt8](repeating: 0, count: mask.count)
  for i in 0..<mask.count where mask[i] == 1 && dist[i] > lim { out[i] = 1 }
  return out
}

func regress(_ xs: [Double], _ ys: [Double]) -> Double? {
  let n = Double(xs.count)
  if xs.count < 24 { return nil }
  var sx = 0.0, sy = 0.0, sxx = 0.0, sxy = 0.0
  for i in 0..<xs.count {
    sx += xs[i]; sy += ys[i]
    sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]
  }
  let denom = n * sxx - sx * sx
  if abs(denom) < 1 { return nil }
  return (n * sxy - sx * sy) / denom
}

/// Slope of the straight outer edge. `horizontal` regresses y on x (top/bottom);
/// otherwise x on y (left/right). Only pixels that touch transparency count,
/// and the rounded caps are dropped.
func edgeSlope(_ mask: [UInt8], _ clear: [UInt8], w: Int, h: Int, edge: String) -> Double? {
  var xs = [Double]()
  var ys = [Double]()
  if edge == "top" || edge == "bottom" {
    for x in 0..<w {
      let range: [Int] = edge == "top" ? Array(0..<h) : Array(stride(from: h - 1, through: 0, by: -1))
      for y in range {
        let i = y * w + x
        if mask[i] != 1 { continue }
        let ny = edge == "top" ? y - 1 : y + 1
        let exposed = ny < 0 || ny >= h || clear[ny * w + x] == 1
        if exposed { xs.append(Double(x)); ys.append(Double(y)) }
        break
      }
    }
  } else {
    for y in 0..<h {
      let range: [Int] = edge == "left" ? Array(0..<w) : Array(stride(from: w - 1, through: 0, by: -1))
      for x in range {
        let i = y * w + x
        if mask[i] != 1 { continue }
        let nx = edge == "left" ? x - 1 : x + 1
        let exposed = nx < 0 || nx >= w || clear[y * w + nx] == 1
        if exposed { xs.append(Double(x)); ys.append(Double(y)) }
        break
      }
    }
  }
  guard xs.count > 40 else { return nil }
  let horizontal = edge == "top" || edge == "bottom"
  let keys = horizontal ? xs : ys
  let order = keys.indices.sorted { keys[$0] < keys[$1] }
  let lo = keys[order.first!]
  let hi = keys[order.last!]
  let span = hi - lo
  // Drop the rounded caps. For top/bottom keep the first straight run so the
  // far corner that lifts back up cannot cancel the tilt to 0°.
  let startCut = edge == "top" ? 0.18 : 0.28
  let endCut = edge == "top" ? 0.52 : (edge == "bottom" ? 0.78 : 0.72)
  var fx = [Double]()
  var fy = [Double]()
  for i in order where keys[i] > lo + span * startCut && keys[i] < lo + span * endCut {
    fx.append(xs[i]); fy.append(ys[i])
  }
  var slopes = [Double]()
  let step = max(4, fx.count / 10)
  if horizontal {
    for i in 0..<(fx.count - step) {
      let dx = fx[i + step] - fx[i]
      if abs(dx) < 8 { continue }
      slopes.append((fy[i + step] - fy[i]) / dx)
    }
  } else {
    for i in 0..<(fy.count - step) {
      let dy = fy[i + step] - fy[i]
      if abs(dy) < 8 { continue }
      slopes.append((fx[i + step] - fx[i]) / dy)
    }
  }
  guard slopes.count >= 4 else { return nil }
  slopes.sort()
  let slope = slopes[slopes.count / 2]
  let deg = atan(slope) * 180 / .pi
  let sample = stride(from: 0, to: fx.count, by: max(1, fx.count / 5)).map { i in
    String(format: "(%.0f,%.0f)", fx[i], fy[i])
  }
  print(String(format: "edge %@ %.1f° (%d pts) %@", edge, deg, fx.count, sample.joined(separator: " ")))
  return slope
}

func makeBlueprint(_ src: Buf) -> Buf {
  // Filled slabs stay. Back gets a perspective grid. The white D becomes a
  // wireframe outline on the pink face.
  let buf = src.clone()
  retint(buf) { q, layer, o in
    switch layer {
    case .back:
      let wobble = (hsvH(q) - 236) * 0.10
      return withHue(o, 248 + wobble, chromaScale: 0.8, lShift: -0.11)
    case .mid:
      return withHue(o, 262, chromaScale: 0.9, lShift: -0.02)
    case .front:
      if lum(q) > 0.80 {
        return withHue(o, hsvH(q), chromaScale: 0.92, lShift: 0.035)
      }
      return nil
    default:
      return nil
    }
  }
  paintBackGrid(buf, from: src)

  // Letter as linework: fill the glyph with nearby pink, then stroke outer + counter.
  let w = buf.w, h = buf.h, n = w * h
  var letterCand = [UInt8](repeating: 0, count: n)
  for i in 0..<n {
    let q = src.p[i]
    if q.a > 0.8 && sat(q) < 0.14 && lum(q) > 0.84 { letterCand[i] = 1 }
  }
  let letter = largestComponent(letterCand, w: w, h: h)
  // Close the stem/bowl gap, then open so concave corners fillet into round joins.
  let letterClosed = erodeMask(dilateMask(letter, radius: 18, w: w, h: h), radius: 18, w: w, h: h)
  let letterRound = dilateMask(erodeMask(letterClosed, radius: 12, w: w, h: h), radius: 12, w: w, h: h)
  let letterSolid = fillHoles(letterRound, w: w, h: h)
  var counter = [UInt8](repeating: 0, count: n)
  for i in 0..<n where letterSolid[i] == 1 && letterRound[i] == 0 { counter[i] = 1 }
  var pinkR: Float = 0, pinkG: Float = 0, pinkB: Float = 0, pinkN: Float = 0
  for i in 0..<n {
    if letterSolid[i] == 1 { continue }
    let q = src.p[i]
    if q.a < 0.85 || classify(q) != .front { continue }
    pinkR += buf.p[i].r; pinkG += buf.p[i].g; pinkB += buf.p[i].b; pinkN += 1
  }
  let fill = pinkN > 0
    ? Pix(r: pinkR / pinkN, g: pinkG / pinkN, b: pinkB / pinkN, a: 1)
    : Pix(r: 0.92, g: 0.48, b: 0.86, a: 1)
  for i in 0..<n where letterSolid[i] == 1 {
    buf.p[i] = Pix(r: fill.r, g: fill.g, b: fill.b, a: max(buf.p[i].a, 0.95))
  }
  // Stamp a true disk on every edge pixel so joins and ends are round caps,
  // not chamfer miters.
  let radius = 17
  let r2 = radius * radius
  var edgePts = [(Int, Int)]()
  for i in 0..<n {
    let x = i % w, y = i / w
    let onSolid = letterSolid[i] == 1
    let onCounter = counter[i] == 1
    var touch = false
    let next = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
    for (nx, ny) in next where nx >= 0 && ny >= 0 && nx < w && ny < h {
      let j = ny * w + nx
      if onSolid != (letterSolid[j] == 1) { touch = true }
      if onCounter != (counter[j] == 1) { touch = true }
    }
    if touch { edgePts.append((x, y)) }
  }
  var cover = [Float](repeating: 0, count: n)
  for (ex, ey) in edgePts {
    for dy in -radius...radius {
      for dx in -radius...radius {
        let rr = dx * dx + dy * dy
        if rr > r2 { continue }
        let x = ex + dx, y = ey + dy
        if x < 0 || y < 0 || x >= w || y >= h { continue }
        let t = 1 - Float(rr) / Float(r2)
        let a = min(1, t * 1.35)
        let i = y * w + x
        if a > cover[i] { cover[i] = a }
      }
    }
  }
  let ink = Pix(r: 1.0, g: 0.98, b: 1.0, a: 1)
  for i in 0..<n {
    let a = cover[i]
    if a < 0.08 { continue }
    let base = buf.p[i]
    buf.p[i] = Pix(
      r: ink.r * a + base.r * (1 - a),
      g: ink.g * a + base.g * (1 - a),
      b: ink.b * a + base.b * (1 - a),
      a: max(base.a, a)
    )
  }
  return buf
}

func dilatedD(_ src: Buf, radius: Int) -> [UInt8] {
  let w = src.w, h = src.h
  var dist = [Int](repeating: 9_999, count: w * h)
  var q = [Int]()
  for i in 0..<src.p.count where classify(src.p[i]) == .whiteD {
    dist[i] = 0
    q.append(i)
  }
  var head = 0
  while head < q.count {
    let i = q[head]; head += 1
    let d = dist[i]
    if d >= radius { continue }
    let x = i % w, y = i / w
    let next = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1), (x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1), (x + 1, y + 1)]
    for (nx, ny) in next where nx >= 0 && ny >= 0 && nx < w && ny < h {
      let j = ny * w + nx
      if dist[j] > d + 1 {
        dist[j] = d + 1
        q.append(j)
      }
    }
  }
  return dist.map { $0 <= radius ? 1 : 0 }
}

func renderBetaGlyph(side: Int) -> Buf {
  // Two-bowl beta. Helvetica's β draws as a single-story b, which reads as the wrong letter.
  let buf = Buf(side, side)
  var raw = [UInt8](repeating: 0, count: side * side * 4)
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(
    data: &raw, width: side, height: side, bitsPerComponent: 8, bytesPerRow: side * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  let s = CGFloat(side)
  ctx.translateBy(x: 0, y: s)
  ctx.scaleBy(x: 1, y: -1)
  ctx.setFillColor(CGColor(srgbRed: 0.09, green: 0.12, blue: 0.17, alpha: 1))
  let stem = CGRect(x: s * 0.12, y: s * 0.06, width: s * 0.26, height: s * 0.88)
  ctx.addPath(CGPath(roundedRect: stem, cornerWidth: s * 0.12, cornerHeight: s * 0.12, transform: nil))
  ctx.fillPath()
  // User y = 0 is the top. Beta's upper bowl is the smaller one.
  ctx.fillEllipse(in: CGRect(x: s * 0.24, y: s * 0.08, width: s * 0.50, height: s * 0.32))
  ctx.fillEllipse(in: CGRect(x: s * 0.16, y: s * 0.42, width: s * 0.74, height: s * 0.50))
  ctx.setBlendMode(.clear)
  ctx.fillEllipse(in: CGRect(x: s * 0.44, y: s * 0.16, width: s * 0.18, height: s * 0.14))
  ctx.fillEllipse(in: CGRect(x: s * 0.36, y: s * 0.54, width: s * 0.36, height: s * 0.24))
  for i in 0..<(side * side) {
    let a = Float(raw[i * 4 + 3]) / 255
    if a < 0.08 { continue }
    buf.p[i] = Pix(r: 0.09, g: 0.12, b: 0.17, a: min(1, a))
  }
  return buf
}

func inSquircle(_ x: Float, _ y: Float, cx: Float, cy: Float, rx: Float, ry: Float) -> Float {
  let nx = (x - cx) / rx
  let ny = (y - cy) / ry
  let n: Float = 4.0
  return powf(abs(nx), n) + powf(abs(ny), n)
}

func letterMask(_ src: Buf) -> [UInt8] {
  let n = src.w * src.h
  var cand = [UInt8](repeating: 0, count: n)
  for i in 0..<n {
    let q = src.p[i]
    if q.a > 0.85 && sat(q) < 0.045 && lum(q) > 0.94 { cand[i] = 1 }
  }
  var seen = [UInt8](repeating: 0, count: n)
  var best = [UInt8](repeating: 0, count: n)
  var bestCount = 0
  let w = src.w
  for start in 0..<n where cand[start] == 1 && seen[start] == 0 {
    var stack = [start]
    var comp = [Int]()
    seen[start] = 1
    var head = 0
    while head < stack.count {
      let i = stack[head]; head += 1
      comp.append(i)
      let x = i % w, y = i / w
      for (nx, ny) in [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)] where nx >= 0 && ny >= 0 && nx < w && ny < src.h {
        let j = ny * w + nx
        if cand[j] == 1 && seen[j] == 0 {
          seen[j] = 1
          stack.append(j)
        }
      }
    }
    if comp.count > bestCount {
      bestCount = comp.count
      best = [UInt8](repeating: 0, count: n)
      for i in comp { best[i] = 1 }
    }
  }
  print("letter pixels", bestCount)
  return best
}

func renderBetaWord(w: Int, h: Int) -> Buf {
  let buf = Buf(w, h)
  var raw = [UInt8](repeating: 0, count: w * h * 4)
  let cs = CGColorSpace(name: CGColorSpace.sRGB)!
  let ctx = CGContext(
    data: &raw, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
  )!
  ctx.translateBy(x: 0, y: CGFloat(h))
  ctx.scaleBy(x: 1, y: -1)
  let text = "BETA" as NSString
  let font = CTFontCreateWithName("HelveticaNeue-Bold" as CFString, CGFloat(h) * 0.62, nil)
  let attrs: [NSAttributedString.Key: Any] = [
    .font: font,
    .foregroundColor: NSColor(srgbRed: 0.10, green: 0.12, blue: 0.20, alpha: 1),
  ]
  let attr = NSAttributedString(string: text as String, attributes: attrs)
  let line = CTLineCreateWithAttributedString(attr)
  let bounds = CTLineGetBoundsWithOptions(line, [])
  let tx = (CGFloat(w) - bounds.width) * 0.5 - bounds.origin.x
  let ty = (CGFloat(h) - bounds.height) * 0.5 - bounds.origin.y
  ctx.textPosition = CGPoint(x: tx, y: ty)
  CTLineDraw(line, ctx)
  for i in 0..<(w * h) {
    let a = Float(raw[i * 4 + 3]) / 255
    if a < 0.08 { continue }
    buf.p[i] = Pix(r: 0.10, g: 0.12, b: 0.20, a: min(1, a))
  }
  return buf
}

func makeRaisedMid(_ src: Buf) -> Buf {
  // Official colors stay. Mid slab stretches taller; BETA sits on the new crest.
  let buf = src.clone()
  let w = buf.w, h = buf.h, n = w * h
  var mid = [UInt8](repeating: 0, count: n)
  var front = [UInt8](repeating: 0, count: n)
  var back = [UInt8](repeating: 0, count: n)
  for i in 0..<n {
    switch classify(src.p[i]) {
    case .mid where src.p[i].a > 0.35: mid[i] = 1
    case .front where src.p[i].a > 0.35: front[i] = 1
    case .back where src.p[i].a > 0.35: back[i] = 1
    case .whiteD where src.p[i].a > 0.35: front[i] = 1
    default: break
    }
  }
  mid = fillHoles(largestComponent(mid, w: w, h: h), w: w, h: h)
  front = fillHoles(largestComponent(front, w: w, h: h), w: w, h: h)
  var bottom = 0, top = h, left = w, right = 0
  for i in 0..<n where mid[i] == 1 {
    let x = i % w, y = i / w
    bottom = max(bottom, y); top = min(top, y)
    left = min(left, x); right = max(right, x)
  }
  // Grow the mid face upward along its own tilt — a taller parallelogram,
  // not a y-stretch that curls into a shelf.
  let lift = 118
  let faceSlope = edgeSlope(mid, {
    var c = [UInt8](repeating: 0, count: n)
    for i in 0..<n where src.p[i].a < 0.2 { c[i] = 1 }
    return c
  }(), w: w, h: h, edge: "top") ?? -0.22
  var raised = mid
  var crest = [UInt8](repeating: 0, count: n)
  var topY = [Int](repeating: -1, count: w)
  for x in left...right {
    for y in top...bottom where mid[y * w + x] == 1 {
      topY[x] = y
      break
    }
  }
  for x in left...right {
    let yTop = topY[x]
    if yTop < 0 { continue }
    let srcI = yTop * w + x
    let q = src.p[srcI]
    for k in 1...lift {
      let y2 = yTop - k
      // Follow the face tilt a little so the new top stays parallel.
      let x2 = Int((Float(x) - Float(k) * Float(faceSlope) * 0.15).rounded())
      if y2 < 0 || x2 < 0 || x2 >= w { continue }
      // Keep rounded caps: only grow where neighbors also had mid near the top.
      var support = 0
      for dx in -2...2 {
        let xx = x + dx
        if xx >= 0 && xx < w && topY[xx] >= 0 { support += 1 }
      }
      if support < 3 { continue }
      let j = y2 * w + x2
      if front[j] == 1 { continue }
      let under = buf.p[j]
      if under.a > 0.2 && back[j] == 0 && mid[j] == 0 && classify(under) != .clear {
        continue
      }
      let fade = 1 - Float(max(0, k - (lift - 14))) / 14
      buf.p[j] = Pix(r: q.r, g: q.g, b: q.b, a: max(q.a, 0.92) * max(0.75, fade))
      raised[j] = 1
      crest[j] = 1
    }
  }
  // Soft top rim on the new crest so the lift reads as the same glass slab.
  let outside = chamferDist({ raised[$0] == 0 }, w: w, h: h)
  for i in 0..<n where raised[i] == 1 && outside[i] <= 14 {
    let t = 1 - Float(outside[i]) / 14
    let o = toOKL(buf.p[i].r, buf.p[i].g, buf.p[i].b)
    var nOK = o
    nOK.L = min(0.86, o.L + 0.07 * t)
    let rgb = fromOKL(nOK)
    buf.p[i].r = rgb.0; buf.p[i].g = rgb.1; buf.p[i].b = rgb.2
  }
  // Reference lockup: white pill + black BETA on the mid face top-left,
  // tilted with the slab, reading left-to-right.
  var crestX0 = w, crestX1 = 0, crestY0 = h, crestY1 = 0, crestN = 0
  for i in 0..<n where crest[i] == 1 && front[i] == 0 {
    let x = i % w, y = i / w
    crestX0 = min(crestX0, x); crestX1 = max(crestX1, x)
    crestY0 = min(crestY0, y); crestY1 = max(crestY1, y)
    crestN += 1
  }
  guard crestN > 80 else {
    print("raised mid crest too small", crestN)
    return buf
  }
  // Top-left of the raised mid — same pocket as the reference lockup.
  let bx = Float(crestX0) * 0.72 + Float(crestX1) * 0.28
  let by = Float(crestY0) * 0.55 + Float(crestY1) * 0.45
  let ang = Float(atan(faceSlope))
  print(String(format: "raised face badge @ %.0f,%.0f angle %.1f° crest %d..%d x %d..%d", bx, by, ang * 180 / .pi, crestY0, crestY1, crestX0, crestX1))
  let bw = 220, bh = 72
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: bw, pixelsHigh: bh,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
  )!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let gc = NSGraphicsContext.current!.cgContext
  gc.translateBy(x: 0, y: CGFloat(bh))
  gc.scaleBy(x: 1, y: -1)
  // Reference lockup sample: cool off-white pill #FBF4FE, near-black type #010101.
  NSColor(srgbRed: 251 / 255, green: 244 / 255, blue: 254 / 255, alpha: 1).setFill()
  let pill = NSRect(x: 10, y: 12, width: 200, height: 48)
  NSBezierPath(roundedRect: pill, xRadius: 24, yRadius: 24).fill()
  let para = NSMutableParagraphStyle()
  para.alignment = .center
  let font = NSFont(name: "HelveticaNeue-BoldItalic", size: 28)
    ?? NSFont(name: "HelveticaNeue-Bold", size: 28)
    ?? NSFont.boldSystemFont(ofSize: 28)
  let attrs: [NSAttributedString.Key: Any] = [
    .font: font,
    .foregroundColor: NSColor(srgbRed: 1 / 255, green: 1 / 255, blue: 1 / 255, alpha: 1),
    .paragraphStyle: para,
  ]
  ("BETA" as NSString).draw(in: pill.insetBy(dx: 6, dy: 6), withAttributes: attrs)
  NSGraphicsContext.restoreGraphicsState()
  let badge = Buf(bw, bh)
  for y in 0..<bh {
    for x in 0..<bw {
      guard let c = rep.colorAt(x: x, y: y) else { continue }
      var r = CGFloat(0), g = CGFloat(0), b = CGFloat(0), a = CGFloat(0)
      c.getRed(&r, green: &g, blue: &b, alpha: &a)
      if a < 0.06 { continue }
      badge.p[y * bw + x] = Pix(r: Float(r), g: Float(g), b: Float(b), a: Float(a))
    }
  }
  let cA = cos(ang), sA = sin(ang)
  let squash: Float = 0.88
  let pad = Int(Float(max(bw, bh)) * 0.75) + 16
  let x0 = max(0, Int(bx) - pad), x1 = min(w - 1, Int(bx) + pad)
  let y0 = max(0, Int(by) - pad), y1 = min(h - 1, Int(by) + pad)
  for y in y0...y1 {
    for x in x0...x1 {
      let i = y * w + x
      if front[i] == 1 { continue }
      if raised[i] != 1 { continue }
      let px = Float(x) - bx, py = Float(y) - by
      let lx = px * cA + py * sA
      let ly = (-px * sA + py * cA) / squash
      let sx = Int(lx + Float(bw) * 0.5)
      let sy = Int(ly + Float(bh) * 0.5)
      if sx < 0 || sy < 0 || sx >= bw || sy >= bh { continue }
      let g = badge.p[sy * bw + sx]
      if g.a < 0.08 { continue }
      let a = g.a
      let base = buf.p[i]
      buf.p[i] = Pix(
        r: g.r * a + base.r * (1 - a),
        g: g.g * a + base.g * (1 - a),
        b: g.b * a + base.b * (1 - a),
        a: max(base.a, a)
      )
    }
  }
  return buf
}

func compositeRow(_ icons: [Buf], _ bg: Pix, _ path: String, cell: Int) {
  let gap = 28
  let w = icons.count * cell + (icons.count + 1) * gap
  let h = cell + gap * 2
  let canvas = Buf(w, h)
  for i in 0..<canvas.p.count { canvas.p[i] = bg }
  for (n, icon) in icons.enumerated() {
    let scaled = icon.w == cell ? icon : scaleDown(icon, cell)
    let ox = gap + n * (cell + gap)
    let oy = gap
    for y in 0..<cell {
      for x in 0..<cell {
        let s = scaled.p[y * cell + x]
        if s.a < 0.01 { continue }
        let d = canvas.idx(ox + x, oy + y)
        let b = canvas.p[d]
        let outA = s.a + b.a * (1 - s.a)
        canvas.p[d].r = (s.r * s.a + b.r * b.a * (1 - s.a)) / outA
        canvas.p[d].g = (s.g * s.a + b.g * b.a * (1 - s.a)) / outA
        canvas.p[d].b = (s.b * s.a + b.b * b.a * (1 - s.a)) / outA
        canvas.p[d].a = 1
      }
    }
  }
  writePNG(canvas, path)
}

let cg = loadCG()
print("source", cg.width, cg.height)
let stable = extractMark(cg)
var counts: [String: Int] = [:]
for q in stable.p where q.a > 0.5 {
  let k: String
  switch classify(q) {
  case .whiteD: k = "D"
  case .shadow: k = "shadow"
  case .back: k = "back"
  case .mid: k = "mid"
  case .front: k = "front"
  case .clear: k = "clear"
  }
  counts[k, default: 0] += 1
}
print("layers", counts)

let aurora = makeAurora(stable)
let night = makeNight(stable)
let blueprint = makeBlueprint(stable)
let raised = makeRaisedMid(stable)

writePNG(stable, outDir + "/stable.png")
writePNG(aurora, outDir + "/a.png")
writePNG(raised, outDir + "/b.png")
writePNG(night, outDir + "/c.png")
writePNG(blueprint, outDir + "/d.png")
print("done")
