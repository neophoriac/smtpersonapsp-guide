// Owns the articles that index.html ships inert inside <template data-page-shelf>,
// such as the 152 demon pages. Template content stays out of the document, so
// these pages add nothing to the work of layout, style or page-wide scans until
// a reader opens one. The first time a shelved page is asked for, its article
// moves into the Guide just before its template and stays there, hidden like
// any other article until app.js shows it. Moving keeps the node's identity, so
// a reference taken with peek() stays valid after take().
import {guide} from './guide-root.js';

const shelved=new Map();
for(const template of guide?.querySelectorAll('template[data-page-shelf]')||[])
  for(const article of template.content.querySelectorAll('article[data-page]'))
    shelved.set(article.dataset.page,{template,article});

export const isShelved=key=>shelved.has(key);

// The article for a page still on the shelf, without placing it.
export const peekShelved=key=>shelved.get(key)?.article;

// Places a shelved article in the Guide and returns it, or nothing if the key
// is not on the shelf.
export function takeShelved(key) {
  const entry=shelved.get(key);
  if(!entry) return;
  shelved.delete(key);
  entry.template.before(entry.article);
  return entry.article;
}
