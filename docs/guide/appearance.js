// Both hosts run this before loading styles. The same toolbar button moves
// with the Guide when the active Atlas world changes.
(() => {
  const key='persona:ulus10432:appearance:v1';
  const root=document.documentElement;
  const lifetime=new AbortController();
  const {signal}=lifetime;
  let button;

  function apply(value){
    const dark=value!=='light';
    root.dataset.guideTheme=dark?'dark':'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content',dark?'#16151c':'#faf9ff');
    if(!button)return;
    button.setAttribute('aria-pressed',String(dark));
    button.dataset.tip=dark?'Switch to light mode':'Switch to dark mode';
  }
  function restore(){
    try{apply(localStorage.getItem(key));}
    catch{apply(root.dataset.guideTheme);}
  }
  restore();
  // The button sits in the Guide's toolbar, which is out of the document
  // while the map shows (guide-root.js). Find it when parsing ends:
  // the document turns interactive before any module script runs. The
  // reference stays valid while the Guide is out.
  function connect(){
    button=document.querySelector('[data-guide-appearance]');
    if(!button)return;
    apply(root.dataset.guideTheme);
    button.addEventListener('click',()=>{
      const next=root.dataset.guideTheme==='dark'?'light':'dark';
      apply(next);
      try{localStorage.setItem(key,next);}catch{/* Keep the choice for this page. */}
    },{signal});
  }
  if(document.readyState==='loading')document.addEventListener('readystatechange',connect,{once:true,signal});
  else connect();
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null)restore();
  },{signal});
  window.addEventListener('pageshow',event=>{if(event.persisted)restore();},{signal});
  window.addEventListener('pagehide',event=>{if(!event.persisted)lifetime.abort();},{signal});
})();
