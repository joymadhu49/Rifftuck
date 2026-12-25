import {execFileSync} from 'node:child_process'
import {mkdirSync, readdirSync, readFileSync, renameSync, rmSync} from 'node:fs'
import path from 'node:path'

mkdirSync('dist',{recursive:true})
const archive = path.resolve('dist/Rifftuck.zip')
const temp = archive+'.tmp.zip'
const files = readdirSync('extension',{recursive:true,withFileTypes:true})
  .filter(entry=>entry.isFile())
  .map(entry=>path.relative('extension',path.join(entry.parentPath,entry.name)))
  .sort()
if (files.some(file=>!/^([a-z]+\.(js|css|html)|manifest\.json|assets\/[a-z0-9]+\.(png|txt|woff2))$/.test(file)))
  throw Error('Unexpected files in extension. Inspect before packaging.')
rmSync(temp,{force:true})
execFileSync('zip',['-q','-X',temp,...files],{cwd:'extension'})
execFileSync('unzip',['-t',temp])
for(const file of files) {
  if(!execFileSync('unzip',['-p',temp,file]).equals(readFileSync(path.join('extension',file))))
    throw Error('Package verification failed for '+file)
}
renameSync(temp,archive)
console.log('Verified '+files.length+' files in '+archive)
