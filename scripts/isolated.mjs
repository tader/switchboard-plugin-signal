import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {provision} from './prepare-device.mjs';

const root=mkdtempSync(join(tmpdir(),'device-probe-'));
process.env.SWITCHBOARD_DATA_DIR=root;
process.env.SWITCHBOARD_SHARED_CONTRACTS='1';
process.env.SWITCHBOARD_WATCH_PLUGINS='false';
const load=file=>import(pathToFileURL(resolve(process.env.SWITCHBOARD_ROOT,'server',file+'.ts')));
const db=await load('db');
const {initKey,encrypt,decrypt}=await load('crypto');
initKey();db.initDb();
const {approve,isolatedPackage,saveDecision}=await load('plugins/sandbox/approval');
const {isolatedInstance,localDispatch}=await load('plugins/sandbox/instance');
const {bridgeOwners}=await load('plugins/sandbox/program-bridge');
const {connectionStamp,protectSettings}=await load('plugins/upgrade-settings');
const {inspectHost}=await load('plugins/migrate-host');
const id='signal',owner='local-user',dir=join(root,'plugins',id);
cpSync('plugins/'+id,dir,{recursive:true});
const manifest=JSON.parse(readFileSync(join(dir,'plugin.json')));
const wrapper=join(root,'fixture.sh');
writeFileSync(wrapper,'#!/bin/sh\nexec "'+process.execPath+'" "'+resolve('test/fixture-helper.cjs')+'" "$@"\n');
const digest=createHash('sha256').update(readFileSync(wrapper)).digest('hex');
const decision=await provision(join(root,'program'),owner,'write',digest,wrapper);
const source={type:'github',repo:decision.repository,path:'plugins/'+id,commit:'b'.repeat(40)};
const pkg=isolatedPackage(dir,manifest,source);
saveDecision(id,approve(pkg,'admin',['write']));
const file=join(root,'isolated-private','plugin-resources.json');
const writePolicy=actions=>writeFileSync(file,JSON.stringify({bridges:[{...decision,actions}]}));
const loadPlugin=()=>isolatedInstance({id,manifest,dir,source,enabled:true});
let plugin;
try{
  writePolicy(['read','write']);
  plugin=await loadPlugin();
  const method=plugin.services[0].authMethods[0];
  const args={config:{access:'write'}};
  bridgeOwners.set(args,'another-user');
  await assert.rejects(method.connect(args));
  bridgeOwners.set(args,owner);
  let result=await method.connect(args);
  if(result.device){
    assert(result.device.qrCode);
    const pending=result.pending;
    for(let i=0;i<30;i++){
      await delay(100);
      result=await method.poll({pending});
      if(!result.wait) break;
    }
  }
  assert.equal(result.config.access,'write');
  const creds=result.credentials.session.credentials;
  const previous={...source,commit:'a'.repeat(40)};
  const key='connection';
  db.run('INSERT INTO users(id,username,created_at) VALUES(?,?,1)',owner,owner);
  db.run(`INSERT INTO connections(id,user_id,service_id,method_id,name,account_id,config_enc,credentials_enc,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,1,1)`,key,owner,id,'linked-device','Sample',result.account.id,encrypt(result.config),encrypt(creds));
  const read=()=>db.one('SELECT * FROM connections WHERE id=?',key);
  const old=read();
  const settings=protectSettings({manifest:{id,version:'1.0.0',name:manifest.name},source:previous},
    {manifest,source},null,[connectionStamp(old)]);
  db.run('INSERT INTO plugins(id,source,settings_enc) VALUES(?,?,?)',id,JSON.stringify(source),settings);
  const device={digest:pkg.digest,method:old.method_id,mode:'qr',sha256:decision.sha256,access:'write'};
  const pin={id,repo:source.repo,path:source.path,from:previous.commit,to:source.commit,permissions:manifest.permissions,device};
  await plugin.dispose();
  await delay(150);
  writePolicy(['read']);
  await assert.rejects(inspectHost(pin,key));
  writePolicy(['read','write']);
  const review=await inspectHost(pin,key);
  db.db.exec('BEGIN IMMEDIATE');
  try{await inspectHost(pin,key,review.review);db.db.exec('COMMIT');}
  finally{if(db.db.isTransaction)db.db.exec('ROLLBACK');}
  const row=read();
  const saved=decrypt(row.credentials_enc);
  assert.equal(saved.recovery.credentials,old.credentials_enc);
  assert.equal(row.binding_revision,old.binding_revision);
  assert.deepEqual(saved.session.credentials,creds);
  plugin=await loadPlugin();
  const service=plugin.services[0];
  const dispatch=localDispatch.get(service);
  const call=(method='GET',path='/capabilities',values=result.config)=>dispatch(
    new URL('https://isolated.invalid'+path),method,AbortSignal.timeout(15000),
    {connection:key,user:owner,session:saved.session,values});
  const response=await call();
  assert.equal(response.status,200);
  assert.equal((await response.json()).features.send,true);
  await assert.rejects(call('POST','/send',{access:'read'}));
  const connection={id:key,serviceId:id,methodId:row.method_id,credentials:saved,config:result.config,account:result.account};
  const ctx={connection,checkAccess:async()=>{},signal:AbortSignal.timeout(10000)};
  const names=await service.contracts.available(connection);
  assert(names.includes('messaging.messages.send'));
  const list=service.contracts.operations['messaging.conversations.list'];
  const page=await list.invoke({},ctx);
  assert(Array.isArray(page.items));
  const stop=new AbortController();
  const seen=[];
  await service.contracts.watch({},{...ctx,signal:AbortSignal.any([stop.signal,ctx.signal]),publish:async batch=>{
    seen.push(batch); stop.abort();
  }}).catch(()=>{});
  assert(seen.length>0);
  writeFileSync(file,'{}');
  await assert.rejects(call());
  console.log('PASS: offline pairing, encrypted upgrade, restart, permission checks, contract events and revocation');
}finally{
  await plugin?.dispose();
  db.db.close();
  rmSync(root,{recursive:true,force:true,maxRetries:5});
}
