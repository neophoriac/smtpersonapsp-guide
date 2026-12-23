import sizes from './art-data.mjs';

export function setArtwork(img,src){
  const [width,height]=sizes[src];
  img.width=width;
  img.height=height;
  img.src=src;
  return img;
}
export function artAttributes(src){
  const [width,height]=sizes[src];
  return 'width="'+width+'" height="'+height+'"';
}
