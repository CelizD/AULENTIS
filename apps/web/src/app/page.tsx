"use client";
import {useEffect,useState} from "react";
import {Button, ConfirmAction, Navigation, Notification, SelectField} from "@aulentis/ui/components";
import {CaptureForm, RecordsTable} from "@aulentis/ui/patterns";
import {templates,type AppDefinition} from "../lib/templates";
import {normalizeRecord,normalizeValue,validateFields,transition,parseCSV,previewRows,safeCSV,multiplyMoney,scheduleConflicts,type Entry,type Field,type Values} from "@aulentis/domain";
const STORAGE="aulentis-demo-v1";
const labels={draft:"Borrador",pending:"Pendiente",approved:"Aprobado",rejected:"Rechazado"};
type Preview=ReturnType<typeof previewRows>;
function newEntry(values:Values):Entry{const now=new Date().toISOString();return{id:crypto.randomUUID(),values,status:"draft",step:0,createdAt:now,updatedAt:now};}
function message(e:unknown){return e instanceof Error?e.message:String(e);}
export default function Page(){
const [apps,setApps]=useState<AppDefinition[]>(templates);
const [ready,setReady]=useState(false);
const [storageError,setStorageError]=useState(false);
const [section,setSection]=useState("Inicio");
const [theme,setTheme]=useState<"system"|"light"|"dark">("system");
const [brand,setBrand]=useState<"default"|"teal">("default");
const [active,setActive]=useState("compras");
const [error,setError]=useState("");
const [info,setInfo]=useState("");
const [preview,setPreview]=useState<Preview>([]);
const [previewApp,setPreviewApp]=useState("");
const [name,setName]=useState("");
const [area,setArea]=useState("");
const [fields,setFields]=useState<Field[]>([{id:"concepto",label:"Concepto",type:"text",required:true}]);
const [steps,setSteps]=useState("Responsable");
const [hours,setHours]=useState("10");
const [rate,setRate]=useState("200.00");
const [moneyResult,setMoneyResult]=useState<number|null>(null);
// Load after hydration, in a cancellable browser task. Never overwrite the saved
// snapshot before the initial read completes.
useEffect(()=>{
  const timer=window.setTimeout(()=>{
    try{
      const raw=localStorage.getItem(STORAGE);
      if(raw){
        const parsed:unknown=JSON.parse(raw);
        if(!Array.isArray(parsed)||!parsed.length||!parsed.every((x:AppDefinition)=>x&&Array.isArray(x.fields)&&Array.isArray(x.records)&&Array.isArray(x.steps))){
          throw Error("Formato local inválido");
        }
        setApps(parsed);
      }
      setReady(true);
    }catch{
      setStorageError(true);
      setError("No se pudo recuperar la sesión local. Los datos guardados no se sobrescribirán. Restablece la demo si deseas descartarlos.");
    }
  },0);
  return ()=>window.clearTimeout(timer);
},[]);
useEffect(()=>{
  if(!ready)return;
  try{localStorage.setItem(STORAGE,JSON.stringify(apps));}
  catch{
    const timer=window.setTimeout(()=>setError("No se pudo guardar: almacenamiento local lleno o desactivado."),0);
    return ()=>window.clearTimeout(timer);
  }
},[apps,ready]);
const app=apps.find(a=>a.id===active)||apps[0];
const records=apps.flatMap(a=>a.records);
function choose(id:string){setActive(id);setPreview([]);setError("");setInfo("");setSection("Aplicaciones");}
function replace(id:string,fn:(a:AppDefinition)=>AppDefinition){setApps(old=>old.map(a=>a.id===id?fn(a):a));}
function run(fn:()=>void){setError("");setInfo("");try{fn();}catch(e){setError(message(e));}}
function save(values:Record<string,string>){setError("");setInfo("");const normalized=normalizeRecord(app.fields,values);if(app.records.length>=2000)throw Error("Límite de registros alcanzado");const entry=newEntry(normalized);const next=apps.map(a=>a.id===app.id?{...a,records:[...a.records,entry]}:a);try{localStorage.setItem(STORAGE,JSON.stringify(next));}catch{throw Error("No se pudo guardar: almacenamiento local lleno o desactivado. Reintenta sin perder los datos.");}setApps(next);setInfo("Borrador creado.");}
function act(id:string,action:"submit"|"approve"|"reject"){run(()=>{const old=app.records.find(r=>r.id===id);if(!old)throw Error("Registro inexistente");const next=transition(old,action,app.steps,new Date().toISOString());replace(app.id,a=>({...a,records:a.records.map(r=>r.id===id?next:r)}));setInfo("Estado actualizado.");});}
function create(){run(()=>{validateFields(fields);if(!name.trim()||!area.trim())throw Error("Nombre y departamento requeridos");if(apps.length>=40)throw Error("Máximo 40 aplicaciones de demostración");const approval=steps.split(",").map(s=>s.trim()).filter(Boolean);if(approval.length>10)throw Error("Máximo 10 aprobaciones");const id=crypto.randomUUID();setApps(old=>[...old,{id,name:name.trim(),area:area.trim(),fields:fields.map(f=>({...f,label:f.label.trim()})),steps:approval,records:[]}]);choose(id);setName("");setArea("");setInfo("Aplicación creada.");});}
async function importFile(file:File){setError("");setPreview([]);setInfo("");const target=app;try{if(file.size>3_000_000)throw Error("Máximo 3 MB");let matrix:unknown[][]=[];if(/\.csv$/i.test(file.name))matrix=parseCSV(await file.text());else if(/\.xlsx$/i.test(file.name)){const {Workbook}=await import("exceljs/dist/exceljs.min.js");const wb=new Workbook();await wb.xlsx.load(await file.arrayBuffer());const ws=wb.worksheets[0];if(!ws||ws.rowCount>2001||ws.columnCount>40)throw Error("Hoja inválida o demasiado grande");for(let i=1;i<=ws.rowCount;i++){const row=ws.getRow(i);matrix.push(Array.from({length:ws.columnCount},(_,j)=>{const v=row.getCell(j+1).value;if(v instanceof Date)return v.toISOString().slice(0,10);if(v!==null&&typeof v==="object")throw Error("No se admiten fórmulas ni celdas complejas");return v??"";}));}}else throw Error("Solo CSV o XLSX");setPreview(previewRows(target.fields,matrix));setPreviewApp(target.id);}catch(e){setError(message(e));}}
function confirmImport(){run(()=>{if(previewApp!==app.id||!preview.length||preview.some(x=>x.error))throw Error("Corrige el archivo antes de importar");if(app.records.length+preview.length>2000)throw Error("Límite de registros alcanzado");const imported=preview.map(x=>newEntry(x.values!));replace(app.id,a=>({...a,records:[...a.records,...imported]}));setPreview([]);setInfo(imported.length+" borradores importados.");});}
function download(){const data=safeCSV([[...app.fields.map(f=>f.id),"status"],...app.records.map(r=>[...app.fields.map(f=>r.values[f.id]),r.status])]);const url=URL.createObjectURL(new Blob([data],{type:"text/csv;charset=utf-8"}));const link=document.createElement("a");link.href=url;link.download="aulentis-export.csv";link.click();URL.revokeObjectURL(url);}
const nav=["Inicio","Aplicaciones","Studio","Importar Excel","Flujos","Herramientas","Configuración"];
return <div className="shell" data-theme={theme} data-brand={brand}><aside className="sidebar"><div className="brand">AULENTIS</div><small>by Volantius</small><Navigation label="Navegación" items={nav.map(n=>({value:n,label:n}))} active={section} onSelect={n=>{setSection(n);setError("");setInfo("");}}/></aside><main className="main"><header className="row spaced"><div><small className="muted">Campus de demostración</small><h1>{section}</h1></div><span className="pill">Prototipo local · Datos ficticios</span></header><div className="notice">No conectado a CESUN. Sin autenticación real; no introduzcas datos personales ni institucionales.</div>{error&&<Notification kind="error">{error}</Notification>}{info&&<Notification kind="success">{info}</Notification>}
{section==="Inicio"&&<><div className="grid">{[["Aplicaciones",apps.length],["Registros",records.length],["Pendientes",records.filter(r=>r.status==="pending").length],["Aprobados",records.filter(r=>r.status==="approved").length]].map(([label,count])=><div className="metric" key={label}>{label}<strong>{count}</strong></div>)}</div><section className="panel"><h2>Áreas institucionales</h2><div className="grid">{apps.map(a=><button key={a.id} onClick={()=>choose(a.id)}><strong>{a.name}</strong><p className="muted">{a.area} · {a.records.length} registros</p></button>)}</div></section></>}
{["Aplicaciones","Importar Excel","Flujos"].includes(section)&&<section className="panel"><label>Aplicación<select value={app.id} onChange={e=>{setActive(e.target.value);setPreview([]);setInfo("");setError("");}}>{apps.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label></section>}
{section==="Aplicaciones"&&<><section className="panel"><h2>{app.name}</h2><CaptureForm key={app.id} submitLabel="Crear borrador" disabled={!ready} onSubmit={save} fields={app.fields.map((f,i)=>({key:f.id,label:f.label,required:f.required,section:"Datos "+(Math.floor(i/8)+1),type:f.type==="date"?"date":"text",inputMode:f.type==="money"||f.type==="number"?"decimal":"text",options:f.type==="boolean"?[{value:"",label:"Seleccionar"},{value:"sí",label:"Sí"},{value:"no",label:"No"}]:undefined,validate:value=>{try{normalizeValue(f,value);return undefined;}catch(e){return message(e);}}}))}/></section>
<section className="panel"><div className="row spaced"><h2>Registros</h2><Button onClick={download}>Exportar CSV</Button></div><p className="muted">La exportación incluye todos los registros de esta aplicación, no solo los resultados visibles.</p>
<RecordsTable<Entry> key={app.id} id="application-records" caption="Registros de aplicación" rows={app.records} rowKey={r=>r.id} searchText={r=>[...app.fields.map(f=>String(r.values[f.id]??"")),labels[r.status]].join(" ")} filters={Object.entries(labels).map(([status,label])=>({value:status,label,matches:r=>r.status===status}))} sorts={[{value:"new",label:"Más recientes",compare:(a,b)=>b.createdAt.localeCompare(a.createdAt)},{value:"old",label:"Más antiguos",compare:(a,b)=>a.createdAt.localeCompare(b.createdAt)}]} columns={[...app.fields.map(f=>({key:"field:"+f.id,label:f.label,render:(r:Entry)=>String(r.values[f.id]??"")})),{key:"status",label:"Estado",render:(r:Entry)=><><span className="pill">{labels[r.status]}</span>{r.status==="pending"&&<p className="muted">{app.steps[r.step]}</p>}</>},{key:"actions",label:"Acciones de demo",render:(r:Entry)=><div className="row">{["draft","rejected"].includes(r.status)&&<Button onClick={()=>act(r.id,"submit")}>Enviar</Button>}{r.status==="pending"&&<><Button onClick={()=>act(r.id,"approve")}>Aprobar</Button><ConfirmAction label="Rechazar" title="¿Rechazar solicitud?" description="Cambiará el estado de este registro de demostración; no se eliminarán datos." confirmLabel="Rechazar solicitud" onConfirm={()=>act(r.id,"reject")}/></>}</div>}]} state={ready?{status:"ready"}:storageError?{status:"error",message:"No se pudieron recuperar los datos locales.",retry:()=>window.location.reload()}:{status:"loading"}}/>
</section></>}
{section==="Studio"&&<section className="panel"><h2>Crear aplicación personalizada</h2><div className="fields"><label>Nombre<input value={name} onChange={e=>setName(e.target.value)}/></label><label>Departamento<input value={area} onChange={e=>setArea(e.target.value)}/></label><label>Aprobadores separados por coma<input value={steps} onChange={e=>setSteps(e.target.value)}/></label></div>{fields.map((f,i)=><div className="fields" key={i}><label>ID del campo<input value={f.id} onChange={e=>setFields(old=>old.map((x,j)=>j===i?{...x,id:e.target.value}:x))}/></label><label>Etiqueta<input value={f.label} onChange={e=>setFields(old=>old.map((x,j)=>j===i?{...x,label:e.target.value}:x))}/></label><label>Tipo<select value={f.type} onChange={e=>setFields(old=>old.map((x,j)=>j===i?{...x,type:e.target.value as Field["type"]}:x))}>{["text","number","date","boolean","money"].map(t=><option key={t}>{t}</option>)}</select></label><label className="check"><input type="checkbox" checked={f.required} onChange={e=>setFields(old=>old.map((x,j)=>j===i?{...x,required:e.target.checked}:x))}/>Obligatorio</label><button disabled={fields.length===1} onClick={()=>setFields(old=>old.filter((_,j)=>j!==i))}>Eliminar campo</button></div>)}<div className="row"><button disabled={fields.length>=40} onClick={()=>setFields(old=>[...old,{id:"campo_"+crypto.randomUUID().slice(0,8),label:"Nuevo campo",type:"text",required:false}])}>Agregar campo</button><button className="primary" disabled={!ready} onClick={create}>Crear aplicación</button></div></section>}
{section==="Importar Excel"&&<section className="panel"><h2>Importar a {app.name}</h2><p>Primera hoja XLSX o CSV. Encabezados: {app.fields.map(f=>f.id).join(", ")}. No se ejecutan fórmulas.</p><label>Archivo<input type="file" accept=".csv,.xlsx" onChange={e=>{const file=e.target.files?.[0];if(file)void importFile(file);}}/></label>{preview.length>0&&previewApp===app.id&&<><p>{preview.length} filas · {preview.filter(p=>p.error).length} errores</p><table><thead><tr><th>Fila</th><th>Validación</th></tr></thead><tbody>{preview.slice(0,50).map(p=><tr key={p.line}><td>{p.line}</td><td>{p.error||JSON.stringify(p.values)}</td></tr>)}</tbody></table><button className="primary" disabled={preview.some(p=>!!p.error)||!ready} onClick={confirmImport}>Confirmar importación</button></>}</section>}
{section==="Flujos"&&<section className="panel"><h2>Flujo de {app.name}</h2><p className="muted">Secuencia de aprobación de demostración; no aplica permisos de identidad.</p><div className="row"><span className="pill">Borrador</span>{app.steps.map((s,i)=><span key={i}>→ <span className="pill">{i+1}. {s}</span></span>)}<span>→ <span className="pill">Aprobado</span></span></div><p style={{marginTop:20}}>{app.records.filter(r=>r.status==="pending").length} registros pendientes.</p><button onClick={()=>choose(app.id)}>Abrir registros</button></section>}
{section==="Herramientas"&&<><section className="panel"><h2>Cálculo de horas docentes</h2><div className="fields"><label>Horas enteras<input type="number" min="0" value={hours} onChange={e=>setHours(e.target.value)}/></label><label>Tarifa MXN<input value={rate} onChange={e=>setRate(e.target.value)}/></label></div><button onClick={()=>run(()=>setMoneyResult(multiplyMoney(Number(hours),rate)))}>Calcular</button>{moneyResult!==null&&<p style={{marginTop:16}}>Total ilustrativo: {(moneyResult/100).toLocaleString("es-MX",{style:"currency",currency:"MXN"})}</p>}</section><section className="panel"><h2>Conflictos de horarios</h2><p>Compara los registros de la plantilla de horarios por día, salón, docente o grupo. No genera horarios automáticamente.</p>{(()=>{const list=(apps.find(a=>a.id==="horarios")?.records||[]).map(r=>({id:r.id,day:String(r.values.dia),start:String(r.values.inicio),end:String(r.values.fin),room:String(r.values.salon),teacher:String(r.values.docente),group:String(r.values.grupo)}));const valid=list.filter(x=>/^([01]\d|2[0-3]):[0-5]\d$/.test(x.start)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x.end)&&x.start<x.end);return <p>{scheduleConflicts(valid).length} pares en conflicto · {list.length-valid.length} horarios inválidos.</p>;})()}<button onClick={()=>choose("horarios")}>Abrir horarios</button></section></>}
{section==="Configuración"&&<><section className="panel"><h2>Apariencia</h2><p className="muted">Vista previa local; no modifica las preferencias institucionales del servidor.</p><div className="fields"><SelectField label="Tema" value={theme} options={[{value:"system",label:"Sistema"},{value:"light",label:"Claro"},{value:"dark",label:"Oscuro"}]} onChange={e=>{const v=e.target.value;if(v==="system"||v==="light"||v==="dark")setTheme(v);}}/><label>Marca de demostración<select value={brand} onChange={e=>{const v=e.target.value;if(v==="default"||v==="teal")setBrand(v);}}><option value="default">AULENTIS azul</option><option value="teal">Verde petróleo</option></select></label></div></section><section className="panel"><h2>Datos de demostración</h2><p>El almacenamiento reside únicamente en este navegador. Restablecer elimina todos los datos locales del prototipo.</p><ConfirmAction label="Restablecer demo" title="¿Restablecer demostración?" description="Se eliminarán los registros y aplicaciones personalizados de este navegador." confirmLabel="Eliminar datos locales" onConfirm={()=>{setApps(templates);setStorageError(false);setReady(true);choose("compras");}}/></section></>}
</main></div>;
}

