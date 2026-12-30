import {encounterFor,firstStage} from './boss-encounter.mjs';
import {link} from '../tracker/tracker-dom.mjs';

let planner;
export function visitPlanner(page,observe,signal){
 if(page.dataset.page==='battle-planner'){
   const root=page.querySelector('[data-planner]');
   const requested=location.hash.split('/')[1];
   if(!planner){
     root.textContent='Loading Battle Planner…';
     planner=import('./planner.mjs').then(({setup})=>setup(root,observe,signal));
   }
   planner.then(show=>{if(!page.hidden&&!signal.aborted)show(requested);}).catch(()=>{
     planner=null;
     root.textContent='The planner couldn’t load. Reload the guide to try again.';
   });
 }else if(page.dataset.page.startsWith('bosses/')){
   const links=page.querySelector('.boss-links');
   if(!links)return;
   let a=page.querySelector('[data-battle-link]');
   if(!a){
     a=link('Open Battle Planner','battle-planner');
     a.dataset.battleLink='';
     links.children[0].after(a);
     page.addEventListener('page-tab',update,{signal});
   }
   function update(){
     const check=page.querySelector('.page-tab-panel:not([hidden]) [data-boss-check]')||page.querySelector('[data-boss-check]');
     a.href='#battle-planner/'+firstStage(encounterFor(Number(check?.dataset.bossCheck))??5);
   }
   update();
 }
}
