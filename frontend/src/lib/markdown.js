import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import { escapeHtml, highlight } from './highlight';

// Model output is untrusted: raw HTML is shown as text and the final HTML is sanitised.
const md = new Marked({ gfm: true, breaks: false });
md.use({
  renderer: {
    code({ text, lang }) {
      const language = (lang || '').trim().split(/\s+/)[0];
      return `<pre><button type="button" class="md-copy">Copy</button><code class="hljs">${highlight(text, language)}</code></pre>`;
    },
    html({ text }) {
      return escapeHtml(text);
    },
  },
});

export function renderMarkdown(source = '') {
  return DOMPurify.sanitize(md.parse(source || ''), { ADD_ATTR: ['target'] });
}
