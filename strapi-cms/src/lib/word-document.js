'use strict';
const JSZip = require('jszip');
const cheerio = require('cheerio');
const crypto = require('node:crypto');
const { validateDocument } = require('@qkix/better-blocks-core');

const val = (node, key) => node.children(key).attr('w:val');
const plain = (text = '') => ({ type: 'text', text });
const safeHref = /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i;
const enabled = (node) => !['0', 'false', 'none', 'off'].includes(node.attr('w:val'));
const types = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', webp: 'webp', gif: 'gif' };

function marks(props) {
  const result = {};
  for (const [tag, key] of Object.entries({
    b: 'bold',
    i: 'italic',
    u: 'underline',
    strike: 'strikethrough',
    caps: 'uppercase',
  })) {
    const node = props.children(tag);
    if (node.length) result[key] = enabled(node);
  }
  const vertical = val(props, 'vertAlign');
  if (vertical) {
    result.superscript = vertical === 'superscript';
    result.subscript = vertical === 'subscript';
  }
  const font = props.children('rFonts').attr('w:ascii');
  if (font && /^[\p{L}\d ._-]{1,80}$/u.test(font)) result.fontFamily = font;
  const size = Number(val(props, 'sz'));
  if (size >= 8 && size <= 288) result.fontSize = size / 2 + 'pt';
  for (const [key, color] of [
    ['color', val(props, 'color')],
    ['backgroundColor', props.children('shd').attr('w:fill')],
  ]) {
    if (/^[\da-f]{6}$/i.test(color)) result[key] = '#' + color;
  }
  return result;
}

async function readWord(buffer, limits) {
  const zip = await JSZip.loadAsync(buffer);
  const entries = Object.values(zip.files);
  if (
    entries.length > 3000 ||
    entries.reduce((n, f) => n + (f._data?.uncompressedSize || 0), 0) > 64 * 1024 * 1024
  )
    throw new Error('DOCX exceeds unpacked limits');
  async function xml(path) {
    const data = (await zip.file('word/' + path)?.async('string')) || '';
    return cheerio.load(data.replace(/<(\/?)w:/g, '<$1'), { xml: true });
  }
  const [$, styles, nums, rels] = await Promise.all(
    ['document.xml', 'styles.xml', 'numbering.xml', '_rels/document.xml.rels'].map(xml),
  );
  if (!$('document > body').length) throw new Error('Missing Word body');
  const warnings = new Set();
  const media = new Map();
  const relations = new Map(
    rels('Relationship')
      .toArray()
      .map((n) => [n.attribs.Id, n.attribs]),
  );
  const styleMap = new Map(
    styles('style')
      .toArray()
      .map((n) => [n.attribs['w:styleId'], styles(n)]),
  );
  function chain(id, seen = new Set()) {
    const s = styleMap.get(id);
    if (!s || seen.has(id) || seen.size > 24) return [];
    seen.add(id);
    return [...chain(val(s, 'basedOn'), seen), s];
  }
  const definitions = new Map(
    nums('abstractNum')
      .toArray()
      .map((n) => [n.attribs['w:abstractNumId'], nums(n)]),
  );
  const lists = new Map(
    nums('num')
      .toArray()
      .map((n) => [n.attribs['w:numId'], definitions.get(val(nums(n), 'abstractNumId'))]),
  );
  if ($('footnoteReference,endnoteReference,txbxContent').length)
    warnings.add('Check notes and floating text boxes against the original document.');
  const blocks = [];
  let stack = [];
  async function picture(node, align) {
    const id = node.find('a\\:blip').attr('r:embed') || node.find('v\\:imagedata').attr('r:id');
    const rel = relations.get(id);
    const target = rel?.Target?.replace(/^\/word\//, '');
    const ext = target?.split('.').pop().toLowerCase();
    const file = target && /^media\/[^/]+$/.test(target) && zip.file('word/' + target);
    if (!file || !Object.hasOwn(types, ext) || file._data.uncompressedSize > 5242880) {
      warnings.add('Skipped unavailable or unsupported image ' + (id || 'external'));
      return;
    }
    let bytes;
    try {
      bytes = await file.async('nodebuffer');
    } catch {
      warnings.add('Could not read image ' + id);
      return;
    }
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (!media.has(hash)) {
      if (media.size >= 50) {
        warnings.add('Image limit reached');
        return;
      }
      media.set(hash, {
        hash,
        name: hash + '.' + ext,
        mime: 'image/' + types[ext],
        data: bytes.toString('base64'),
      });
    }
    const alt = node.find('wp\\:docPr').attr('descr') || node.find('pic\\:cNvPr').attr('descr') || null;
    return {
      type: 'image',
      image: { url: '/docx-preview/' + hash, alternativeText: alt },
      imageAlign: align === 'justify' ? 'left' : align || 'center',
      children: [plain()],
    };
  }
  async function paragraph(p) {
    const props = p.children('pPr');
    const styleId = val(props, 'pStyle');
    const lineage = chain(styleId);
    const layers = [...lineage.map((s) => s.children('pPr')), props];
    const property = (tag, attr = 'val') =>
      layers
        .map((pr) => pr.children(tag).attr('w:' + attr))
        .filter(Boolean)
        .pop();
    const style = [
      styleId,
      ...lineage
        .slice()
        .reverse()
        .map((s) => val(s, 'name')),
    ].join(' ');
    const outline = Number(property('outlineLvl'));
    let level =
      Number(style.match(/heading\s*([1-6])/i)?.[1]) || (outline >= 0 && outline <= 5 ? outline + 1 : 0);
    const align = property('jc');
    const textAlign = {
      both: 'justify',
      start: 'left',
      end: 'right',
      left: 'left',
      right: 'right',
      center: 'center',
    }[align];
    const format = textAlign ? { textAlign } : {};
    const indent = Number(property('ind', 'left'));
    if (indent > 0) format.indent = Math.min(8, Math.max(1, Math.round(indent / 720)));
    const spacing = Number(property('spacing', 'line'));
    if (spacing > 0 && (property('spacing', 'lineRule') || 'auto') === 'auto')
      format.lineHeight = String(+(spacing / 240).toFixed(2));
    const number = layers
      .map((pr) => pr.children('numPr'))
      .filter((n) => n.length)
      .pop();
    const numId = number && val(number, 'numId');
    const depth = Number(number && val(number, 'ilvl')) || 0;
    const base = Object.assign({}, ...lineage.map((s) => marks(s.children('rPr'))));
    // Only infer short, uniformly bold display text with no explicit outline or numbering.
    if (!level && !numId && !Number.isFinite(outline) && (!styleId || styleId === 'Normal')) {
      const runs = p
        .find('r')
        .toArray()
        .filter((n) => $(n).children('t').text().trim());
      const size = Number(val($(runs[0]).children('rPr'), 'sz'));
      if (
        size >= 32 &&
        p.text().length <= 100 &&
        runs.length &&
        runs.every((n) => {
          const rp = $(n).children('rPr');
          return rp.children('b').length && enabled(rp.children('b')) && Number(val(rp, 'sz')) === size;
        })
      ) {
        level = size >= 48 ? 1 : size >= 40 ? 2 : 3;
        warnings.add('Inferred H' + level + ' from bold display text: ' + p.text().slice(0, 55));
      }
    }
    const output = [];
    let children = [];
    function flush() {
      if (!children.length) return;
      const kind = level
        ? { type: 'heading', level }
        : { type: /quote/i.test(style) ? 'quote' : 'paragraph' };
      output.push({ ...kind, ...format, children });
      children = [];
    }
    for (const element of p.find('r').toArray()) {
      const run = $(element);
      if (run.closest('p')[0] !== p[0] || run.parents('del').length) continue;
      const rp = run.children('rPr');
      const attrs = Object.assign(
        {},
        base,
        ...chain(val(rp, 'rStyle')).map((s) => marks(s.children('rPr'))),
        marks(rp),
      );
      const link = run.closest('hyperlink');
      const href =
        relations.get(link.attr('r:id'))?.Target || (link.attr('w:anchor') && '#' + link.attr('w:anchor'));
      if (href && !safeHref.test(href)) warnings.add('Unsupported link converted to text');
      for (const item of run.children('t,br,cr,tab,drawing,pict').toArray()) {
        if (['drawing', 'pict'].includes(item.name)) {
          flush();
          const image = await picture($(item), textAlign);
          if (image) output.push(image);
          continue;
        }
        const text = item.name === 't' ? $(item).text() : item.name === 'tab' ? '\t' : '\n';
        const leaf = { ...plain(text), ...attrs };
        if (href && safeHref.test(href)) {
          const last = children.at(-1);
          if (last?.url === href) last.children.push(leaf);
          else children.push({ type: 'link', url: href, children: [leaf] });
        } else children.push(leaf);
      }
    }
    flush();
    if (!output.length && props.children('pBdr').length)
      output.push({ type: 'horizontal-line', children: [plain()] });
    if (numId && numId !== '0') {
      const lvl = lists
        .get(numId)
        ?.children('lvl')
        .filter((_, n) => n.attribs['w:ilvl'] === String(depth));
      const fmt = lvl && val(lvl, 'numFmt');
      if (!['bullet', 'decimal'].includes(fmt)) warnings.add('List marker approximated for list ' + numId);
      for (const b of output)
        if (b.type === 'paragraph')
          b.list = { numId, depth, format: fmt === 'bullet' ? 'unordered' : 'ordered' };
    }
    return output;
  }
  function append(block) {
    if (!block.list) {
      stack = [];
      blocks.push(block);
      return;
    }
    const { numId, depth, format } = block.list;
    while (stack.length && stack.at(-1).depth > depth) stack.pop();
    if (stack.at(-1)?.depth === depth && stack.at(-1).numId !== numId) stack.pop();
    if (stack.at(-1)?.depth !== depth) {
      const list = { type: 'list', format, indentLevel: depth, children: [] };
      (stack.at(-1)?.list.children || blocks).push(list);
      stack.push({ numId, depth, list });
    }
    stack.at(-1).list.children.push({ type: 'list-item', children: block.children });
  }
  for (const el of $('body').find('p,tbl').toArray()) {
    if ($(el).parents('tbl').length) continue;
    if (el.name === 'p') {
      for (const block of await paragraph($(el))) append(block);
      continue;
    }
    const table = { type: 'table', children: [] };
    const images = [];
    for (const tr of $(el).children('tr').toArray()) {
      const row = { type: 'table-row', children: [] };
      for (const td of $(tr).children('tc').toArray()) {
        const cell = {
          type: $(tr).find('tblHeader').length ? 'table-header-cell' : 'table-cell',
          children: [],
        };
        const span = Number(val($(td).children('tcPr'), 'gridSpan'));
        if (span > 1) cell.colSpan = span;
        for (const p of $(td).find('p').toArray()) {
          for (const b of await paragraph($(p))) {
            if (b.type === 'image') {
              images.push(b);
              warnings.add('Table images moved after table');
              continue;
            }
            if (b.textAlign && b.textAlign !== 'justify') cell.align = b.textAlign;
            if (cell.children.length) cell.children.push(plain('\n'));
            cell.children.push(...b.children);
          }
        }
        if (!cell.children.length) cell.children.push(plain());
        row.children.push(cell);
      }
      if (row.children.length > limits.maxTableColumns) throw new Error('Table too wide');
      if (row.children.length) table.children.push(row);
    }
    if (table.children.length > limits.maxTableRows) throw new Error('Table too long');
    if (table.children.length) append(table);
    images.forEach(append);
  }
  if (blocks.length > limits.maxBlocks) throw new Error('Document too long');
  const textOf = (n) => n.text ?? (n.children || []).map(textOf).join(n.type === 'list' ? '\n' : '');
  const valid = blocks.map((b, i) => {
    if (validateDocument([b]).valid) return b;
    warnings.add('Block ' + (i + 1) + ' simplified for Better Blocks');
    return { type: 'paragraph', children: [plain(textOf(b))] };
  });
  return { blocks: valid, images: [...media.values()], warnings: [...warnings] };
}
module.exports = { readWord };
