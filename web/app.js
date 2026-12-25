'use strict';
const ST=[['before','施工前'],['mid1','施工中（一）'],['mid2','施工中（二）'],['after','施工後']];
const LS={get(k){try{return localStorage.getItem('photo-record-'+k)}catch{return null}},set(k,v){try{v==null?localStorage.removeItem('photo-record-'+k):localStorage.setItem('photo-record-'+k,v)}catch{}}};
let S,gh,data,busy=false,waiting=0;
const say=(t,bad)=>{const m=$('#msg');m.hidden=!t;m.textContent=t||'';m.classList.toggle('bad',!!bad)};
const fmt=t=>new Date(t*1000).toLocaleString('zh-TW',{dateStyle:'medium',timeStyle:'short'});
const sorted=a=>[...a].sort((x,y)=>x.id[0]<y.id[0]?-1:x.id[0]>y.id[0]?1:x.id.slice(1)-y.id.slice(1));

function drawView(){document.title=$('#proj').textContent=S.project;$('#upd').textContent=`施工照片紀錄表｜最後更新 ${fmt(S.commitTime)}`;
 $('#dpdf').href='record.pdf?v='+S.builtAt;$('#ddoc').href='record.docx?v='+S.builtAt;
 $('#view').replaceChildren(...S.pages.map((p,i)=>el('img',{className:'page',src:`${p}?v=${S.builtAt}`,alt:`第 ${i+1} 頁`,loading:i>1?'lazy':'eager'})));
 if(S.warnings.length)say(S.warnings.join('\n'),true)}
function tab(n){$('#view').hidden=n!==1;$('#edit').hidden=n!==2;$('#t1').ariaSelected=n===1;$('#t2').ariaSelected=n===2}
$('#t1').onclick=()=>tab(1);$('#t2').onclick=()=>{tab(2);if(!gh)auto()};

async function enter(code){const r=await fetch('data/key.json?t='+Date.now(),{cache:'no-store'});if(!r.ok)throw new Error('管理者還沒有設定上傳碼。');
 let t;try{t=await unseal(await r.json(),code)}catch{throw new Error('上傳碼不正確，請再確認一次。')}
 const g=new GH(S.repo,S.branch,t);data=await g.items();gh=g;$('#login').hidden=true;$('#work').hidden=false;rows()}
async function auto(){const c=LS.get('code');$('#who').value=LS.get('who')||'';if(!c)return;say('讀取最新資料…');try{await enter(c);say('')}catch(e){say(e.message,true)}}
$('#login').onsubmit=async e=>{e.preventDefault();$('#go').disabled=true;say('確認中…');try{await enter($('#code').value);LS.set('code',$('#code').value);LS.set('who',$('#who').value.trim());say('')}catch(x){say(x.message,true)}$('#go').disabled=false};
$('#out').onclick=()=>{LS.set('code',null);gh=null;$('#code').value='';$('#work').hidden=true;$('#login').hidden=false};

// 剛上傳、網站還沒重建好的照片，改從 GitHub 讀
const cache={};
async function photoURL(n){if(cache[n])return cache[n];const u='data/photos/'+encodeURIComponent(n);try{const r=await fetch(u);if(r.ok)return cache[n]=URL.createObjectURL(await r.blob())}catch{}
 return cache[n]=URL.createObjectURL(await gh.call('GET',`/contents/data/photos/${encodeURIComponent(n)}?ref=${gh.branch}`,null,'blob'))}
function rows(){$('#plans').replaceChildren(...data.plans.map(p=>{const im=el('img',{alt:''}),b=el('button',{type:'button'},im,el('span',{textContent:p.title}));photoURL(p.photo).then(u=>im.src=u).catch(()=>{});b.onclick=()=>openPlan(p);return b}));
 $('#rows').replaceChildren(...sorted(data.items).map(it=>{
 const h=el('button',{type:'button'},el('span',{className:'id',textContent:it.id}),el('span',{textContent:it.kind}));if(!it.map&&!it.mapBaked)h.append(el('span',{textContent:'圖上未標'}));h.onclick=()=>openItem(it);
 return el('tr',{},el('td',{},h),...ST.map(([k,n])=>{const v=it.stages[k],b=el('button',{type:'button'});
  if(v?.photo){const im=el('img',{alt:`${it.id} ${n}`});photoURL(v.photo).then(u=>im.src=u).catch(()=>{});const miss=[];if(!v.baked){if(v.north==null)miss.push('缺指北');if(!v.box&&(k==='before'||k==='after'))miss.push('缺紅框')}b.append(im,el('span',{textContent:[v.date||'未填日期',...miss].join('｜')}))}
  else{b.className='none';b.textContent='＋ 上傳照片';b.ariaLabel=`上傳 ${it.id} ${n}照片`}
  b.onclick=()=>openPhoto(it,k,n);return el('td',{},b)}))}))}

async function save(change,files,msg){ // change 只改動這次的欄位，不會蓋掉別人的更新
 const up=[];for(const f of files)up.push({path:'data/photos/'+f.name,mode:'100644',type:'blob',sha:await gh.blob(f.data)});let nd;
 const t=await gh.commit(async h=>{nd=await gh.items(h);const old=new Set(names(nd));change(nd);const now=new Set(names(nd));
  const gone=[...old].filter(n=>!now.has(n)).map(n=>({path:'data/photos/'+n,mode:'100644',type:'blob',sha:null}));
  return[...up,...gone,{path:'data/items.json',mode:'100644',type:'blob',content:JSON.stringify(nd,null,1)}]},`${msg}（${LS.get('who')||'未具名'}）`);
 data=nd;rows();wait(t)}
const names=d=>[...d.plans.map(p=>p.photo),...d.items.flatMap(i=>Object.values(i.stages).map(s=>s.photo).filter(Boolean))];
const find=(d,id)=>{const i=d.items.find(x=>x.id===id);if(!i)throw new Error(`${id} 已經被刪除，請重新整理。`);return i};
async function wait(t){waiting=Math.max(waiting,t);if(busy)return;busy=true;const start=Date.now();say('已儲存，正在重新產生 PDF，通常需要幾分鐘。可以繼續補其他照片。');
 while(Date.now()-start<9e5){await new Promise(r=>setTimeout(r,wait.ms||10000));try{const s=await getStatus();if(s.commitTime>=waiting){S=s;say('');drawView();if(!S.warnings.length)say('PDF 和 Word 已經是最新版，可以下載了。');busy=false;return}}catch{}}
 busy=false;say('照片已儲存，但 PDF 還沒更新完成。請稍後重新整理；一直沒更新的話請通知管理者。',true)}

/* ---- 照片 ---- */
let P;const pc=$('#pc'),px=pc.getContext('2d');
const DIR=[['↑ 上',270],['↗',315],['→ 右',0],['↘',45],['↓ 下',90],['↙',135],['← 左',180],['↖',225],['還不確定',null]];
$('#dirs').append(...DIR.map(([t,a])=>{const b=el('button',{type:'button',textContent:t});b.dataset.a=a;b.onclick=()=>{P.north=a;paint()};return b}));
$('#ang').oninput=e=>{P.north=+e.target.value;paint()};$('#nobox').onclick=()=>{P.box=null;paint()};
function paint(){const{img,box,north}=P;document.querySelectorAll('#dirs button').forEach(b=>b.ariaPressed=b.dataset.a===String(north));if(north!=null)$('#ang').value=north;
 if(!img)return;const W=pc.width,H=pc.height;px.drawImage(img,0,0,W,H);
 if(box){px.strokeStyle='#f00';px.lineWidth=W/75;px.strokeRect(box[0]*W,box[1]*H,(box[2]-box[0])*W,(box[3]-box[1])*H)}
 if(north!=null){const u=W/1400,a=north*Math.PI/180,c=Math.cos(a),s=Math.sin(a),f=(p,q)=>[1250*u+(c*p-s*q)*u,150*u+(s*p+c*q)*u];
  px.beginPath();[[34,0],[-92,52],[-64,0],[-92,-52]].forEach((p,i)=>px[i?'lineTo':'moveTo'](...f(...p)));px.closePath();px.lineJoin='round';px.strokeStyle='#fff';px.lineWidth=11*u;px.stroke();px.fillStyle='#000';px.fill();
  px.font=`bold ${70*u}px sans-serif`;px.textAlign='center';px.textBaseline='middle';px.lineWidth=10*u;px.strokeText('N',...f(82,0));px.fillText('N',...f(82,0))}}
const load=u=>new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=()=>no(new Error('這個檔案無法讀取。請改用 JPG 或 PNG 照片。'));i.src=u});
function setImg(i){P.img=i;const w=i.naturalWidth,h=i.naturalHeight,s=Math.min(1,1400/w);pc.width=w*s;pc.height=h*s;$('#ptools').hidden=false;$('#baked').hidden=true;paint()}
async function openPhoto(it,k,n){const v=it.stages[k]||{};const me=P={id:it.id,k,n,img:null,file:null,box:v.box||null,north:v.north??null};
 $('#pt').textContent=`${it.id} ${it.kind}｜${n}`;$('#file').value='';$('#date').value=v.date||'';$('#ptools').hidden=true;$('#baked').hidden=!v.baked;$('#perr').hidden=true;$('#pdel').hidden=!v.photo;paint();$('#pd').showModal();
 if(v.photo&&!v.baked)try{const i=await load(await photoURL(v.photo));if(P===me&&!P.file)setImg(i)}catch(e){err('#perr',e)}}
const err=(s,e)=>{$(s).hidden=!e;$(s).textContent=e?e.message:''};
$('#file').onchange=async e=>{const f=e.target.files[0];if(!f)return;const me=P;err('#perr');try{const i=await(me.pending=load(URL.createObjectURL(f)));if(P!==me)return;P.file=f;P.box=null;P.north=null;setImg(i)}catch(x){me.pending=null;e.target.value='';err('#perr',x)}};
let drag;const at=e=>{const r=pc.getBoundingClientRect(),c=v=>Math.min(1,Math.max(0,v));return[c((e.clientX-r.left)/r.width),c((e.clientY-r.top)/r.height)]};
pc.onpointerdown=e=>{drag=at(e);pc.setPointerCapture(e.pointerId)};pc.onpointermove=e=>{if(!drag)return;const q=at(e);if(Math.hypot(q[0]-drag[0],q[1]-drag[1])<.012)return;P.box=[Math.min(drag[0],q[0]),Math.min(drag[1],q[1]),Math.max(drag[0],q[0]),Math.max(drag[1],q[1])].map(v=>+v.toFixed(4));paint()};pc.onpointerup=pc.onpointercancel=()=>drag=null;
async function shrink(i,max=2000){const s=Math.min(1,max/Math.max(i.naturalWidth,i.naturalHeight)),c=el('canvas',{width:Math.round(i.naturalWidth*s),height:Math.round(i.naturalHeight*s)});c.getContext('2d').drawImage(i,0,0,c.width,c.height);
 const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.88));return new Uint8Array(await b.arrayBuffer())} // 重新編碼也會去掉手機照片的 GPS
async function run(btn,box,f){const all=document.querySelectorAll('dialog button');all.forEach(b=>b.disabled=true);const t=btn.textContent;btn.textContent='處理中…';err(box);try{await f();btn.closest('dialog').close()}catch(e){err(box,e instanceof TypeError?new Error('連線失敗，請確認網路後再試一次。'):e)}btn.textContent=t;all.forEach(b=>b.disabled=false)}
$('#psave').onclick=()=>run($('#psave'),'#perr',async()=>{const p=P,date=$('#date').value,files=[];let name;await p.pending; // 等照片讀完才存
 if(p.file){name=`${p.id}_${p.k}_${Date.now()}.jpg`;files.push({name,data:await shrink(p.img)});}
 await save(d=>{const s=find(d,p.id).stages,v=s[p.k]||{};if(name){delete v.baked;v.photo=name}
  if(p.img){p.box?v.box=p.box:delete v.box;p.north!=null?v.north=p.north:delete v.north}
  date?v.date=date:delete v.date;Object.keys(v).length?s[p.k]=v:delete s[p.k]},files,`${p.id} ${p.n} 更新`)});
$('#pdel').onclick=()=>{if($('#pdel').dataset.ok!=='1'){$('#pdel').dataset.ok='1';$('#pdel').textContent='再按一次確認移除';setTimeout(()=>{$('#pdel').dataset.ok='';$('#pdel').textContent='移除照片'},4000);return}
 const p=P;run($('#pdel'),'#perr',()=>save(d=>{delete find(d,p.id).stages[p.k]},[],`${p.id} ${p.n} 移除照片`))};
$('#pclose').onclick=()=>$('#pd').close();

/* ---- 編號與平面圖 ---- */
let M,plan,mseq=0,zoom=1;const mc=$('#mc'),mx=mc.getContext('2d');
function mark(it,m,live){if(!m)return;const W=mc.width,H=mc.height,u=Math.max(W,H)/2212,beam=it.kind==='梁',c=beam?'#d00':'#0050c8';mx.strokeStyle=c;
 if(beam&&m.line){mx.lineWidth=5*u;mx.beginPath();mx.moveTo(m.line[0]*W,m.line[1]*H);mx.lineTo(m.line[2]*W,m.line[3]*H);mx.stroke()}
 if(!m.dot)return;const x=m.dot[0]*W,y=m.dot[1]*H,r=8*u;mx.lineWidth=4*u;mx.fillStyle='#fff';mx.beginPath();beam?mx.arc(x,y,r,0,7):mx.rect(x-r,y-r,2*r,2*r);mx.fill();mx.stroke();
 mx.font=`bold ${26*u}px sans-serif`;mx.textBaseline='middle';mx.lineWidth=8*u;mx.strokeStyle='#fff';mx.strokeText(it.id,x+15*u,y-20*u);mx.fillStyle=c;mx.fillText(it.id,x+15*u,y-20*u)}
function mapPaint(){if(!plan)return;mc.width=plan.naturalWidth;mc.height=plan.naturalHeight;mc.style.width=`${zoom*100}%`;mx.drawImage(plan,0,0);
 data.items.forEach(i=>{if(i.id!==M.id&&(i.map?.plan||'p1')===M.plan)mark(i,i.map)});const kind=$('#kind').value,n=M.pts.length;
 if(n)mark({id:$('#iid').value||'?',kind},kind==='梁'?{line:n>1?[...M.pts[0],...M.pts[1]]:null,dot:n>2?M.pts[2]:n===1?M.pts[0]:null}:{dot:M.pts[0]});
 $('#mh').textContent=M.baked?'這個編號的位置已經畫在圖上。':kind==='梁'?['先點梁的一端。','再點梁的另一端。','最後點缺失的位置。','位置已標好。'][n]:n?'位置已標好。':'點一下缺失的位置。'}
async function openItem(it){M={id:it?.id||null,baked:!!it?.mapBaked,plan:it?.map?.plan||it?.mapBaked||data.plans[0].id,pts:[]};if(!data.plans.some(p=>p.id===M.plan))M.plan=data.plans[0].id;$('#mb').checked=M.baked;$('#mplan').replaceChildren(...data.plans.map(p=>el('option',{value:p.id,textContent:p.title})));$('#mplan').value=M.plan;$('#mplan').hidden=data.plans.length<2;if(it?.map)M.pts=it.map.line?[it.map.line.slice(0,2),it.map.line.slice(2),it.map.dot]:[it.map.dot];
 $('#it').textContent=it?`編輯 ${it.id}`:'新增編號';$('#iid').value=it?.id||'';$('#iid').disabled=!!it;$('#kind').value=it?.kind||'梁';$('#idel').hidden=!it;err('#ierr');zoom=1;$('#id').showModal();
 await loadMap()}
async function loadMap(){const q=++mseq;plan=null;mc.width=mc.height=1;try{const i=await load(await photoURL(data.plans.find(p=>p.id===M.plan).photo));if(q===mseq){plan=i;mapPaint()}}catch(e){if(q===mseq)err('#ierr',new Error('位置圖讀取失敗，請重新整理。'))}}
$('#mplan').onchange=e=>{M.plan=e.target.value;M.pts=[];loadMap()};$('#mb').onchange=e=>{M.baked=e.target.checked;if(M.baked)M.pts=[];mapPaint()};
$('#add').onclick=()=>openItem(null);$('#kind').onchange=()=>{M.pts=[];mapPaint()};$('#iid').oninput=()=>mapPaint();$('#mclr').onclick=()=>{M.pts=[];mapPaint()};
function setZoom(z){const b=$('#mapbox'),fx=(b.scrollLeft+b.clientWidth/2)/mc.clientWidth,fy=(b.scrollTop+b.clientHeight/2)/mc.clientHeight;zoom=Math.min(6,Math.max(1,z));mc.style.width=`${zoom*100}%`;b.scrollLeft=fx*mc.clientWidth-b.clientWidth/2;b.scrollTop=fy*mc.clientHeight-b.clientHeight/2}
$('#zin').onclick=()=>setZoom(zoom*1.6);$('#zout').onclick=()=>setZoom(zoom/1.6);
mc.onclick=e=>{if(!plan||M.baked)return;const max=$('#kind').value==='梁'?3:1;if(M.pts.length>=max){if(max>1)return;M.pts=[]}const r=mc.getBoundingClientRect();M.pts.push([(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>+v.toFixed(4)));mapPaint()};
$('#isave').onclick=()=>run($('#isave'),'#ierr',async()=>{const id=$('#iid').value.trim().toUpperCase(),kind=$('#kind').value,p=M.pts,isNew=!M.id,pl=M.plan,baked=M.baked;
 if(!/^[A-Z][1-9]\d{0,2}$/.test(id))throw new Error('編號請用一個英文字母加數字，例如 C2。');
 if(kind==='梁'&&p.length&&p.length<3)throw new Error('梁要點三下：兩端各一下，最後點缺失位置。也可以按「重新標位置」先不標。');
 await save(d=>{let i=d.items.find(x=>x.id===id);if(isNew){if(i)throw new Error(`${id} 已經存在，請換一個編號。`);d.items.push(i={id,kind,stages:{}})}else if(!i)throw new Error(`${id} 已經被刪除，請重新整理。`);
  if(!d.plans.some(x=>x.id===pl))throw new Error('這張位置圖已經被刪除，請重新整理。');
  i.kind=kind;baked?i.mapBaked=pl:delete i.mapBaked;p.length&&!baked?i.map=kind==='梁'?{plan:pl,line:[...p[0],...p[1]],dot:p[2]}:{plan:pl,dot:p[0]}:delete i.map},[],`${id} ${isNew?'新增':'修改位置或類別'}`)});
$('#idel').onclick=()=>{const b=$('#idel');if(b.dataset.ok!=='1'){b.dataset.ok='1';b.textContent='再按一次，連照片一起刪除';setTimeout(()=>{b.dataset.ok='';b.textContent='刪除這個編號'},4000);return}
 const id=M.id;run(b,'#ierr',()=>save(d=>{find(d,id);d.items=d.items.filter(x=>x.id!==id)},[],`${id} 刪除`))};
$('#iclose').onclick=()=>$('#id').close();

/* ---- 位置圖 ---- */
let L;
function openPlan(p){L={id:p?.id||null,img:null};$('#lt').textContent=p?'更換位置圖':'新增位置圖';$('#lname').value=p?.title||'缺失位置圖';$('#lfile').value='';$('#lprev').removeAttribute('src');$('#lmode').hidden=true;$('#lkeep').value='baked';$('#ldel').hidden=!p||data.plans.length<2;err('#lerr');
 if(p){const me=L;photoURL(p.photo).then(u=>{if(L===me&&!L.img)$('#lprev').src=u}).catch(()=>{})}$('#ld').showModal()}
$('#addplan').onclick=()=>openPlan(null);$('#lclose').onclick=()=>$('#ld').close();
$('#lfile').onchange=async e=>{const f=e.target.files[0];if(!f)return;const me=L;err('#lerr');try{const i=await(me.pending=load(URL.createObjectURL(f)));if(L!==me)return;L.img=i;$('#lprev').src=i.src;$('#lmode').hidden=!L.id}catch(x){me.pending=null;e.target.value='';err('#lerr',x)}};
const onPlan=(i,id)=>i.mapBaked===id||(i.map&&(i.map.plan||'p1')===id);
$('#lsave').onclick=()=>run($('#lsave'),'#lerr',async()=>{const l=L;await l.pending;const title=$('#lname').value.trim(),mode=$('#lkeep').value,files=[],now=Date.now();if(!title)throw new Error('請填標題，例如「缺失位置圖（二層平面圖）」。');if(!l.id&&!l.img)throw new Error('請先選一張位置圖。');
 let name;if(l.img){name=`plan_${now}.jpg`;files.push({name,data:await shrink(l.img,2800)})}
 await save(d=>{let p=d.plans.find(x=>x.id===l.id);if(l.id&&!p)throw new Error('這張位置圖已經被刪除，請重新整理。');if(!p)d.plans.push(p={id:'p'+now});p.title=title;if(name)p.photo=name;
  if(l.id&&name&&mode!=='keep')for(const i of d.items)if(onPlan(i,l.id)){delete i.map;mode==='baked'?i.mapBaked=l.id:delete i.mapBaked}},files,`位置圖 ${l.id?'更新':'新增'}`)});
$('#ldel').onclick=()=>{const b=$('#ldel');if(b.dataset.ok!=='1'){b.dataset.ok='1';b.textContent='再按一次，連圖上標記一起刪除';setTimeout(()=>{b.dataset.ok='';b.textContent='刪除這張圖'},4000);return}
 const id=L.id;run(b,'#lerr',()=>save(d=>{if(d.plans.length<2)throw new Error('至少要保留一張位置圖。');d.plans=d.plans.filter(p=>p.id!==id);for(const i of d.items)if(onPlan(i,id)){delete i.map;delete i.mapBaked}},[],'位置圖 刪除'))};

getStatus().then(s=>{S=s;drawView()}).catch(e=>say(e.message,true));
