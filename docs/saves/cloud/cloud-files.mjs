// One listing and one download per revision shared by the numbered and
// system watches. Both transports provide normalized {path,size,modified,tag}
// rows and read(path,tag) rejects a revision superseded during download.
export function sharedFiles({list:fetchRows,read,watch,signal:lifetime}){
  let entries=[],listed=0,listing,waiting;
  function savedFile({path,modified,size,tag}){
    let pending;
    const slot=path.split('/')[0];
    const file={lastModified:modified,size,async arrayBuffer(){
      // Reuse the bytes only until this slot changes, and retry failed reads.
      pending??=read(path,tag).catch(e=>{pending=null;throw e;});
      return (await pending).slice(0);
    }};
    return {slot,file,revision:tag};
  }
  async function list(){
    const files=await fetchRows();
    lifetime.throwIfAborted();
    const old=new Map(entries.map(v=>[v.revision,v]));
    entries=files.map(v=>old.get(v.tag)||savedFile(v))
      .sort((a,b)=>b.file.lastModified-a.file.lastModified||a.slot.localeCompare(b.slot));
    listed=performance.now();
  }
  function scan(){
    listing??=list().finally(()=>{listing=null;});
    return listing;
  }
  async function files(role){
    // Numbered slots and SYSI share the scan and in-flight requests.
    if(!listed||performance.now()-listed>1500)await scan();
    const results=entries.filter(item=>item.slot.endsWith('SYSI')===(role==='system'));
    if(!results.length)throw Object.assign(new Error('No matching save'),{code:'empty'});
    return results;
  }
  // Both watches may wait on the same Dropbox cursor. The last cancellation
  // stops the HTTP request when hidden or paused. A fresh scan advances it.
  function wait(signal){
    if(!waiting){
      const abort=new AbortController();
      const entry={abort,users:0};
      waiting=entry;
      entry.promise=watch(AbortSignal.any([lifetime,abort.signal])).finally(()=>{
        if(waiting===entry){waiting=null;listed=0;}
      });
    }
    const current=waiting;
    current.users++;
    return new Promise((resolve,reject)=>{
      function leave(){
        signal.removeEventListener('abort',cancel);
        if(!--current.users&&waiting===current){
          waiting=null;
          current.abort.abort();
        }
      }
      function cancel(){leave();reject(signal.reason);}
      signal.addEventListener('abort',cancel,{once:true});
      current.promise.then(()=>{if(!signal.aborted){leave();resolve();}},
        err=>{if(!signal.aborted){leave();reject(err);}});
    });
  }

  function invalidate(){listed=0;entries=[];}
  lifetime.addEventListener('abort',invalidate,{once:true});
  return {files,scan,wait:watch?wait:null,invalidate};
}
