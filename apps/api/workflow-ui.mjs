import { createHash } from "node:crypto";
import { escape, contextField } from "./admin.mjs";

/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowVersion} Version */
/** @typedef {import("@aulentis/database/security/store.mjs").WorkflowDetail} Detail */
/** @typedef {import("@aulentis/domain/workflow").WorkflowDraft} Draft */
const json = (/** @type {unknown} */ v) => escape(JSON.stringify(v));
const kinds = {
  start: "Inicio",
  condition: "Condición",
  task: "Tarea",
  approval: "Aprobación",
  action: "Acción",
  end: "Fin",
};
const routes = {
  next: "Continuar",
  true: "Verdadero",
  false: "Falso",
  approve: "Aprobar",
  reject: "Rechazar",
};
const issues = {
  WORKFLOW_START: "Debe existir un único inicio.",
  WORKFLOW_END: "Añade al menos un fin.",
  WORKFLOW_START_INCOMING: "El inicio no puede recibir conexiones.",
  WORKFLOW_MISSING_ROUTE: "Faltan rutas obligatorias.",
  WORKFLOW_CYCLE: "Hay un ciclo. Esta versión no permite ciclos.",
  WORKFLOW_ORPHAN: "Hay nodos que no se alcanzan desde el inicio.",
  WORKFLOW_NO_EXIT: "Todas las rutas deben alcanzar un fin.",
  WORKFLOW_CONDITION_TYPE: "La condición debe devolver un booleano no nulo.",
  WORKFLOW_CONDITION_INVALID:
    "La fórmula de condición no es válida para el esquema.",
  STALE_SCHEMA:
    "El esquema de Studio cambió o fue retirado. No se puede publicar esta revisión.",
};
/* Static script, CSP hash only. All dynamic text uses DOM properties; no HTML injection,
   network requests, evaluation or execution of workflow content. */
const script = `
const $=id=>document.getElementById(id), data=JSON.parse($("workflow-payload").value), draft=data.draft;
const types={start:"Inicio",condition:"Condición",task:"Tarea",approval:"Aprobación",action:"Acción",end:"Fin"};
const routes={start:["next"],condition:["true","false"],task:["next"],approval:["approve","reject"],action:["next"],end:[]};
const routeLabels={next:"Continuar",true:"Verdadero",false:"Falso",approve:"Aprobar",reject:"Rechazar"};
const message=$("workflow-status");let selected=null;
const el=(tag,text,parent)=>{const n=document.createElement(tag);n.textContent=text;if(parent)parent.append(n);return n;};
const opt=(control,value,label)=>{const n=document.createElement("option");n.value=value;n.textContent=label;control.append(n);};
const btn=(parent,label,handler)=>{const n=el("button",label,parent);n.type="button";n.addEventListener("click",handler);return n;};
const show=text=>{message.textContent=text;};
const mark=()=>{$("workflow-payload").value=JSON.stringify(data);const p=$("workflow-publish-button");if(p)p.disabled=true;show("Cambios sin guardar. Guarda el borrador antes de publicar.");};
const get=id=>draft.nodes.find(n=>n.id===id);
const configure=()=>{const type=$("workflow-node-type").value, c=$("workflow-config");c.replaceChildren();
 const label=el("label",type==="condition"?"Fórmula booleana":type==="action"?"Acción interna":"Rol previsto",c);
 if(type==="condition"){const input=document.createElement("input");input.id="workflow-setting";input.maxLength=1024;input.value="true";label.append(input);}
 else if(["task","approval","action"].includes(type)){const s=document.createElement("select");s.id="workflow-setting";label.append(s);
  if(type==="action"){opt(s,"audit_marker","Marca de auditoría");opt(s,"notification_requested","Solicitud de notificación interna");}
  else {opt(s,"reviewer","Revisor");opt(s,"admin","Administrador");if(type==="task")opt(s,"requester","Solicitante");}
  if(type==="approval")el("p","Separación de funciones obligatoria; no autoaprobación.",c);
 }else c.replaceChildren();
};
function selectNode(n){selected=n.id;$("workflow-node-id").value=n.id;$("workflow-node-id").readOnly=true;$("workflow-node-label").value=n.label;$("workflow-node-type").value=n.type;$("workflow-node-type").disabled=true;configure();if($("workflow-setting"))$("workflow-setting").value=n.config.source||n.config.role||n.config.action;$("workflow-node-submit").textContent="Actualizar nodo";$("workflow-node-label").focus();}
function resetNode(){selected=null;$("workflow-node-id").value="";$("workflow-node-id").readOnly=false;$("workflow-node-label").value="";$("workflow-node-type").disabled=false;$("workflow-node-type").value="task";configure();$("workflow-node-submit").textContent="Añadir nodo";}
const ns="http://www.w3.org/2000/svg";
const svgEl=(tag,attrs,parent,text)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;parent.append(e);return e;};
function draw(){
 const canvas=$("workflow-diagram");canvas.replaceChildren();
 const remaining=new Map(draft.nodes.map(n=>[n.id,0])),pos=new Map(),layers=new Map();
 for(const e of draft.edges)if(remaining.has(e.to))remaining.set(e.to,remaining.get(e.to)+1);
 const q=draft.nodes.filter(n=>remaining.get(n.id)===0).map(n=>n.id);for(const n of q)layers.set(n,0);
 for(let i=0;i<q.length;i++){const id=q[i];for(const e of draft.edges.filter(e=>e.from===id)){layers.set(e.to,Math.max(layers.get(e.to)||0,(layers.get(id)||0)+1));remaining.set(e.to,remaining.get(e.to)-1);if(remaining.get(e.to)===0)q.push(e.to);}}
 const counts=new Map();const cyclic=q.length!==draft.nodes.length;
 for(let i=0;i<draft.nodes.length;i++){const n=draft.nodes[i];const col=cyclic?i%4:layers.get(n.id)||0;const row=counts.get(col)||0;counts.set(col,row+1);pos.set(n.id,{x:24+col*235,y:24+row*120});}
 const width=Math.max(350,...Array.from(pos.values(),p=>p.x+215)),height=Math.max(125,...Array.from(pos.values(),p=>p.y+92));
 const svg=svgEl("svg",{width,height,viewBox:"0 0 "+width+" "+height,"aria-hidden":"true"},canvas);
 const defs=svgEl("defs",{},svg);const marker=svgEl("marker",{id:"flow-arrow",viewBox:"0 0 10 10",refX:9,refY:5,markerWidth:7,markerHeight:7,orient:"auto-start-reverse"},defs);svgEl("path",{d:"M 0 0 L 10 5 L 0 10 z",class:"workflow-arrow"},marker);
 for(const e of draft.edges){const a=pos.get(e.from),b=pos.get(e.to);if(!a||!b)continue;
  const ax=a.x+180,ay=a.y+30,bx=b.x,by=b.y+30;
  const bend=ax+26;const path="M "+ax+" "+ay+" C "+bend+" "+ay+" "+(bx-28)+" "+by+" "+bx+" "+by;
  svgEl("path",{d:path,class:"workflow-line","marker-end":"url(#flow-arrow)"},svg);
  svgEl("text",{x:(ax+bx)/2,y:(ay+by)/2-7,class:"workflow-route","text-anchor":"middle"},svg,routeLabels[e.route]);
 }
 for(const n of draft.nodes){const p=pos.get(n.id);const g=svgEl("g",{},svg);svgEl("title",{},g,n.label+" · "+types[n.type]);svgEl("rect",{x:p.x,y:p.y,width:180,height:60,rx:9,class:"workflow-node workflow-"+n.type},g);svgEl("text",{x:p.x+12,y:p.y+21,class:"workflow-type"},g,types[n.type]);svgEl("text",{x:p.x+12,y:p.y+43,class:"workflow-title"},g,n.label.length>20?n.label.slice(0,19)+"…":n.label);}
}
function refreshRoutes(){
 const from=get($("workflow-edge-from").value),r=$("workflow-edge-route");r.replaceChildren();
 if(from)for(const v of routes[from.type])opt(r,v,routeLabels[v]);
}
function render(){
 const list=$("workflow-nodes");list.replaceChildren();
 for(const n of draft.nodes){const li=el("li","",list);el("strong",n.label,li);el("p",types[n.type]+" · "+n.id,li);
 if(n.config.source||n.config.role||n.config.action)el("p",n.config.source||n.config.role||n.config.action,li);
 btn(li,"Editar "+n.label,()=>selectNode(n));btn(li,"Eliminar "+n.label,()=>{draft.nodes=draft.nodes.filter(x=>x.id!==n.id);draft.edges=draft.edges.filter(e=>e.from!==n.id&&e.to!==n.id);resetNode();mark();render();$("workflow-node-id").focus();});}
 const edges=$("workflow-edges");edges.replaceChildren();
 for(const e of draft.edges){const li=el("li","",edges);el("span",get(e.from).label+" — "+routeLabels[e.route]+" → "+get(e.to).label,li);btn(li,"Eliminar conexión "+e.from+" "+e.route,()=>{draft.edges=draft.edges.filter(x=>x!==e);mark();render();$("workflow-edge-from").focus();});}
 for(const id of ["workflow-edge-from","workflow-edge-to"]){const s=$(id),old=s.value;s.replaceChildren();for(const n of draft.nodes)opt(s,n.id,n.label+" ("+n.id+")");if(get(old))s.value=old;}
 refreshRoutes();draw();$("workflow-count").textContent=draft.nodes.length+"/30 nodos · "+draft.edges.length+"/60 conexiones";
}
$("workflow-name").value=draft.name;$("workflow-name").addEventListener("input",()=>{draft.name=$("workflow-name").value.trim();mark();});
$("workflow-node-type").addEventListener("change",configure);
$("workflow-node-cancel").addEventListener("click",resetNode);
$("workflow-node-form").addEventListener("submit",e=>{e.preventDefault();const id=$("workflow-node-id").value.trim(),label=$("workflow-node-label").value.trim(),type=$("workflow-node-type").value;
 if(!/^[a-z][a-z0-9_]{0,31}$/.test(id)||!label||(!selected&&get(id))||(!selected&&draft.nodes.length>=30)){show("Identificador inválido o duplicado, nombre vacío o límite alcanzado.");return;}
 const value=$("workflow-setting")?.value?.trim();let config={};if(type==="condition"){if(!value){show("Introduce una condición.");return;}config={source:value};}else if(type==="task")config={role:value};else if(type==="approval")config={role:value,separation:true};else if(type==="action")config={action:value};
 const node={id,label,type,config};if(selected)draft.nodes=draft.nodes.map(n=>n.id===selected?node:n);else draft.nodes.push(node);resetNode();mark();render();
});
$("workflow-edge-from").addEventListener("change",refreshRoutes);
$("workflow-edge-form").addEventListener("submit",e=>{e.preventDefault();const from=$("workflow-edge-from").value,to=$("workflow-edge-to").value,route=$("workflow-edge-route").value;
 if(!get(from)||!get(to)||!routes[get(from).type].includes(route)||draft.edges.some(x=>x.from===from&&x.route===route)||draft.edges.length>=60){show("Selecciona una ruta disponible. Cada salida tiene un único destino.");return;}
 draft.edges.push({from,to,route});mark();render();
});
$("workflow-save").addEventListener("submit",e=>{if(!draft.name){e.preventDefault();show("Introduce el nombre del flujo.");$("workflow-name").focus();return;}$("workflow-payload").value=JSON.stringify(data);});
$("workflow-use-schema")?.addEventListener("click",e=>{draft.schemaRevision=Number(e.currentTarget.value);$("workflow-schema").textContent=String(draft.schemaRevision);e.currentTarget.disabled=true;mark();});
resetNode();render();$("workflow-editor").hidden=false;$("workflow-save-button").disabled=false;
`;
export const workflowScriptHash =
  "'sha256-" + createHash("sha256").update(script).digest("base64") + "'";

/** @param {{items:(Omit<Version,"snapshot"> & {name:string})[]}} list @param {{entity_id:string;name:string}[]} entities */
export function renderWorkflowList(list, entities) {
  return `<main><h1>Automatizaciones</h1><p>Diseña flujos versionados en sandbox. Publicar una definición no inicia ejecuciones.</p><form method="get" action="/auth/workflows/new"><label>Entidad publicada de Studio<select name="entity" required><option value="">Selecciona entidad</option>${entities.map((e) => `<option value="${escape(e.entity_id)}">${escape(e.name)}</option>`).join("")}</select></label><button ${entities.length ? "" : "disabled"}>Crear flujo</button></form><h2>Mis definiciones institucionales</h2><div class="studio-table"><table><thead><tr><th>Flujo</th><th>Revisión</th><th>Estado</th><th>Esquema</th></tr></thead><tbody>${list.items.map((v) => `<tr><td><a href="/auth/workflows/${escape(v.workflow_id)}">${escape(v.name)}</a></td><td>${v.revision}</td><td>${v.state === "draft" ? "Borrador" : "Publicado"}</td><td>${v.schema_revision}</td></tr>`).join("")}</tbody></table></div>${list.items.length ? "" : "<p>No hay definiciones todavía.</p>"}</main>`;
}
/** @param {string} id @param {Draft} draft @param {number} expectedRevision @param {string} binding @param {Detail|null} detail @param {{key:string;type:string;required:boolean}[]} fields */
export function renderWorkflowEditor(
  id,
  draft,
  expectedRevision,
  binding,
  detail,
  fields,
) {
  const base = "/auth/workflows/" + escape(id);
  const v = detail?.validation,
    current =
      detail?.currentSchemaRevision ?? (detail ? null : draft.schemaRevision);
  const publish = detail?.latest.state === "draft" && v?.valid;
  return `<main><p><a href="/auth/workflows">Automatizaciones</a></p><h1>Editor de flujo</h1>${detail ? `<p><a href="${base}/triggers">Disparadores y simulación</a></p>` : ""}<p>Versión ${expectedRevision || "nueva"} · esquema fijado <span id="workflow-schema">${draft.schemaRevision}</span> · ${detail?.latest.state === "published" ? "Publicado" : "Borrador"}</p><p>Una ruta por salida. La publicación valida el grafo completo y no ejecuta acciones.</p>${v ? `<p role="status">${v.valid ? "Definición guardada válida para publicación." : escape(issues[/** @type {keyof typeof issues} */ (v.code)] ?? "Definición incompleta o inválida.")}${v.nodeId ? " Nodo: " + escape(v.nodeId) : ""}</p>` : ""}
  ${detail && current === null ? "<p>Entidad retirada o no disponible. No se puede modificar ni publicar.</p>" : ""}
  <noscript><p>Para editar visualmente, habilita JavaScript. La publicación se comprueba en el servidor.</p></noscript>
  <section id="workflow-editor" hidden>
    <label>Nombre del flujo<input id="workflow-name" maxlength="100" required></label>
    ${current !== null && current !== draft.schemaRevision ? `<button type="button" id="workflow-use-schema" value="${current}">Adoptar esquema actual ${current} (revalidar condiciones)</button>` : ""}
    <p id="workflow-count"></p><div class="workflow-diagram" id="workflow-diagram" role="region" tabindex="0" aria-label="Diagrama de nodos y conexiones; lista editable a continuación"></div>
    <div class="workflow-editor-grid"><section><h2>Nodos</h2><ul class="workflow-items" id="workflow-nodes"></ul>
    <form id="workflow-node-form"><label>Identificador<input id="workflow-node-id" required maxlength="32" pattern="[a-z][a-z0-9_]{0,31}"></label><label>Nombre del nodo<input id="workflow-node-label" required maxlength="80"></label><label>Tipo<select id="workflow-node-type">${Object.entries(
      kinds,
    )
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join(
        "",
      )}</select></label><div id="workflow-config"></div><button id="workflow-node-submit" type="submit">Añadir nodo</button><button id="workflow-node-cancel" type="button">Cancelar edición</button></form></section>
    <section><h2>Conexiones</h2><ul class="workflow-items" id="workflow-edges"></ul><form id="workflow-edge-form"><label>Origen<select id="workflow-edge-from" required></select></label><label>Salida<select id="workflow-edge-route" required></select></label><label>Destino<select id="workflow-edge-to" required></select></label><button>Añadir conexión</button></form><details><summary>Campos de Studio disponibles en el esquema actual</summary><ul>${fields.map((f) => `<li><code>$${escape(f.key)}</code> · ${escape(f.type)} ${f.required ? "obligatorio" : "nullable"}</li>`).join("")}</ul><p>Usa el lenguaje de fórmulas F08. La salida debe ser booleana y no nullable.</p></details></section></div>
    <p id="workflow-status" role="status" aria-live="polite"></p>
    <form id="workflow-save" method="post" action="${base}/draft">${contextField(binding)}<textarea id="workflow-payload" name="payload" hidden>${json({ expectedRevision, draft })}</textarea><button id="workflow-save-button" disabled>Guardar borrador</button></form>
  </section>
  ${publish ? `<form method="post" action="${base}/publish">${contextField(binding)}<input type="hidden" name="payload" value="${json({ expectedRevision })}"><button id="workflow-publish-button">Publicar definición guardada</button></form>` : ""}
  ${detail ? `<h2>Historial inmutable</h2><ul>${detail.history.map((h) => `<li><a href="${base}/versions/${h.revision}">Revisión ${h.revision} · ${h.state === "draft" ? "Borrador" : "Publicado"} · esquema ${h.schema_revision}</a></li>`).join("")}</ul>` : ""}<script>${script}</script></main>`;
}
/** @param {Version} v */
export function renderWorkflowVersion(v) {
  const base = "/auth/workflows/" + escape(v.workflow_id);
  return `<main><p><a href="${base}">Volver al editor</a></p><h1>${escape(v.snapshot.name)}</h1><p>Revisión ${v.revision} · ${v.state === "published" ? "Publicado" : "Borrador"} · esquema ${v.schema_revision} · solo lectura</p><h2>Nodos y rutas</h2><ul>${v.snapshot.nodes
    .map(
      (n) =>
        `<li>${escape(n.label)} · ${kinds[n.type]}<ul>${v.snapshot.edges
          .filter((e) => e.from === n.id)
          .map(
            (e) =>
              `<li>${routes[e.route]} → ${escape(v.snapshot.nodes.find((x) => x.id === e.to)?.label ?? e.to)}</li>`,
          )
          .join("")}</ul></li>`,
    )
    .join(
      "",
    )}</ul><details><summary>Definición técnica histórica</summary><pre>${escape(JSON.stringify(v.snapshot, null, 2))}</pre></details></main>`;
}
