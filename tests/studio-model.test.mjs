import test from "node:test";
import assert from "node:assert/strict";
import { validateStudioSchema, validateStudioRecord, StudioError } from "../packages/domain/studio.mjs";
const A="00000000-0000-4000-8000-000000000001";
const B="00000000-0000-4000-8000-000000000002";
const E="00000000-0000-4000-8000-000000000011";
const TARGET="00000000-0000-4000-8000-000000000012";
const OTHER="00000000-0000-4000-8000-000000000013";
const RECORD="00000000-0000-4000-8000-000000000021";
const FILE="00000000-0000-4000-8000-000000000031";
const member=(id, institutionId=A, extra={})=>({id,institutionId,authorized:true,active:true,...extra});
const context={
  institutionId:A,
  resolveEntity:(id)=>[E,TARGET].includes(id)?member(id):id===OTHER?member(id,B):null,
  resolveRecord:(id)=>id===RECORD?member(id,A,{entityId:TARGET}):null,
  resolveAttachment:(id)=>id===FILE?member(id):null,
};
const f=(key,type,extra={},required=true)=>({key,label:key,type,required,...extra});
const schema={format:1,entityId:E,fields:[
  f("concepto","text",{maxLength:80}),f("cantidad","integer",{min:0,max:100}),
  f("decimal","decimal",{scale:3}),f("importe","money",{currency:"MXN"}),
  f("fecha","date"),f("activo","boolean"),f("categoria","enum",{options:[{key:"a",label:"Área A"}]}),
  f("relacion","relation",{targetEntityId:TARGET}),f("archivo","attachment",{},false),
]};
const values={concepto:"Equipo",cantidad:2,decimal:"12.340",importe:{amountMinor:101,currency:"MXN"},fecha:"2028-02-29",activo:false,categoria:"a",relacion:RECORD,archivo:FILE};
const rejects=(fn,code)=>assert.throws(fn,(e)=>e instanceof StudioError&&e.code===code);

test("AT-F06.01: nine typed fields, canonical decimals, exact money, valid references",()=>{
  const copy=validateStudioSchema(schema,context);
  assert.deepEqual(copy,schema);
  assert.notEqual(copy,schema);
  assert.deepEqual(validateStudioRecord(copy,values,context),{...values,decimal:"12.34"});
  assert.equal(validateStudioRecord(copy,{...values,archivo:null},context).archivo,null);
  assert.equal(values.decimal,"12.340");
});
test("AT-F06.01: duplicate, reserved, unknown or malicious keys rejected",()=>{
  for(const key of ["id","institution_id","constructor","__proto__","Bad-Key"]){
    rejects(()=>validateStudioSchema({...schema,fields:[f(key,"boolean")]},context),"INVALID_FIELD_KEY");
  }
  rejects(()=>validateStudioSchema({...schema,fields:[schema.fields[0],schema.fields[0]]},context),"INVALID_FIELD_KEY");
  rejects(()=>validateStudioSchema({...schema,fields:[{...schema.fields[0],arbitraryCode:"return 1"}]},context),"UNKNOWN_PROPERTY");
  rejects(()=>validateStudioRecord(schema,{...values,secret:"not in schema"},context),"UNKNOWN_PROPERTY");
  rejects(()=>validateStudioRecord(schema,JSON.parse('{"__proto__":{"polluted":true}}'),context),"INVALID_JSON");
});
test("AT-F06.01: values outside exact bounds and wrong types fail closed",()=>{
  for(const [key,value,code] of [
    ["cantidad",101,"OUT_OF_RANGE"],["cantidad",1.5,"OUT_OF_RANGE"],
    ["decimal",0.1,"INVALID_DECIMAL"],["decimal","1e3","INVALID_DECIMAL"],["decimal","1.1234","OUT_OF_RANGE"],
    ["importe",{amountMinor:1,currency:"USD"},"INVALID_CURRENCY"],["importe",{amountMinor:0.5,currency:"MXN"},"OUT_OF_RANGE"],
    ["fecha","2026-02-29","INVALID_DATE"],["activo","false","INVALID_BOOLEAN"],
    ["categoria","b","INVALID_OPTION"],["concepto"," ","INVALID_TEXT"],["concepto",null,"REQUIRED"],
  ]) rejects(()=>validateStudioRecord(schema,{...values,[key]:value},context),code);
});
test("AT-F06.01: foreign, missing, inactive and unauthorized references fail indistinguishably",()=>{
  rejects(()=>validateStudioSchema({...schema,entityId:OTHER},context),"REFERENCE_DENIED");
  rejects(()=>validateStudioSchema({...schema,fields:[f("relacion","relation",{targetEntityId:OTHER})]},context),"REFERENCE_DENIED");
  rejects(()=>validateStudioSchema(schema,{}),"REFERENCE_DENIED");
  for(const record of [null,member(RECORD,B,{entityId:TARGET}),member(RECORD,A,{entityId:OTHER}),member(RECORD,A,{entityId:TARGET,authorized:false}),member(RECORD,A,{entityId:TARGET,active:false})]){
    rejects(()=>validateStudioRecord(schema,values,{...context,resolveRecord:()=>record}),"REFERENCE_DENIED");
  }
  rejects(()=>validateStudioRecord(schema,values,{...context,resolveAttachment:()=>member(FILE,B)}),"REFERENCE_DENIED");
});
test("AT-F06.01: limits and schema options",()=>{
  rejects(()=>validateStudioSchema({...schema,fields:Array.from({length:41},(_,i)=>f("field_"+i,"boolean"))},context),"INVALID_FIELD_COUNT");
  rejects(()=>validateStudioSchema({...schema,fields:[f("x","text",{maxLength:2001})]},context),"OUT_OF_RANGE");
  rejects(()=>validateStudioSchema({...schema,fields:[f("x","enum",{options:[{key:"a",label:"A"},{key:"a",label:"B"}]})]},context),"INVALID_OPTIONS");
  rejects(()=>validateStudioRecord(schema,{...values,concepto:"a".repeat(70000)},context),"PAYLOAD_LIMIT");
  const cyclic={};cyclic.x=cyclic;
  rejects(()=>validateStudioRecord(schema,cyclic,context),"INVALID_JSON");
});
