/**
 * Universal Document and Lesson Content Parser
 * Robustly extracts plain text from PPTX, PPT, DOCX, DOC, PDF, XLSX, XLS, CSV, JSON, TXT, MD, RTF, etc.
 */

import JSZip from "jszip";
import * as mammoth from "mammoth";

/**
 * Decodes XML character entities (&amp;, &lt;, &gt;, &quot;, &apos;, numeric &#123;, &#xAB;)
 */
function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      try {
        return String.fromCharCode(parseInt(code, 10));
      } catch {
        return "";
      }
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try {
        return String.fromCharCode(parseInt(hex, 16));
      } catch {
        return "";
      }
    });
}

/**
 * Extracts structured paragraph text from an XML string (PPTX / DOCX / OpenXML).
 */
function extractTextFromXml(xml: string): string {
  const paragraphs: string[] = [];

  // Match all paragraph elements (<a:p>, <w:p>, or <p>)
  const pMatches = xml.match(/<[a-zA-Z0-9:]*p[^>]*>([\s\S]*?)<\/[a-zA-Z0-9:]*p>/gi);

  if (pMatches && pMatches.length > 0) {
    for (const p of pMatches) {
      // Find all text tags (<a:t>, <w:t>, <t>) inside paragraph
      const tMatches = p.match(/<[a-zA-Z0-9:]*t[^>]*>([\s\S]*?)<\/[a-zA-Z0-9:]*t>/gi) || [];
      const line = tMatches
        .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, "").trim()))
        .filter(Boolean)
        .join(" ");

      if (line) {
        paragraphs.push(line);
      }
    }

    if (paragraphs.length > 0) {
      return paragraphs.join("\n");
    }
  }

  // Fallback: match any text run tags (<a:t>, <w:t>, <t>)
  const tMatches = xml.match(/<[a-zA-Z0-9:]*t[^>]*>([\s\S]*?)<\/[a-zA-Z0-9:]*t>/gi) || [];
  if (tMatches.length > 0) {
    return tMatches
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, "").trim()))
      .filter(Boolean)
      .join(" ");
  }

  // Last-resort fallback: strip all tags
  const stripped = decodeXmlEntities(xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  return stripped.length > 5 ? stripped : "";
}

function isAllCapsHeadingLine(s: string): boolean {
  const trimmed = s.trim();
  if (!trimmed || trimmed.length > 65) return false;
  if (!/\p{Lu}/u.test(trimmed)) return false;
  if (/\p{Ll}/u.test(trimmed)) return false;
  return true;
}

/**
 * Extracts text from a PPTX slide XML while skipping slide-number / footer placeholders,
 * keeping bottom-margin shapes from interrupting mid-slide content, and joining multi-line
 * ALL-CAPS titles within the same shape (e.g. "WHAT YOU" + "CAN LEARN").
 */
function extractTextFromPptxSlideXml(xml: string): string {
  const shapeBlocks = xml.match(/<p:sp\b[\s\S]*?<\/p:sp>|<p:graphicFrame\b[\s\S]*?<\/p:graphicFrame>/gi);
  if (!shapeBlocks || shapeBlocks.length === 0) {
    return extractTextFromXml(xml);
  }

  const mainLines: string[] = [];
  const bottomLines: string[] = [];

  for (const block of shapeBlocks) {
    // Skip slide number, footer, and date placeholders
    if (/<p:ph\b[^>]*\btype="(?:sldNum|ftr|dt)"/i.test(block)) {
      continue;
    }

    const offMatch = block.match(/<a:off\s+x="(-?\d+)"\s+y="(-?\d+)"/i);
    const y = offMatch ? parseInt(offMatch[2], 10) : 0;

    const rawText = extractTextFromXml(block);
    if (!rawText.trim()) continue;

    const rawParas = rawText
      .split("\n")
      .map((l) => l.replace(/\s+/g, " ").trim())
      .filter(Boolean);

    // Join consecutive ALL-CAPS lines within the same text box (e.g. wrapped slide title)
    const mergedParas: string[] = [];
    for (const p of rawParas) {
      const prev = mergedParas[mergedParas.length - 1];
      if (
        prev &&
        isAllCapsHeadingLine(prev) &&
        isAllCapsHeadingLine(p) &&
        prev.length + p.length <= 80 &&
        !prev.includes("|") &&
        !p.includes("|")
      ) {
        mergedParas[mergedParas.length - 1] = `${prev} ${p}`;
      } else {
        mergedParas.push(p);
      }
    }

    // Standard widescreen/4:3 slide height is ~6,858,000 EMUs; y >= 6,100,000 is bottom footer strip
    const target = y >= 6100000 ? bottomLines : mainLines;
    target.push(...mergedParas);
  }

  return [...mainLines, ...bottomLines].join("\n");
}

/**
 * Extracts text from PDF files using pdfjs-dist with a local worker and clean ASCII text fallback.
 */
async function extractTextFromPDF(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();

  try {
    // 1. Pre-load the legacy worker module (compatible with Node.js and all browsers)
    try {
      const workerMod = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
      if (typeof globalThis !== "undefined" && workerMod?.WorkerMessageHandler) {
        (globalThis as Record<string, unknown>).pdfjsWorker = {
          WorkerMessageHandler: workerMod.WorkerMessageHandler,
        };
      }
    } catch {
      // Fallback to static worker file in /public
    }

    // 2. Import legacy pdfjs-dist build (avoids ES2026 Uint8Array.toHex errors)
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
    if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    }

    const pdf = await pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      useSystemFonts: true,
      isEvalSupported: false,
    }).promise;
    let fullText = "";

    for (let i = 1; i <= Math.min(pdf.numPages, 80); i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      let lines = "";
      let lastY: number | null = null;
      let lastEndX: number | null = null;
      let lastHeight = 12;

      for (const rawItem of textContent.items) {
        if (!rawItem || typeof rawItem !== "object" || !("str" in rawItem)) continue;
        const item = rawItem as {
          str: unknown;
          hasEOL?: boolean;
          transform?: number[];
          width?: number;
          height?: number;
        };
        const str = String(item.str ?? "");
        const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
        const x = Array.isArray(item.transform) ? Number(item.transform[4]) : null;
        const h = Number(item.height) || (Array.isArray(item.transform) ? Math.abs(Number(item.transform[3])) : 0) || lastHeight;

        if (y !== null && lastY !== null) {
          const dy = Math.abs(y - lastY);
          if (dy > h * 2.2) {
            if (!lines.endsWith("\n\n")) {
              lines = lines.replace(/[ \t]*\n?$/, "\n\n");
            }
            lastEndX = null;
          } else if (dy > Math.max(2, h * 0.45)) {
            if (!lines.endsWith("\n")) {
              lines += "\n";
            }
            lastEndX = null;
          }
        }

        if (
          str &&
          x !== null &&
          lastEndX !== null &&
          !lines.endsWith("\n") &&
          !lines.endsWith(" ") &&
          !str.startsWith(" ") &&
          x - lastEndX > Math.max(1.5, h * 0.15)
        ) {
          lines += " ";
        }

        lines += str;

        if (item.hasEOL && !lines.endsWith("\n")) {
          lines += "\n";
          lastEndX = null;
        } else if (x !== null) {
          lastEndX = x + (Number(item.width) || 0);
        }

        if (y !== null && str.trim()) {
          lastY = y;
          lastHeight = h;
        }
      }

      const pageText = lines
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n[ \t]+/g, "\n")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      if (pageText) {
        fullText += pdf.numPages > 1 ? `--- Page ${i} ---\n${pageText}\n\n` : `${pageText}\n\n`;
      }
    }

    if (fullText.trim()) {
      return fullText.trim();
    }
  } catch (err) {
    console.warn("PDFjs extraction fallback to stream text parser:", err);
  }

  // Fallback: Extract readable text literals from PDF stream without binary garbage
  try {
    const raw = new TextDecoder("latin1").decode(new Uint8Array(arrayBuffer));
    const textChunks: string[] = [];

    // Extract text inside parentheses (...) common in uncompressed PDF text blocks
    const parenMatches = raw.match(/\(([^()\\]{3,200})\)/g);
    if (parenMatches) {
      for (const m of parenMatches) {
        const inner = m.slice(1, -1).trim();
        if (
          inner.length >= 3 &&
          /[a-zA-Z]{2,}/.test(inner) &&
          !/^(Type|Font|Page|Catalog|Outlines|Parent|Resources|ProcSet|MediaBox|Filter|FlateDecode|Length|Subtype|BaseFont|Encoding|WinAnsiEncoding|MacRomanEncoding|Creator|Producer|CreationDate|ModDate)/i.test(inner)
        ) {
          textChunks.push(inner);
        }
      }
    }

    if (textChunks.join(" ").trim().length > 30) {
      return textChunks.join(" ").replace(/\s+/g, " ").trim();
    }
  } catch {
    // ignore
  }

  // Final fallback: use file title as topic context rather than raw binary PDF bytes
  const cleanTitle = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim();
  return cleanTitle ? `Lesson Document Topic: ${cleanTitle}` : "";
}

/**
 * Extracts text from PPTX PowerPoint presentations (.pptx, .ppsx, .pptm).
 */
async function extractTextFromPPTX(file: File): Promise<string> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);

    const slideEntries: { name: string; slideNum: number; content: string }[] = [];
    const notesEntries: { name: string; slideNum: number; content: string }[] = [];
    const otherXmlEntries: { name: string; content: string }[] = [];

    const fileNames = Object.keys(zip.files);

    for (const rawName of fileNames) {
      const normalizedName = rawName.replace(/\\/g, "/").replace(/^\//, "");

      // Check for slide XML
      const slideMatch =
        normalizedName.match(/^ppt\/slides\/slide(\d+)\.xml$/i) ||
        normalizedName.match(/slides\/slide(\d+)\.xml$/i);

      if (slideMatch) {
        const slideNum = parseInt(slideMatch[1], 10) || 0;
        const xml = await zip.files[rawName].async("text");
        slideEntries.push({ name: normalizedName, slideNum, content: xml });
        continue;
      }

      // Check for notes slide XML
      const notesMatch =
        normalizedName.match(/^ppt\/notesSlides\/notesSlide(\d+)\.xml$/i) ||
        normalizedName.match(/notesSlides\/notesSlide(\d+)\.xml$/i);

      if (notesMatch) {
        const slideNum = parseInt(notesMatch[1], 10) || 0;
        const xml = await zip.files[rawName].async("text");
        notesEntries.push({ name: normalizedName, slideNum, content: xml });
        continue;
      }

      // Check for SmartArt, diagrams, or charts
      if (
        normalizedName.includes("diagrams/") ||
        normalizedName.includes("charts/") ||
        (normalizedName.startsWith("ppt/") && normalizedName.endsWith(".xml"))
      ) {
        // Exclude master / layout / theme boilerplate
        if (
          !normalizedName.includes("slideLayout") &&
          !normalizedName.includes("slideMaster") &&
          !normalizedName.includes("theme")
        ) {
          const xml = await zip.files[rawName].async("text");
          otherXmlEntries.push({ name: normalizedName, content: xml });
        }
      }
    }

    // Natural sort slides by slide number
    slideEntries.sort((a, b) => a.slideNum - b.slideNum);
    notesEntries.sort((a, b) => a.slideNum - b.slideNum);

    let fullText = "";

    // 1. Process Slide Content
    if (slideEntries.length > 0) {
      for (const slide of slideEntries) {
        const slideText = extractTextFromPptxSlideXml(slide.content);
        if (slideText.trim()) {
          fullText += `=== Slide ${slide.slideNum} ===\n${slideText.trim()}\n\n`;
        }
      }
    }

    // 2. Process Speaker Notes
    if (notesEntries.length > 0) {
      for (const notes of notesEntries) {
        const notesText = extractTextFromXml(notes.content);
        if (notesText.trim() && !notesText.includes("Slide " + notes.slideNum)) {
          fullText += `[Slide ${notes.slideNum} Speaker Notes]:\n${notesText.trim()}\n\n`;
        }
      }
    }

    // 3. Process diagrams / tables / extra XML if slide text is sparse
    if (fullText.trim().length < 50 && otherXmlEntries.length > 0) {
      for (const extra of otherXmlEntries) {
        const extraText = extractTextFromXml(extra.content);
        if (extraText.trim()) {
          fullText += `${extraText.trim()}\n\n`;
        }
      }
    }

    if (fullText.trim().length > 0) {
      return fullText.trim();
    }
  } catch (err) {
    console.warn("PPTX OpenXML extraction error, falling back to binary scanner:", err);
  }

  // Fallback for legacy .ppt or corrupted packages
  return extractTextFromBinaryOffice(await file.arrayBuffer());
}

/**
 * Extracts text from DOCX Word documents.
 */
async function extractTextFromDOCX(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();

  try {
    const result = await mammoth.extractRawText({ arrayBuffer });
    if (result.value && result.value.trim().length > 0) {
      return result.value.trim();
    }
  } catch (err) {
    console.warn("Mammoth DOCX extraction error, trying direct XML parser:", err);
  }

  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const docXml = zip.file("word/document.xml");
    if (docXml) {
      const xml = await docXml.async("text");
      const docText = extractTextFromXml(xml);
      if (docText.trim()) {
        return docText.trim();
      }
    }
  } catch (xmlErr) {
    console.warn("DOCX XML extraction fallback:", xmlErr);
  }

  return extractTextFromBinaryOffice(arrayBuffer);
}

/**
 * Extracts text from XLSX Excel spreadsheets.
 */
async function extractTextFromXLSX(file: File): Promise<string> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const sharedStringsFile = zip.file("xl/sharedStrings.xml");
    if (sharedStringsFile) {
      const xml = await sharedStringsFile.async("text");
      const extracted = extractTextFromXml(xml);
      if (extracted.trim()) {
        return extracted.trim();
      }
    }
  } catch (err) {
    console.warn("XLSX extraction fallback:", err);
  }

  return extractTextFromBinaryOffice(await file.arrayBuffer());
}

/**
 * Universal binary stream scanner for legacy binary Office formats (.ppt, .doc, .xls, etc.)
 */
function extractTextFromBinaryOffice(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const collectedStrings: string[] = [];

  // Try UTF-16LE decoding (standard for Microsoft Binary Compound Files)
  try {
    const utf16Decoder = new TextDecoder("utf-16le", { fatal: false });
    const text = utf16Decoder.decode(bytes);
    const matches = text.match(/[\w\s.,!?:;'"()\-_+=/\\$#%&*<>@{}]{4,}/g);
    if (matches) {
      const valid = matches
        .map((s) => s.trim())
        .filter((s) => s.length >= 4 && !/^[0-9a-fA-F_]+$/.test(s) && !s.includes("Microsoft"));
      if (valid.length > 0) {
        collectedStrings.push(...valid);
      }
    }
  } catch (e) {
    console.warn("Binary UTF-16 scan error:", e);
  }

  // Try UTF-8 / ASCII decoding
  try {
    const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
    const text = utf8Decoder.decode(bytes);
    const matches = text.match(/[\w\s.,!?:;'"()\-_+=/\\$#%&*<>@{}]{4,}/g);
    if (matches) {
      const valid = matches
        .map((s) => s.trim())
        .filter((s) => s.length >= 4 && !/^[0-9a-fA-F_]+$/.test(s) && !s.includes("Microsoft"));
      if (valid.length > 0) {
        collectedStrings.push(...valid);
      }
    }
  } catch (e) {
    console.warn("Binary UTF-8 scan error:", e);
  }

  const unique = Array.from(new Set(collectedStrings));
  return unique.join("\n");
}

/**
 * Master parser: Extracts text from ANY uploaded lesson/content file.
 */
export async function extractLessonText(file: File): Promise<string> {
  const fileName = file.name.toLowerCase();
  const extension = fileName.includes(".")
    ? fileName.slice(fileName.lastIndexOf("."))
    : "";

  // 1. PDF Documents
  if (extension === ".pdf" || file.type === "application/pdf") {
    return await extractTextFromPDF(file);
  }

  // 2. PowerPoint Presentations (.pptx, .ppt, .ppsx, .pptm, .potx)
  if (
    extension === ".pptx" ||
    extension === ".ppt" ||
    extension === ".ppsx" ||
    extension === ".pptm" ||
    extension === ".potx" ||
    file.type.includes("presentation") ||
    file.type.includes("powerpoint")
  ) {
    return await extractTextFromPPTX(file);
  }

  // 3. Word Documents (.docx, .doc, .dotx, .docm, .rtf)
  if (
    extension === ".docx" ||
    extension === ".doc" ||
    extension === ".dotx" ||
    extension === ".docm" ||
    file.type.includes("wordprocessingml") ||
    file.type.includes("msword")
  ) {
    return await extractTextFromDOCX(file);
  }

  // 4. Excel Spreadsheets (.xlsx, .xlsm, .xls)
  if (
    extension === ".xlsx" ||
    extension === ".xlsm" ||
    extension === ".xls" ||
    file.type.includes("spreadsheetml") ||
    file.type.includes("excel")
  ) {
    return await extractTextFromXLSX(file);
  }

  // 5. Plain Text, Markdown, CSV, JSON, HTML, XML, RTF, etc.
  if (
    [".txt", ".md", ".csv", ".json", ".rtf", ".html", ".xml", ".tsv", ".yaml", ".yml"].includes(
      extension
    ) ||
    file.type.startsWith("text/")
  ) {
    return await file.text();
  }

  // 6. Inspect magic bytes for ZIP archives (PPTX / DOCX / XLSX without extension)
  try {
    const slice = await file.slice(0, 4).arrayBuffer();
    const header = new Uint8Array(slice);
    // PK\x03\x04 (ZIP signature)
    if (header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04) {
      // Try PPTX first, then DOCX
      const pptxResult = await extractTextFromPPTX(file);
      if (pptxResult.trim()) return pptxResult;
      const docxResult = await extractTextFromDOCX(file);
      if (docxResult.trim()) return docxResult;
    }
  } catch {
    // Fall through to binary text scanner
  }

  // 7. General Binary Fallback
  return extractTextFromBinaryOffice(await file.arrayBuffer());
}

/**
 * Converts an uploaded lesson file into clean, student-readable text.
 * Returns an empty string when the file has no readable text (videos, images,
 * scanned PDFs, or binary formats that only produce garbage).
 */
export async function extractReadableLessonText(file: File): Promise<string> {
  const ext = file.name.toLowerCase().split(".").pop() || "";
  const mediaExts = ["mp4", "webm", "mov", "avi", "mkv", "mp3", "wav", "ogg", "m4a", "png", "jpg", "jpeg", "gif", "webp", "svg", "key"];
  if (
    mediaExts.includes(ext) ||
    file.type.startsWith("video/") ||
    file.type.startsWith("audio/") ||
    file.type.startsWith("image/")
  ) {
    return "";
  }

  let text = "";
  try {
    text = await extractLessonText(file);
  } catch (err) {
    console.warn("Lesson text extraction failed:", err);
    return "";
  }

  // Parser fallback placeholder (e.g. scanned / image-only PDF) is not reading material
  if (/^Lesson Document Topic:/i.test(text.trim())) return "";

  const cleaned = text
    .replace(/\u0000/g, "") // Postgres TEXT cannot store NUL bytes
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleaned.length < 20) return "";

  // Reject output that is mostly non-letters (binary noise from legacy formats)
  const letters = (cleaned.match(/\p{L}/gu) || []).length;
  if (letters / cleaned.length < 0.5) return "";

  return formatReadableLessonText(cleaned);
}

const TRAILING_CONNECTOR_RE =
  /\b(?:and|or|nor|but|of|to|in|on|at|for|with|from|by|as|into|onto|across|between|through|without|within|before|after|under|over|about|around|the|a|an|that|which|who|whom|whose|how|why|when|where|whether|is|are|was|were|be|been|being|can|could|should|would|may|might|must|will|not|just|vs\.?)$/i;

function reflowSectionLines(rawLines: string[], sectionNum: number | null): string {
  // 1. Collapse accidental blank lines inside mid-sentence wraps
  const compact: string[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].replace(/[ \t]+/g, " ").trim();
    if (!line) {
      const prev = compact[compact.length - 1] || "";
      let nextNonEmpty = "";
      for (let j = i + 1; j < rawLines.length; j++) {
        const cand = rawLines[j].trim();
        if (cand) {
          nextNonEmpty = cand;
          break;
        }
      }
      // Skip blank line if previous line clearly continues onto a lowercase continuation line
      if (
        prev &&
        nextNonEmpty &&
        !/[.!?:;"”')\]—]$/.test(prev) &&
        /^[a-z]/.test(nextNonEmpty)
      ) {
        continue;
      }
      if (compact.length > 0 && compact[compact.length - 1] !== "") {
        compact.push("");
      }
      continue;
    }

    // Strip standalone page/slide number lines (e.g. "2", "Page 2", "2 / 20")
    const pageNumMatch = line.match(/^(?:page\s*)?0?(\d{1,3})(?:\s*(?:of|\/)\s*\d{1,3})?$/i);
    if (pageNumMatch) {
      const n = parseInt(pageNumMatch[1], 10);
      const isEdge = compact.filter(Boolean).length === 0 || i >= rawLines.length - 2;
      if ((sectionNum !== null && n === sectionNum) || (/^page\s+\d+$/i.test(line)) || isEdge) {
        // Only strip if it's NOT followed by an item sentence (standalone list badge)
        const nextLine = (rawLines[i + 1] || "").trim();
        const looksLikeListBadge =
          !/^page\s/i.test(line) &&
          n >= 1 &&
          n <= 20 &&
          Boolean(nextLine) &&
          !/^(?:===|---)/.test(nextLine) &&
          !(sectionNum !== null && n === sectionNum && i >= rawLines.length - 2);
        if (!looksLikeListBadge) {
          continue;
        }
      }
    }

    compact.push(line);
  }

  // 2. Merge standalone list numbers ("1", "01") and bullet glyphs ("•") with following item text
  const listMerged: string[] = [];
  for (let i = 0; i < compact.length; i++) {
    const cur = compact[i];
    if (!cur) {
      listMerged.push("");
      continue;
    }

    const numBadge = cur.match(/^0?(\d{1,2})[.)]?$/);
    if (numBadge) {
      const num = parseInt(numBadge[1], 10);
      const next1 = compact[i + 1] || "";
      const next2 = compact[i + 2] || "";
      if (next1 && !/^0?\d{1,2}[.)]?$/.test(next1) && !isAllCapsHeadingLine(next1)) {
        // Check for two-part card item: short title + subtitle/description (e.g. "01" + "Why This Is a UX Issue" + "Integration quality...")
        if (
          next2 &&
          next1.length <= 48 &&
          !/[.!?]$/.test(next1) &&
          !TRAILING_CONNECTOR_RE.test(next1) &&
          !/^0?\d{1,2}[.)]?$/.test(next2) &&
          !/^[•▪▸◦–-]/.test(next2) &&
          !isAllCapsHeadingLine(next2) &&
          /^[A-Z]/.test(next2)
        ) {
          listMerged.push(`${num}. ${next1} — ${next2}`);
          i += 2;
          continue;
        }
        listMerged.push(`${num}. ${next1}`);
        i += 1;
        continue;
      }
    }

    if (/^[•▪▸◦‣]$/.test(cur) && compact[i + 1]) {
      listMerged.push(`• ${compact[i + 1]}`);
      i += 1;
      continue;
    }

    // Normalize leading bullet characters to "• "
    if (/^[•▪▸◦‣]\s*/.test(cur)) {
      listMerged.push(`• ${cur.replace(/^[•▪▸◦‣]\s*/, "")}`);
      continue;
    }

    listMerged.push(cur);
  }

  // 3. Reflow wrapped headings, wrapped bullet items, and wrapped prose sentences
  const reflowed: string[] = [];
  for (let i = 0; i < listMerged.length; i++) {
    const cur = listMerged[i];
    if (!cur) {
      if (reflowed.length > 0 && reflowed[reflowed.length - 1] !== "") {
        reflowed.push("");
      }
      continue;
    }

    if (reflowed.length === 0 || reflowed[reflowed.length - 1] === "") {
      reflowed.push(cur);
      continue;
    }

    const prev = reflowed[reflowed.length - 1];

    // Never merge two distinct list items
    if (/^(?:\d+\.\s+|•\s+|-\s+)/.test(cur)) {
      reflowed.push(cur);
      continue;
    }

    // Join wrapped ALL-CAPS heading lines only when the first line ends with a connector word
    // (same-shape multi-line ALL-CAPS titles are already joined in PPTX XML extraction)
    if (
      isAllCapsHeadingLine(prev) &&
      isAllCapsHeadingLine(cur) &&
      !/^(?:CHAPTER|MODULE|UNIT|PART)\s+\d+$/i.test(prev) &&
      !/^(?:CHAPTER|MODULE|UNIT|PART)\s+\d+$/i.test(cur) &&
      !prev.includes("|") &&
      !cur.includes("|") &&
      TRAILING_CONNECTOR_RE.test(prev) &&
      prev.length + cur.length <= 85
    ) {
      reflowed[reflowed.length - 1] = `${prev} ${cur}`;
      continue;
    }

    // Do not merge an ALL-CAPS heading with normal body text
    if (isAllCapsHeadingLine(prev) || isAllCapsHeadingLine(cur)) {
      reflowed.push(cur);
      continue;
    }

    // Hyphenated word wrap (e.g. "well-\nbeing" -> "well-being")
    if (/[a-z]-\s*$/.test(prev) && /^[a-z]/.test(cur)) {
      reflowed[reflowed.length - 1] = `${prev.replace(/-\s*$/, "-")}${cur}`;
      continue;
    }

    // Wrapped bullet / numbered item continuation
    if (
      /^(?:\d+\.\s+|•\s+)/.test(prev) &&
      !/[.!?]$/.test(prev) &&
      (/^[a-z("“']/.test(cur) || TRAILING_CONNECTOR_RE.test(prev) || /[,;—–-]$/.test(prev))
    ) {
      reflowed[reflowed.length - 1] = `${prev} ${cur}`;
      continue;
    }

    // Wrapped prose sentence or wrapped multi-line Title-Case heading
    const prevEndsSentence = /[.!?:;"”')]$/.test(prev) && !/\bvs\.$/i.test(prev);
    const nextStartsLower = /^[a-z("“'—–]/.test(cur);
    const prevHasConnector = TRAILING_CONNECTOR_RE.test(prev) || /[,;—–]$/.test(prev);
    const bothLookLikeWrappedTitle =
      !prevEndsSentence &&
      !/^(?:\d+\.\s+|•\s+)/.test(prev) &&
      prev.length <= 42 &&
      cur.length <= 36 &&
      !/[.!?]$/.test(cur) &&
      (prevHasConnector || /^(?:That|Which|Who|How|Why|When|Where|In|Of|To|For|With|On|At|And|Or)\b/.test(cur));

    if ((!prevEndsSentence && (nextStartsLower || prevHasConnector)) || bothLookLikeWrappedTitle) {
      reflowed[reflowed.length - 1] = `${prev} ${cur}`;
      continue;
    }

    reflowed.push(cur);
  }

  return reflowed
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Cleans up raw extracted document/slide text into structured, easy-to-read lesson prose:
 * - Removes repeated running headers/footers across pages/slides
 * - Strips standalone slide/page numbers
 * - Joins standalone badge numbers ("1", "01") with their item text
 * - Reflows mid-sentence line wraps while keeping headings and list items crisp
 */
export function formatReadableLessonText(rawText: string): string {
  const normalized = rawText.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return "";

  const sectionRegex = /^(?:---\s*Page\s+(\d+)\s*---|===\s*Slide\s+(\d+)\s*===)\s*$/gim;
  const matches = Array.from(normalized.matchAll(sectionRegex));

  if (matches.length === 0) {
    return reflowSectionLines(normalized.split("\n"), null);
  }

  const sections: { header: string; num: number; lines: string[] }[] = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
    const num = parseInt(m[1] || m[2] || String(i + 1), 10);
    const kind = m[1] ? "Page" : "Slide";
    const header = kind === "Page" ? `--- Page ${num} ---` : `=== Slide ${num} ===`;
    const bodyLines = normalized
      .slice(start, end)
      .split("\n")
      .map((l) => l.trim());
    sections.push({ header, num, lines: bodyLines });
  }

  // Identify running headers/footers that repeat identically across >= 3 sections
  const lineSectionCounts = new Map<string, number>();
  if (sections.length >= 3) {
    for (const sec of sections) {
      const uniqueInSec = new Set(
        sec.lines
          .map((l) => l.replace(/\s+/g, " ").trim().toLowerCase())
          .filter((l) => l.length >= 4)
      );
      for (const key of uniqueInSec) {
        lineSectionCounts.set(key, (lineSectionCounts.get(key) || 0) + 1);
      }
    }
  }

  const repeatThreshold = Math.max(3, Math.ceil(sections.length * 0.35));
  const seenChapterLabels = new Set<string>();

  const formattedSections: string[] = [];
  for (const sec of sections) {
    const filteredLines = sec.lines.filter((line) => {
      const key = line.replace(/\s+/g, " ").trim().toLowerCase();
      if (!key) return true;
      // Only show a chapter/module/unit label the first time it appears
      if (/^(?:chapter|module|unit|part)\s+\d+$/i.test(key)) {
        if (seenChapterLabels.has(key)) return false;
        seenChapterLabels.add(key);
        return true;
      }
      const count = lineSectionCounts.get(key) || 0;
      if (count >= repeatThreshold) {
        return false;
      }
      return true;
    });

    const cleanedBody = reflowSectionLines(filteredLines, sec.num);
    if (cleanedBody) {
      formattedSections.push(`${sec.header}\n${cleanedBody}`);
    }
  }

  return formattedSections.join("\n\n").trim();
}
