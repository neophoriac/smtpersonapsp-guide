// A browser can refuse local modules before Atlas can show its server notice.
// This classic script runs before app.js and leaves successful starts alone.
if (location.protocol==='file:') {
  const app=document.querySelector('script[data-guide-app]');
  app.addEventListener('error',()=>{
    document.getElementById('file-status').hidden=false;
  },{once:true});
} else if(document.querySelector('[data-map-entry]')){
  // A missing entry module cannot provide its own recovery controls.
  document.querySelector('script[data-guide-app]').addEventListener('error',()=>{
    const status=document.getElementById('load-status');
    const reload=document.createElement('button');
    reload.textContent='Reload';
    reload.onclick=()=>location.reload();
    status.replaceChildren('Couldn’t load the map. ',reload);
    status.hidden=false;
    if(document.activeElement===document.body)reload.focus({preventScroll:true});
  },{once:true});
}
