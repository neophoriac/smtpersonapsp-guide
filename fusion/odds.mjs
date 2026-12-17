// Use the same rounding for the calculator and the inventory.
export function fusionPercent(count,total){
  const percent=100*count/total;
  return (percent<1?'under 1':percent.toFixed(1).replace(/\.0$/,''))+' %';
}
