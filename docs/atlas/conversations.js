import data from './room-talk-data.js';
import {guide} from '../guide/guide-root.js';
import {skillMention} from '../compendium/skill-links.mjs';

const {labels:L,rooms}=data;
function element(tag,style,text){
  const node=document.createElement(tag);
  if(style)node.className=style;
  if(text!=null)node.textContent=text;
  return node;
}
function message(node,text){
  // Ayase names the spell she might cast. Other dialogue can use a
  // skill's name as a title (Elly's “Crawling Chaos”) or a player's name.
  for(const part of text.split(/(\{\w+\}|(?<=\bcast )Agi\b)/)){
    if(part==='Agi'){node.append(skillMention(part));continue;}
    const key=part.slice(1,-1);
    if(!part.startsWith('{')||!Object.hasOwn(L,key)){node.append(part);continue;}
    const name=key==='firstName'?guide?.querySelector('#cast-name')?.value.trim():'';
    node.append(name||element('span','talk-field',L[key]));
  }
  return node;
}
function face(index){
  const icon=element('span','talk-face');
  icon.setAttribute('aria-hidden','true');
  if(index==null)icon.classList.add('talk-voice');
  else icon.style.backgroundPosition=(-48*(index%16))+'px '+(-56*Math.floor(index/16))+'px';
  return icon;
}
function section(label,style){
  const group=element('details',style);
  group.append(element('summary','',label));
  return group;
}

// The game can change its answer on a second interaction without a room exit.
// Keep those lines separate from the responses to the player's choices.
function transcript(voice){
  const group=element('div','talk-pages');
  const first=voice.pages[0].branch;
  const extra=voice.pages.filter(p=>p.branch!==first&&!p.repeat);
  const label=extra.every(p=>p.replyTo)?L.replies:extra.some(p=>p.replyTo)?L.mixed:L.conditions;
  let stream=group,other,reply,branch,speaker;
  for(const page of voice.pages){
    if(branch!==page.branch||page.replyTo!==reply){
      if(page.branch!==first&&(!other||page.repeat)){
        other=section(page.repeat?L.again:label,'talk-other');
        group.append(other);
      }
      stream=element('div','talk-part');
      (other||group).append(stream);
      branch=page.branch;
      reply=page.replyTo;
      speaker=undefined;
      if(reply)stream.append(message(element('p','talk-reply'),L.reply.replace('{answer}',reply)));
      if(page.condition)stream.append(element('p','talk-note',page.condition));
    }
    if(speaker!==page.speaker){
      speaker=page.speaker;
      stream.append(message(element('strong','talk-speaker'),speaker||L.voice));
    }
    stream.append(message(element('p'),page.text));
    if(page.menu){
      stream.append(element('strong','talk-speaker',L.option));
      const options=element('ul','talk-options');
      for(const choice of page.menu)options.append(message(element('li'),choice));
      stream.append(options);
    }
  }
  if(voice.note)group.append(element('p','talk-note',voice.note));
  return group;
}

function heading(person){
  const line=element('span','talk-who');
  line.append(message(element('strong'),person.name+(person.number?' · '+L.spot+' '+person.number:'')));
  line.append(element('span','talk-time',person.when));
  return line;
}
function position(room,person){
  const item=section('','talk-person');
  const top=item.firstElementChild;
  top.append(face(person.voices[0].portrait),heading(person));
  const content=element('div','talk-lines');
  if(person.voices.length===1){
    content.append(transcript(person.voices[0]));
  }else{
    for(const voice of person.voices){
      const version=section('','talk-version');
      version.firstElementChild.append(face(voice.portrait),heading(voice));
      version.append(transcript(voice));
      content.append(version);
    }
  }
  const link=element('a','talk-map-link',L.map);
  link.href=new URL('#'+new URLSearchParams({map:room.world,pin:person.id}),location.href).href;
  content.append(link);
  item.append(content);
  return item;
}

// A native dialog belongs to the Persona host. Atlas keeps the pin card,
// selection, map camera and history while the reader looks at the dialogue.
export function setupConversations(host,signal){
  const dialog=element('dialog','talk-room');
  dialog.setAttribute('aria-labelledby','talk-title');
  dialog.setAttribute('data-atlas-keep-selection','');
  const header=element('header');
  const title=element('h2');
  title.id='talk-title';
  const close=element('button','talk-close','×');
  close.type='button';
  close.setAttribute('aria-label',L.close);
  const names=element('div');
  names.append(element('span','talk-heading',L.panel),title);
  header.append(names,close);
  const body=element('div','talk-scroll');
  dialog.append(header,body);
  document.body.append(dialog);

  function open(room,pin){
    const selected=room.people.find(p=>p.id===pin);
    title.textContent=room.title;
    body.replaceChildren(element('p','talk-intro',L.info));
    const list=element('div','talk-list');
    const order=selected?[selected,...room.people.filter(p=>p!==selected)]:room.people;
    for(const person of order){
      const item=position(room,person);
      item.open=person===selected;
      list.append(item);
    }
    body.append(list);
    dialog.showModal();
    body.scrollTop=0;
  }
  function dismiss(){dialog.close();}
  function attachRoster(shell,area){
    const room=rooms[area];
    if(!room||room.world!==shell.dataset.world)return;
    const body=shell.querySelector('#atlas-selection-body');
    const reference=body?.querySelector('#atlas-selection-collectible');
    if(!reference||reference.querySelector('.talk-roster'))return;
    // One-way rooms have no return action to share.
    let actions=reference.querySelector('.detail-actions');
    if(!actions){
      actions=element('div','detail-actions');
      reference.append(actions);
      reference.hidden=body.hidden=false;
    }
    const button=element('button','talk-roster',L.roster);
    button.type='button';
    button.setAttribute('aria-haspopup','dialog');
    button.dataset.room=area;
    actions.append(button);
  }
  // Keep the native dialog's Escape handling separate from the map's.
  dialog.addEventListener('keydown',event=>event.stopPropagation(),{signal});
  close.addEventListener('click',dismiss,{signal});
  dialog.addEventListener('click',event=>{
    if(event.target.closest('a.talk-map-link'))dismiss();
    else if(event.target===dialog){
      const rect=dialog.getBoundingClientRect();
      if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dismiss();
    }
  },{signal});
  host.addEventListener('click',event=>{
    const button=event.target.closest('button.talk-roster');
    if(button){
      event.stopPropagation();
      open(rooms[button.dataset.room]);
      return;
    }
    const link=event.target.closest('a[href*="&talk="]');
    if(!link||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const params=new URLSearchParams(link.hash.slice(1));
    const room=rooms[params.get('talk')];
    if(!room||room.world!==params.get('map'))return;
    event.preventDefault();
    event.stopPropagation();
    open(room,params.get('pin'));
  },{signal,capture:true});
  // Also support copied links and opening a conversation in another tab.
  function readHash(hash){
    const params=new URLSearchParams(hash.slice(1));
    const room=rooms[params.get('talk')];
    if(room&&room.world===params.get('map'))open(room,params.get('pin'));
    else if(dialog.open)dismiss();
  }
  // A fresh mount receives its incoming address from the host. A mounted
  // project also responds to normal hash changes between pins.
  window.addEventListener('hashchange',()=>readHash(location.hash),{signal});
  signal.addEventListener('abort',()=>{if(dialog.open)dismiss();dialog.remove();},{once:true});
  return {attachRoster,dismiss,readHash};
}
