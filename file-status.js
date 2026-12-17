// A browser can refuse local modules before Atlas can show its server notice.
// This classic script runs before app.js and leaves successful starts alone.
if (location.protocol==='file:') {
  const app=document.querySelector('script[type="module"][src="app.js"]');
  app.addEventListener('error',()=>{
    document.getElementById('file-status').hidden=false;
  },{once:true});
}
