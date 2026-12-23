// The 24 × 32 poses stay upright. The left earring shows in the front, back
// and west views. His left breast pocket and crest show in front and west.
const palette={
  '#':'#100d20', n:'#191833', b:'#30305b', i:'#575c8e', l:'#acafd7',
  d:'#793a31', s:'#c16544', t:'#f49c63', f:'#ffcc90', h:'#ffe1a9',
  e:'#963832', w:'#fff8e6', a:'#53eeeb', y:'#ffce67',
  r:'#f26248', u:'#5678ca', k:'#92a542',
  v:'#4f485f', g:'#77798f', m:'#a5a8b7', c:'#d0d4df', p:'#f2f3fa'
};

// Each letter paints one pixel. Merge horizontal runs into paths by colour
// once per pose so the turn marker is a self-contained Atlas pin image.
function figure(rows){
  const paths=new Map();
  for(const [y,row] of rows.entries()){
    for(const run of row.matchAll(/([^.])\1*/g)){
      const color=palette[run[1]],width=run[0].length;
      const rect=`M${run.index-12} ${y-16}h${width}v1h-${width}Z`;
      paths.set(color,(paths.get(color)||'')+rect);
    }
  }
  return Array.from(paths,([fill,d])=>`<path fill="${fill}" d="${d}"/>`).join('');
}

// Keep the torso and accessories from the direction marker. At mid-stride
// lift one foot for a front/back view or spread the legs in profile.
function pose(rows,profile=false){
  const stand=figure(rows);
  const stride=foot=>figure(rows.map((row,y)=>{
    if(y<28)return row;
    if(profile){
      const gap=y>=30?2:1;
      return row.slice(gap,12)+'.'.repeat(2*gap)+row.slice(12,-gap);
    }
    const lifted=rows[y+1]||'.'.repeat(24);
    return foot?row.slice(0,12)+lifted.slice(12):lifted.slice(0,12)+row.slice(12);
  }));
  return [stand,stride(0),stride(1)];
}
const poses={
  north:pose([
    '.......###..............',
    '.....###nn######........',
    '....#nnbn#nnbbbn##......',
    '...#nbbnnbbbnnbibn##....',
    '..#nbibnniibnbbiibbn#...',
    '..#nibnnbibnnniilibn#...',
    '.#nbbnnbbnnnnbbibnnbn#..',
    '.#nnnbbnnn#nnbbnn#nnn#..',
    '.#nnnnnnn#nnnnnnn#nbn#..',
    '..#nn#nnnbnnn#nnnn#nn##.',
    '..#nbn#nbbn#n#nbnn#nn#..',
    '..#nnb#nnnn#nnnnbn#n#...',
    '.#st#nn#nnn#nnnn#n#tt#..',
    '.#tw##nn##nnnnn#nn#ts#..',
    '..#aa#nnn#nn#n#nn#n##...',
    '...###.#nn##n#nn##.#....',
    '.......##st##st##.......',
    '.......##########.......',
    '......#c#nbbbbn#m#......',
    '.....#pc########mg#.....',
    '....#pcmccccccmmmg#.....',
    '....#cm#mcmgmmmgmg#.....',
    '....#mg#mmmggmg#mg#.....',
    '....#gv#mmmgggg#gv#.....',
    '....#tt#mgmgmgv#tf#.....',
    '....#ts#gggggvv#st#.....',
    '.....###vvvvvvv###......',
    '.......#cmg##mgv#.......',
    '.......#mmg##mgv#.......',
    '.......#ggv##gmv#.......',
    '.......#nnn##nnn#.......',
    '.......####..####.......'
  ]),
  east:pose([
    '...........###..........',
    '.......####nn####.......',
    '.....##nbbbnnnnbn##.....',
    '....#nbiibnnbbnnbbn#....',
    '...#nblibnbbiin#nibn#...',
    '..#nbibnnbilbnnb#nibn#..',
    '..#ibnnnbiibnnnb#nbbn#..',
    '.#nbnnnbbbnnnn##f#nn#...',
    '.#nnnbnnnnnn##stf#n#....',
    '.#nnnnnnnbn#stfftf##....',
    '..#n#nnbnnn#tff###f#....',
    '.#nnnn##nn#stffw##f#....',
    '..#n##st#n#tfffwe#tf#...',
    '..##n#ttt##tffffstt#....',
    '...#n##s#n#tffffff#.....',
    '...##.#sstffftffdd#.....',
    '.......##ssttffff#......',
    '.......#####sst##.......',
    '.......#bbn#####........',
    '......#m###bn#y#........',
    '......#mcpmm###c#.......',
    '......#gcmmg#mmg#.......',
    '......#gmcmg#mg#........',
    '......#gmggv#mg#........',
    '......#gv###mmg#........',
    '......#g#fft#gg#........',
    '.......##tts#vv#........',
    '.......#m##ggmg#........',
    '.......#gmv#gmv#........',
    '.......#ggv#ggv#........',
    '.......#nbb##nbi##......',
    '.......###########......'
  ],true),
  south:pose([
    '.............###........',
    '........######n####.....',
    '......##nbbbnn#nnb##....',
    '....##nbiiinnbnbbnn##...',
    '...#nbillbnnbb#nibbn#...',
    '..#nbiibnnnblin#bilb##..',
    '..#nbbn##nbibn##nbibn#..',
    '.#nbnn#s#nbn##t#nnbbn#..',
    '.#nn##t#nn##tffs#nnnn##.',
    '.#n#st#nn#tfffhhf#nnn#..',
    '.#n#t#nn#tfhhhfff#nn##..',
    '..##s###ffhhff###t#n#...',
    '.#t#tw##tfhfft##wf##t#..',
    '.#s#twe#tfffft#ewf#wt#..',
    '..##ftstffffffsttf#aa#..',
    '...##tffffddffffts###...',
    '.....##tffffffts##......',
    '.......###ttss###.......',
    '......#p#ny##ny#c#......',
    '.....#pcn##nn##gmg#.....',
    '....#pccmcg##cmcmg#.....',
    '....#cm#mcgn#vvvmg#.....',
    '....#cm#mcgn#nr#mg#.....',
    '....#gv#mmgn#upbgv#.....',
    '....#ft#mmgn#bubft#.....',
    '....#st#ggvn#vk#ts#.....',
    '.....###vvv##vv###......',
    '.......#mcg##mgv#.......',
    '.......#mmg##mgv#.......',
    '.......#gmv##ggv#.......',
    '......#ibn#..#ibn#......',
    '......#####..#####......'
  ]),
  west:pose([
    '..........###...........',
    '.......####nn####.......',
    '.....##nbnnnnbbbn##.....',
    '....#nbbnnbbnnbiibn#....',
    '...#nbin#niibbnbilbn#...',
    '..#nbin#bnnblibnnbibn#..',
    '..#nbbn#bnnnbiibnnnbi#..',
    '...#nn#f##nnnnbbbnnnbn#.',
    '....#n#ft#nnnnnnnbnnnn#.',
    '....##ttf#nnnnnbnnnnnn#.',
    '....#f###t#nnnnbbnn#n#..',
    '....#f##w#tt#nnn##nnnn#.',
    '...#ft#ewfff#nn#ts##n#..',
    '....#tstfffft##twt#n##..',
    '.....#ffffffft#naa##n#..',
    '.....#ddfftffftss#.##...',
    '......#ffffttss##.......',
    '.......##tss#####.......',
    '........#####nbb#.......',
    '........#y#nb###m#......',
    '.......#c###mmpcm#......',
    '.......#gvv#gmmcg#......',
    '........#rn#gmcmg#......',
    '........#pubvggmg#......',
    '........#ukb###vg#......',
    '........#gg#tff#g#......',
    '........#vv#stt##.......',
    '........#gmgg##m#.......',
    '........#vmg#vmg#.......',
    '........#vgg#vgg#.......',
    '......##ibn##bbn#.......',
    '......###########.......'
  ],true)
};

export function playerFigure(facing,foot=0){
  return poses[facing][foot];
}

const angle={north:0,east:90,south:180,west:270};

// Gold marks facing. The mint arrow points from the entry square to the tile.
// When they point the same way, place the two marks beside each other.
export function playerIcon(facing,heading){
  const offset=facing===heading?9:0;
  const tip=facing==='east'||facing==='west'?-14:-18;
  const stem=heading==='east'||heading==='west'?-13:-17.3;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="-28 -28 56 56">
    <g shape-rendering="crispEdges">${playerFigure(facing)}</g>
    <g stroke="#1b1031" stroke-linejoin="round" stroke-width="1.8">
      <path transform="rotate(${angle[facing]}) translate(${offset} ${tip})" d="M-8 0L0 -9L8 0Z" fill="#ffcf5f"/>
      <path transform="rotate(${angle[heading]}) translate(${-offset} 0)" d="M-3 ${stem}V-20H-7.5L0-27L7.5-20H3V${stem}Z" fill="#68ffdc"/>
    </g>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
