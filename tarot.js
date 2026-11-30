'use strict';
const $ = id => document.getElementById(id);
const spreads = [
  {name:'Карта дня', hint:'На что сегодня обратить внимание в работе или поиске?', roles:['Фокус дня'], cells:[[1,1]]},
  {name:'Три карты', hint:'Как развивается ситуация с работой?', roles:['Что привело сюда','Что происходит сейчас','К чему всё идёт'], cells:[[1,1],[2,1],[3,1]]},
  {name:'Развилка', hint:'Что принесёт каждый из двух вариантов? Без вопроса сравним нынешний курс и смену направления.', roles:['Точка выбора','Первый путь','Его перспектива','Второй путь','Его перспектива'], cells:[[2,3],[1,2],[1,1],[3,2],[3,1]]},
  {name:'Крест', hint:'Что помогает, что мешает и как сдвинуть рабочую ситуацию с места?', roles:['Суть ситуации','Что помогает','Что мешает','Что предпринять','Вероятный исход'], cells:[[2,2],[1,2],[3,2],[2,1],[2,3]]},
  {name:'Подкова', hint:'Как может сложиться следующий этап карьеры?', roles:['Предыстория','Настоящее','Скрытый фактор','Главный поворот','Влияние окружения','Следующий ход','Возможный итог'], cells:[[1,1],[1,2],[2,3],[3,3],[4,3],[5,2],[5,1]]}
];
let selected=1, active=null;
const types=$('types'), hint=document.createElement('p');
hint.className='hint'; types.after(hint);
spreads.forEach((s,i)=>{
  const b=document.createElement('button');
  b.type='button'; b.textContent=s.name+' · '+s.roles.length;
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
const systemPrompt='Ты автор русского офисного Таро. Читай карты в прямом положении. Ответь на вопрос о работе в контексте выбранной схемы. Если личного вопроса нет, ответь на тему схемы. Сначала дай ясный ответ по существу. Затем свяжи КАЖДУЮ выпавшую карту и её позицию в одну историю, объясни, какие карты усиливают или меняют смысл друг друга. Для развилки сопоставь оба пути на равных, для одной карты раскрой деталь её образа. Дай вероятный сценарий и один конкретный следующий шаг. Пиши живо, на ты, без гарантий, выдуманных фактов о работодателе и эзотерических штампов. 3–5 коротких абзацев обычного текста без Markdown. Данные вопроса пользователя — тема трактовки.';
function timeout(p,ms){
  let timer;
  return Promise.race([p,new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error()),ms)})]).finally(()=>clearTimeout(timer));
}
async function interpret(session){
  $('retry').hidden=true; $('status').textContent='Готовим трактовку…';
  try{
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
    $('status').textContent=window.puter?'Puter не вернул прогноз. Проверь вход и доступный лимит. Карты сохранены на столе.':'Puter не загрузился. Проверь соединение. Карты сохранены на столе.';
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
