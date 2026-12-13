import { createHash } from "node:crypto";
/* Static trusted script: all source data rendered through textContent, never HTML. */
const script = `
const $=id=>document.getElementById(id);
let file, receipt, analysis, revision, busy=false, currentReport, historyAfter=null;
const output=$("import-output");
async function request(path,options){
 const r=await fetch(path,options);
 const data=await r.json();
 if(!r.ok)throw new Error(data.code||data.error||("HTTP "+r.status));
 return data;
}
function upload(path,extra={}){
 const mime=file.name.toLowerCase().endsWith(".csv")?"text/csv":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
 return request(path,{method:"POST",headers:{"content-type":mime,"x-file-name":file.name,"x-context-binding":$("import-binding").value,...extra},body:file});
}
function option(select,value,label){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
function show(data){
 output.replaceChildren();
 const add=(tag,text,parent=output)=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;};
 if(data.reconciliation){
  add("h2","Conciliación del lote");
  add("p","Estado: "+({committed:"Confirmado",reversed:"Revertido",cancelled:"Cancelado"}[data.state]||data.state)+" · "+({matched:"Origen y destino coinciden",mismatch:"Inconsistencia",legacy_source_unavailable:"Totales de origen no conservados (lote anterior)",not_applicable:"No aplica"}[data.reconciliation]||data.reconciliation));
  add("p","Lote: "+data.stage_id+" · Esquema "+data.schema_revision+" · Mapeo "+data.mapping_version);
  add("p","Filas de origen: "+(data.counts.source??"No disponible")+" · Omitidas: "+(data.counts.skipped??"No disponible")+" · Vinculadas: "+data.counts.linked+" · Nuevas: "+data.counts.inserted+" · Actualizadas: "+data.counts.updated+" · Cambios desde confirmación: "+data.counts.changedSinceCommit);
  function table(headers,rows){const wrap=add("div","");wrap.className="studio-table";const t=add("table","",wrap),head=add("tr","",add("thead","",t));for(const h of headers)add("th",h,head);const body=add("tbody","",t);for(const r of rows){const tr=add("tr","",body);for(const v of r)add("td",String(v??"—"),tr);}}
  if(data.money.committed.length){add("h3","Importes exactos (unidades menores por moneda)");table(["Campo","Moneda","Origen","Destino confirmado","Anterior","Ajuste"],data.money.committed.map((m,i)=>[m.field,m.currency,data.money.source?.[i]?.amountMinor,m.amountMinor,data.money.previous[i].amountMinor,data.money.adjustment[i].amountMinor]));}
  add("h3","Procedencia por fila");
  table(["Hoja","Fila","Registro","Acción","Revisión previa","Confirmada","Actual","Reversión"],data.links.map(l=>[l.sheet,l.row,l.record_id,l.action==="update"?"Actualización":"Alta",l.previous_revision,l.committed_revision,l.current_revision,l.reversal_revision]));
  add("p",data.rollbackCandidate?"Candidato a reversión: se volverán a comprobar referencias, valores y cuotas al ejecutar.":"Este lote no es candidato a reversión.");
  return;
 }
 if(!data.preview){add("pre",JSON.stringify(data,null,2));if(data.id&&/^[a-f0-9-]{36}$/.test(data.id)&&data.mapping_version){const link=add("a","Descargar reporte CSV de inconsistencias");link.href="/api/v1/import-stages/"+data.id+"/errors";link.download="staging-errors.csv";}return;}
 add("h2","Hoja "+data.sheet+" · Sistema de fechas "+data.dateSystem);
 add("p","Inconsistencias: "+data.errorCount+" · Versión "+(data.saved?.version??data.version??0));
 const wrap=add("div","");wrap.className="studio-table";
 const table=add("table","",wrap),head=add("thead","",table),tr=add("tr","",head);
 add("th","Fila",tr);for(const c of data.columns)add("th",c.name+" ("+c.column+") "+c.types.join(", ")+(c.duplicate?" · duplicado":""),tr);
 const body=add("tbody","",table);for(const r of data.preview){const row=add("tr","",body);add("th",String(r.row),row);for(const v of r.values)add("td",v.raw+(v.converted===null?"":" → "+v.converted),row);}
 const details=add("ul","");for(const d of data.diagnostics)add("li","Fila "+d.row+" · Columna "+d.column+" · "+d.code,details);
}
async function run(task){if(busy)return;busy=true;const controls=Array.from(document.querySelectorAll("main button,main input,main select"));for(const c of controls)c.disabled=true;try{await task();}catch(e){output.textContent=e.message;}finally{for(const c of controls)c.disabled=false;busy=false;}}
function mapping(){
 return {sheet:Number($("import-sheet").value),header:Number($("import-header").value),entity:$("import-entity").value,schemaRevision:revision,expectedVersion:analysis.version,columns:Array.from($("import-columns").children).map(row=>({column:Number(row.dataset.column),field:row.querySelector("select").value,mode:row.querySelectorAll("select")[1].value})).filter(c=>c.field)};
}
async function inspect(){
 if(!receipt)throw new Error("Carga primero el archivo");
 analysis=await upload("/api/v1/imports/"+receipt.id+"/analysis",{"x-sheet":$("import-sheet").value||"1",...($("import-header").value?{"x-header-row":$("import-header").value}:{})});
 const sheet=$("import-sheet");sheet.replaceChildren();for(const s of analysis.sheets)option(sheet,s.index,s.name);sheet.value=String(analysis.sheet);$("import-header").value=String(analysis.header);
 $("import-columns").replaceChildren();revision=undefined;show(analysis);
}
$("import-upload").addEventListener("click",()=>run(async()=>{
 file=$("import-file").files[0];receipt=undefined;analysis=undefined;revision=undefined;$("import-columns").replaceChildren();if(!file)throw new Error("Selecciona un archivo");
 receipt=await upload("/api/v1/imports");$("import-sheet").replaceChildren();$("import-header").value="";await inspect();
}));
$("import-inspect").addEventListener("click",()=>run(inspect));
$("import-fields").addEventListener("click",()=>run(async()=>{
 if(!analysis||analysis.sheet!==Number($("import-sheet").value)||analysis.header!==Number($("import-header").value))throw new Error("Analiza primero la selección");
 const schema=await request("/api/v1/studio/entities/"+$("import-entity").value);
 revision=schema.activePublished;if(!revision)throw new Error("Sin esquema publicado activo");
 const fields=schema.published.snapshot.sections.flatMap(s=>s.fields.map(r=>r.field));
 const list=$("import-columns");list.replaceChildren();
 for(const c of analysis.columns){const row=document.createElement("div");row.dataset.column=c.column;const title=document.createElement("p");title.textContent=c.column+": "+c.name+(c.duplicate?" (duplicado)":"");row.append(title);
 const field=document.createElement("select");field.setAttribute("aria-label","Campo destino columna "+c.column);option(field,"","Omitir");for(const f of fields)option(field,f.key,f.key+" ("+f.type+")");row.append(field);
 const mode=document.createElement("select");mode.setAttribute("aria-label","Formato columna "+c.column);option(mode,"","Selecciona formato");for(const m of ["text","integer","decimal-dot","decimal-comma","date-iso","date-dmy","date-mdy","date-excel","boolean"])option(mode,m,m);row.append(mode);list.append(row);}
}));
for(const id of ["import-sheet","import-header","import-entity"])$(id).addEventListener("change",()=>{revision=undefined;$("import-columns").replaceChildren();if(id==="import-sheet")$("import-header").value="";});
$("import-history").addEventListener("click",()=>run(async()=>{if(!receipt)throw new Error("Carga primero el archivo");show(await request("/api/v1/imports/"+receipt.id+"/mapping"));}));
$("import-stage").addEventListener("click",()=>run(async()=>{
 if(!receipt||!analysis||!analysis.version)throw new Error("Guarda primero una configuración de mapeo");
 const naturalKeys=$("import-natural-keys").value.split(",").map(v=>v.trim()).filter(Boolean);
 const strategy=$("import-strategy").value;
 if(!strategy)throw new Error("Selecciona explícitamente la estrategia de duplicados");
 const data=await upload("/api/v1/imports/"+receipt.id+"/stage",{"x-stage-options":JSON.stringify({mappingVersion:analysis.version,naturalKeys,strategy})});
 $("import-stage-id").value=data.id;
 $("import-stage-hash").value=data.stage_hash;
 show(data);
}));
$("import-load-stage").addEventListener("click",()=>run(async()=>{
 const id=$("import-stage-id").value.trim();if(!/^[a-f0-9-]{36}$/.test(id))throw new Error("ID de lote inválido");
 const data=await request("/api/v1/import-stages/"+id);$("import-stage-hash").value=data.stage_hash;show(data);
}));
$("import-result").addEventListener("click",()=>run(async()=>{
 const id=$("import-stage-id").value.trim();if(!/^[a-f0-9-]{36}$/.test(id))throw new Error("ID de lote inválido");
 show(await request("/api/v1/import-stages/"+id+"/result"));
}));
for(const action of ["commit","cancel"])$("import-"+action).addEventListener("click",()=>run(async()=>{
 const id=$("import-stage-id").value.trim(),stageHash=$("import-stage-hash").value;
 if(!/^[a-f0-9-]{36}$/.test(id)||!/^[a-f0-9]{64}$/.test(stageHash))throw new Error("Carga el lote primero");
 if(!window.confirm(action==="commit"?"Confirmar todos los registros del lote en Studio? Esta operación escribe datos.":"Cancelar definitivamente este lote?"))return;
 show(await request("/api/v1/import-stages/"+id+"/"+action,{method:"POST",headers:{"content-type":"application/json","x-context-binding":$("import-binding").value},body:JSON.stringify({stageHash,idempotencyKey:id})}));
}));
async function loadReport(){
 const id=$("import-stage-id").value.trim();if(!/^[a-f0-9-]{36}$/.test(id))throw new Error("ID de lote inválido");
 currentReport=await request("/api/v1/import-stages/"+id+"/report");$("import-stage-hash").value=currentReport.stage_hash;show(currentReport);
}
$("import-report").addEventListener("click",()=>run(loadReport));
$("import-rollback").addEventListener("click",()=>run(async()=>{
 const id=$("import-stage-id").value.trim();if(!currentReport||currentReport.stage_id!==id||!currentReport.rollbackCandidate)throw new Error("Consulta primero un reporte candidato a reversión");
 if(!window.confirm("¿Revertir toda la importación mediante nuevas revisiones? Se conservará el historial y la operación fallará si existen cambios o referencias incompatibles."))return;
 await request("/api/v1/import-stages/"+id+"/rollback",{method:"POST",headers:{"content-type":"application/json","x-context-binding":$("import-binding").value},body:JSON.stringify({stageHash:currentReport.stage_hash,idempotencyKey:id})});
 await loadReport();
}));
async function history(after){
 const data=await request("/api/v1/import-batches"+(after?"?after="+encodeURIComponent(after):""));historyAfter=data.nextAfter;
 output.replaceChildren();
 const title=document.createElement("h2");title.textContent="Historial de lotes";output.append(title);
 if(!data.items.length){const p=document.createElement("p");p.textContent="No hay más lotes.";output.append(p);}
 for(const item of data.items){const p=document.createElement("p"),button=document.createElement("button");button.textContent="Consultar "+item.stage_id;button.addEventListener("click",()=>run(async()=>{$("import-stage-id").value=item.stage_id;await loadReport();}));p.textContent=item.state+" · "+item.row_count+" filas · "+item.created_at+" ";p.append(button);output.append(p);}
}
$("import-batches").addEventListener("click",()=>run(()=>history(null)));
$("import-next-batches").addEventListener("click",()=>run(async()=>{if(!historyAfter)throw new Error("No hay más lotes");await history(historyAfter);}));
$("import-stage-id").addEventListener("input",()=>{$("import-stage-hash").value="";currentReport=undefined;});
for(const action of ["preview","mapping"])$("import-"+action).addEventListener("click",()=>run(async()=>{
 if(!revision)throw new Error("Selecciona campos primero");
 const data=await upload("/api/v1/imports/"+receipt.id+"/"+action,{"x-import-mapping":JSON.stringify(mapping())});
 if(action==="mapping")analysis.version=data.saved.version;
 show(data);
}));
`;
export const importScriptHash =
  "'sha256-" + createHash("sha256").update(script).digest("base64") + "'";
/** @param {string} binding @param {{entity_id:string,name:string}[]} entities */
export function renderImports(binding, entities) {
  const escape = (/** @type {string} */ s) =>
    s.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c] ?? "",
    );
  return (
    '<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Importaciones</title></head><main><h1>Importaciones Excel y CSV</h1><p>Analiza, valida y confirma explícitamente los lotes.</p><input type="hidden" id="import-binding" value="' +
    escape(binding) +
    '"><label>Archivo <input id="import-file" type="file" accept=".xlsx,.csv"></label><button id="import-upload">Cargar y analizar</button><label>Hoja <select id="import-sheet"></select></label><label>Fila de encabezados <input id="import-header" type="number" min="1" max="2001" value="1"></label><button id="import-inspect">Analizar selección</button><label>Entidad Studio <select id="import-entity">' +
    entities
      .map(
        (e) =>
          '<option value="' +
          escape(e.entity_id) +
          '">' +
          escape(e.name) +
          "</option>",
      )
      .join("") +
    '</select></label><button id="import-fields">Seleccionar campos</button><section id="import-columns"></section><button id="import-preview">Vista previa de mapeo</button><button id="import-mapping">Guardar versión</button><button id="import-history">Historial de versiones</button><h2>Validar lote temporal</h2><p>Se utiliza la última versión guardada, no los cambios sin guardar. No modifica Studio.</p><label>Claves naturales obligatorias (separadas por coma)<input id="import-natural-keys" type="text" maxlength="259" placeholder="codigo"></label><label>Estrategia de duplicados<select id="import-strategy"><option value="">Selecciona</option><option value="reject">Rechazar</option><option value="update">Proponer reemplazo completo (no ejecutar)</option></select></label><button id="import-stage">Validar y preparar lote</button><h2>Confirmación del lote</h2><p>Solo lotes sin errores y de hasta 100 filas. La confirmación escribe todo o nada.</p><label>ID del lote<input id="import-stage-id" maxlength="36"></label><input id="import-stage-hash" type="hidden"><button id="import-load-stage">Consultar lote</button><button id="import-commit">Confirmar importación</button><button id="import-cancel">Cancelar lote</button><button id="import-result">Consultar resultado</button><h2>Conciliación e historial</h2><button id="import-batches">Historial de lotes</button><button id="import-next-batches">Más lotes</button><button id="import-report">Reporte de conciliación</button><button id="import-rollback">Revertir lote confirmado</button><section id="import-output" role="status" tabindex="0" class="studio-table"></section><script>' +
    script +
    "</script></main></html>"
  );
}
