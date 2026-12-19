// A browser can refuse local modules before Atlas can show its server notice.
// This classic script runs before app.js and leaves successful starts alone.
if (location.protocol==='file:') {
  const app=document.querySelector('script[data-guide-app]');
  app.addEventListener('error',()=>{
    document.getElementById('file-status').hidden=false;
  },{once:true});
}
