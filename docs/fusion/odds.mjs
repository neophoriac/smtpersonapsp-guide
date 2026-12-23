// Use the same rounding for the calculator and the inventory.
const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
export function fusionPercent(count,total){
  const percent=100*count/total;
  return (percent<1?'under '+format.format(1):format.format(percent))+'\u00a0%';
}
