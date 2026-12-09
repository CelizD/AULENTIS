import type {Field,Entry} from "@aulentis/domain";
export type AppDefinition={id:string;name:string;area:string;fields:Field[];steps:string[];records:Entry[]};
const f=(id:string,label:string,type:Field["type"]="text",required=true):Field=>({id,label,type,required});
export const templates:AppDefinition[]=[
{id:"compras",name:"Solicitudes de compra",area:"Finanzas",fields:[f("concepto","Concepto"),f("departamento","Departamento"),f("importe","Importe","money")],steps:["Jefatura","Finanzas"],records:[]},
{id:"docentes",name:"Horas docentes",area:"Académico",fields:[f("docente","Docente ficticio"),f("horas","Horas","number"),f("tarifa","Tarifa","money")],steps:["Coordinación","Finanzas"],records:[]},
{id:"horarios",name:"Asignación de horarios",area:"Académico",fields:[f("grupo","Grupo"),f("docente","Docente ficticio"),f("salon","Salón"),f("dia","Día"),f("inicio","Inicio HH:MM"),f("fin","Fin HH:MM")],steps:["Coordinación"],records:[]},
{id:"permisos",name:"Permisos del personal",area:"Personas",fields:[f("empleado","Empleado ficticio"),f("fecha","Fecha","date"),f("motivo","Motivo")],steps:["Jefatura","RH"],records:[]},
{id:"activos",name:"Inventario y mantenimiento",area:"Infraestructura",fields:[f("equipo","Equipo"),f("ubicacion","Ubicación"),f("incidencia","Incidencia")],steps:["Mantenimiento"],records:[]},
{id:"calidad",name:"Evidencias de calidad",area:"Calidad",fields:[f("indicador","Indicador"),f("resultado","Resultado","number"),f("evidencia","Referencia ficticia")],steps:["Calidad"],records:[]},
{id:"operaciones",name:"Solicitudes internas",area:"Operaciones",fields:[f("asunto","Asunto"),f("area","Área"),f("fecha","Vencimiento","date")],steps:["Responsable"],records:[]}
];
