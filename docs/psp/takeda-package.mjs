export async function loadNative(){
  const {nativePackage}=await import('./native-slot.mjs');
  const read=async file=>{
    const response=await fetch(new URL(file,import.meta.url));
    if(!response.ok)throw Error('Battle data unavailable');
    return response.arrayBuffer();
  };
  const [base,menu]=await Promise.all([read('./battle.pack').then(unpack),read('./menu.pack')]);
  return nativePackage(base,menu);
}
// The guide only needs this package when the player starts a PSP test.
export async function unpack(bytes){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const all=new Uint8Array(await new Response(stream).arrayBuffer());
  const end=4+new DataView(all.buffer).getUint32(0,true);
  const {version,wasm,parts,state,files,options}=JSON.parse(new TextDecoder().decode(all.subarray(4,end)));
  if(version!==1||end>=all.length)throw Error('package');
  function block(start,length){
    if(start<0||length<=0||end+start+length>all.length)throw Error('package');
    return all.subarray(end+start,end+start+length);
  }
  const region=([key,start,length])=>[key,block(start,length)];
  const core=await WebAssembly.compile(block(...wasm));
  return {input:{state,wasm:core,parts:parts.map(region),files:Object.fromEntries(files.map(region))},options};
}
