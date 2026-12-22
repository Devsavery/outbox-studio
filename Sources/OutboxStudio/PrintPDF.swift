import AppKit
import WebKit
import PDFKit

// =========================================================================
// Print PDF: the exported email laid out on US Letter paper (8.5 × 11 in),
// scaled so it fits on the front and back of one sheet when it reasonably
// can. Pages break between rows, never through the middle of one (unless a
// single row is taller than a page).
// =========================================================================

/// One row of the email: top / bottom in CSS px, and whether the Print view
/// asked for it to start a new page.
struct PrintRow {
    var top: CGFloat
    var bottom: CGFloat
    var breakBefore: Bool = false
}

struct PrintLayout {
    /// Points per CSS pixel.
    var scale: CGFloat
    /// Top / bottom of each slice, in CSS pixels from the top of the email.
    /// Slices fill a page's columns left to right, then the next page.
    var slices: [(CGFloat, CGFloat)]
    /// 1, or 2 for a newspaper-style layout that keeps text larger.
    var columns: Int = 1
    var pageCount: Int { (slices.count + columns - 1) / columns }
}

enum PrintPaginator {
    static let pageSize = CGSize(width: 612, height: 792)   // 8.5 × 11 in
    static let margin: CGFloat = 29                          // ≈ 0.4 in
    static let columnGap: CGFloat = 18                       // ≈ 0.25 in
    static var contentSize: CGSize { CGSize(width: pageSize.width - margin * 2, height: pageSize.height - margin * 2) }
    static func columnWidth(_ columns: Int) -> CGFloat {
        (contentSize.width - columnGap * CGFloat(columns - 1)) / CGFloat(columns)
    }

    /// The biggest print that fits `pages` pages in `columns` columns.
    static func layout(rows: [PrintRow], width: CGFloat, pages: Int, columns: Int) -> PrintLayout {
        let s = bestScale(rows: rows, width: width, pages: pages * columns, across: columnWidth(columns))
        return PrintLayout(scale: s, slices: pack(rows: rows, scale: s), columns: columns)
    }

    /// Rows are (top, bottom) in CSS px. Packs whole rows onto pages.
    static func pack(rows: [PrintRow], scale: CGFloat) -> [(CGFloat, CGFloat)] {
        guard let first = rows.first, let last = rows.last else { return [] }
        let pageH = contentSize.height / scale
        var slices: [(CGFloat, CGFloat)] = []
        var start = first.top
        for row in rows {
            if row.breakBefore && row.top > start + 0.5 {
                slices.append((start, row.top))            // "Start on a new page"
                start = row.top
            }
            while row.bottom - start > pageH {
                if row.top > start + 0.5 {
                    slices.append((start, row.top))        // break before this row
                    start = row.top
                } else {
                    slices.append((start, start + pageH))  // a single row taller than a page
                    start += pageH
                }
            }
        }
        if last.bottom > start { slices.append((start, last.bottom)) }
        return slices
    }

    /// Largest scale (up to fitting the paper's width) that needs at most `pages` pages.
    static func bestScale(rows: [PrintRow], width: CGFloat, pages: Int, across: CGFloat = contentSize.width) -> CGFloat {
        let widest = across / width
        if pack(rows: rows, scale: widest).count <= pages { return widest }
        var lo: CGFloat = 0.1, hi = widest
        for _ in 0..<30 {
            let mid = (lo + hi) / 2
            if pack(rows: rows, scale: mid).count <= pages { lo = mid } else { hi = mid }
        }
        return lo
    }
}

/// Renders HTML in a hidden web view, measures its rows, and turns it into a PDF.
final class PrintPDFMaker: NSObject, WKNavigationDelegate {
    private static var active: Set<PrintPDFMaker> = []

    private let window: NSWindow
    private let web: WKWebView
    private let completion: (Result<(pdf: Data, rows: [PrintRow], left: CGFloat, width: CGFloat), Error>) -> Void

    private let pageWidth: CGFloat
    fileprivate var requireRows = true

    private init(pageWidth: CGFloat, completion: @escaping (Result<(pdf: Data, rows: [PrintRow], left: CGFloat, width: CGFloat), Error>) -> Void) {
        // The Print view's width (wider than the email's phone breakpoint, so
        // the desktop layout is printed).
        self.pageWidth = pageWidth
        let frame = NSRect(x: 0, y: 0, width: pageWidth, height: 1200)
        web = WKWebView(frame: frame)
        window = NSWindow(contentRect: NSRect(x: -20000, y: -20000, width: pageWidth, height: 1200),
                          styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = web
        window.orderBack(nil)
        self.completion = completion
        super.init()
        web.navigationDelegate = self
    }

    static func render(html: String, pageWidth: CGFloat, requireRows: Bool = true, completion: @escaping (Result<(pdf: Data, rows: [PrintRow], left: CGFloat, width: CGFloat), Error>) -> Void) {
        let maker = PrintPDFMaker(pageWidth: pageWidth, completion: completion)
        maker.requireRows = requireRows
        active.insert(maker)
        maker.web.loadHTMLString(html, baseURL: nil)
    }

    private func finish(_ result: Result<(pdf: Data, rows: [PrintRow], left: CGFloat, width: CGFloat), Error>) {
        window.orderOut(nil)
        completion(result)
        PrintPDFMaker.active.remove(self)
    }

    private func fail(_ message: String) {
        finish(.failure(NSError(domain: "OutboxStudio", code: 40, userInfo: [NSLocalizedDescriptionKey: message])))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        waitForImages(tries: 0)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        fail("Couldn't lay out the email for printing: \(error.localizedDescription)")
    }

    /// Images (and web fonts) load after the page itself; give them up to ~15 s.
    private func waitForImages(tries: Int) {
        let js = "(document.fonts ? document.fonts.status === 'loaded' : true) && Array.prototype.every.call(document.images, function (i) { return i.complete; })"
        web.evaluateJavaScript(js) { [weak self] result, _ in
            guard let self else { return }
            if (result as? Bool) == true || tries > 60 { self.measure() }
            else { DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { self.waitForImages(tries: tries + 1) } }
        }
    }

    private func measure() {
        let js = """
        (function () {
          var y = window.scrollY;
          var rows = [];
          Array.prototype.forEach.call(document.querySelectorAll('table.eb-email-container'), function (t) {
            var r = t.getBoundingClientRect();
            if (r.height < 1) return;   // left out of the printed version
            rows.push([r.top + y, r.bottom + y, r.left, r.width, t.classList.contains('eb-page-break') ? 1 : 0]);
          });
          return JSON.stringify({ rows: rows, height: Math.ceil(document.documentElement.scrollHeight) });
        })()
        """
        web.evaluateJavaScript(js) { [weak self] result, _ in
            guard let self else { return }
            guard let text = result as? String, let data = text.data(using: .utf8),
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let raw = obj["rows"] as? [[Double]], let height = obj["height"] as? Double, !raw.isEmpty || !self.requireRows else {
                self.fail("There's nothing to print — the email is empty, or every row is left out of the printed version.")
                return
            }
            let rows = raw.map { PrintRow(top: CGFloat($0[0]), bottom: CGFloat($0[1]), breakBefore: ($0.count > 4 ? $0[4] : 0) > 0) }
            let left = CGFloat(raw.map { $0[2] }.min() ?? 0)
            let width = CGFloat(raw.map { $0[3] }.max() ?? Double(self.pageWidth))
            // Make the whole email "on screen" so the PDF holds all of it at once.
            self.web.setFrameSize(NSSize(width: self.pageWidth, height: max(1200, height)))
            self.window.setContentSize(NSSize(width: self.pageWidth, height: max(1200, height)))
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
                self.web.createPDF(configuration: WKPDFConfiguration()) { result in
                    switch result {
                    case .success(let pdf): self.finish(.success((pdf, rows, left, width)))
                    case .failure(let error): self.fail("Couldn't make the PDF: \(error.localizedDescription)")
                    }
                }
            }
        }
    }

    /// Places each slice of the tall one-page PDF onto its own Letter page.
    static func compose(source: Data, layout: PrintLayout, left: CGFloat, width: CGFloat) -> Data? {
        guard let provider = CGDataProvider(data: source as CFData),
              let doc = CGPDFDocument(provider), let page = doc.page(at: 1) else { return nil }
        let box = page.getBoxRect(.mediaBox)
        let out = NSMutableData()
        var media = CGRect(origin: .zero, size: PrintPaginator.pageSize)
        guard let consumer = CGDataConsumer(data: out as CFMutableData),
              let ctx = CGContext(consumer: consumer, mediaBox: &media, nil) else { return nil }
        let s = layout.scale
        let m = PrintPaginator.margin
        let colW = PrintPaginator.columnWidth(layout.columns)
        let topY = PrintPaginator.pageSize.height - m
        for p in 0..<layout.pageCount {
            ctx.beginPDFPage(nil)
            for c in 0..<layout.columns {
                let i = p * layout.columns + c
                guard i < layout.slices.count else { break }
                let (y0, y1) = layout.slices[i]
                let xOrigin = m + CGFloat(c) * (colW + PrintPaginator.columnGap) + (colW - width * s) / 2
                ctx.saveGState()
                ctx.clip(to: CGRect(x: xOrigin, y: topY - (y1 - y0) * s, width: width * s, height: (y1 - y0) * s))
                // Source PDF y runs up from the bottom of the tall page.
                ctx.translateBy(x: xOrigin - left * s, y: topY - s * (box.height - y0))
                ctx.scaleBy(x: s, y: s)
                ctx.drawPDFPage(page)
                ctx.restoreGState()
            }
            ctx.endPDFPage()
        }
        ctx.closePDF()
        return out as Data
    }
}

extension WebViewStore {
    /// File ▸ Export Print PDF: Letter paper, front and back when it fits.
    /// File ▸ Print…: the same pages as the Print PDF, sent to the Mac's print dialog.
    func printNewsletter() { exportPrintPDF(toPrinter: true) }

    func exportPrintPDF(toPrinter: Bool = false) {
        // The email with its print-only changes (from Print view) applied.
        webView.evaluateJavaScript("JSON.stringify({ html: window.ebExportHTML({ print: true }), settings: window.ebPrintSettings ? window.ebPrintSettings() : '{}' })") { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self else { return }
                guard let text = result as? String, let data = text.data(using: .utf8),
                      let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let html = obj["html"] as? String else {
                    self.lastError = "Couldn't export: \(error?.localizedDescription ?? "no HTML came back")"
                    return
                }
                let settings = (obj["settings"] as? String).flatMap { $0.data(using: .utf8) }
                    .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
                let actual = (settings["size"] as? String) == "actual"
                let pageWidth = CGFloat((settings["width"] as? Double) ?? 740)
                if (settings["layout"] as? String) == "free" {
                    // Free layout: the HTML is already one box per page, top to bottom.
                    let pages = max(1, (settings["pages"] as? Int) ?? 2)
                    let pageH = CGFloat((settings["pageHeight"] as? Double) ?? 979)
                    PrintPDFMaker.render(html: html, pageWidth: pageWidth, requireRows: false) { rendered in
                        DispatchQueue.main.async {
                            guard case .success(let r) = rendered else {
                                if case .failure(let e) = rendered { self.lastError = e.localizedDescription }
                                return
                            }
                            let layout = PrintLayout(scale: PrintPaginator.contentSize.width / pageWidth,
                                                     slices: (0..<pages).map { (CGFloat($0) * pageH, CGFloat($0 + 1) * pageH) })
                            self.savePrintPDF((r.pdf, r.rows, 0, pageWidth), layout, toPrinter: toPrinter)
                        }
                    }
                    return
                }
                PrintPDFMaker.render(html: html, pageWidth: pageWidth) { rendered in
                    DispatchQueue.main.async { self.finishPrintPDF(rendered, actualSize: actual, pageWidth: pageWidth, toPrinter: toPrinter) }
                }
            }
        }
    }

    private func finishPrintPDF(_ rendered: Result<(pdf: Data, rows: [PrintRow], left: CGFloat, width: CGFloat), Error>,
                                actualSize: Bool, pageWidth: CGFloat, toPrinter: Bool) {
        guard case .success(let r) = rendered else {
            if case .failure(let e) = rendered { lastError = e.localizedDescription }
            return
        }
        if actualSize {
            // Exactly as laid out in Print view: its width is the page's printable width.
            let s = PrintPaginator.contentSize.width / pageWidth
            savePrintPDF(r, PrintLayout(scale: s, slices: PrintPaginator.pack(rows: r.rows, scale: s)), toPrinter: toPrinter)
            return
        }
        let widest = PrintPaginator.contentSize.width / r.width
        // Front and back of one sheet: one column, or two side by side —
        // whichever prints the email larger.
        let single = PrintPaginator.layout(rows: r.rows, width: r.width, pages: 2, columns: 1)
        let double = PrintPaginator.layout(rows: r.rows, width: r.width, pages: 2, columns: 2)
        var layout = double.scale > single.scale * 1.05 ? double : single
        let readable: CGFloat = 0.45   // below this, 15px text prints smaller than ~7pt

        if layout.scale < readable {
            let roomy = PrintPaginator.layout(rows: r.rows, width: r.width, pages: 99, columns: 1)
            let alert = NSAlert()
            alert.messageText = "This newsletter is long for one sheet"
            alert.informativeText = "To fit on the front and back\(layout.columns == 2 ? " (in two columns)" : ""), everything would print at \(Int(layout.scale / widest * 100))% of full size, so small text gets hard to read. At full width it takes \(roomy.pageCount) pages."
            alert.addButton(withTitle: "Front & Back Anyway")
            alert.addButton(withTitle: "Use \(roomy.pageCount) Pages")
            alert.addButton(withTitle: "Cancel")
            switch alert.runModal() {
            case .alertFirstButtonReturn: break
            case .alertSecondButtonReturn: layout = roomy
            default: return
            }
        }

        savePrintPDF(r, layout, toPrinter: toPrinter)
    }

    private func savePrintPDF(_ r: (pdf: Data, rows: [PrintRow], left: CGFloat, width: CGFloat), _ layout: PrintLayout, toPrinter: Bool = false) {
        guard let pdf = PrintPDFMaker.compose(source: r.pdf, layout: layout, left: r.left, width: r.width) else {
            lastError = "Couldn't make the PDF."
            return
        }
        if toPrinter {
            sendToPrinter(pdf)
            return
        }
        let panel = NSSavePanel()
        panel.title = "Save Print PDF"
        let name = currentProjectURL?.deletingPathExtension().lastPathComponent ?? "Newsletter"
        panel.nameFieldStringValue = name + " - Print.pdf"
        panel.allowedContentTypes = [.pdf]
        panel.canCreateDirectories = true
        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            do {
                try pdf.write(to: url)
                NSWorkspace.shared.open(url)
            } catch {
                self.lastError = "Couldn't save the PDF: \(error.localizedDescription)"
            }
        }
    }

    /// The standard macOS print dialog (printer, copies, two-sided, paper…),
    /// on US Letter at 100% — the pages are already laid out to size.
    private func sendToPrinter(_ pdf: Data) {
        guard let doc = PDFDocument(data: pdf) else { lastError = "Couldn't prepare the pages for printing."; return }
        let info = NSPrintInfo.shared.copy() as! NSPrintInfo
        info.paperSize = PrintPaginator.pageSize
        info.orientation = .portrait
        info.topMargin = 0; info.bottomMargin = 0; info.leftMargin = 0; info.rightMargin = 0
        info.horizontalPagination = .fit
        info.verticalPagination = .automatic
        info.isHorizontallyCentered = true
        info.isVerticallyCentered = false
        info.jobDisposition = .spool
        guard let op = doc.printOperation(for: info, scalingMode: .pageScaleNone, autoRotate: false) else {
            lastError = "Couldn't open the print dialog."
            return
        }
        op.jobTitle = currentProjectURL?.deletingPathExtension().lastPathComponent ?? "Newsletter"
        op.showsPrintPanel = true
        op.showsProgressPanel = true
        op.printPanel.options.formUnion([.showsCopies, .showsPageRange, .showsPaperSize, .showsPreview])
        if let window = webView.window {
            op.runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
        } else {
            op.run()
        }
    }
}
