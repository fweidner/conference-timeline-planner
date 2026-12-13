import { describe, expect, it } from 'vitest';
import { markdownToText, renderMarkdown } from '../../src/lib/core/markdown.ts';

describe('markdown', () => {
	it('escapes HTML before formatting', () => {
		expect(renderMarkdown('<script>alert(1)</script> **b**')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt; <strong>b</strong></p>');
	});
	it('only links http(s) and mailto', () => {
		expect(renderMarkdown('[x](javascript:alert(1))')).not.toContain('<a');
		expect(renderMarkdown('[PCS](https://example.org)')).toContain('<a href="https://example.org"');
	});
	it('lists and paragraphs', () => {
		expect(renderMarkdown('Intro\n\n- a\n- b\n\n1. one')).toBe('<p>Intro</p>\n<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n<ol>\n<li>one</li>\n</ol>');
	});
	it('plain text', () => expect(markdownToText('**Hi** [PCS](https://x.org)')).toBe('Hi PCS (https://x.org)'));
});
