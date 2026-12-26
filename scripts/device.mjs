import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { Pool } from './lib/bridge.js';
import { Service } from './lib/service.js';
import { createAuth } from './lib/auth.js';
import { operations } from './lib/operations.js';
import { validate } from './lib/validate.js';
import { fail, publicError } from './lib/errors.js';
import {createMessagingContract} from './lib/contracts.js';

const manifest = JSON.parse(readFileSync(new URL('./plugin.json',import.meta.url)));
const ctx={dataDir:process.argv[2],manifest,capabilities:{deviceQr:true,deviceUpdates:true},
  settings:{signalCliPath:path.join(import.meta.dirname,'helper')},log:{warn(){}}};
const pool=new Pool(ctx);
const auth=createAuth(pool,ctx.capabilities);
const service=new Service(ctx,pool);
const contracts=createMessagingContract(service,pool);
const method=mode=>auth.method;
const pending=new Map();
const send=message=>process.stdout.write(JSON.stringify(message)+'\n');

async function request(input,connection,signal) {
  try {
    const url=new URL(input.path,'https://local.invalid');
    const op=operations.find(o=>o.method===(input.method==='HEAD'?'GET':input.method) &&
      o.path===(url.pathname==='/'?'/status':url.pathname));
    if(!op) throw fail('not_found',404);
    if(op.write && connection.config.access!=='write') throw fail('permission_denied',403);
    if([...url.searchParams.keys()].some(k=>url.searchParams.getAll(k).length!==1)) throw fail('invalid_input');
    let body;
    if(op.method==='GET') body=validate(Object.fromEntries(url.searchParams),op.input,true);
    else {
      try {body=JSON.parse(input.body);} catch {throw fail('invalid_json');}
      body=validate(body,op.input);
    }
    await auth.ready(connection,{signal});
    signal.throwIfAborted();
    return {status:200,body:await service.invoke(op,body,connection,signal)};
  } catch(error) {
    return {status:Number.isInteger(error.status) && error.status>=400 && error.status<600?error.status:500,
      body:{error:publicError(error)}};
  }
}

async function invoke(input,task) {
  const {operation,mode,config,args}=input;
  const {signal}=task.controller;
  const connection=input.connection;
  if(connection) connection.methodId=method(connection.mode).id;
  if(operation==='connect')return method(mode).connect({config,connection});
  if(operation==='poll')return method(mode).poll({pending:input.pending});
  if(operation==='restore'){await auth.ready(connection,{signal});return true;}
  if(operation==='revoke'){await method(connection.mode).revoke(connection);return true;}
  if(operation==='request')return request(input,connection,signal);
  if(operation==='contract'){
    if(!contracts.available(connection).includes(args.operation)) throw fail('permission_denied',403);
    return contracts.operations[args.operation].invoke(args.input,{connection,signal,idempotencyKey:args.idempotencyKey});
  }
  if(operation==='watch')return contracts.watch({checkpoint:input.checkpoint},{connection,signal,
    publish:batch=>new Promise((resolve,reject)=>{
      signal.throwIfAborted();
      task.resolve=resolve;task.reject=reject;
      send({id:task.id,batch});
    })});
  throw fail('not_found',404);
}
const lines=createInterface({input:process.stdin});
lines.on('line',line=>{
  const {id,input,ack,cancel}=JSON.parse(line);
  const old=pending.get(id);
  if(ack){old?.resolve?.();return;}
  if(cancel){old?.controller.abort();old?.reject?.(Error('Cancelled'));return;}
  const task={id,controller:new AbortController()};
  pending.set(id,task);
  invoke(input,task).then(result=>send({id,ok:true,result}),()=>send({id,ok:false})).finally(()=>pending.delete(id));
});
lines.on('close',async()=>{
  for(const task of pending.values()){task.controller.abort();task.reject?.(Error('Stopped'));}
  await auth.dispose();await pool.close();service.dispose();
});
