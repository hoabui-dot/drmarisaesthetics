const test = require('node:test');
const assert = require('node:assert/strict');
const { transformHtml } = require('../src/lib/docx-better-blocks');
const { validateDocument } = require('@qkix/better-blocks-core');

const getBlock = (blocks, type) => blocks.find((block) => block.type === type);

test('converts Word semantic HTML into valid Better Blocks', () => {
  const result = transformHtml(`
    <div class="MsoNormal">
      <h1>Planning</h1>
      <p><strong>Bold</strong> <em>italic</em> <s>removed</s> <a href="https://example.com">source</a></p>
      <ul><li>First<ul><li>Nested</li></ul></li></ul>
      <blockquote>Clinical guidance</blockquote>
      <table><tr><th>Procedure</th><th>Price</th></tr><tr><td>Rhinoplasty</td><td>100</td></tr></table>
    </div>
  `);

  assert.equal(result.warnings.length, 0);
  assert.equal(getBlock(result.blocks, 'heading').level, 1);
  assert.equal(getBlock(result.blocks, 'list').children[1].type, 'list');
  assert.equal(getBlock(result.blocks, 'table').children[0].children[0].type, 'table-header-cell');
  assert.deepEqual(validateDocument(result.blocks), { valid: true, issues: [] });
});

test('preserves explicit bold marks inside table cells while leaving surrounding text regular', () => {
  const result = transformHtml('<table><tr><td>Regular <strong>bold</strong> regular</td></tr></table>');
  const cell = getBlock(result.blocks, 'table').children[0].children[0];

  assert.equal(cell.children[0].text, 'Regular ');
  assert.equal(cell.children[0].bold, undefined);
  assert.equal(cell.children[1].text, 'bold');
  assert.equal(cell.children[1].bold, true);
  assert.equal(cell.children[2].text, ' regular');
  assert.equal(cell.children[2].bold, undefined);
  assert.deepEqual(validateDocument(result.blocks), { valid: true, issues: [] });
});

test('removes executable markup and unsafe URLs before transformation', () => {
  const result = transformHtml(`
    <p onclick="alert(1)"><a href="javascript:alert(1)">unsafe</a> <a href="mailto:editor@example.com">safe</a></p>
    <script>alert(1)</script><iframe src="https://evil.example"></iframe>
  `);
  const paragraph = getBlock(result.blocks, 'paragraph');
  assert.equal(
    paragraph.children.some((child) => child.type === 'link' && child.url.startsWith('javascript:')),
    false,
  );
  assert.equal(
    paragraph.children.some((child) => child.type === 'link' && child.url.startsWith('mailto:')),
    true,
  );
  assert.equal(
    result.blocks.some((block) => block.type === 'script' || block.type === 'iframe'),
    false,
  );
  assert.deepEqual(validateDocument(result.blocks), { valid: true, issues: [] });
});

test('preserves Unicode and Vietnamese content', () => {
  const result = transformHtml('<p>Phẫu thuật thẩm mỹ cho bệnh nhân quốc tế — bình an và tự nhiên.</p>');
  assert.equal(
    result.blocks[0].children[0].text,
    'Phẫu thuật thẩm mỹ cho bệnh nhân quốc tế — bình an và tự nhiên.',
  );
  assert.deepEqual(validateDocument(result.blocks), { valid: true, issues: [] });
});

test('converts GFM clipboard fallback without storing Markdown', () => {
  const result = transformHtml('# Heading\n\n- One\n- Two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
  assert.equal(result.blocks[0].type, 'heading');
  assert.equal(result.blocks[1].type, 'list');
  assert.equal(result.blocks[2].type, 'table');
  assert.equal(JSON.stringify(result.blocks).includes('contentMarkdown'), false);
  assert.deepEqual(validateDocument(result.blocks), { valid: true, issues: [] });
});

const fs = require('node:fs');
const path = require('node:path');
const JSZip = require('jszip');
const { readWord } = require('../src/lib/word-document');
const { TRANSFORM_LIMITS } = require('../src/lib/docx-better-blocks');
const sample = path.resolve(__dirname, '../../1. liposuction gone wrong.docx');

test(
  'Word sample retains heading levels, list items, links and all images before centered descriptions',
  { skip: !fs.existsSync(sample) },
  async () => {
    const { blocks, images, warnings } = await readWord(fs.readFileSync(sample), TRANSFORM_LIMITS);
    assert.deepEqual(warnings, []);
    assert.equal(images.length, 13);
    assert.equal(blocks.filter((b) => b.type === 'image').length, 13);
    for (const [index, b] of blocks.entries()) {
      if (b.type === 'image') assert.equal(blocks[index + 1].textAlign, 'center');
    }
    assert.equal(blocks[0].level, 1);
    assert.match(blocks[1].children[0].text, /Meta des/);
    assert.deepEqual(
      [1, 2, 3].map((level) => blocks.filter((b) => b.level === level).length),
      [1, 11, 52],
    );
    const lists = blocks.filter((b) => b.type === 'list');
    assert.equal(lists.filter((b) => b.format === 'ordered').length, 2);
    assert.equal(lists.filter((b) => b.format === 'unordered').length, 8);
    assert.equal(lists.flatMap((b) => b.children).length, 78);
    assert.equal(JSON.stringify(blocks).match(/"type":"link"/g).length, 14);
    assert.equal(validateDocument(blocks).valid, true);
  },
);

test('OOXML preserves runs, mixed image order, repeated assets and recoverable warnings', async () => {
  const zip = new JSZip();
  const image = '<w:r><w:drawing><a:blip r:embed="img"/></w:drawing></w:r>';
  zip.file(
    'word/document.xml',
    `<w:document><w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading5"/><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:b/><w:i/><w:u/></w:rPr><w:t>Example</w:t></w:r></w:p>
    <w:p><w:r><w:t>Before</w:t></w:r>${image}<w:r><w:t>After</w:t></w:r>${image}</w:p>
    <w:p><w:r><w:drawing/></w:r></w:p>
    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    </w:body></w:document>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    '<Relationships><Relationship Id="img" Target="media/a.png"/></Relationships>',
  );
  zip.file('word/media/a.png', 'test');
  const { blocks, images, warnings } = await readWord(
    await zip.generateAsync({ type: 'nodebuffer' }),
    TRANSFORM_LIMITS,
  );
  assert.deepEqual(
    blocks.map((b) => b.type),
    ['heading', 'paragraph', 'image', 'paragraph', 'image', 'table'],
  );
  assert.equal(blocks[0].textAlign, 'right');
  assert.equal(blocks[0].level, 5);
  assert.equal(
    blocks[0].children[0].bold && blocks[0].children[0].italic && blocks[0].children[0].underline,
    true,
  );
  assert.equal(images.length, 1);
  assert.equal(warnings.length, 1);
  assert.equal(validateDocument(blocks).valid, true);
});
