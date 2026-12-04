import JSZip from 'jszip';
import mammoth from 'mammoth';
import { cleanVietnameseDiacritics } from './routes.js';

/**
 * Advanced DOCX to HTML Converter
 * Preserves text alignment (center, right, justify), font sizes, font families,
 * bold, italic, underline, indents, line spacing, tables with accurate column
 * widths (tblGrid + tcW + gridSpan + dxa/pct/auto), borders, tabs, and images.
 */
export async function convertDocxToFormattedHtml(buffer) {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docXmlFile = zip.file('word/document.xml');
    if (!docXmlFile) {
      throw new Error('Không tìm thấy word/document.xml trong file docx');
    }

    const docXml = await docXmlFile.async('string');

    // Load default font size from word/styles.xml if available
    let defaultFontSizePt = 13;
    const stylesFile = zip.file('word/styles.xml');
    if (stylesFile) {
      try {
        const stylesXml = await stylesFile.async('string');
        const docDefaultsMatch = stylesXml.match(/<w:docDefaults[\s>]([\s\S]*?)<\/w:docDefaults>/);
        if (docDefaultsMatch) {
          const szMatch = docDefaultsMatch[1].match(/<w:sz[^>]*w:val="([^"]+)"/);
          if (szMatch) {
            const parsedSz = parseInt(szMatch[1], 10) / 2;
            if (!Number.isNaN(parsedSz) && parsedSz >= 8 && parsedSz <= 72) {
              defaultFontSizePt = parsedSz;
            }
          }
        }
      } catch {
        // Ignore styles.xml parse errors and use default 13pt
      }
    }

    // Load relationships for images
    const relsFile = zip.file('word/_rels/document.xml.rels');
    const imageMap = {};
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relMatches = relsXml.match(/<Relationship[^>]+>/g) || [];
      for (const rel of relMatches) {
        const idMatch = rel.match(/Id="([^"]+)"/);
        const typeMatch = rel.match(/Type="([^"]+)"/);
        const targetMatch = rel.match(/Target="([^"]+)"/);
        if (idMatch && typeMatch && targetMatch && typeMatch[1].includes('/image')) {
          const rId = idMatch[1];
          let target = targetMatch[1];
          if (target.startsWith('/')) target = target.slice(1);
          if (!target.startsWith('word/')) target = 'word/' + target;

          const imgFile = zip.file(target);
          if (imgFile) {
            const imgData = await imgFile.async('base64');
            const ext = target.split('.').pop().toLowerCase();
            const mimeType = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png';
            imageMap[rId] = `data:${mimeType};base64,${imgData}`;
          }
        }
      }
    }

    // Extract body
    const bodyMatch = docXml.match(/<w:body[\s>]([\s\S]*?)<\/w:body>/);
    if (!bodyMatch) {
      throw new Error('Thẻ w:body không tồn tại trong tài liệu');
    }
    const bodyContent = bodyMatch[1];

    // Tokenize top-level w:p and w:tbl in exact sequential order (supports nested tables)
    const elements = extractTopLevelBlockElements(bodyContent);

    const htmlParts = [];
    const rawTextParts = [];

    for (const el of elements) {
      if (el.type === 'p') {
        const { html, text } = parseParagraph(el.xml, imageMap, defaultFontSizePt);
        if (html !== null) htmlParts.push(html);
        if (text) rawTextParts.push(text);
      } else if (el.type === 'tbl') {
        const { html, text } = parseTable(el.xml, imageMap, defaultFontSizePt);
        if (html !== null) htmlParts.push(html);
        if (text) rawTextParts.push(text);
      }
    }

    let finalHtml = htmlParts.join('\n');

    // Lọc sạch triệt để mọi thẻ Word XML thừa nếu có
    finalHtml = finalHtml
      .replace(/&lt;\/?w:[^&]+&gt;/gi, '')
      .replace(/<\/?w:[^>]+>/gi, '');

    finalHtml = cleanVietnameseDiacritics(finalHtml);
    const finalRawText = cleanVietnameseDiacritics(rawTextParts.join('\n'));

    return {
      contentHtml: finalHtml,
      rawText: finalRawText,
      messages: [],
    };
  } catch (err) {
    console.warn('[DocxParser] Chuyển đổi nâng cao gặp lỗi, chuyển sang mammoth dự phòng:', err.message);
    const [htmlResult, textResult] = await Promise.all([
      mammoth.convertToHtml({ buffer }),
      mammoth.extractRawText({ buffer }),
    ]);
    return {
      contentHtml: cleanVietnameseDiacritics(htmlResult.value),
      rawText: cleanVietnameseDiacritics(textResult.value),
      messages: htmlResult.messages,
    };
  }
}

/**
 * Extract top-level <w:p> and <w:tbl> elements cleanly, handling nested tables/paragraphs.
 */
function extractTopLevelBlockElements(xml) {
  const results = [];
  const tagRegex = /<(\/?)(w:p|w:tbl)(?=[\s>\/])[^>]*>/g;
  let depthP = 0;
  let depthTbl = 0;
  let currentType = null;
  let currentStart = -1;
  let match;

  while ((match = tagRegex.exec(xml)) !== null) {
    const fullTag = match[0];
    const isClosing = match[1] === '/';
    const tagName = match[2];
    const isSelfClosing = !isClosing && fullTag.endsWith('/>');

    if (tagName === 'w:tbl') {
      if (!isClosing && !isSelfClosing) {
        if (depthTbl === 0 && depthP === 0) {
          currentType = 'tbl';
          currentStart = match.index;
        }
        depthTbl++;
      } else if (isClosing) {
        depthTbl = Math.max(0, depthTbl - 1);
        if (depthTbl === 0 && depthP === 0 && currentType === 'tbl' && currentStart !== -1) {
          results.push({ type: 'tbl', xml: xml.slice(currentStart, match.index + fullTag.length) });
          currentType = null;
          currentStart = -1;
        }
      } else if (isSelfClosing && depthTbl === 0 && depthP === 0) {
        results.push({ type: 'tbl', xml: fullTag });
      }
    } else if (tagName === 'w:p') {
      if (!isClosing && !isSelfClosing) {
        if (depthTbl === 0 && depthP === 0) {
          currentType = 'p';
          currentStart = match.index;
        }
        depthP++;
      } else if (isClosing) {
        depthP = Math.max(0, depthP - 1);
        if (depthTbl === 0 && depthP === 0 && currentType === 'p' && currentStart !== -1) {
          results.push({ type: 'p', xml: xml.slice(currentStart, match.index + fullTag.length) });
          currentType = null;
          currentStart = -1;
        }
      } else if (isSelfClosing && depthTbl === 0 && depthP === 0) {
        results.push({ type: 'p', xml: fullTag });
      }
    }
  }

  return results;
}

/**
 * Extract direct child elements matching tagName (e.g. w:tr inside w:tbl, w:tc inside w:tr)
 * without being confused by nested tables.
 */
function extractDirectXmlTags(xml, tagName) {
  const results = [];
  const escaped = tagName.replace(':', '\\:');
  const tagRegex = new RegExp(`<(\\/?)(${escaped})(?=[\\s>\\/])[^>]*>`, 'g');
  let depth = 0;
  let start = -1;
  let match;

  while ((match = tagRegex.exec(xml)) !== null) {
    const fullTag = match[0];
    const isClosing = match[1] === '/';
    const isSelfClosing = !isClosing && fullTag.endsWith('/>');

    if (!isClosing && !isSelfClosing) {
      if (depth === 0) start = match.index;
      depth++;
    } else if (isClosing) {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && start !== -1) {
        results.push(xml.slice(start, match.index + fullTag.length));
        start = -1;
      }
    } else if (isSelfClosing && depth === 0) {
      results.push(fullTag);
    }
  }
  return results;
}

function parseParagraph(pXml, imageMap = {}, defaultFontSizePt = 13) {
  // Extract pPr
  const pPrMatch = pXml.match(/<w:pPr[\s>]([\s\S]*?)<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[1] : '';

  // Alignment (center, right, both/justify, left)
  const jcMatch = pPr.match(/<w:jc[^>]*w:val="([^"]+)"/);
  const jc = jcMatch ? jcMatch[1].toLowerCase() : 'left';
  let textAlign = 'left';
  if (jc === 'center') textAlign = 'center';
  else if (jc === 'right') textAlign = 'right';
  else if (jc === 'both' || jc === 'distribute') textAlign = 'justify';

  // Indents (left, right, firstLine, hanging) in dxa (1pt = 20 dxa)
  const indTagMatch = pPr.match(/<w:ind[^>]*>/);
  const indTag = indTagMatch ? indTagMatch[0] : '';
  const leftIndMatch = indTag.match(/w:left="(-?\d+)"/);
  const rightIndMatch = indTag.match(/w:right="(-?\d+)"/);
  const firstLineMatch = indTag.match(/w:firstLine="(-?\d+)"/);
  const hangingMatch = indTag.match(/w:hanging="(-?\d+)"/);

  const leftIndentPt = leftIndMatch ? Math.round(parseInt(leftIndMatch[1], 10) / 20) : 0;
  const rightIndentPt = rightIndMatch ? Math.round(parseInt(rightIndMatch[1], 10) / 20) : 0;
  const firstLineIndentPt = firstLineMatch ? Math.round(parseInt(firstLineMatch[1], 10) / 20) : 0;
  const hangingIndentPt = hangingMatch ? Math.round(parseInt(hangingMatch[1], 10) / 20) : 0;

  // Spacing (before, after, line)
  const spacingTagMatch = pPr.match(/<w:spacing[^>]*>/);
  const spacingTag = spacingTagMatch ? spacingTagMatch[0] : '';
  const spBeforeMatch = spacingTag.match(/w:before="(\d+)"/);
  const spAfterMatch = spacingTag.match(/w:after="(\d+)"/);
  const spLineMatch = spacingTag.match(/w:line="(\d+)"/);
  const spLineRuleMatch = spacingTag.match(/w:lineRule="([^"]+)"/);

  const beforePt = spBeforeMatch ? Math.round(parseInt(spBeforeMatch[1], 10) / 20) : 0;
  const afterPt = spAfterMatch ? Math.round(parseInt(spAfterMatch[1], 10) / 20) : 1;

  let lineHeight = 1.15;
  if (spLineMatch) {
    const lineVal = parseInt(spLineMatch[1], 10);
    const lineRule = spLineRuleMatch ? spLineRuleMatch[1].toLowerCase() : 'auto';
    if (lineRule === 'auto') {
      const ratio = Math.round((lineVal / 240) * 100) / 100;
      if (ratio >= 0.8 && ratio <= 3) lineHeight = ratio;
    } else if (lineRule === 'exact' || lineRule === 'atleast') {
      const pt = Math.round(lineVal / 20);
      if (pt >= 8 && pt <= 72) lineHeight = `${pt}pt`;
    }
  }

  // Paragraph-level default run font size
  const pRPrMatch = pPr.match(/<w:rPr[\s>]([\s\S]*?)<\/w:rPr>/);
  const pRPr = pRPrMatch ? pRPrMatch[1] : '';
  const pSzMatch = pRPr.match(/<w:sz[^>]*w:val="(\d+)"/);
  const paraFontSizePt = pSzMatch ? Math.round((parseInt(pSzMatch[1], 10) / 2) * 10) / 10 : defaultFontSizePt;

  // Extract tab stop position (if defined in w:pPr > w:tabs)
  const tabPosMatch = pPr.match(/<w:tabs[\s>][\s\S]*?<w:tab[^>]*w:pos="(\d+)"/);
  const tabPosPt = tabPosMatch ? Math.max(80, Math.round(parseInt(tabPosMatch[1], 10) / 20) - leftIndentPt) : null;

  // Extract runs, tabs, drawings, breaks
  const tokenRegex = /<(w:r|w:hyperlink)[\s>][\s\S]*?<\/\1>|<w:drawing[\s>][\s\S]*?<\/w:drawing>|<w:tab\s*\/?>|<w:br\s*\/?>|<w:cr\s*\/?>/g;
  const items = pXml.match(tokenRegex) || [];

  let innerHtml = '';
  let plainText = '';

  for (const item of items) {
    if (item.startsWith('<w:tab')) {
      innerHtml += '<span data-docx-tab="1" style="display: inline-block; min-width: 2.5em;">&nbsp;&nbsp;&nbsp;&nbsp;</span>';
      plainText += '\t';
    } else if (item.startsWith('<w:br') || item.startsWith('<w:cr')) {
      innerHtml += '<br/>';
      plainText += '\n';
    } else if (item.startsWith('<w:drawing')) {
      const imgMatch = item.match(/r:embed="([^"]+)"/);
      if (imgMatch && imageMap[imgMatch[1]]) {
        innerHtml += `<img src="${imageMap[imgMatch[1]]}" style="max-width: 100%; height: auto; display: inline-block;" alt="Hình ảnh" />`;
      }
    } else if (item.startsWith('<w:r') || item.startsWith('<w:hyperlink')) {
      const { html, text } = parseRun(item, paraFontSizePt);
      innerHtml += html;
      plainText += text;
    }
  }

  // Paragraph trống
  if (!innerHtml.trim()) {
    return {
      html: `<div style="height: 8pt; text-align: ${textAlign};"></div>`,
      text: '',
    };
  }

  // Nếu đoạn văn có tab hoặc chuỗi >= 6 khoảng trắng liên tiếp để chia 2 cột, căn thẳng cột phải
  const tabOrSpaceGapRegex = /(?:<span data-docx-tab="1"[^>]*>[\s\S]*?<\/span>|\s{6,})+/;
  const gapMatch = tabOrSpaceGapRegex.exec(innerHtml);
  if (gapMatch && gapMatch.index !== undefined) {
    const leftPart = innerHtml.slice(0, gapMatch.index).trim();
    const rightPart = innerHtml.slice(gapMatch.index + gapMatch[0].length).trim();
    const leftText = leftPart.replace(/<[^>]+>/g, '').trim();
    const rightText = rightPart.replace(/<[^>]+>/g, '').trim();
    if (leftText && rightText) {
      const cleanRight = rightPart.replace(/^(?:<span data-docx-tab="1"[^>]*>[\s\S]*?<\/span>|\s)+/g, '');
      if (tabPosPt) {
        innerHtml = `<span style="display: inline-block; min-width: ${tabPosPt}pt; padding-right: 8pt; vertical-align: top;">${leftPart}</span><span style="display: inline-block; vertical-align: top;">${cleanRight}</span>`;
      } else {
        innerHtml = `<span style="display: flex; justify-content: space-between; align-items: baseline; gap: 12pt; width: 100%;"><span>${leftPart}</span><span style="text-align: right; flex-shrink: 0;">${cleanRight}</span></span>`;
      }
      if (textAlign === 'justify') textAlign = 'left';
    }
  }

  const styles = [
    `text-align: ${textAlign}`,
    `margin-top: ${beforePt}pt`,
    `margin-bottom: ${afterPt}pt`,
    `line-height: ${lineHeight}`,
    `font-size: ${paraFontSizePt}pt`,
  ];
  if (leftIndentPt > 0) styles.push(`margin-left: ${leftIndentPt}pt`);
  if (rightIndentPt > 0) styles.push(`margin-right: ${rightIndentPt}pt`);
  if (firstLineIndentPt > 0) styles.push(`text-indent: ${firstLineIndentPt}pt`);
  else if (hangingIndentPt > 0) styles.push(`text-indent: -${hangingIndentPt}pt`);

  return {
    html: `<div style="${styles.join('; ')};">${innerHtml}</div>`,
    text: plainText,
  };
}

function parseRun(rXml, inheritedFontSizePt = 13) {
  const rPrMatch = rXml.match(/<w:rPr[\s>]([\s\S]*?)<\/w:rPr>/);
  const rPr = rPrMatch ? rPrMatch[1] : '';

  const isBold = /<w:b(\s|\/|>)/.test(rPr) && !/<w:b[^>]*w:val="(false|0|none)"/.test(rPr);
  const isItalic = /<w:i(\s|\/|>)/.test(rPr) && !/<w:i[^>]*w:val="(false|0|none)"/.test(rPr);
  const isUnderline = /<w:u[^>]*w:val="(?!none|false)[^"]+"/.test(rPr) || /<w:u\/>/.test(rPr);

  // Font size (w:sz val is half-points, e.g. 28 = 14pt)
  const szMatch = rPr.match(/<w:sz[^>]*w:val="(\d+)"/);
  const fontSizePt = szMatch ? Math.round((parseInt(szMatch[1], 10) / 2) * 10) / 10 : null;

  // Font family
  const rFontsMatch = rPr.match(/<w:rFonts[^>]*>/);
  let fontFamily = null;
  if (rFontsMatch) {
    const fMatch = rFontsMatch[0].match(/w:(?:ascii|hAnsi|cs)="([^"]+)"/);
    if (fMatch && fMatch[1] && !fMatch[1].startsWith('+')) {
      fontFamily = fMatch[1];
    }
  }

  let runText = '';
  let plainText = '';

  const tokenRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/?>|<w:br\s*\/?>|<w:cr\s*\/?>|<w:noBreakHyphen\s*\/?>/g;
  let m;
  while ((m = tokenRegex.exec(rXml)) !== null) {
    const full = m[0];
    if (full.startsWith('<w:tab')) {
      runText += '<span style="display: inline-block; min-width: 2.5em;">&nbsp;&nbsp;&nbsp;&nbsp;</span>';
      plainText += '\t';
    } else if (full.startsWith('<w:br') || full.startsWith('<w:cr')) {
      runText += '<br/>';
      plainText += '\n';
    } else if (full.startsWith('<w:noBreakHyphen')) {
      runText += '&#8209;';
      plainText += '-';
    } else {
      const raw = (m[1] || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"');
      plainText += raw;
      const escaped = raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      runText += escaped;
    }
  }

  if (!runText) return { html: '', text: '' };

  let wrapped = runText;
  if (isBold) wrapped = `<strong>${wrapped}</strong>`;
  if (isItalic) wrapped = `<em>${wrapped}</em>`;
  if (isUnderline) wrapped = `<u>${wrapped}</u>`;

  const spanStyles = [];
  if (fontSizePt && fontSizePt !== inheritedFontSizePt) {
    spanStyles.push(`font-size: ${fontSizePt}pt`);
  }
  if (fontFamily && fontFamily.toLowerCase() !== 'times new roman') {
    spanStyles.push(`font-family: '${fontFamily}', 'Times New Roman', serif`);
  }
  if (spanStyles.length > 0) {
    wrapped = `<span style="${spanStyles.join('; ')};">${wrapped}</span>`;
  }

  return { html: wrapped, text: plainText };
}

function parseTable(tblXml, imageMap = {}, defaultFontSizePt = 13) {
  // Extract direct tblPr (before first w:tr)
  const firstTrIdx = tblXml.search(/<w:tr[\s>]/);
  const tblHeaderXml = firstTrIdx !== -1 ? tblXml.slice(0, firstTrIdx) : tblXml;
  const tblPrMatch = tblHeaderXml.match(/<w:tblPr[\s>]([\s\S]*?)<\/w:tblPr>/);
  const tblPr = tblPrMatch ? tblPrMatch[1] : '';

  // Extract tblGrid column widths (in dxa)
  const tblGridMatch = tblHeaderXml.match(/<w:tblGrid[\s>]([\s\S]*?)<\/w:tblGrid>/);
  const gridCols = [];
  if (tblGridMatch) {
    const colMatches = tblGridMatch[1].match(/<w:gridCol[^>]*w:w="(\d+)"/g) || [];
    for (const cm of colMatches) {
      const wVal = cm.match(/w:w="(\d+)"/);
      if (wVal) gridCols.push(parseInt(wVal[1], 10));
    }
  }
  const totalGridDxa = gridCols.reduce((sum, w) => sum + w, 0);

  // Check table-level borders
  let hasTableBorders = false;
  if (/<w:tblBorders[\s>]([\s\S]*?)<\/w:tblBorders>/.test(tblPr)) {
    const bordersContent = tblPr.match(/<w:tblBorders[\s>]([\s\S]*?)<\/w:tblBorders>/)[1];
    const hasVisibleEdge = /<w:(top|left|bottom|right|insideH|insideV)[^>]*w:val="(?!none|nil)[^"]+"/i.test(bordersContent);
    const allNone = !hasVisibleEdge && /w:val="(none|nil)"/i.test(bordersContent);
    hasTableBorders = !allNone;
  }

  const rows = extractDirectXmlTags(tblXml, 'w:tr');
  if (rows.length === 0) return { html: '', text: '' };

  const rowsHtml = [];
  const tableTextParts = [];
  let hasUniformGrid = gridCols.length > 0 && totalGridDxa > 0;

  for (const rXml of rows) {
    const cells = extractDirectXmlTags(rXml, 'w:tc');
    const cellsHtml = [];
    const rowTextParts = [];

    let colCursor = 0;
    const cellMetas = cells.map((cXml) => {
      const tcPrMatch = cXml.match(/<w:tcPr[\s>]([\s\S]*?)<\/w:tcPr>/);
      const tcPr = tcPrMatch ? tcPrMatch[1] : '';

      const spanMatch = tcPr.match(/<w:gridSpan[^>]*w:val="(\d+)"/);
      const gridSpan = spanMatch ? Math.max(1, parseInt(spanMatch[1], 10)) : 1;

      const tcWTagMatch = tcPr.match(/<w:tcW[^>]*>/);
      const tcWTag = tcWTagMatch ? tcWTagMatch[0] : '';
      const wMatch = tcWTag.match(/w:w="(\d+)"/);
      const typeMatch = tcWTag.match(/w:type="([^"]+)"/);

      const wVal = wMatch ? parseInt(wMatch[1], 10) : 0;
      const wType = typeMatch ? typeMatch[1].toLowerCase() : 'dxa';

      let pctWidth = null;
      let dxaWidth = 0;

      if (wType === 'pct' && wVal > 0) {
        pctWidth = Math.round((wVal / 50) * 100) / 100;
      } else if (wType !== 'auto' && wType !== 'nil' && wVal > 0) {
        dxaWidth = wVal;
      } else if (gridCols.length > 0) {
        // Fallback to tblGrid when tcW is auto, nil, 0, or omitted
        const spanned = gridCols.slice(colCursor, colCursor + gridSpan);
        dxaWidth = spanned.reduce((sum, w) => sum + w, 0);
      }

      colCursor += gridSpan;
      return { cXml, tcPr, gridSpan, pctWidth, dxaWidth };
    });

    const totalRowDxa = cellMetas.reduce((sum, m) => sum + m.dxaWidth, 0);
    const allCellsHaveDxa = cellMetas.every((m) => m.dxaWidth > 0);
    const effectiveTotalDxa = totalGridDxa > totalRowDxa ? totalGridDxa : totalRowDxa;

    for (const meta of cellMetas) {
      let widthStyle = null;
      if (meta.pctWidth !== null) {
        widthStyle = `${meta.pctWidth}%`;
      } else if (allCellsHaveDxa && effectiveTotalDxa > 0) {
        const pct = Math.round((meta.dxaWidth / effectiveTotalDxa) * 10000) / 100;
        widthStyle = `${pct}%`;
      } else if (meta.dxaWidth > 0) {
        // Only some cells have dxaWidth and no tblGrid fallback: use pt instead of 100%
        widthStyle = `${Math.round(meta.dxaWidth / 20)}pt`;
      }

      // Extract inner blocks (paragraphs and nested tables) inside cell
      const tcPrEndIdx = meta.cXml.indexOf('</w:tcPr>');
      const cellBodyXml = tcPrEndIdx !== -1 ? meta.cXml.slice(tcPrEndIdx + 9) : meta.cXml;
      const innerElements = extractTopLevelBlockElements(cellBodyXml);
      const cellHtmlParts = [];
      const cellTextParts = [];

      for (const el of innerElements) {
        if (el.type === 'p') {
          const { html, text } = parseParagraph(el.xml, imageMap, defaultFontSizePt);
          if (html !== null) cellHtmlParts.push(html);
          if (text) cellTextParts.push(text);
        } else if (el.type === 'tbl') {
          const { html, text } = parseTable(el.xml, imageMap, defaultFontSizePt);
          if (html !== null) cellHtmlParts.push(html);
          if (text) cellTextParts.push(text);
        }
      }

      // Vertical alignment
      const vAlignMatch = meta.tcPr.match(/<w:vAlign[^>]*w:val="([^"]+)"/);
      const vAlign = vAlignMatch ? vAlignMatch[1].toLowerCase() : 'top';
      const cssVAlign = vAlign === 'center' ? 'middle' : vAlign === 'bottom' ? 'bottom' : 'top';

      // Cell-level border override
      let cellHasBorder = hasTableBorders;
      const tcBordersMatch = meta.tcPr.match(/<w:tcBorders[\s>]([\s\S]*?)<\/w:tcBorders>/);
      if (tcBordersMatch) {
        const hasVisible = /<w:(top|left|bottom|right)[^>]*w:val="(?!none|nil)[^"]+"/i.test(tcBordersMatch[1]);
        const allNone = !hasVisible && /w:val="(none|nil)"/i.test(tcBordersMatch[1]);
        if (hasVisible) cellHasBorder = true;
        else if (allNone) cellHasBorder = false;
      }

      const cellStyles = [
        `vertical-align: ${cssVAlign}`,
        'padding: 1px 5px',
      ];
      if (widthStyle) cellStyles.push(`width: ${widthStyle}`);
      if (cellHasBorder) cellStyles.push('border: 1px solid #000000');
      else cellStyles.push('border: none');

      const colspanAttr = meta.gridSpan > 1 ? ` colspan="${meta.gridSpan}"` : '';
      cellsHtml.push(`    <td${colspanAttr} style="${cellStyles.join('; ')}">\n${cellHtmlParts.join('\n')}\n    </td>`);
      rowTextParts.push(cellTextParts.join(' '));
    }

    rowsHtml.push(`  <tr>\n${cellsHtml.join('\n')}\n  </tr>`);
    tableTextParts.push(rowTextParts.join('\t'));
  }

  let colgroupHtml = '';
  if (hasUniformGrid) {
    let runningPct = 0;
    const cols = gridCols.map((w, idx) => {
      let pct;
      if (idx === gridCols.length - 1) {
        pct = Math.round((100 - runningPct) * 100) / 100;
      } else {
        pct = Math.round((w / totalGridDxa) * 10000) / 100;
        runningPct += pct;
      }
      return `    <col style="width: ${pct}%;" />`;
    });
    colgroupHtml = `\n  <colgroup>\n${cols.join('\n')}\n  </colgroup>`;
  }

  const tableStyles = [
    'width: calc(100% - 1px)',
    'border-collapse: collapse',
    'box-sizing: border-box',
    'margin-top: 4px',
    'margin-bottom: 4px',
  ];
  if (hasUniformGrid) {
    tableStyles.push('table-layout: fixed');
  }

  return {
    html: `<table style="${tableStyles.join('; ')}">${colgroupHtml}\n${rowsHtml.join('\n')}\n</table>`,
    text: tableTextParts.join('\n'),
  };
}
