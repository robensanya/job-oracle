'use strict';
const $ = id => document.getElementById(id);
let selected=1, active=null;
const useGemini = window.location?.hostname.endsWith('.vercel.app') ?? false;
$('provider-note').textContent = useGemini
  ? 'Для трактовки вопрос и карты получит Gemini.'
  : 'Вопрос и карты получит Puter. Для трактовки нужен вход.';
if (!useGemini && !window.puter) {
  const sdk = document.createElement('script');
  sdk.src = 'https://js.puter.com/v2/';
  sdk.async = true;
  document.head.append(sdk);
}
const types=$('types'), hint=document.createElement('p');
hint.className='hint'; types.after(hint);
spreads.forEach((s,i)=>{
  const b=document.createElement('button');
  b.type='button';
  const diagram=document.createElement('span');
  diagram.className='diagram';
  diagram.setAttribute('aria-hidden','true');
  for(const [col,row] of s.cells){
    const tile=document.createElement('i');
    tile.style.gridColumn=col;
    tile.style.gridRow=row;
    diagram.append(tile);
  }
  b.append(diagram,s.name);
  b.setAttribute('aria-label',s.name+', карт: '+s.roles.length);
  b.onclick=()=>choose(i); types.append(b);
});
function choose(i){
  selected=i;
  Array.from(types.children).forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));
  hint.textContent=spreads[i].hint;
}
choose(1);
function pick(n){
  const pool=deck.slice();
  return Array.from({length:n},()=>pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
}

function timeout(p,ms){
  let timer;
  return Promise.race([p,new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error()),ms)})]).finally(()=>clearTimeout(timer));
}
async function interpret(session){
  $('retry').hidden=true; $('status').textContent='Готовим трактовку…';
  try{
    if(useGemini){
      const response=await fetch('/api/reading',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({spread:session.spread,question:session.question,cards:session.positions.map(p=>p.card)}),
        signal:AbortSignal.timeout(65000)
      });
      const result=await response.json();
      if(!response.ok || typeof result.text!=='string' || !result.text.trim())throw Error();
      if(active===session){$('answer').textContent=result.text.trim();$('status').textContent='';}
      return;
    }
    if(!window.puter)throw Error('Не удалось подключиться к Puter. Проверь соединение и попробуй ещё раз.');
    if(!puter.auth.isSignedIn()){
      $('status').textContent='Для трактовки войди в Puter в открывшемся окне.';
      await timeout(puter.auth.signIn(),90000);
    }
    if(active!==session)return;
    if(!puter.auth.isSignedIn())throw Error();
    $('status').textContent='ИИ читает сочетание карт…';
    const reply=await timeout(puter.ai.chat([{role:'system',content:systemPrompt},{role:'user',content:JSON.stringify(session)}],{normalize:true}),90000);
    const content=reply?.message?.content;
    if(typeof content!=='string'||!content.trim()||reply.message.refusal||(reply.finish_reason && reply.finish_reason!=='stop'))throw Error();
    if(active===session){$('status').textContent='';$('answer').textContent=content.trim();}
  }catch(e){
    if(active!==session)return;
    $('status').textContent=useGemini?'Gemini сейчас недоступен. Попробуй ещё раз с теми же картами.':window.puter?'Puter не вернул прогноз. Проверь вход и доступный лимит. Карты сохранены на столе.':'Puter не загрузился. Проверь соединение. Карты сохранены на столе.';
    $('retry').hidden=false;
  }
}
$('retry').onclick=()=>{if(active)interpret(active)};
function flight(leaf,i){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||!leaf.animate)return Promise.resolve();
  const a=$('stack').getBoundingClientRect(), b=leaf.getBoundingClientRect();
  const dx=a.left+a.width/2-b.left-b.width/2,dy=a.top+a.height/2-b.top-b.height/2;
  const opts={duration:860,delay:i*135,easing:'cubic-bezier(.22,.72,.22,1)',fill:'backwards'};
  const move=leaf.animate([{transform:'translate('+dx+'px,'+dy+'px) scale('+a.width/b.width+') rotate(6deg)'},{transform:'translate('+dx*.45+'px,'+(dy*.45-24)+'px) rotate(-5deg)',offset:.47},{transform:'none'}],opts);
  leaf.querySelector('.back').animate([{transform:'rotateY(0deg)'},{transform:'rotateY(0deg)',offset:.55},{transform:'rotateY(180deg)'}],opts);
  leaf.querySelector('img').animate([{transform:'rotateY(-180deg)'},{transform:'rotateY(-180deg)',offset:.55},{transform:'rotateY(0deg)'}],opts);
  return move.finished;
}
$('form').onsubmit=async event=>{
  event.preventDefault();
  if($('draw').disabled)return;
  const s=spreads[selected],drawn=pick(s.roles.length);
  const session={spread:s.name,theme:s.hint,question:$('question').value.trim(),positions:drawn.map((c,i)=>({position:s.roles[i],card:c.name}))};
  active=session; $('draw').disabled=true; $('answer').textContent='';
  $('table').hidden=false; $('heading').textContent=s.name; const board=$('board'); board.replaceChildren();
  board.style.setProperty('--cols',Math.max(...s.cells.map(v=>v[0])));
  const leaves=drawn.map((c,i)=>{
    const f=document.createElement('figure'),leaf=document.createElement('div'),back=document.createElement('div'),img=new Image(),caption=document.createElement('figcaption'),name=document.createElement('b');
    f.style.gridColumn=s.cells[i][0];f.style.gridRow=s.cells[i][1];
    leaf.className='leaf'; back.className='back'; img.src=c.src;img.alt=c.name;name.textContent=c.name;caption.append(s.roles[i],name);
    leaf.append(img,back);f.append(leaf,caption);board.append(f);return leaf;
  });
  interpret(session);
  $('table').scrollIntoView({behavior:'instant',block:'start'});
  try{await Promise.all(leaves.map(flight));}finally{$('draw').disabled=false;$('draw').firstChild.textContent='Новый расклад ';}
};
