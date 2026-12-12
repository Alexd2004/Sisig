import { flatten, parseInline, parseMarkdown } from './markdown';

describe('parseMarkdown blocks', () => {
  it('parses headings, mapping levels 4 to 6 onto level 3', () => {
    expect(parseMarkdown('# One\n## Two ##\n### Three\n#### Four\n###### Six')).toEqual([
      { type: 'heading', level: 1, children: [{ type: 'text', value: 'One' }] },
      { type: 'heading', level: 2, children: [{ type: 'text', value: 'Two' }] },
      { type: 'heading', level: 3, children: [{ type: 'text', value: 'Three' }] },
      { type: 'heading', level: 3, children: [{ type: 'text', value: 'Four' }] },
      { type: 'heading', level: 3, children: [{ type: 'text', value: 'Six' }] },
    ]);
  });

  it('drops empty headings', () => {
    expect(parseMarkdown('#\n##   ##\n# #')).toEqual([]);
  });

  it('keeps a # that is part of the heading text', () => {
    expect(parseMarkdown('# C# tips')).toEqual([
      { type: 'heading', level: 1, children: [{ type: 'text', value: 'C# tips' }] },
    ]);
  });

  it('does not treat #hashtags as headings', () => {
    expect(parseMarkdown('#sisig')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: '#sisig' }] },
    ]);
  });

  it('joins paragraph lines with a space and splits paragraphs on blank lines', () => {
    expect(parseMarkdown('First line\nsame paragraph\n\nSecond')).toEqual([
      { type: 'paragraph', children: [{ type: 'text', value: 'First line same paragraph' }] },
      { type: 'paragraph', children: [{ type: 'text', value: 'Second' }] },
    ]);
  });

  it('handles CRLF line endings', () => {
    expect(parseMarkdown('# Title\r\n\r\nBody')).toEqual([
      { type: 'heading', level: 1, children: [{ type: 'text', value: 'Title' }] },
      { type: 'paragraph', children: [{ type: 'text', value: 'Body' }] },
    ]);
  });

  it('parses bullet lists with nested lists and multi-line items', () => {
    const blocks = parseMarkdown('- one\n  continued\n- two\n  - nested\n- three');
    expect(blocks).toEqual([
      {
        type: 'list',
        ordered: false,
        start: 1,
        items: [
          [{ type: 'paragraph', children: [{ type: 'text', value: 'one continued' }] }],
          [
            { type: 'paragraph', children: [{ type: 'text', value: 'two' }] },
            {
              type: 'list',
              ordered: false,
              start: 1,
              items: [[{ type: 'paragraph', children: [{ type: 'text', value: 'nested' }] }]],
            },
          ],
          [{ type: 'paragraph', children: [{ type: 'text', value: 'three' }] }],
        ],
      },
    ]);
  });

  it('parses ordered lists with their start number, across blank lines', () => {
    const [list] = parseMarkdown('3. three\n\n4. four');
    expect(list).toMatchObject({ type: 'list', ordered: true, start: 3 });
    expect(list.type === 'list' && list.items).toHaveLength(2);
  });

  it('starts a new list when the marker type changes', () => {
    expect(parseMarkdown('- a\n1. b').map((block) => block.type)).toEqual(['list', 'list']);
  });

  it('parses blockquotes, thematic breaks and fenced code', () => {
    expect(parseMarkdown('> quoted\n> more\n\n---\n\n```\n# not a heading\n<b>x</b>\n```')).toEqual(
      [
        {
          type: 'blockquote',
          children: [{ type: 'paragraph', children: [{ type: 'text', value: 'quoted more' }] }],
        },
        { type: 'rule' },
        { type: 'code', value: '# not a heading\n<b>x</b>' },
      ]
    );
  });

  it('treats * * * as a thematic break, not a list', () => {
    expect(parseMarkdown('* * *')).toEqual([{ type: 'rule' }]);
  });

  it('returns no blocks for empty or blank input', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown(' \n\t\n')).toEqual([]);
  });
});

describe('parseInline', () => {
  it('parses strong, emphasis and code', () => {
    expect(parseInline('a **bold** and *em* and __b__ and _e_ and `x*y`')).toEqual([
      { type: 'text', value: 'a ' },
      { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
      { type: 'text', value: ' and ' },
      { type: 'em', children: [{ type: 'text', value: 'em' }] },
      { type: 'text', value: ' and ' },
      { type: 'strong', children: [{ type: 'text', value: 'b' }] },
      { type: 'text', value: ' and ' },
      { type: 'em', children: [{ type: 'text', value: 'e' }] },
      { type: 'text', value: ' and ' },
      { type: 'code', value: 'x*y' },
    ]);
  });

  it('nests emphasis inside strong', () => {
    expect(parseInline('**a *b* c**')).toEqual([
      {
        type: 'strong',
        children: [
          { type: 'text', value: 'a ' },
          { type: 'em', children: [{ type: 'text', value: 'b' }] },
          { type: 'text', value: ' c' },
        ],
      },
    ]);
  });

  it.each([
    [
      '***Note:*** text',
      [
        {
          type: 'strong',
          children: [{ type: 'em', children: [{ type: 'text', value: 'Note:' }] }],
        },
        { type: 'text', value: ' text' },
      ],
    ],
    [
      '**bold *italic***',
      [
        {
          type: 'strong',
          children: [
            { type: 'text', value: 'bold ' },
            { type: 'em', children: [{ type: 'text', value: 'italic' }] },
          ],
        },
      ],
    ],
    [
      '*italic **bold***',
      [
        {
          type: 'em',
          children: [
            { type: 'text', value: 'italic ' },
            { type: 'strong', children: [{ type: 'text', value: 'bold' }] },
          ],
        },
      ],
    ],
    [
      '*a **b** c*',
      [
        {
          type: 'em',
          children: [
            { type: 'text', value: 'a ' },
            { type: 'strong', children: [{ type: 'text', value: 'b' }] },
            { type: 'text', value: ' c' },
          ],
        },
      ],
    ],
  ])('closes triple delimiter runs cleanly: %s', (source, expected) => {
    expect(parseInline(source)).toEqual(expected);
  });

  it('leaves unclosed or spaced delimiters and intraword underscores as text', () => {
    expect(parseInline('2 * 3 * 4 and **open and snake_case_name')).toEqual([
      { type: 'text', value: '2 * 3 * 4 and **open and snake_case_name' },
    ]);
  });

  it('parses links with titles and balanced parentheses', () => {
    expect(parseInline('[Menu](sisig://rewards) and [Wiki](https://x.test/a_(b) "Title")')).toEqual(
      [
        { type: 'link', href: 'sisig://rewards', children: [{ type: 'text', value: 'Menu' }] },
        { type: 'text', value: ' and ' },
        { type: 'link', href: 'https://x.test/a_(b)', children: [{ type: 'text', value: 'Wiki' }] },
      ]
    );
  });

  it('parses emphasis inside a link label but not links inside links', () => {
    expect(parseInline('[**a** [b](https://b.test)](https://a.test)')).toEqual([
      {
        type: 'link',
        href: 'https://a.test',
        children: [
          { type: 'strong', children: [{ type: 'text', value: 'a' }] },
          { type: 'text', value: ' [b](https://b.test)' },
        ],
      },
    ]);
  });

  it('parses images with plain-text alt', () => {
    expect(parseInline('![A *tasty* plate](https://img.test/p.webp)')).toEqual([
      { type: 'image', src: 'https://img.test/p.webp', alt: 'A tasty plate' },
    ]);
  });

  it('parses an image inside a link label', () => {
    expect(parseInline('[![Logo](https://img.test/l.png)](https://sisig.test)')).toEqual([
      {
        type: 'link',
        href: 'https://sisig.test',
        children: [{ type: 'image', src: 'https://img.test/l.png', alt: 'Logo' }],
      },
    ]);
  });

  it('ignores brackets inside code spans when matching a link label', () => {
    expect(parseInline('[a ``]`` b](https://x.test)')).toEqual([
      {
        type: 'link',
        href: 'https://x.test',
        children: [
          { type: 'text', value: 'a ' },
          { type: 'code', value: ']' },
          { type: 'text', value: ' b' },
        ],
      },
    ]);
  });

  it('leaves malformed links as text', () => {
    expect(parseInline('[no target] and [open](https://x.test')).toEqual([
      { type: 'text', value: '[no target] and [open](https://x.test' },
    ]);
  });

  it('applies backslash escapes', () => {
    expect(parseInline('\\*not em\\* \\[x\\]')).toEqual([{ type: 'text', value: '*not em* [x]' }]);
  });

  it('turns two trailing spaces or a trailing backslash into a hard break', () => {
    expect(parseInline('a  \nb\\\nc')).toEqual([
      { type: 'text', value: 'a' },
      { type: 'break' },
      { type: 'text', value: 'b' },
      { type: 'break' },
      { type: 'text', value: 'c' },
    ]);
  });
});

describe('raw HTML stays text', () => {
  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror="alert(1)">',
    '<b>bold</b>',
    '<!-- comment -->',
    '&lt;script&gt;',
    '<https://autolink.test>',
  ])('keeps %s as literal text', (html) => {
    const blocks = parseMarkdown(html);
    expect(blocks).toHaveLength(1);
    const [block] = blocks;
    expect(block.type).toBe('paragraph');
    expect(block.type === 'paragraph' && flatten(block.children)).toBe(html);
  });
});

describe('hostile input', () => {
  // Each case is ~60 KB; a quadratic scan takes seconds here and far longer on a phone.
  it.each([
    ['unclosed *', '*a '.repeat(20000)],
    ['unclosed **', '**a '.repeat(15000)],
    ['unclosed __', '__a '.repeat(15000)],
    ['unclosed [', '['.repeat(60000)],
    ['[label]( runs', '[a]('.repeat(15000)],
    ['backtick runs', '` `` '.repeat(12000)],
    ['soft breaks with trailing spaces', 'a  b\n'.repeat(12000)],
    ['heading with a long run of spaces', `# a${' '.repeat(60000)}x`],
    ['run of * before text', `${'*'.repeat(60000)}a`],
    ['run of * between words', `a${'*'.repeat(30000)}b${'*'.repeat(30000)}c`],
    ['failed images', '![a]('.repeat(12000)],
  ])('parses %s quickly', (_name, hostile) => {
    const started = Date.now();
    parseMarkdown(hostile);
    // Each takes a few milliseconds; the budget only catches quadratic regressions.
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('bounds nesting depth', () => {
    const deep = `${'> '.repeat(50)}quote\n\n${'**'.repeat(50)}x${'**'.repeat(50)}`;
    expect(() => parseMarkdown(deep)).not.toThrow();
  });

  it('bounds nesting of images in alt text and links in labels', () => {
    const images = `${'!['.repeat(5000)}x${'](https://i.test/a.png)'.repeat(5000)}`;
    const links = `${'[!['.repeat(5000)}x${'](https://i.test/a.png)](https://x.test)'.repeat(5000)}`;
    expect(() => parseMarkdown(images)).not.toThrow();
    expect(() => parseMarkdown(links)).not.toThrow();
  });
});
