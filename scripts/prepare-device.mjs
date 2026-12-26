import {createHash} from 'node:crypto';
import {copyFile,chmod,mkdir,mkdtemp,readdir,readFile,realpath,rm,writeFile,cp,lstat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ensureRuntime,platformKey} from '../plugins/signal/lib/runtime.js';

const root=resolve(import.meta.dirname,'../plugins/signal');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function digest(dir) {
  const records=[];
  async function visit(prefix) {
    for(const name of (await readdir(join(dir,prefix))).sort()) {
      const key=prefix+name,file=join(dir,key);
      const stat=await lstat(file);
      if(stat.isDirectory()){await visit(key+'/');continue;}
      if(!stat.isFile() || stat.nlink!==1)throw Error('Use regular files only.');
      records.push([key,sha(await readFile(file))]);
    }
  }
  await visit('');
  return sha(JSON.stringify(records));
}

export async function provision(destination,user,access,expectedSha256,local) {
  if(!user || !['read','write'].includes(access) || !/^[a-f0-9]{64}$/.test(expectedSha256))
    throw Error('Expected a new directory, user ID, read or write, independently verified SHA-256 and optionally a local executable.');
  await mkdir(destination,{mode:0o700});
  const directory=await realpath(destination);
  const manifest=JSON.parse(await readFile(join(root,'plugin.json')));
  const scratch=await mkdtemp(join(tmpdir(),'device-prepare-'));
  const helper=join(directory,'helper');
  try {
    await writeFile(join(directory,'package.json'),'{"type":"module"}');
    await copyFile(join(root,'plugin.json'),join(directory,'plugin.json'));
    await cp(join(root,'lib'),join(directory,'lib'),{recursive:true});
    await copyFile(join(import.meta.dirname,'device.mjs'),join(directory,'entry.mjs'));
    if(local) {
      const bytes=await readFile(local);
      if(sha(bytes)!==expectedSha256)throw Error('Executable digest mismatch.');
      await writeFile(helper,bytes);
    } else {
      const ctx={manifest,dataDir:scratch,settings:{}};
      await ensureRuntime(ctx,{expectedSha256});
      await cp(join(scratch,'runtimes',manifest.version,platformKey(),'runtime'),join(directory,'runtime'),{recursive:true});
      await writeFile(helper,'#!/bin/sh\nexec ./runtime/jre/bin/java --enable-native-access=ALL-UNNAMED -cp "runtime/signal-cli/lib/*" org.asamk.signal.Main "$@"\n');
    }
    await chmod(helper,0o700);
    const repository='tader/switchboard-plugin-signal';
    return {plugin:manifest.id,source:repository+'/plugins/'+manifest.id,user,name:'device',repository,
      directory,sha256:await digest(directory),actions:access==='write'?['read','write']:['read'],
      device:true,allowUnrestrictedProcess:true};
  } finally {await rm(scratch,{recursive:true,force:true});}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(await provision(...process.argv.slice(2)),null,2));
