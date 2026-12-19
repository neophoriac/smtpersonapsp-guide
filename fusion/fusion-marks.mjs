// Fusion marks as the game draws them in its card grid: one symbol per pair. The order pair picks the
// glyph (an arrow when a skill can pass on, otherwise the ring) and the Type pair tints it white, blue
// or orange. Checked cell by cell against a photo of the PSP grid (12 cards, 144 pairs).
// The glyphs are the HD pack's FusionCircles and FusionMarks sprites, used as masks (fusion-marks.css).

// The game's fusion legend, word for word (EBOOT data +0x70B10-0x70E58).
export const LEGEND={
  normal:'Normal fusion combination.',prohibited:'Prohibited fusion combination.',inherit:'Fusion may inherit a skill.',
  type:['Unaffected by Types.','Both cards the same Type.','Opposed Types. Fusion accident likely.'],
  order:[null,'Both cards the same order.','Orders are compatible.','Orders are incompatible.'],
};
// What the legend cannot say: how the grid combines its two kinds of symbol.
const COMBINED='In the card list an arrow stands in for the ring and takes its colour. A blue horizontal arrow means the cards share a Type and their Orders are compatible.';

const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
// data-glyph: ring, x, or the order code 1 (same) 2 (compatible) 3 (incompatible). data-type: 0 1 2.
const glyph=(g,type=0)=>`<span class="fz-glyph" data-glyph="${g}" data-type="${type}"></span>`;

export const markLabel=(type,order)=>`${LEGEND.type[type]} ${LEGEND.order[order]??'No skill passes on.'}`;

export function mark(type,order,{big=false}={}){
  const label=markLabel(type,order);
  return `<span class="fz-mark${big?' is-big':''}" role="img" aria-label="${esc(label)}" data-tip="${esc(label)}">${glyph(order||'ring',type)}</span>`;
}

export const prohibited=`<span class="fz-mark" role="img" aria-label="${LEGEND.prohibited}" data-tip="${LEGEND.prohibited}">${glyph('x')}</span>`;

// The game's Key screen: each symbol on its own, then how the grid combines them.
export function legendMarkup(){
  const row=(m,t)=>`<li><span class="fz-mark is-key">${m}</span><span>${esc(t)}</span></li>`;
  return `<ul>${row(glyph('ring'),LEGEND.normal)}${row(glyph('x'),LEGEND.prohibited)}${row(glyph(1)+glyph(2)+glyph(3),LEGEND.inherit)}</ul>`+
    `<ul>${[1,2,3].map(o=>row(glyph(o),LEGEND.order[o])).join('')}</ul>`+
    `<ul>${[0,2,1].map(t=>row(glyph('ring',t),LEGEND.type[t])).join('')}</ul>`+
    `<p class="fz-legend-note"><span class="fz-mark">${glyph(2,1)}</span><span>${esc(COMBINED)}</span></p>`;
}

export function fusionKey(){
  return '<details class="fz-legend"><summary aria-label="Key: what the symbols mean">Key</summary>'+
    '<div class="fz-legend-body" data-legend>'+legendMarkup()+'</div></details>';
}
