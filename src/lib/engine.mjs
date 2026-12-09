export const MAX_ROWS = 2000;
export const MAX_FIELDS = 40;

export function validateFields(fields) {
  if (!Array.isArray(fields) || !fields.length || fields.length > MAX_FIELDS) throw Error("Define entre 1 y 40 campos.");
  const ids = new Set();
  for (const f of fields) {
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(f.id) || !String(f.label).trim() || !["text","number","date","boolean","money"].includes(f.type) || ids.has(f.id)) throw Error("Campo inválido o duplicado.");
    ids.add(f.id);
  }
}
export function normalizeValue(field, raw) {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    if (field.required) throw Error(field.label + ": requerido");
    return "";
  }
  const s = String(raw).trim();
  if (s.length > 2000) throw Error(field.label + ": máximo 2000 caracteres");
  if (field.type === "number") {
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s)) throw Error(field.label + ": número inválido");
    const n = Number(s);
    if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw Error(field.label + ": fuera de rango");
    return n;
  }
  if (field.type === "money") return parseMoney(s) / 100;
  if (field.type === "boolean") {
    if (["true","1","sí","si","yes"].includes(s.toLowerCase())) return true;
    if (["false","0","no"].includes(s.toLowerCase())) return false;
    throw Error(field.label + ": use sí o no");
  }
  if (field.type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw Error(field.label + ": use AAAA-MM-DD");
    const d = new Date(s + "T00:00:00Z");
    if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== s) throw Error(field.label + ": fecha inválida");
    return s;
  }
  return s;
}
export function normalizeRecord(fields, values) {
  validateFields(fields);
  return Object.fromEntries(fields.map(f=>[f.id, normalizeValue(f, Object.hasOwn(values,f.id) ? values[f.id] : undefined)]));
}
export function parseMoney(s) {
  const m = /^(-?)(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(s).trim());
  if (!m) throw Error("Importe inválido: máximo dos decimales");
  const cents = Number(m[2])*100 + Number((m[3] || "").padEnd(2,"0"));
  return m[1] ? -cents : cents;
}
export function multiplyMoney(hours, rate) {
  if (!Number.isInteger(hours) || hours < 0 || hours > 10000) throw Error("Horas enteras inválidas");
  const cents = parseMoney(rate);
  if (cents < 0 || !Number.isSafeInteger(cents*hours)) throw Error("Importe fuera de rango");
  return cents * hours;
}
export function transition(record, action, steps, now) {
  const total = steps.length;
  if (action === "submit" && ["draft","rejected"].includes(record.status)) return {...record,status:total?"pending":"approved",step:0,updatedAt:now};
  if (record.status !== "pending") throw Error("La solicitud no está pendiente");
  if (action === "reject") return {...record,status:"rejected",updatedAt:now};
  if (action === "approve" && record.step >= 0 && record.step < total) {
    const step = record.step+1;
    return {...record,step,status:step===total?"approved":"pending",updatedAt:now};
  }
  throw Error("Transición inválida");
}
export function parseCSV(input) {
  if (input.length > 3_000_000) throw Error("Archivo demasiado grande");
  const rows=[]; let row=[], cell="", quoted=false, closed=false;
  const pushCell=()=>{row.push(cell); cell=""; closed=false; if(row.length>MAX_FIELDS) throw Error("Demasiadas columnas");};
  const pushRow=()=>{pushCell(); if(row.some(v=>v!=="")) rows.push(row); row=[]; if(rows.length>MAX_ROWS+1) throw Error("Demasiadas filas");};
  const text=input.replace(/^\uFEFF/,"");
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c===','){pushCell();continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;pushRow();continue;}
    if(closed)throw Error("CSV inválido después de comillas");
    if(c==='"'){if(cell)throw Error("Comillas inválidas");quoted=true;}else cell+=c;
  }
  if(quoted)throw Error("Comillas sin cerrar");
  if(row.length||cell||closed)pushRow();
  return rows;
}
export function previewRows(fields, matrix) {
  if(!matrix.length) throw Error("Archivo vacío");
  if(matrix.length>MAX_ROWS+1)throw Error("Máximo 2000 registros");
  const headers=matrix[0].map(x=>String(x).trim().toLowerCase());
  if(headers.length>MAX_FIELDS || headers.some(x=>!x) || new Set(headers).size!==headers.length)throw Error("Encabezados vacíos o duplicados");
  const indexes=fields.map(f=>{const a=headers.indexOf(f.id.toLowerCase());return a>=0?a:headers.indexOf(f.label.toLowerCase());});
  if(fields.some((f,i)=>f.required&&indexes[i]<0))throw Error("Faltan columnas requeridas");
  return matrix.slice(1).map((row,i)=>{
    try{
      if(row.length!==headers.length)throw Error("Número de columnas distinto al encabezado");
      const raw=Object.fromEntries(fields.map((f,j)=>[f.id,indexes[j]<0?"":row[indexes[j]]]));
      return {line:i+2,values:normalizeRecord(fields,raw),error:null};
    }catch(e){return {line:i+2,values:null,error:String(e.message||e)};}
  });
}
export function safeCSV(rows){
  return rows.map(r=>r.map(v=>{
    let s=String(v??""); if(/^[\s\u0000-\u001f]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
}
export function scheduleConflicts(items){
  return items.flatMap((a,i)=>items.slice(i+1).filter(b=>a.day===b.day && a.start<b.end && b.start<a.end && ["room","teacher","group"].some(k=>a[k]&&a[k]===b[k])).map(b=>[a.id,b.id]));
}
