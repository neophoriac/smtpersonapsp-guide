// Static directory pages are also the source of in-app visits. Keep each
// visited node (including its form and disclosure state) for this document.
import {guide} from './guide-root.js';
import {loadStyles} from './guide-styles.mjs';

const index=document.getElementById('guide-index');
export const {routes,menu,initialProgress,portraits}=index?JSON.parse(index.textContent):{routes:{},menu:[]};
const base=document.querySelector('base');
// Relative assets must continue to resolve at the mount point after pushState.
if(base)base.href=base.href;
const paths=new Map(Object.entries(routes).map(([id,path])=>[new URL(path,document.baseURI).pathname,id]));
export const pathKey=url=>paths.get(url.pathname.replace(/\/index\.html$/,'/'));
export const hasPage=id=>Object.hasOwn(routes,id);
const metadata=root=>({
  title:root.querySelector('title').textContent,
  description:root.querySelector('meta[name=description]').content,
  canonical:root.querySelector('link[rel=canonical]')?.getAttribute('href'),
});

export function createShelf(signal){
  const articles=new Map(),head=new Map(),pending=new Map();
  const first=guide?.querySelector('article[data-page]');
  if(first){
    articles.set(first.dataset.page,first);
    head.set(first.dataset.page,metadata(document));
  }
  async function fetchPage(id){
    const response=await fetch(routes[id],{signal});
    if(!response.ok)throw Error('Page unavailable: '+id);
    const template=document.createElement('template');
    template.innerHTML=await response.text();
    signal.throwIfAborted();
    const node=template.content.querySelector('main#guide > article[data-page]');
    if(node?.dataset.page!==id)throw Error('Wrong page for '+id);
    head.set(id,metadata(template.content));
    node.hidden=true;
    guide.append(node);
    articles.set(id,node);
    return node;
  }
  function load(id){
    if(!hasPage(id))throw Error('Unknown page '+id);
    if(!articles.has(id)&&!pending.has(id)){
      pending.set(id,fetchPage(id).finally(()=>pending.delete(id)));
    }
    return Promise.all([articles.get(id)||pending.get(id),loadStyles(id)]).then(([node])=>node);
  }
  function show(id){
    const page=articles.get(id);
    guide.querySelector(':scope > .static-links')?.remove();
    for(const node of articles.values())node.hidden=node!==page;
    const {title,description,canonical}=head.get(id);
    document.title=title;
    document.querySelector('meta[name=description]').content=description;
    const link=document.querySelector('link[rel=canonical]');
    if(canonical){
      document.querySelector('meta[name=robots]')?.remove();
      const target=link||document.createElement('link');
      target.rel='canonical';
      target.href=canonical;
      if(!link)document.head.append(target);
    }else{
      link?.remove();
      if(!document.querySelector('meta[name=robots]')){
        const meta=document.createElement('meta');
        meta.name='robots';
        meta.content='noindex';
        document.head.append(meta);
      }
    }
    return page;
  }
  return {load,show,get:id=>articles.get(id)};
}
