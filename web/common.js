'use strict';
const $=s=>document.querySelector(s);
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const normCode=c=>c.toLowerCase().replace(/[^a-z0-9]/g,'');
async function aes(code,salt){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(normCode(code)),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(token,code){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const d=await crypto.subtle.encrypt({name:'AES-GCM',iv},await aes(code,salt),new TextEncoder().encode(token));return{salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(d))}}
async function unseal(k,code){return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(k.iv)},await aes(code,unb64(k.salt)),unb64(k.data)))}
class GH{constructor(repo,branch,token){Object.assign(this,{repo,branch,token})}
 async call(m,p,body,raw){const r=await fetch(`https://api.github.com/repos/${this.repo}${p}`,{method:m,cache:'no-store',headers:{Authorization:'Bearer '+this.token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json'},body:body&&JSON.stringify(body)});
  if(!r.ok){const e=new Error(r.status===401?'上傳權限已失效，請聯絡管理者更新上傳碼。':r.status===403||r.status===404?'沒有寫入權限，或短時間內操作太多次。請稍後再試，仍不行就聯絡管理者。':`GitHub 沒有接受這次更新（${r.status}），請再試一次。`);e.status=r.status;throw e}
  return raw==='blob'?r.blob():raw?r.text():r.json()}
 async head(){return(await this.call('GET',`/git/ref/heads/${this.branch}`)).object.sha}
 async items(ref){return JSON.parse(await this.call('GET',`/contents/data/items.json?ref=${ref||this.branch}`,null,'text'))}
 async blob(u8){return(await this.call('POST','/git/blobs',{content:b64(u8),encoding:'base64'})).sha}
 // 一次提交；別人剛好先更新時，會以最新資料重新套用
 async commit(make,msg){for(let n=0;;n++){const h=await this.head(),c=await this.call('GET',`/git/commits/${h}`);const tree=await make(h);
  const t=await this.call('POST','/git/trees',{base_tree:c.tree.sha,tree});const k=await this.call('POST','/git/commits',{message:msg,tree:t.sha,parents:[h]});
  try{await this.call('PATCH',`/git/refs/heads/${this.branch}`,{sha:k.sha,force:false});return Math.floor(Date.parse(k.committer.date)/1000)}
  catch(e){if(![409,422].includes(e.status)||n>3)throw e;await new Promise(r=>setTimeout(r,400*(n+1)))}}}
}
const getStatus=async()=>{const r=await fetch('status.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw new Error('讀不到網站資料，請重新整理。');return r.json()};
