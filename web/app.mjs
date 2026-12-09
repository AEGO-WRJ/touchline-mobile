import {isGoalEvent,mountEvents} from './match-events.mjs';
import {cachedRound,needsRound,saveRounds} from './round-cache.mjs';
import {mountMatchData} from './match-data.mjs';
import {createInfo} from './info.mjs';
import {version,palettes,releaseInfo,theme} from './appearance.mjs';
import {scheduleLeagues as leagues,enabledLeagues,isNational,nationalNames,dayKey,shiftDay,inScheduleWindow,schedule,board,select,move,roundOf,squad,applyRatings,pitchPlayers,onPitch,sameFixture,teamScheduleURL,upcomingTeamMatches} from './domain.mjs';
import {request,cached,native,peek,cacheSize,clearCache} from './transport.mjs';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const catalog=await (await fetch('catalog.json')).json();
const aliases={'Man United':'Manchester United','Man City':'Manchester City',Tottenham:'Tottenham Hotspur',Brighton:'Brighton & Hove Albion',Wolves:'Wolverhampton Wanderers',Newcastle:'Newcastle United',Inter:'Internazionale',PSG:'Paris Saint-Germain','Bayern München':'Bayern Munich','Atletico Madrid':'Atlético Madrid','Athletic Bilbao':'Athletic Club'};
const name=s=>nationalNames[s]||catalog.names[aliases[s]||s]||aliases[s]||s||'待定';
const localCrests=new Set(catalog.badges||catalog.teams.map(t=>String(t.Id)));
const crestURL=(url,teamId='')=>{const id=teamId||String(url||'').match(/\/([0-9]+)[.]png(?:[?].*)?$/)?.[1];return window.Touchline&&localCrests.has(id)?'crest-'+id+'.png':url;};
const crest=(url,size='',teamId='')=>/^https:\/\/a\.espncdn\.com\//.test(url||'')?`<img class="crest ${size}" src="${esc(crestURL(url,teamId))}" alt="" loading="lazy">`:'';
document.addEventListener('error',e=>{if(e.target.matches('img.crest')){const fallback=document.createElement('span');fallback.className=e.target.className+' crest-missing';fallback.setAttribute('role','img');fallback.setAttribute('aria-label','队徽暂缺');fallback.textContent='队徽暂缺';e.target.replaceWith(fallback);}else if(e.target.tagName==='IMG')e.target.style.visibility='hidden';},true);
const defaults={primaryTeam:null,favorites:[],onlyFavorites:false,onlyBothFavorites:false,onlyGoals:false,national:true,scheduleScope:'all',cups:true,live:false,league:'all',goalAlerts:true,mode:'dark',palette:'green',teamIcon:false,backgroundAlerts:false,subscriptions:[],infoFollows:[]};let prefs;
try {
 const stored=JSON.parse(localStorage.getItem('preferences')||'{}');
 prefs={...defaults,...stored};
 const known=new Set(catalog.teams.map(t=>t.Id));
 const ids=Array.isArray(prefs.favorites)?[...new Set(prefs.favorites.map(String).filter(id=>known.has(id)))]:[];
 const primary=String(Object.hasOwn(stored,'primaryTeam')?stored.primaryTeam:ids[0]);
 prefs.primaryTeam=known.has(primary)?primary:null;
 prefs.favorites=ids.filter(id=>id!==prefs.primaryTeam);
 if(prefs.onlyBothFavorites)prefs.onlyFavorites=false;
}catch{prefs={...defaults};}
if(prefs.league==='national'){prefs.scheduleScope='national';prefs.league='all';}
let page='schedule',date=dayKey(Date.now()),followToday=true,pendingToday=true,matches=[],controller,detailController,currentMatch,teams=[],starting=false,active=true,sequence=0,timer;
const boardCache=new Map(),priorScores=new Map();
const save=()=>{applyAppearance();primary();try{localStorage.setItem('preferences',JSON.stringify(prefs));}catch{$('#notice').textContent='设置保存失败，请检查手机存储空间';}};
const leagueName=id=>leagues.find(l=>l[0]===id)?.[1]||id;
const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hour12:false});
const statNames={wonCorners:'角球',totalShots:'射门',shotPct:'射正率',penaltyKickGoals:'点球进球',penaltyKickShots:'点球次数',accuratePasses:'准确传球',totalPasses:'传球',passPct:'传球成功率',accurateCrosses:'准确传中',totalCrosses:'传中',crossPct:'传中成功率',totalLongBalls:'长传',accurateLongBalls:'准确长传',longballPct:'长传成功率',blockedShots:'封堵射门',effectiveTackles:'成功抢断',totalTackles:'抢断',tacklePct:'抢断成功率',interceptions:'拦截',effectiveClearance:'有效解围',totalClearance:'解围',possessionPct:'控球率',shotsSummary:'射门',shotsTotal:'射门',shotsOnTarget:'射正',foulsCommitted:'犯规',yellowCards:'黄牌',redCards:'红牌',offsides:'越位',corners:'角球',saves:'扑救',goals:'进球',goalAssists:'助攻',totalPass:'传球',accuratePass:'准确传球',minutesPlayed:'出场分钟'};
let appliedIcon;
function primary(){
 const id=prefs.teamIcon?prefs.primaryTeam||'':'';
 if(appliedIcon!==id){
  if(appliedIcon!==undefined||prefs.teamIcon)native('setTeamIcon',{id});
  appliedIcon=id;
 }
 const t=catalog.teams.find(t=>t.Id===prefs.primaryTeam);
 const button=$('#primary-button');
 if(button.dataset.team===(t?.Id||''))return;
 button.dataset.team=t?.Id||'';
 button.setAttribute('aria-label',t?'选择主队和关注球队，当前主队 '+name(t.Name):'选择主队和关注球队');
 $('#primary').innerHTML=t?crest(t.Logo):'☆';
}
const info=createInfo({catalog,name,crest,prefs,save,openMatch,refresh:()=>refresh(),subscribe:bindSubscriptions,subscriptions:subscriptionRows});
function setPage(p){info.stop();page=p;if(p==='schedule'&&followToday)pendingToday=true;document.body.dataset.page=p;window.scrollTo(0,0);controller?.abort();$('#detail').close();detailController?.abort();currentMatch=null;for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.dataset.page===p);render();refresh();}
function render(){document.body.dataset.page=page;applyAppearance();primary();if(page==='schedule')renderSchedule();if(page==='boards')info.boardShell();if(page==='discover')info.discover();if(page==='favorites')renderFavorites();if(page==='settings')renderSettings();}
const filterIcons={
 national:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 0 0 18 15 15 0 0 0 0-18Z"/>',
 only:'<path d="m12 3 2.7 5.6 6.3.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.5l6.3-.9Z"/>',
 live:'<path d="M2 12h4l3-6 5 12 3-6h5"/>',
 both:'<path d="m3 7 2 2 4-4M3 16l2 2 4-4M12 7h9m-9 9h9"/>'
};
function scheduleFilter(id,title,checked,icon=id){
 return `<label><input id="${id}" type="checkbox" ${checked?'checked':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${filterIcons[icon]}</svg><span>${title}</span></label>`;
}
function renderSchedule(){
 $('#main').innerHTML=`<div class="segmented schedule-scope" aria-label="比赛类型">${[['all','全部'],['club','俱乐部'],['national','国家队']].map(([id,title])=>`<button data-schedule-scope="${id}" class="${prefs.scheduleScope===id?'active':''}">${title}</button>`).join('')}</div><div class="toolbar"><button id="prev" aria-label="前一天">‹</button><input aria-label="赛程日期" id="date" type="date" value="${date}"><button id="next" aria-label="后一天">›</button><button id="today">今天</button></div><div class="chips" ${prefs.scheduleScope==='national'?'hidden':''}><button data-league="all" class="${prefs.league==='all'?'active':''}">全部</button>${enabledLeagues({...prefs,league:'all'}).filter(l=>!isNational(l[0])).map(l=>`<button data-league="${l[0]}" class="${prefs.league===l[0]?'active':''}">${l[1]}</button>`).join('')}</div><div class="schedule-filters" role="group" aria-label="赛程筛选">${scheduleFilter('national-toggle','国家队比赛',prefs.national,'national')}${scheduleFilter('live','进行中',prefs.live)}${scheduleFilter('only','只看关注',prefs.onlyFavorites)}${scheduleFilter('both','双方都关注',prefs.onlyBothFavorites)}</div><p id="schedule-window" class="source muted"></p><section id="matches"></section>`;
 document.querySelectorAll('[data-schedule-scope]').forEach(b=>b.onclick=()=>{prefs.scheduleScope=b.dataset.scheduleScope;prefs.league='all';if(prefs.scheduleScope==='national')prefs.national=true;save();renderSchedule();refresh();});
 $('#prev').onclick=()=>changeDate(shiftDay(date,-1));$('#next').onclick=()=>changeDate(shiftDay(date,1));$('#today').onclick=()=>changeDate(dayKey(Date.now()));$('#date').onchange=e=>{if(e.target.value)changeDate(e.target.value);};
 document.querySelectorAll('[data-league]').forEach(b=>b.onclick=()=>{prefs.league=b.dataset.league;save();renderSchedule();refresh();});
 $('#national-toggle').onchange=e=>{prefs.national=e.target.checked;if(!prefs.national&&prefs.scheduleScope==='national')prefs.scheduleScope='club';save();renderSchedule();refresh();};for(const [id,key,other,otherKey] of [['only','onlyFavorites','both','onlyBothFavorites'],['both','onlyBothFavorites','only','onlyFavorites']]){
  $('#'+id).onchange=e=>{
   const wasUpcoming=nextBothMode();
   prefs[key]=e.target.checked;
   if(prefs[key])$('#'+other).checked=prefs[otherKey]=false;
   save();renderMatches();
   if(wasUpcoming!==nextBothMode())refresh();
  };
 }
 $('#live').onchange=e=>{
  prefs.live=e.target.checked;
  save();renderMatches();
  if(prefs.onlyBothFavorites)refresh();
 };
 renderMatches();
}
function scoreURL(id,day){return 'https://site.api.espn.com/apis/site/v2/sports/soccer/'+id+'/scoreboard?dates='+day.replaceAll('-','')+'&limit=100';}
function cachedSchedule(){const result=[];for(const l of enabledLeagues(prefs))for(let i=date===dayKey(Date.now())?-3:-1;i<7;i++){const item=peek(scoreURL(l[0],shiftDay(date,i)));if(item)try{result.push(...schedule(item.value,l[0]).map(m=>({...m,stale:true})));}catch{}}return select(result).filter(m=>inScheduleWindow(m,date));}
function changeDate(d){followToday=d===dayKey(Date.now());pendingToday=followToday;date=d;matches=[];renderSchedule();refresh();}
function matchCard(m){
 const side=(t,key)=>`<button type="button" class="team match-team" data-team-side="${key}" aria-label="${esc(name(t.name))}的赛程">${crest(t.logo,'',t.id)}${esc(name(t.name))}</button>`;
 const score=m.state==='pre'?'VS':esc(m.home.score)+' : '+esc(m.away.score);
 return `<article class="card match" data-match="${esc(m.id)}">
  <div class="meta"><span>${esc(leagueName(m.league))} · ${esc(m.round||(isNational(m.league)?'国家队':'轮次待提供'))}</span><span class="${m.state==='in'?'live':''}">${esc(m.status)}</span></div>
  <div class="sides">${side(m.home,'home')}<button type="button" class="match-score" aria-label="${esc(name(m.home.name))} 对 ${esc(name(m.away.name))}，比赛详情"><strong class="score ${m.state==='in'?'live':''}">${score}</strong><small>${m.timeValid?clock(m.time):'时间待定'}</small></button>${side(m.away,'away')}</div>
 </article>`;
}
function teamFromMatch(side,league){return {Id:side.id,Name:side.name,Logo:side.logo,League:league};}
const nextBothMode=()=>prefs.onlyBothFavorites&&!prefs.live;
const followedTeamIds=()=>[prefs.primaryTeam,...prefs.favorites].filter(Boolean);
function upcomingBothMatches(){
 const from=Math.max(Date.now(),Date.parse(date+'T00:00:00+08:00'));
 const allowed=new Set(enabledLeagues(prefs).map(([id])=>id));
 const entries=followedTeamIds().flatMap(id=>{
  const item=peek(teamScheduleURL(id));
  if(!item)return [];
  try{return upcomingTeamMatches(item.value,id,from);}catch{return [];}
 });
 const near=matches.filter(m=>m.state==='pre'&&m.status==='未开始'&&
  (m.timeValid?m.time>=from:dayKey(m.time)>=dayKey(from)));
 return select([...entries,...near].filter(m=>allowed.has(m.league)),prefs).slice(0,10);
}
function renderMatches(){
 if(page!=='schedule')return;
 const upcoming=nextBothMode(),note=$('#schedule-window');
 note.hidden=!upcoming&&date!==dayKey(Date.now());
 note.textContent=upcoming?'双方都关注 · 最近 10 场待开赛 · 北京时间':'按北京时间保留今天及前两天的完场比赛';
 const list=upcoming?upcomingBothMatches():select(matches,prefs).filter(m=>!pendingToday||dayKey(m.time)>=date);
 for(const m of list)m.round ||=cachedRound(m)?.round||'';
 let last='',anchored=false;
 const noToday='<h3 class="section-date">今天</h3><p class="muted">今天暂无符合条件的比赛</p>';
 const start='<div class="today-future"><div id="today-anchor"></div>';
 let markup=list.map(m=>{
  const day=dayKey(m.time);
  const heading=last===day?'':`<h3 class="section-date">${day===dayKey(Date.now())?'今天 · ':''}${day}</h3>`;
  last=day;
  let anchor='';
  if(!upcoming&&followToday&&!anchored&&day>=date){anchored=true;anchor=start+(day>date?noToday:'');}
  return anchor+heading+matchCard(m);
 }).join('');
 if(!markup){
  const count=prefs.favorites.length+(prefs.primaryTeam?1:0);
  const message=prefs.onlyBothFavorites&&count<2?'至少关注两支球队才能筛选双方都关注的比赛':
   prefs.onlyFavorites&&!count?'先去「关注」添加球队':upcoming?'暂无符合条件的后续比赛':'当前条件下暂无比赛';
  markup=`<p class="empty">${message}</p>`;
 }
 if(anchored)markup+='</div>';
 if(!upcoming&&followToday&&!anchored)markup+=start+noToday+'</div>';
 const target=$('#matches');
 target._visibleMatches=list;
 if(target._matchMarkup===markup)return;
 const visible=[...target.querySelectorAll('[data-match]')].find(el=>el.getBoundingClientRect().bottom>0);
 const key=visible?.dataset.match,top=visible?.getBoundingClientRect().top;
 target._matchMarkup=markup;
 target.innerHTML=markup;
 if(key&&(!pendingToday||upcoming)){
  const replacement=target.querySelector('[data-match="'+key+'"]');
  if(replacement)window.scrollBy(0,replacement.getBoundingClientRect().top-top);
 }
 target.onclick=e=>{
  const card=e.target.closest('[data-match]');
  if(!card)return;
  const m=target._visibleMatches.find(m=>m.id===card.dataset.match);
  if(!m)return;
  const side=e.target.closest('[data-team-side]')?.dataset.teamSide;
  if(side)info.localTeam(teamFromMatch(m[side],m.league));
  else openMatch(m);
 };
}
async function loadLeague(id,signal,force,publish){
 const start=date,data=[],lookback=start===dayKey(Date.now())?3:1;
 const offsets=[0,-1,1,-2,-3,2,3,4,5,6].filter(n=>n>=-lookback);
 let stale=false;
 for(const offset of offsets){
  const day=shiftDay(start,offset),url=scoreURL(id,day);
  try{
   const r=await cached(url,30000,signal,force);
   stale ||=r.stale;
   const subset=schedule(r.value,id).filter(m=>inScheduleWindow(m,start)).map(m=>({...m,stale:r.stale}));
   data.push(...subset);
   publish(day,subset);
  }catch(e){
   if(signal.aborted)throw e;
   stale=true;
   data.push(...matches.filter(m=>m.league===id&&new Date(m.time).toISOString().slice(0,10)===day).map(m=>({...m,stale:true})));
  }
 }
 return {data:select(data),stale};
}
async function leagueBoard(id,signal,force=false){const fid=leagues.find(l=>l[0]===id)?.[2];if(!fid)throw Error('该赛事暂无对应榜单');const r=await cached('https://www.fotmob.com/api/data/leagues?id='+fid,300000,signal,force);return {...board(r.value,fid),stale:r.stale,time:r.time};}
async function refreshUpcomingBoth(signal,force){
 const ids=followedTeamIds();
 if(ids.length<2){$('#notice').textContent='';return;}
 let index=0,stale=false;
 renderMatches();
 if(!upcomingBothMatches().length)$('#notice').textContent='正在读取关注球队的赛程…';
 await Promise.all(Array.from({length:Math.min(3,ids.length)},async()=>{
  while(index<ids.length&&!signal.aborted){
   const id=ids[index++];
   try{
    const r=await cached(teamScheduleURL(id),3600000,signal,force);
    stale ||=r.stale;
    if(!signal.aborted)renderMatches();
   }catch(e){if(!signal.aborted)stale=true;}
  }
 }));
 if(signal.aborted)return;
 const list=upcomingBothMatches();
 $('#notice').textContent=stale?(list.length?'部分球队赛程暂未更新':'部分球队赛程暂时连不上，可点刷新重试'):'已更新关注球队赛程';
 void enrichRounds(list,signal,force).then(()=>{if(!signal.aborted)renderMatches();});
 if(currentMatch&&$('#detail').open)void loadDetail();
}
async function refresh(force=false){
 clearTimeout(timer);if(!active||document.hidden)return;if(!['schedule','boards'].includes(page)){ $('#notice').textContent=page==='discover'?'中文足球资讯 · 点击标题阅读原文':page==='favorites'?'关注内容保存在此手机':'偏好保存在此手机';return;}
 if(page==='schedule'&&followToday&&date!==dayKey(Date.now())){date=dayKey(Date.now());pendingToday=true;matches=[];renderSchedule();}
 controller?.abort();controller=new AbortController();const signal=controller.signal,seq=++sequence;if(page==='schedule'&&!matches.length)$('#notice').textContent='正在读取赛程…';
 try{if(page==='boards'){await info.loadBoard(signal,force);}else if(nextBothMode()){
  await refreshUpcomingBoth(signal,force);
 }else{const preview=cachedSchedule();if(preview.length){matches=preview;renderMatches();}const enabled=enabledLeagues(prefs);let index=0,fail=0,stale=0;const result=[];
 await Promise.all(Array.from({length:3},async()=>{while(index<enabled.length){const l=enabled[index++];try{const r=await loadLeague(l[0],signal,force,(day,subset)=>{
  if(signal.aborted||seq!==sequence)return;
  matches=select([...matches.filter(m=>m.league!==l[0]||new Date(m.time).toISOString().slice(0,10)!==day),...subset]);
  renderMatches();
 });result.push(...r.data);if(r.stale)stale++;}catch(e){if(signal.aborted)throw e;fail++;result.push(...matches.filter(m=>m.league===l[0]).map(m=>({...m,stale:true})));}}}));if(signal.aborted||seq!==sequence)return;matches=select(result);for(const m of matches){const previous=priorScores.get(m.id),score=[Number(m.home.score),Number(m.away.score)];if(!m.stale&&previous&&(previous.state==='in'||m.state==='in')&&score.every(Number.isFinite)&&score.some((v,i)=>v!==previous.score[i])&&prefs.goalAlerts){const text=(score.some((v,i)=>v<previous.score[i])?'比分更正':'进球')+' · '+name(m.home.name)+' '+score.join(' : ')+' '+name(m.away.name);native('announce',{text});}if(!m.stale)priorScores.set(m.id,{score,state:m.state});}
 const locate=pendingToday;pendingToday=false;renderMatches();if(locate&&followToday)$('#today-anchor')?.scrollIntoView({block:'start'});$('#notice').textContent=(fail||stale?`部分赛事连接异常 · `:'')+'北京时间 · '+clock(Date.now())+' 检查（未到期数据使用缓存）';
 void enrichRounds(matches,signal,force);if(currentMatch&&$("#detail").open){currentMatch=matches.find(m=>m.id===currentMatch.id)||currentMatch;void loadDetail();}
 }}catch(e){
  if(!signal.aborted){
   $('#notice').textContent='数据暂时连不上，请稍后刷新';
   const target=$('#board-content');
   if(page==='boards'&&target?.childElementCount===0)target.textContent='榜单暂不可用，点击顶部刷新重试';
  }
 }finally{if(seq===sequence&&active)timer=setTimeout(()=>refresh(),page==='boards'?300000:matches.some(m=>m.state==='in')?30000:120000);}
}
async function enrichRounds(snapshot,signal,force=false){
 let i=0;const ids=[...new Set(snapshot.filter(m=>force||needsRound(m)).map(m=>m.league))];
 await Promise.all(Array.from({length:2},async()=>{while(i<ids.length&&!signal.aborted){const id=ids[i++];try{
  const b=await leagueBoard(id,signal,force);if(signal.aborted)return;boardCache.set(id,b);
  const confirmed=[];for(const m of snapshot.filter(m=>m.league===id)){const round=roundOf(b,m,name);if(round){m.round=round;confirmed.push(m);}}
  if(!b.stale)saveRounds(confirmed,b.time);
 }catch{}}}));if(!signal.aborted&&snapshot===matches)renderMatches();
}
let followTab='teams',teamScope='all';
function renderFavorites(){ $('#main').innerHTML='<div class="page-heading"><div><h2>我的关注</h2><p>常看的球队、球员与比赛</p></div></div><div class="segmented"><button data-follow-tab="teams">赛程球队</button><button data-follow-tab="profiles">资料收藏</button><button data-follow-tab="matches">比赛订阅</button></div><section id="follow-content"></section>';const show=()=>{document.querySelectorAll('[data-follow-tab]').forEach(b=>b.classList.toggle('active',b.dataset.followTab===followTab));if(followTab==='teams')renderTeamFavorites();else info.followCenter($('#follow-content'),followTab);};document.querySelectorAll('[data-follow-tab]').forEach(b=>b.onclick=()=>{followTab=b.dataset.followTab;show();});show();}
function renderTeamFavorites(){renderTeamPicker($('#follow-content'));}
function renderTeamPicker(target){
 const quick=target.id==='team-picker-body';
 const searchId=quick?'picker-search':'search',resultsId=quick?'picker-results':'team-search';
 target.innerHTML=`<section data-team-group="primary" class="team-group"><h3>主队</h3><div data-team-list></div></section>
 <section data-team-group="followed" class="team-group"><h3>关注球队</h3><div data-team-list></div></section>
 <input id="${searchId}" class="team-query" type="search" placeholder="搜索中文或英文队名" aria-label="搜索球队">
 <div class="chips team-types">${[['all','全部'],['club','俱乐部'],['national','国家队']].map(([id,title])=>`<button data-team-scope="${id}">${title}</button>`).join('')}</div>
 <div id="${resultsId}"></div>`;
 const search=target.querySelector('.team-query');
 const actions=(t,group)=>{
  const id=t.Id,star=`<button data-set-primary="${id}">设为主队</button>`;
  if(group==='primary')return `<button data-unset-primary>移至关注</button>`;
  if(group==='available')return star+`<button data-follow="${id}">关注</button>`;
  const index=prefs.favorites.indexOf(id);
  return star+`<button data-up="${id}" aria-label="上移 ${esc(name(t.Name))}" ${index===0?'disabled':''}>↑</button><button data-down="${id}" aria-label="下移 ${esc(name(t.Name))}" ${index===prefs.favorites.length-1?'disabled':''}>↓</button><button data-follow="${id}">取消</button>`;
 };
 const row=(t,group)=>`<div class="team-option"><button class="team-option-name" data-local-team="${t.Id}">${crest(t.Logo,'',t.Id)}<span>${esc(name(t.Name))}</span></button><div class="team-option-actions">${actions(t,group)}</div></div>`;
 const fill=()=>{
  const q=search.value.trim().toLowerCase();
  const main=catalog.teams.find(t=>t.Id===prefs.primaryTeam);
  target.querySelector('[data-team-group="primary"] [data-team-list]').innerHTML=main?row(main,'primary'):'<p class="muted">还未设置主队</p>';
  target.querySelector('[data-team-group="followed"] [data-team-list]').innerHTML=prefs.favorites.map(id=>catalog.teams.find(t=>t.Id===id)).filter(Boolean).map(t=>row(t,'followed')).join('')||'<p class="muted">还没有关注球队</p>';
  target.querySelector('#'+resultsId).innerHTML=catalog.teams.filter(t=>(teamScope==='all'||(teamScope==='national')===!!t.National)&&t.Id!==prefs.primaryTeam&&!prefs.favorites.includes(t.Id)&&(!q||(name(t.Name)+' '+t.Name).toLowerCase().includes(q))).map(t=>row(t,'available')).join('')||'<p class="muted">没有符合条件的球队</p>';
  target.querySelectorAll('[data-team-scope]').forEach(b=>{
   b.classList.toggle('active',b.dataset.teamScope===teamScope);
   b.setAttribute('aria-pressed',b.dataset.teamScope===teamScope);
  });
 };
 search.oninput=fill;
 target.onclick=e=>{
  const button=e.target.closest('button');
  if(!button)return;
  const data=button.dataset;
  if(data.teamScope){teamScope=data.teamScope;fill();return;}
  if(data.localTeam){
   if($('#team-picker').open)$('#team-picker').close();
   info.localTeam(catalog.teams.find(t=>t.Id===data.localTeam));
   return;
  }
  if(data.setPrimary||'unsetPrimary' in data){
   const id=data.setPrimary||null;
   prefs.favorites=prefs.favorites.filter(i=>i!==id);
   if(prefs.primaryTeam)prefs.favorites.unshift(prefs.primaryTeam);
   prefs.primaryTeam=id;
  }else if(data.follow){
   prefs.favorites=prefs.favorites.includes(data.follow)?prefs.favorites.filter(id=>id!==data.follow):[...prefs.favorites,data.follow];
  }else if(data.up||data.down){
   prefs.favorites=move(prefs.favorites,data.up||data.down,data.up?-1:1);
  }else return;
  save();
  fill();
  renderMatches();
  if(page==='schedule'&&nextBothMode())refresh();
 };
 fill();
}
function renderSettings(){ $('#main').innerHTML=`<h2>设置</h2><div class="setting"><button id="add-widget">添加桌面小组件</button><small>显示设为主队的球队。约每 30 分钟更新，可手动刷新，省电限制可能延后。</small></div><div class="setting"><label>外观模式 <select id="mode">${[["dark","暗夜模式"],["light","白天模式"],["system","跟随系统"]].map(([k,v])=>`<option value="${k}" ${prefs.mode===k?"selected":""}>${v}</option>`).join("")}</select></label></div><div class="setting"><label>界面颜色 <select id="palette">${Object.entries(palettes).map(([k,v])=>`<option value="${k}" ${prefs.palette===k?"selected":""}>${v[0]}</option>`).join("")}</select></label></div><label class="setting"><input id="team-icon" type="checkbox" ${prefs.teamIcon?"checked":""}> 用主队队徽作为桌面图标中心<small>在「关注」或主页的队徽入口设置主队。桌面图标更新可能稍有延迟。</small></label><div class="setting"><button id="check-update">检查更新</button><p id="update-status" role="status"></p><button id="get-update" hidden>下载新版安装包</button></div><label class="setting"><input id="cups" type="checkbox" ${prefs.cups?'checked':''}> 显示国内杯赛<small>足总杯、英联赛杯、德国杯、国王杯；欧冠始终保留。</small></label><label class="setting"><input id="alerts" type="checkbox" ${prefs.goalAlerts?'checked':''}> 浏览时提示进球与比分更正<small>仅 App 前台更新，不在后台持续耗电。</small></label><label class="setting"><input id="background-alerts" type="checkbox" ${prefs.backgroundAlerts?'checked':''}> 后台比赛提醒<small>只检查已订阅的比赛。约每 15 分钟检查开赛、比分与完场，系统省电可能延后；非实时推送。</small></label><p id="notification-status" role="status"></p><div class="setting"><strong>比赛数据缓存</strong><p id="cache-size">约 ${(cacheSize()/1048576).toFixed(2)} MB / 16 MB</p><button id="clear-cache">清理比赛数据缓存</button><small>包含赛程、轮次、榜单、资料、资讯与比赛详情；不含图片缓存和安装包内队徽。自动清理过期数据，保留关注与设置。</small><p id="cache-status" role="status"></p></div><div class="setting">看球 · Android ${version}<small>赛中每 30 秒检查；未开赛和已结束的比赛按状态低频更新，手动刷新可强制获取。榜单每 5 分钟检查。后台仅按提醒开关检查订阅比赛，返回先显示缓存。数据可能延迟或缺失。</small></div><p class="muted">赛程、英文资讯：ESPN<br>比赛统计：ESPN / FotMob<br>中文资讯：央视网 / 懂球帝（点击阅读原文）<br>评分、轮次、榜单与资料：FotMob<br>关注与设置保存在本机。</p>`;$('#add-widget').onclick=()=>native('addWidget',{});$('#background-alerts').onchange=e=>{prefs.backgroundAlerts=e.target.checked;save();syncSubscriptions(true);};native('notificationStatus',{});$('#mode').onchange=e=>{prefs.mode=e.target.value;save();};$('#palette').onchange=e=>{prefs.palette=e.target.value;save();};$('#team-icon').onchange=e=>{if(e.target.checked&&!prefs.primaryTeam){e.target.checked=false;$('#notice').textContent='请先在关注页添加主队';return;}prefs.teamIcon=e.target.checked;save();};$('#check-update').onclick=checkUpdate;$('#clear-cache').onclick=async()=>{const button=$('#clear-cache'),status=$('#cache-status');button.disabled=true;controller?.abort();detailController?.abort();info.pause();try{await clearCache();matches=[];boardCache.clear();priorScores.clear();$('#cache-size').textContent='约 0.00 MB / 16 MB';status.textContent='已清理，关注和设置已保留';}catch{status.textContent='清理失败，请重试';}finally{button.disabled=false;}};$('#cups').onchange=e=>{prefs.cups=e.target.checked;if(!prefs.cups&&['eng.fa','eng.league_cup','ger.dfb_pokal','esp.copa_del_rey'].includes(prefs.league))prefs.league='all';save();};$('#alerts').onchange=e=>{prefs.goalAlerts=e.target.checked;save();};}
let detailTab='data',detailState;
function applyDetailTab(){
 for(const tab of ['data','lineup','preview']){
  $('#'+tab+'-panel').hidden=detailTab!==tab;
  const button=$('#view-'+tab);
  button.classList.toggle('active',detailTab===tab);
  button.setAttribute('aria-pressed',detailTab===tab);
  button.onclick=()=>{detailTab=tab;applyDetailTab();};
 }
}
function openMatch(m){
 if($('#detail').open)$('#detail').close();
 detailController?.abort();
 currentMatch=m;
 starting=false;
 teams=[];
 detailTab='data';
 $('#detail-content').innerHTML=`<h2>${esc(name(m.home.name))} vs ${esc(name(m.away.name))}</h2><p id="detail-meta" class="muted"></p><div class="detail-sync-row"><p id="detail-sync" class="source" role="status">正在读取比赛数据…</p><button id="match-refresh" type="button" aria-label="刷新比赛数据">↻</button></div><div class="toolbar"><button id="match-subscribe"></button><button data-match-team="home">主队赛程</button><button data-match-team="away">客队赛程</button></div><small>后台提醒需在设置中开启，约每 15 分钟检查。</small><div id="score-parts"></div><h2><span id="detail-score"></span> <small id="detail-status"></small></h2><div class="chips"><button id="view-data">数据</button><button id="view-lineup">阵容</button><button id="view-preview">赛前/交锋</button></div><section id="data-panel"><div id="stats"></div><div id="events"></div></section><section id="lineup-panel"><h3>阵容与球员</h3><div id="lineup">正在读取阵容…</div></section><section id="preview-panel"><p class="muted">正在读取交锋和伤停…</p></section>`;
 detailState={renderStats:mountMatchData($('#stats'),null,name(m.home.name),name(m.away.name))};
 updateMatchHeader(m);
 detailState.renderStats(null,matchStats(m));
 mountEvents($('#events'),only=>eventsHtml(m.events,only),prefs,save);
 applyDetailTab();
 $('#match-refresh').onclick=()=>loadDetail(true);
 $('#match-subscribe').onclick=()=>{toggleSubscription(currentMatch);updateMatchHeader(currentMatch);};
 document.querySelectorAll('[data-match-team]').forEach(b=>b.onclick=()=>info.localTeam(teamFromMatch(m[b.dataset.matchTeam],m.league)));
 $('#detail').showModal();
 $('#detail').scrollTop=0;
 void loadDetail();
}
function updateMatchHeader(m){
 const fields={
  '#detail-meta':leagueName(m.league)+' · '+(m.round||(isNational(m.league)?'国家队':'轮次待提供'))+' · '+(m.timeValid?clock(m.time):'时间待定'),
  '#detail-score':m.state==='pre'?'VS':m.home.score+' : '+m.away.score,
  '#detail-status':m.status,
  '#match-subscribe':isSubscribed(m)?'已订阅 · 取消':'☆ 订阅比赛'
 };
 for(const [selector,value] of Object.entries(fields))if($(selector).textContent!==value)$(selector).textContent=value;
 $('#match-subscribe').disabled=m.state==='post'||m.time<Date.now()-86400000;
}
async function matchFotMob(m,signal,force){
 const board=boardCache.get(m.league)||await leagueBoard(m.league,signal);
 const fixtures=board.fixtures.filter(f=>sameFixture(f,m,name));
 if(fixtures.length!==1)return null;
 const id=fixtures[0].id;
 const rating=await cached('https://www.fotmob.com/api/data/matchDetails?matchId='+id,30000,signal,force);
 applyRatings([],rating.value,m,id,name);
 return {id,root:rating.value,stale:rating.stale||board.stale};
}
async function loadDetail(force=false){
 const state=detailState,m=currentMatch;
 if(!m||!$('#detail').open)return;
 updateMatchHeader(m);
 if(state.loading&&!detailController.signal.aborted&&!force)return;
 detailController?.abort();
 detailController=new AbortController();
 const {signal}=detailController;
 state.loading=true;
 let summaryStatus='pending',richStatus='pending';

 const render=()=>{
  const latest=currentMatch,espn=state.espn,fotmob=state.rich;
  let stats=matchStats(latest);
  if(espn){
   renderScoreParts(espn,m);
   const competitors=espn.boxscore?.teams||[];
   const h=competitors.find(t=>String(t.team?.id)===m.home.id),a=competitors.find(t=>String(t.team?.id)===m.away.id);
   if(h?.statistics?.length||a?.statistics?.length)stats=matchStats({...m,home:{stats:h?.statistics||[]},away:{stats:a?.statistics||[]}});
  }
  state.renderStats(fotmob?.root,stats);
  if(fotmob&&state.contextRoot!==fotmob.root){
   state.context=info.matchExtras(fotmob.root,fotmob.id,$('#preview-panel'));
   state.contextRoot=fotmob.root;
  }else if(!state.context&&richStatus!=='pending'){
   $('#preview-panel').textContent=richStatus==='failed'?'交锋和伤停数据暂时连不上':'尚未匹配到本场交锋和伤停数据';
  }
  const context=state.context;
  mountEvents($('#events'),only=>context?.events.length?info.eventHtml(context,only):eventsHtml(currentMatch.events,only),prefs,save);
  if(espn){
   const lineup=squad(espn,m);
   if(fotmob)applyRatings(lineup,fotmob.root,m,fotmob.id,name);
   const key=JSON.stringify(lineup),note=fotmob?'FotMob 本场评分':'ESPN 阵容';
   if(key!==state.lineup||note!==state.lineupNote){state.lineup=key;state.lineupNote=note;teams=lineup;renderLineup(note);}
  }else if(summaryStatus!=='pending'&&!state.lineup){
   $('#lineup').innerHTML='<p>阵容暂不可用</p><button id="detail-refresh">重试</button>';
   $('#detail-refresh').onclick=()=>loadDetail(true);
  }

  const note=summaryStatus==='failed'&&richStatus==='failed'?'比赛数据暂时连不上，可重试':
   summaryStatus==='failed'?'基础数据暂未更新':
   richStatus==='failed'?'评分和攻势等数据暂未更新':
   latest.stale||summaryStatus==='stale'||richStatus==='stale'?'部分数据暂未更新':
   summaryStatus==='pending'||richStatus==='pending'?'正在更新比赛数据…':'数据按需更新';
  if($('#detail-sync').textContent!==note)$('#detail-sync').textContent=note;
 };

 const loadSummary=async()=>{
  try{
   const r=await cached(`https://site.api.espn.com/apis/site/v2/sports/soccer/${m.league}/summary?event=${m.id}`,30000,signal,force);
   if(signal.aborted)return;
   if(String(r.value?.header?.id)!==m.id)throw Error('比赛资料不匹配');
   state.espn=r.value;
   summaryStatus=r.stale?'stale':'ready';
  }catch(e){summaryStatus='failed';}
  if(!signal.aborted)render();
 };
 const loadAdvanced=async()=>{
  try{
   const r=await matchFotMob(m,signal,force);
   if(signal.aborted)return;
   if(r)state.rich=r;
   richStatus=r?.stale?'stale':'ready';
  }catch(e){richStatus='failed';}
  if(!signal.aborted)render();
 };
 await Promise.allSettled([loadSummary(),loadAdvanced()]);
 if(!signal.aborted)state.loading=false;
}
function matchStats(m){
 const keys=[...new Set([...m.home.stats,...m.away.stats].map(s=>s.name))];
 return keys.map(key=>({key,title:statNames[key]||key,stats:[m.home,m.away].map(t=>t.stats.find(s=>s.name===key)?.displayValue)}));
}
function eventsHtml(events,onlyGoals=false){return events.filter(x=>onlyGoals?isGoalEvent(x):x.scoringPlay||x.yellowCard||x.redCard||x.substitution).map(x=>`<div class="row"><small>${esc(x.clock?.displayValue)}</small><span class="grow">${x.scoringPlay?'⚽ '+(x.ownGoal?'乌龙球':x.penaltyKick?'点球':'进球'):x.redCard?'🟥 红牌':x.yellowCard?'🟨 黄牌':'⇄ 换人'} ${esc(x.athletesInvolved?.[0]?.displayName||'')}</span></div>`).join('')||`<p class="muted">${onlyGoals?'暂无进球事件':'暂无关键事件'}</p>`;}
const playerName=p=>`${p.in?'<span class="up">↑</span> ':''}${p.out?'<span class="down">↓</span> ':''}${p.red?'🟥 ':''}${esc(p.name)}`;
function renderLineup(note){if(!currentMatch||!$('#detail').open)return;$('#lineup').innerHTML=`<small>${esc(note)} · 站位为阵型示意</small><div class="toolbar"><button id="current" class="${starting?'':'active'}">当前在场</button><button id="starting" class="${starting?'active':''}">首发</button><button id="detail-refresh">刷新</button></div><div id="pitch" class="pitch"></div><div id="player-info"></div>${teams.map(t=>`<h3>${esc(name(t.name))} · ${esc(t.formation||'阵型待提供')}</h3>${t.players.map(p=>`<button class="row" style="width:100%;text-align:left;background:transparent;border-radius:0" data-player="${p.id}"><span>${esc(p.number||'—')}</span><span class="grow"><strong>${playerName(p)}</strong><small>${esc(p.position)} · ${onPitch(p)?'在场':p.starter?'首发':p.in?'已上场':'替补'}</small></span><b class="points">${p.rating?.toFixed(1)||'—'}</b></button>`).join('')}`).join('')||'<p>首发阵容尚未公布</p>'}`;
 for(const t of teams){const away=t.id===currentMatch.away.id;for(const p of pitchPlayers(t,starting)){const x=8+p.xy[0]*84,y=away?92-p.xy[1]*39:8+p.xy[1]*39;$('#pitch').insertAdjacentHTML('beforeend',`<button class="marker ${away?'away':''}" data-player="${p.id}" style="left:${x}%;top:${y}%"><b>${esc(p.number||'—')}</b><em>${p.rating?.toFixed(1)||'—'}</em><span>${playerName({...p,name:p.name.split(" ").slice(-1).join(" ")})}</span></button>`);}}
 $('#current').onclick=()=>{starting=false;renderLineup(note);};$('#starting').onclick=()=>{starting=true;renderLineup(note);};$('#detail-refresh').onclick=()=>loadDetail(true);document.querySelectorAll('[data-player]').forEach(b=>b.onclick=()=>{const p=teams.flatMap(t=>t.players).find(p=>p.id===b.dataset.player);$('#player-info').innerHTML=`<div class="player-selected"><h3>${playerName(p)} · ${esc(p.number)}</h3><p>${esc(p.position)} · 本场评分 ${p.rating?.toFixed(1)||'—'}</p>${p.stats.map(s=>`<div class="row"><span class="grow">${esc(statNames[s.name]||s.displayName||s.name)}</span><b>${esc(s.displayValue??s.value??'—')}</b></div>`).join('')}${eventsHtml(p.events)}${p.fotmobId?`<button data-info-player="${p.fotmobId}">查看球员资料 ›</button>`:''}</div>`;info.bind($('#player-info'));$('#player-info').scrollIntoView({behavior:'smooth',block:'nearest'});});
}
$('#close').onclick=()=>{$('#detail').close();detailController?.abort();currentMatch=null;};$('#detail').addEventListener('cancel',()=>{detailController?.abort();currentMatch=null;});document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>setPage(b.dataset.page));$('#open-search').onclick=()=>info.search();$('#refresh').onclick=()=>page==='discover'?info.discover(true):refresh(true);
window.lifecycle=isActive=>{active=isActive;if(!active){info.pause();controller?.abort();detailController?.abort();clearTimeout(timer);}else{refresh(false);info.resume();if(currentMatch)loadDetail();}};document.addEventListener('visibilitychange',()=>window.lifecycle(!document.hidden));
const teamPicker=$('#team-picker');
$('#primary-button').onclick=()=>{renderTeamPicker($('#team-picker-body'));teamPicker.showModal();teamPicker.scrollTop=0;};
$('[data-close-picker]').onclick=()=>teamPicker.close();
window.goBack=()=>{if($('#detail').open&&document.activeElement?.closest('#detail')){$('#close').click();return true;}if(info.back())return true;if(teamPicker.open){teamPicker.close();return true;}if($('#detail').open){$('#close').click();return true;}if(page!=='schedule'){setPage('schedule');return true;}return false;};
render();refresh();

const systemTheme=matchMedia('(prefers-color-scheme: dark)');systemTheme.addEventListener('change',()=>applyAppearance());
function applyAppearance(){const t=theme(prefs,matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.mode=t.dark?'dark':'light';document.documentElement.style.setProperty('--green',t.accent);document.documentElement.style.setProperty('--accent',t.accent);native('appearance',{dark:t.dark,background:t.background});native('widget',{id:prefs.primaryTeam||'',dark:t.dark});}
async function checkUpdate(){const button=$('#check-update'),status=$('#update-status'),download=$('#get-update');button.disabled=true;download.hidden=true;status.textContent='正在检查…';try{const r=await request('https://api.github.com/repos/AEGO-WRJ/touchline-mobile/releases/latest');const release=releaseInfo(r);status.textContent=release?'发现新版 '+release.version:'已是最新版本 '+version;if(release){download.hidden=false;download.onclick=()=>native('openUpdate',{url:release.url});}}catch{status.textContent='检查失败，请稍后重试';}finally{button.disabled=false;}}

function isSubscribed(m){return (prefs.subscriptions||[]).some(x=>x.id===m.id&&x.league===m.league);}
function toggleSubscription(m){prefs.subscriptions=isSubscribed(m)?prefs.subscriptions.filter(x=>x.id!==m.id||x.league!==m.league):[...(prefs.subscriptions||[]),{id:m.id,league:m.league,time:m.time,title:name(m.home.name)+' vs '+name(m.away.name)}].slice(-100);save();syncSubscriptions();}
function syncSubscriptions(prompt=false){if(!Array.isArray(prefs.subscriptions))prefs.subscriptions=[];prefs.subscriptions=prefs.subscriptions.filter(x=>x.time>Date.now()-86400000);native('subscriptions',{enabled:!!prefs.backgroundAlerts,matches:prefs.subscriptions,prompt});}
function subscriptionRows(){return (prefs.subscriptions||[]).filter(x=>x.time>Date.now()-86400000).map(x=>'<div class="row"><span class="grow">'+esc(x.title)+'<small>'+esc(dayKey(x.time))+' '+clock(x.time)+'</small></span><button data-unsubscribe="'+esc(x.id)+'">取消</button></div>').join('')||'<p class="muted">在比赛详情点击「订阅比赛」。后台提醒需在设置中开启。</p>';}
function bindSubscriptions(root){root.querySelectorAll('[data-unsubscribe]').forEach(b=>b.onclick=()=>{prefs.subscriptions=prefs.subscriptions.filter(x=>x.id!==b.dataset.unsubscribe);save();syncSubscriptions();root.innerHTML=subscriptionRows();bindSubscriptions(root);});}
window.notificationState=state=>{const el=$('#notification-status');if(el)el.textContent=state?'通知权限已开启':'系统通知未开启；开启后台提醒时会请求通知权限。';};
function renderScoreParts(root,m){const c=root.header?.competitions?.[0],h=c?.competitors?.find(x=>String(x.id)===m.home.id),a=c?.competitors?.find(x=>String(x.id)===m.away.id);if(!h||!a)return;const parts=[];if(h.linescores?.[0]&&a.linescores?.[0]&&(Number(c.status?.period)>1||c.status?.type?.completed))parts.push('半场 '+(h.linescores[0].displayValue??'—')+' : '+(a.linescores[0].displayValue??'—'));if(h.aggregateScore!=null&&a.aggregateScore!=null)parts.push('总比分 '+h.aggregateScore+' : '+a.aggregateScore);if(h.shootoutScore!=null&&a.shootoutScore!=null)parts.push('点球 '+h.shootoutScore+' : '+a.shootoutScore);$('#score-parts').textContent=parts.join(' · ');}

window.openNotifiedMatch=async(id,league)=>{if(!/^\d+$/.test(id)||!leagues.some(l=>l[0]===league))return;try{const r=await cached('https://site.api.espn.com/apis/site/v2/sports/soccer/'+league+'/summary?event='+id,30000);const h=r.value.header;if(String(h?.id)!==id)return;const c=h.competitions?.[0],m=schedule({events:[{id,date:c?.date,competitions:[c],status:c?.status}]},league)[0];if(m){info.close();if($('#detail').open)$('#detail').close();openMatch(m);}}catch{$('#notice').textContent='订阅比赛暂时无法打开，请稍后重试';}};

syncSubscriptions();
native('ready',{});
