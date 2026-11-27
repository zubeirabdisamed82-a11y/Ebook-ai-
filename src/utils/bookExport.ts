import type { BookRecord } from '../types';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'ebook-ai-book'
  );
}

export function countWordsInText(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export function countBookWords(book: Pick<BookRecord, 'chapters'>): number {
  return book.chapters.reduce((sum, ch) => sum + countWordsInText(ch.content || ''), 0);
}

/**
 * Safely converts manuscript Markdown into escaped XHTML / HTML blocks
 * without executing any raw HTML embedded by user or AI text.
 */
export function renderMarkdownToHtml(markdown: string, xhtml = false): string {
  const inlineFormat = (raw: string): string => {
    let s = escapeXml(raw);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*(.+?)\*/g, '<em>$1</em>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    return s;
  };

  const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let listType: 'ul' | 'ol' | null = null;

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }

    if (line.startsWith('### ')) {
      closeList();
      out.push(`<h3>${inlineFormat(line.slice(4))}</h3>`);
      continue;
    }
    if (line.startsWith('## ')) {
      closeList();
      out.push(`<h2>${inlineFormat(line.slice(3))}</h2>`);
      continue;
    }
    if (line.startsWith('# ')) {
      closeList();
      out.push(`<h2>${inlineFormat(line.slice(2))}</h2>`);
      continue;
    }

    if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
      if (listType !== 'ul') {
        closeList();
        out.push('<ul>');
        listType = 'ul';
      }
      const checked = line.startsWith('- [x] ');
      const box = checked ? '&#9745;' : '&#9744;';
      out.push(`<li>${box} ${inlineFormat(line.slice(6))}</li>`);
      continue;
    }

    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (listType !== 'ul') {
        closeList();
        out.push('<ul>');
        listType = 'ul';
      }
      out.push(`<li>${inlineFormat(line.slice(2))}</li>`);
      continue;
    }

    const numMatch = line.match(/^\d+\.\s+(.*)$/);
    if (numMatch) {
      if (listType !== 'ol') {
        closeList();
        out.push('<ol>');
        listType = 'ol';
      }
      out.push(`<li>${inlineFormat(numMatch[1])}</li>`);
      continue;
    }

    if (line.startsWith('> ')) {
      closeList();
      out.push(`<blockquote><p>${inlineFormat(line.slice(2))}</p></blockquote>`);
      continue;
    }

    if (line.startsWith('[Illustration Note:') || line.startsWith('[Line-Art')) {
      closeList();
      out.push(`<div class="visual-note">${inlineFormat(line)}</div>`);
      continue;
    }

    if (line === '---' || line === '***') {
      closeList();
      out.push(xhtml ? '<hr />' : '<hr>');
      continue;
    }

    closeList();
    out.push(`<p>${inlineFormat(line)}</p>`);
  }

  closeList();
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// Minimal Pure-TypeScript CRC32 + Uncompressed ZIP Archive Builder (Store mode)
// Enables real valid .epub and .docx archives in the browser with 0 deps.
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

function buildZipBlob(entries: ZipEntryInput[], mimeType: string): Blob {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Store (uncompressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localChunks.push(localHeader, data);
    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localChunks.map((u) => new Uint8Array(u).buffer),
    ...centralChunks.map((u) => new Uint8Array(u).buffer),
    new Uint8Array(endRecord).buffer,
  ];
  return new Blob(blobParts, { type: mimeType });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBookAsMarkdown(book: BookRecord): void {
  const subtitle = book.blueprint?.subtitle?.trim();
  const summary = book.blueprint?.summary?.trim();
  const tocLines = book.chapters.map((ch, idx) => `${idx + 1}. ${ch.title}`);

  const markdown = [
    `# ${book.title.trim() || 'Untitled Book'}`,
    subtitle ? `*${subtitle}*` : '',
    '',
    summary ? `> ${summary}` : '',
    summary ? '' : '',
    '## Table of Contents',
    ...tocLines,
    '',
    '---',
    '',
    ...book.chapters.flatMap((ch) => [
      `## ${ch.title}`,
      '',
      ch.visualPrompt ? `*[Illustration Direction: ${ch.visualPrompt}]*\n` : '',
      ch.content || '',
      '',
    ]),
  ]
    .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
    .join('\n');

  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(book.title)}.md`);
}

export function exportBookAsEpub(book: BookRecord): void {
  const encoder = new TextEncoder();
  const uuid = `ebook-ai-${book.id || Date.now()}`;
  const cleanTitle = escapeXml(book.title.trim() || 'Untitled Book');
  const subtitle = book.blueprint?.subtitle ? escapeXml(book.blueprint.subtitle) : '';
  const summary = book.blueprint?.summary ? escapeXml(book.blueprint.summary) : '';

  const mimetype = 'application/epub+zip';
  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

  const stylesCss = `body { font-family: Georgia, "Times New Roman", serif; line-height: 1.65; color: #111; margin: 1.5em; }
h1, h2, h3 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.25; color: #0a0a0a; }
h1 { font-size: 2em; margin-bottom: 0.4em; }
h2 { font-size: 1.45em; margin-top: 1.4em; margin-bottom: 0.6em; }
h3 { font-size: 1.12em; margin-top: 1.2em; margin-bottom: 0.4em; }
p { margin: 0 0 0.9em 0; text-align: justify; }
blockquote { border-left: 3px solid #ccc; margin: 1em 0; padding-left: 1em; color: #444; font-style: italic; }
.visual-note { border: 1px dashed #aaa; padding: 0.75em; margin: 1em 0; font-size: 0.9em; color: #333; background: #fafafa; }
.subtitle { color: #555; font-size: 1.15em; margin-bottom: 1.5em; }
`;

  const titleXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head>
  <title>${cleanTitle}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <section>
    <p><strong>${escapeXml(book.bookType || 'Ebook')}</strong></p>
    <h1>${cleanTitle}</h1>
    ${subtitle ? `<p class="subtitle">${subtitle}</p>` : ''}
    ${summary ? `<blockquote><p>${summary}</p></blockquote>` : ''}
  </section>
</body>
</html>`;

  const chapterFiles = book.chapters.map((ch, idx) => {
    const fileId = `ch${idx + 1}`;
    const fileName = `chapter-${idx + 1}.xhtml`;
    const bodyHtml = renderMarkdownToHtml(ch.content || '', true);
    const visualBlock = ch.visualPrompt
      ? `<div class="visual-note"><strong>Visual Direction:</strong> ${escapeXml(ch.visualPrompt)}</div>`
      : '';
    const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en">
<head>
  <title>${escapeXml(ch.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <section>
    <h2>${escapeXml(ch.title)}</h2>
    ${visualBlock}
    ${bodyHtml || '<p>(Draft chapter)</p>'}
  </section>
</body>
</html>`;
    return { fileId, fileName, title: ch.title, xhtml };
  });

  const navXhtml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en">
<head>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="styles.css" />
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h2>Table of Contents</h2>
    <ol>
      <li><a href="title.xhtml">${cleanTitle}</a></li>
      ${chapterFiles.map((c) => `<li><a href="${c.fileName}">${escapeXml(c.title)}</a></li>`).join('\n      ')}
    </ol>
  </nav>
</body>
</html>`;

  const tocNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${uuid}"/>
    <meta name="dtb:depth" content="1"/>
  </head>
  <docTitle><text>${cleanTitle}</text></docTitle>
  <navMap>
    <navPoint id="nav-title" playOrder="1">
      <navLabel><text>${cleanTitle}</text></navLabel>
      <content src="title.xhtml"/>
    </navPoint>
    ${chapterFiles
      .map(
        (c, i) => `<navPoint id="nav-${c.fileId}" playOrder="${i + 2}">
      <navLabel><text>${escapeXml(c.title)}</text></navLabel>
      <content src="${c.fileName}"/>
    </navPoint>`,
      )
      .join('\n    ')}
  </navMap>
</ncx>`;

  const packageOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${uuid}</dc:identifier>
    <dc:title>${cleanTitle}</dc:title>
    <dc:language>en</dc:language>
    <dc:creator>Ebook AI</dc:creator>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    <item id="css" href="styles.css" media-type="text/css"/>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="titlepage" href="title.xhtml" media-type="application/xhtml+xml"/>
    ${chapterFiles
      .map((c) => `<item id="${c.fileId}" href="${c.fileName}" media-type="application/xhtml+xml"/>`)
      .join('\n    ')}
  </manifest>
  <spine toc="ncx">
    <itemref idref="titlepage"/>
    <itemref idref="nav"/>
    ${chapterFiles.map((c) => `<itemref idref="${c.fileId}"/>`).join('\n    ')}
  </spine>
</package>`;

  const entries: ZipEntryInput[] = [
    { name: 'mimetype', data: encoder.encode(mimetype) },
    { name: 'META-INF/container.xml', data: encoder.encode(containerXml) },
    { name: 'OEBPS/styles.css', data: encoder.encode(stylesCss) },
    { name: 'OEBPS/title.xhtml', data: encoder.encode(titleXhtml) },
    { name: 'OEBPS/nav.xhtml', data: encoder.encode(navXhtml) },
    { name: 'OEBPS/toc.ncx', data: encoder.encode(tocNcx) },
    { name: 'OEBPS/package.opf', data: encoder.encode(packageOpf) },
    ...chapterFiles.map((c) => ({
      name: `OEBPS/${c.fileName}`,
      data: encoder.encode(c.xhtml),
    })),
  ];

  const blob = buildZipBlob(entries, 'application/epub+zip');
  triggerBlobDownload(blob, `${sanitizeFilename(book.title)}.epub`);
}

export function exportBookAsDocx(book: BookRecord): void {
  const encoder = new TextEncoder();

  const makeParagraph = (text: string, opts?: { bold?: boolean; sizeHalfPt?: number; spaceAfter?: number; pageBreakBefore?: boolean }) => {
    const clean = escapeXml(text);
    const sz = opts?.sizeHalfPt ? `<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>` : '<w:sz w:val="22"/><w:szCs w:val="22"/>';
    const b = opts?.bold ? '<w:b/>' : '';
    const pb = opts?.pageBreakBefore ? '<w:pageBreakBefore/>' : '';
    const spacing = `<w:spacing w:after="${opts?.spaceAfter ?? 160}" w:line="276" w:lineRule="auto"/>`;
    return `<w:p><w:pPr>${pb}${spacing}</w:pPr><w:r><w:rPr>${b}${sz}</w:rPr><w:t xml:space="preserve">${clean}</w:t></w:r></w:p>`;
  };

  const docParagraphs: string[] = [];
  docParagraphs.push(makeParagraph(book.title.trim() || 'Untitled Book', { bold: true, sizeHalfPt: 48, spaceAfter: 180 }));
  if (book.blueprint?.subtitle) {
    docParagraphs.push(makeParagraph(book.blueprint.subtitle, { sizeHalfPt: 28, spaceAfter: 240 }));
  }
  if (book.blueprint?.summary) {
    docParagraphs.push(makeParagraph(book.blueprint.summary, { sizeHalfPt: 22, spaceAfter: 320 }));
  }

  for (let i = 0; i < book.chapters.length; i++) {
    const ch = book.chapters[i];
    docParagraphs.push(
      makeParagraph(ch.title, {
        bold: true,
        sizeHalfPt: 34,
        spaceAfter: 200,
        pageBreakBefore: true,
      }),
    );
    if (ch.visualPrompt) {
      docParagraphs.push(makeParagraph(`[Illustration Note: ${ch.visualPrompt}]`, { sizeHalfPt: 20, spaceAfter: 180 }));
    }
    const rawLines = (ch.content || '').replace(/\r\n/g, '\n').split('\n');
    for (const line of rawLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('### ')) {
        docParagraphs.push(makeParagraph(trimmed.slice(4), { bold: true, sizeHalfPt: 26, spaceAfter: 140 }));
      } else if (trimmed.startsWith('## ')) {
        docParagraphs.push(makeParagraph(trimmed.slice(3), { bold: true, sizeHalfPt: 30, spaceAfter: 160 }));
      } else {
        docParagraphs.push(makeParagraph(trimmed.replace(/\*\*/g, ''), { sizeHalfPt: 22, spaceAfter: 160 }));
      }
    }
  }

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${docParagraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const blob = buildZipBlob(
    [
      { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
      { name: '_rels/.rels', data: encoder.encode(rels) },
      { name: 'word/document.xml', data: encoder.encode(documentXml) },
    ],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  triggerBlobDownload(blob, `${sanitizeFilename(book.title)}.docx`);
}

export function printBookAsPdf(book: BookRecord): void {
  const trim = book.blueprint?.trimSize ?? '6x9';
  const pageRule =
    trim === '8.5x11'
      ? '@page { size: 8.5in 11in; margin: 0.9in; }'
      : trim === 'A4'
        ? '@page { size: A4; margin: 22mm; }'
        : '@page { size: 6in 9in; margin: 0.8in 0.75in; }';

  const cleanTitle = escapeXml(book.title.trim() || 'Untitled Book');
  const subtitle = book.blueprint?.subtitle ? escapeXml(book.blueprint.subtitle) : '';
  const summary = book.blueprint?.summary ? escapeXml(book.blueprint.summary) : '';

  const chaptersHtml = book.chapters
    .map(
      (ch, idx) => `
    <article class="chapter">
      <div class="chapter-num">Chapter ${idx + 1}</div>
      <h2>${escapeXml(ch.title)}</h2>
      ${
        ch.visualPrompt
          ? `<div class="visual-note"><strong>Visual Direction:</strong> ${escapeXml(ch.visualPrompt)}</div>`
          : ''
      }
      <div class="prose">${renderMarkdownToHtml(ch.content || '', false) || '<p>(Draft chapter)</p>'}</div>
    </article>`,
    )
    .join('\n');

  const tocHtml = book.chapters
    .map((ch, idx) => `<li><span class="toc-num">${idx + 1}.</span> ${escapeXml(ch.title)}</li>`)
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${cleanTitle}</title>
  <style>
    ${pageRule}
    body { font-family: Georgia, "Times New Roman", serif; color: #0a0a0a; line-height: 1.72; font-size: 11.5pt; margin: 0; }
    .title-page { min-height: 82vh; display: flex; flex-direction: column; justify-content: center; page-break-after: always; }
    .book-type { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #666; }
    h1 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 28pt; line-height: 1.15; margin: 12px 0 8px 0; }
    .subtitle { font-size: 13pt; color: #444; margin: 0 0 24px 0; }
    .summary { border-left: 3px solid #0a0a0a; padding-left: 14px; color: #333; max-width: 480px; }
    .toc-page { page-break-after: always; }
    .toc-page h2 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 16pt; margin-bottom: 16px; }
    .toc-list { list-style: none; padding: 0; margin: 0; }
    .toc-list li { padding: 7px 0; border-bottom: 1px solid #ececec; font-size: 11pt; }
    .toc-num { font-weight: 700; margin-right: 8px; }
    .chapter { page-break-before: always; }
    .chapter-num { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 9pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #6b6b6b; }
    .chapter h2 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 19pt; margin: 6px 0 18px 0; line-height: 1.22; }
    .chapter h3 { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 12.5pt; margin: 18px 0 8px 0; }
    .prose p { margin: 0 0 11pt 0; text-align: justify; }
    .prose blockquote { border-left: 2.5px solid #999; margin: 12pt 0; padding-left: 12pt; font-style: italic; color: #333; }
    .visual-note { border: 1px dashed #aaa; padding: 10px 12px; margin-bottom: 14px; font-size: 9.5pt; color: #333; background: #fafafa; }
  </style>
</head>
<body>
  <section class="title-page">
    <div class="book-type">${escapeXml(book.bookType || 'Ebook')} · Ebook AI</div>
    <h1>${cleanTitle}</h1>
    ${subtitle ? `<p class="subtitle">${subtitle}</p>` : ''}
    ${summary ? `<p class="summary">${summary}</p>` : ''}
  </section>
  <section class="toc-page">
    <h2>Table of Contents</h2>
    <ol class="toc-list">${tocHtml}</ol>
  </section>
  ${chaptersHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  };
  iframe.srcdoc = html;
}
