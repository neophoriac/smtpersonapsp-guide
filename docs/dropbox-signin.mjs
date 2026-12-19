import {dropboxCallback} from './dropbox-browser.mjs';

const error=code=>Object.assign(new Error('Dropbox sign-in'),{code});

// Called synchronously by the submit handler, before PKCE's async digest.
// The provider never receives an opener. A per-attempt, same-origin channel
// also works when the provider isolates its window with COOP.
export function openDropboxPopup(){
  const popup=window.open('about:blank','_blank','popup,width=620,height=760');
  if(!popup)throw error('popup');
  popup.opener=null;
  const close=()=>{try{popup.close();}catch{}};
  async function code(url,signal){
    signal.throwIfAborted();
    const target=new URL(url),params=target.searchParams,state=params.get('state');
    if(target.origin+target.pathname!=='https://www.dropbox.com/oauth2/authorize'||
      params.get('redirect_uri')!==dropboxCallback||!state||!/^[\w-]{32}$/.test(state))throw error('config');
    const channel=new BroadcastChannel('persona-dropbox-'+state);
    let timer,cancel;
    try{
      return await new Promise((resolve,reject)=>{
        cancel=()=>reject(signal.reason);
        signal.addEventListener('abort',cancel,{once:true});
        timer=setTimeout(()=>reject(error('popupTimeout')),180000);
        channel.onmessage=({origin,data})=>{
          if(origin!==location.origin||data?.state!==state)return;
          if(typeof data.code!=='string'||!data.code||data.code.length>2048)reject(error('popupDenied'));
          else resolve(data.code);
        };
        popup.location.replace(url);
      });
    }finally{
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      channel.close();
      close();
    }
  }
  return {code,close};
}
