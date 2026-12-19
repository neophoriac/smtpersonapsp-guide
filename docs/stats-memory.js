// Keeps each Stats calculator's values between visits. One localStorage record holds every
// calculator's last values by field name. stats-calc.js decides which fields exist and checks
// each saved value against its field before using it. Storage that is full, blocked or holds
// something unreadable behaves as if nothing was saved.
const KEY='persona:ulus10432:stats-calculators:v1';

const isRecord=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);

function readAll(){
  try{
    const saved=JSON.parse(localStorage.getItem(KEY));
    return isRecord(saved)?saved:{};
  }catch{return {};}
}

function writeAll(records){
  try{
    if(Object.keys(records).length)localStorage.setItem(KEY,JSON.stringify(records));
    else localStorage.removeItem(KEY);
  }catch{/* Keep the values for this visit only. */}
}

// One calculator's saved values as {field name: string or boolean}, or null.
export function loadValues(kind){
  const record=readAll()[kind];
  return isRecord(record)?record:null;
}

export function saveValues(kind,values){
  writeAll({...readAll(),[kind]:values});
}

export function forgetValues(kind){
  const records=readAll();
  delete records[kind];
  writeAll(records);
}
