
const el=id=>document.getElementById(id);
el('app').innerHTML=`<h1>Q1 · 双语核意</h1><p id=source>我不使用 A</p>
 <button id=reject>退回误译</button><button id=retry>重查旧译</button><button id=edit>修订原答</button><button id=load>请求当前回译</button>
 <p id=feedback></p><p id=draft-status>等待译稿</p><section id=draft aria-label=译稿></section>
 <div id=actions><button id=approve>确认当前译意</button></div>
 <p id=q2>Q2 · 本人拒答</p><p id=research>未确认译稿不供采用</p><output id=result></output>`;
let version=1,active=null,returned=false;
async function load(name){
 const row=await(await fetch('/'+name+'.json')).json();
 
 active=row;el('draft-status').textContent='可确认的译稿';
 el('draft').replaceChildren(...[row.text,...row.lines].map(text=>{
   const item=document.createElement('p');item.textContent=text;return item;
 }));
}
el('reject').onclick=()=>{
 
 el('draft-status').textContent='译稿已退回';el('feedback').textContent='退回：否定含义译反';
 el('research').textContent='未确认译稿不供采用';
};
el('retry').onclick=()=>load('old');
el('edit').onclick=()=>{
 version=2;returned=false;active=null;el('draft-status').textContent='等待译稿';
 el('source').textContent='我只在周末使用 A';el('draft').replaceChildren();el('research').textContent='未确认译稿不供采用';
};
el('load').onclick=()=>load('new');
el('approve').onclick=()=>{
 if(!active||returned){el('result').textContent='当前无可确认译稿';return;}
 el('research').textContent=el('source').textContent+' · '+active.text;el('result').textContent='Q1 已确认';
};
load('initial');
