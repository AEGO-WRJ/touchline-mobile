import {isGoalEvent,mountEvents} from './match-events.mjs';
import {mountMatchData} from './match-data.mjs';
import {createNews} from './news.mjs';
import {cached,request,native} from './transport.mjs';
import {leagues,scheduleLeagues,dayKey,leaders,normalize,followsTeam,upcomingTeamMatches} from './domain.mjs';
import {validId,textValue,label,eventLabel,teamProfile,playerProfile,matchContext,competition} from './info-model.mjs';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const empty=text=>`<p class="empty">${esc(text||'数据源暂未提供')}</p>`;
const dateText=t=>Number.isFinite(Date.parse(t))?new Date(t).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'时间待定';
const source=r=>`<p class="muted source">FotMob · ${dateText(new Date(r.time).toISOString())} 获取${r.stale?' · 离线缓存，可能过期':''}</p>`;
const img=(type,id)=>validId(id)?`<img class="crest ${type==='player'?'portrait':''}" loading="lazy" alt="" src="https://images.fotmob.com/image_resources/${type==='player'?'playerimages/':'logo/teamlogo/'}${id}.png">`:'';
const dataRow=(a,b)=>`<div class="row"><span class="grow">${esc(a)}</span><b>${esc(textValue(b))}</b></div>`;
const fixtureId=f=>f.id||f.matchId||String(f.matchUrl||f.linkToMatch||'').split('#')[1];
export function createInfo({catalog,name,crest,prefs,save,openMatch,refresh,subscribe,subscriptions}){
 const newsFeed=createNews(prefs,save);
 let ctrl,discoveryCtrl,searchTimer,history=[],route,boardId='47',boardSeason='',boardTab='table',boardMetric='goals',boardData;
 const dialog=document.createElement('dialog');dialog.id='profile';dialog.innerHTML='<div class="profile-actions"><button id="profile-back">‹ 返回</button><button id="profile-refresh" aria-label="刷新资料">↻</button><button id="profile-close">关闭 ✕</button></div><div id="profile-body"></div>';document.body.append(dialog);
 const body=()=>$('#profile-body');
 const followStore=()=>{if(!Array.isArray(prefs.infoFollows))prefs.infoFollows=[];return prefs.infoFollows;};
 const followed=(type,id)=>followStore().some(x=>x.type===type&&String(x.id)===String(id));
 const follow=(type,id,title)=>`<button data-info-follow="${type}:${id}" data-title="${esc(title)}">${followed(type,id)?'已关注 · 取消':'＋ 关注'}</button>`;
 function bind(root){root.querySelectorAll('[data-catalog-team]').forEach(b=>b.onclick=()=>localTeam(catalog.teams.find(t=>t.Id===b.dataset.catalogTeam)));root.querySelectorAll('[data-info-team]').forEach(b=>b.onclick=()=>team(b.dataset.infoTeam));root.querySelectorAll('[data-info-player]').forEach(b=>b.onclick=()=>player(b.dataset.infoPlayer));root.querySelectorAll('[data-info-match]').forEach(b=>b.onclick=()=>fmMatch(b.dataset.infoMatch));root.querySelectorAll('[data-info-league]').forEach(b=>b.onclick=()=>league(b.dataset.infoLeague,b.dataset.title));root.querySelectorAll('[data-info-follow]').forEach(b=>b.onclick=()=>{const [type,id]=b.dataset.infoFollow.split(':');if(followed(type,id))prefs.infoFollows=followStore().filter(x=>!(x.type===type&&String(x.id)===id));else prefs.infoFollows=[...followStore(),{type,id,name:b.dataset.title}].slice(-200);save();b.textContent=followed(type,id)?'已关注 · 取消':'＋ 关注';});}
 function close(){ctrl?.abort();stop();history=[];route=null;dialog.close();const list=$('#info-followed');if(list){list.innerHTML=followStore().map(resultRow).join('')||'<p class="muted">暂无资料关注</p>';bind(list);}}
 $('#profile-refresh').onclick=()=>{if(route)show(route,false,true);};$('#profile-close').onclick=close;dialog.addEventListener('cancel',close);$('#profile-back').onclick=()=>{if(history.length){const previous=history.pop();show(previous,false);}else close();};
 async function show(next,push=true,force=false){const keep=route===next&&next.keepMatchView&&!!$('#fm-match-data');if(push&&route)history.push(route);route=next;ctrl?.abort();ctrl=new AbortController();const signal=ctrl.signal;if(!dialog.open)dialog.showModal();if(!keep){body().innerHTML='<p class="empty">正在读取资料…</p>';dialog.scrollTop=0;}try{await next(signal,force);}catch(e){if(!signal.aborted&&!keep){body().innerHTML=empty('暂时无法获取资料，请稍后重试')+'<button id="profile-retry">重试</button>';$('#profile-retry').onclick=()=>show(next,false);}}}
 const person=(p,extra='')=>`<button class="row info-link" data-info-player="${esc(p.id)}">${img('player',p.id)}<span class="grow"><strong>${esc(p.name)}</strong><small>${esc(extra)}</small></span><span>›</span></button>`;
 const teamLink=(id,title)=>`<button class="text-link" data-info-team="${esc(id)}">${img('team',id)} ${esc(name(title))} ›</button>`;
 function fixture(f){const id=fixtureId(f),s=f.status||{},time=s.utcTime||f.time?.utcTime||f.date?.utcTime;const score=s.cancelled?'取消':s.finished||s.started?s.scoreStr||f.score||`${f.home?.score??'—'} - ${f.away?.score??'—'}`:'VS';return `<button class="row info-link" ${validId(id)?`data-info-match="${id}"`:''}><small>${esc(dateText(time))}</small><span class="grow">${esc(name(f.home?.name))} <b class="points">${esc(score)}</b> ${esc(name(f.away?.name))}<small>${esc(f.tournament?.name||f.league?.name||f.roundName||'')}</small></span><span>›</span></button>`;}
 const agendaDay=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',weekday:'short'});
 const agendaTime=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 function agenda(rows){
  if(!rows.length)return empty('暂未公布后续赛程');
  const groups=new Map();
  for(const row of rows){
   const key=dayKey(row.time);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
  }
  return `<div class="team-agenda">${[...groups.values()].map(group=>`<section class="team-agenda-day">
   <h4>${esc(agendaDay.format(group[0].time))}</h4>
   ${group.map(row=>`<button type="button" ${row.link} class="team-fixture">
    <span class="team-fixture-time">${row.timeValid?agendaTime.format(row.time):'待定'}</span>
    ${row.badge}
    <span class="team-fixture-opponent"><strong>${esc(name(row.opponent))}</strong><small>${esc([row.competition,row.venue].filter(Boolean).join(' · '))}</small></span>
    <span aria-hidden="true">›</span>
   </button>`).join('')}
  </section>`).join('')}</div>`;
 }
 function fotmobAgenda(fixtures,id){
  const rows=[];
  for(const f of fixtures){
   const stat=f.status||{},time=Date.parse(stat.utcTime);
   if(!Number.isFinite(time)||time<Date.now()||stat.started||stat.finished||stat.cancelled||stat.awarded||/postpon|cancel/i.test(stat.reason?.shortKey||''))continue;
   const home=String(f.home?.id)===String(id),away=String(f.away?.id)===String(id);
   if(!home&&!away)continue;
   const opponent=home?f.away:f.home;
   const match=fixtureId(f);
   if(!validId(match)||!opponent?.name)continue;
   rows.push({time,timeValid:stat.timeTBD!==true,opponent:opponent.name,badge:img('team',opponent.id),
    competition:label(f.tournament?.name||f.league?.name||''),venue:home?'主场':'客场',link:`data-info-match="${match}"`});
  }
  return agenda(rows.sort((a,b)=>a.time-b.time));
 }
 function injuryText(p){const i=p.unavailability||p.injury||{};return [i.type==='suspension'?'停赛':i.type==='injury'||p.injured||p.injury?'伤病':'缺阵',i.name||i.description||'',i.expectedReturn?'预计回归：'+i.expectedReturn:'回归时间待提供'].filter(Boolean).join(' · ');}
 function team(id,initialTab='fixtures'){
  if(validId(id))return show((signal,force)=>loadTeam(id,initialTab,signal,force));
 }
 async function loadTeam(id,initialTab,signal,force){
  const r=await cached('https://www.fotmob.com/api/data/teams?id='+id,900000,signal,force),t=teamProfile(r.value,id);if(signal.aborted)return;const past=t.fixtures.filter(f=>f.status?.finished).sort((a,b)=>Date.parse(b.status.utcTime)-Date.parse(a.status.utcTime));const local=catalog.teams.find(c=>normalize(name(c.Name))===normalize(name(t.name)));
 body().innerHTML=`<div class="profile-heading">${img('team',id)}<div><h2>${esc(name(t.name))}</h2><small>${esc(t.country)} · ${esc(t.season)}</small></div></div><div class="toolbar">${follow('team',id,t.name)}${local?`<button id="schedule-follow" ${prefs.primaryTeam===local.Id?'disabled':''}>${prefs.primaryTeam===local.Id?'已设为主队':followsTeam(prefs,local.Id)?'已加入赛程关注':'加入赛程关注'}</button>`:''}</div>${source(r)}<div class="chips" id="team-tabs">${[['overview','概况'],['fixtures','赛程/战绩'],['squad','阵容'],['injuries','伤停'],['transfers','转会']].map(([k,v])=>`<button data-team-tab="${k}">${v}</button>`).join('')}</div><section id="team-tab-body"></section>`;
 const contents={overview:()=>`<h3>球队资料</h3>${dataRow('所属赛事',label(t.league))}${dataRow('主场',t.venue?.widget?.name)}${(t.venue?.statPairs||[]).map(([k,v])=>dataRow(({Capacity:'容量',Opened:'启用年份',Surface:'草皮'})[k]||k,label(v))).join('')}<h3>近期战绩</h3>${past.slice(0,5).map(fixture).join('')||empty()}<details><summary>球队荣誉</summary>${t.trophies.map(x=>dataRow(label(x.name),x.won+' 冠')).join('')||empty()}</details>`,fixtures:()=>`<div class="team-agenda-heading"><h3>接下来的比赛</h3><small>北京时间</small></div>${fotmobAgenda(t.fixtures,id)}<details><summary>本赛季已赛</summary>${past.map(fixture).join('')||empty()}</details>`,squad:()=>t.squad.map(g=>`<h3>${esc(label(g.title))}</h3>${(g.members||[]).map(p=>person(p,[p.shirtNumber?'#'+p.shirtNumber:'',p.positionIdsDesc||label(p.role?.key,p.role?.fallback),p.rating!=null?'赛季评分 '+p.rating:'',p.age?p.age+' 岁':''].filter(Boolean).join(' · '))).join('')}`).join('')||empty(),injuries:()=>`<p class="muted">来源记录的伤停名单；空名单不代表全员健康。</p>${t.injuries.map(p=>person(p,injuryText(p))).join('')||empty('未提供伤停记录')}`,transfers:()=>Object.entries(t.transfers).map(([k,list])=>`<h3>${esc(({'Players in':'转入','Players out':'转出','Contract extensions':'续约'})[k]||k)}</h3>${(Array.isArray(list)?list:[]).map(p=>person({id:p.playerId,name:p.name},`${p.transferDate?.slice(0,10)||''} · ${name(p.fromClub)} → ${name(p.toClub)} · ${p.onLoan?'租借':p.fee?.value!=null?'€'+Number(p.fee.value).toLocaleString():p.fee?.feeText||'费用未披露'}`)).join('')}`).join('')||empty()};
 const select=k=>{$('#team-tab-body').innerHTML=contents[k]();document.querySelectorAll('[data-team-tab]').forEach(b=>b.classList.toggle('active',b.dataset.teamTab===k));bind(body());};document.querySelectorAll('[data-team-tab]').forEach(b=>b.onclick=()=>select(b.dataset.teamTab));select(initialTab);if(local)$('#schedule-follow').onclick=e=>{prefs.favorites=prefs.favorites.includes(local.Id)?prefs.favorites.filter(x=>x!==local.Id):[...prefs.favorites,local.Id];save();e.target.textContent=prefs.favorites.includes(local.Id)?'已加入赛程关注':'加入赛程关注';};
 }
 function player(id){if(!validId(id))return;return show(async (signal,force)=>{
  const r=await cached('https://www.fotmob.com/api/data/playerData?id='+id,1800000,signal,force),p=playerProfile(r.value,id);if(signal.aborted)return;
  const metrics=p.stats.map(x=>'<div><b>'+esc(x.value??'—')+'</b><small>'+esc(label(x.localizedTitleId,x.title))+'</small></div>');
  const recent=p.matches.slice(0,8).map(m=>'<button class="row info-link" data-info-match="'+esc(m.id)+'"><span class="grow">'+esc(name(m.teamName))+' vs '+esc(name(m.opponentTeamName))+'<small>'+esc(dateText(m.matchDate?.utcTime))+' · '+esc(m.minutesPlayed??'—')+' 分钟 · '+esc(m.goals??'—')+' 球 / '+esc(m.assists??'—')+' 助攻</small></span><b class="rating-badge">'+esc(m.ratingProps?.rating||'—')+'</b></button>').join('');
  const personal=p.info.map(x=>dataRow(label(x.translationKey,x.title),label(x.value?.key,textValue(x.value?.dateValue||x.value?.fallback)))).join('');
  const data=p.detailStats.map(g=>'<details open><summary>'+esc(label(g.localizedTitleId,g.title))+'</summary>'+(g.items||[]).map(x=>dataRow(label(x.localizedTitleId,x.title),x.statValue)).join('')+'</details>').join('');
  const career=Object.entries(p.career).map(([k,c])=>'<h3>'+esc(({senior:'成年队',youth:'青年队',national:'国家队'})[k]||k)+'</h3>'+(c.teamEntries||[]).map(t=>'<div class="career">'+teamLink(t.teamId,t.team)+'<small>'+esc(t.startDate?.slice(0,10))+' — '+esc(t.endDate?.slice(0,10)||'至今')+'</small>'+dataRow('出场 / 进球 / 助攻',(t.appearances??'—')+' / '+(t.goals??'—')+' / '+(t.assists??'—'))+'</div>').join('')+'<h3>历年赛季</h3>'+(c.seasonEntries||[]).map(t=>'<details><summary>'+esc(t.seasonName)+' · '+esc(name(t.team))+' · '+esc(t.appearances)+' 场</summary>'+(t.tournamentStats||[]).map(x=>dataRow(label(x.leagueName), (x.appearances??'—')+' 场 · '+(x.goals??'—')+' 球 · '+(x.assists??'—')+' 助攻 · 评分 '+(x.rating?.rating??'—'))).join('')+'</details>').join('')).join('');
  body().innerHTML='<div class="profile-heading">'+img('player',id)+'<div><h2>'+esc(p.name)+'</h2><small>'+esc(label(p.position?.key,p.position?.label))+'</small></div></div><div class="profile-tools">'+follow('player',id,p.name)+(p.team?teamLink(p.team.teamId,p.team.teamName):'')+'</div>'+source(r)+'<div class="segmented profile-tabs">'+[['overview','概览'],['data','技术统计'],['career','生涯']].map(([k,v])=>'<button data-player-tab="'+k+'">'+v+'</button>').join('')+'</div><section id="player-tab-body"></section>';
  const panels={overview:()=>'<h3>'+esc(label(p.league||'赛季统计'))+' · '+esc(p.season||'')+'</h3><div class="stat-grid">'+metrics.slice(0,4).join('')+'</div><details><summary>个人资料</summary>'+personal+'</details>'+(p.injury?'<p class="notice">'+esc(injuryText({injury:p.injury}))+'</p>':'')+'<h3>近期表现</h3>'+(recent||empty()),data:()=>'<div class="stat-grid">'+metrics.join('')+'</div>'+(data||empty()),career:()=>career||empty()};
  const select=k=>{$('#player-tab-body').innerHTML=panels[k]();body().querySelectorAll('[data-player-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.playerTab===k);b.setAttribute('aria-selected',String(b.dataset.playerTab===k));});bind(body());};body().querySelectorAll('[data-player-tab]').forEach(b=>b.onclick=()=>select(b.dataset.playerTab));select('overview');
 });}
 function contextHtml(c){return `<h3>比赛信息</h3>${dataRow('球场',c.info.Stadium?.name)}${dataRow('裁判',c.info.Referee?.text)}${dataRow('观众',c.info.Attendance)}${c.info.legInfo?dataRow('回合',c.info.legInfo.text||c.info.legInfo.short||'见赛制信息'):''}<details><summary>双方近期战绩</summary>${c.form.map((list,i)=>`<h3>${esc(name(c.injuries[i]?.name))}</h3>${(list||[]).slice().reverse().map(fixture).join('')}`).join('')||empty()}</details><details open><summary>历史交锋（已完赛）</summary>${c.h2h.slice(0,5).map(fixture).join('')||empty()}${c.h2h.length>5?'<details><summary>更早交锋</summary>'+c.h2h.slice(5,20).map(fixture).join('')+'</details>':''}</details><details><summary>伤停名单</summary><small>来源未提供的记录不代表无伤停；预计回归日期可能调整。</small>${c.injuries.map(t=>`<h3>${esc(name(t.name))}</h3>${t.players.map(p=>person(p,injuryText(p))).join('')||empty('未提供缺阵名单')}`).join('')}</details>`;}
 function eventHtml(c,onlyGoals=false){return c.events.filter(e=>!onlyGoals||isGoalEvent(e)).sort((a,b)=>(a.time||0)-(b.time||0)||(a.overloadTime||0)-(b.overloadTime||0)).map(e=>`<div class="row"><small>${esc(e.timeStr??e.time??'')}${e.overloadTime?'+'+esc(e.overloadTime):''}′</small><span class="grow">${esc(eventLabel(e))} · ${esc(typeof e.isHome==='boolean'?(e.isHome?name(c.general.homeTeam?.name):name(c.general.awayTeam?.name)):'比赛')}<small>${e.swap?.length?`<span class="up">↑ ${esc(e.swap[0]?.name)}</span> <span class="down">↓ ${esc(e.swap[1]?.name)}</span>`:esc(e.player?.name||e.nameStr||'')} ${esc(e.goalDescription||'')}</small></span>${e.newScore?`<b>${e.newScore.map(esc).join(' : ')}</b>`:''}</div>`).join('')||empty(onlyGoals?'暂无进球事件':'暂无关键事件');}
 function fmMatch(id){
  if(!validId(id))return;
  const load=async(signal,force)=>{
   const r=await cached('https://www.fotmob.com/api/data/matchDetails?matchId='+id,30000,signal,force);
   if(signal.aborted)return;
   const c=matchContext(r.value,id),s=c.header?.status||{},sides=c.header?.teams||[];
   const home=name(c.general.homeTeam?.name),away=name(c.general.awayTeam?.name);
   let data=$('#fm-match-data');
   if(!data||data.dataset.id!==String(id)){
    body().innerHTML=`<h2>${esc(home)} vs ${esc(away)}</h2><p id="fm-score"></p>${sides.map(t=>teamLink(t.id,t.name)).join('')}<div id="fm-source"></div><div id="fm-match-data" data-id="${esc(id)}"></div><section id="fm-events"></section><details><summary>首发与替补</summary><div id="fm-lineup"></div></details><div id="fm-context"></div>`;
    data=$('#fm-match-data');
    data.updateStats=mountMatchData(data,null,home,away);
   }
   $('#fm-score').textContent=(s.scoreStr||'VS')+' · '+(s.finished?'已结束':s.started?s.liveTime?.short||'进行中':'未开始')+' · '+dateText(c.general.matchTimeUTCDate);
   $('#fm-source').innerHTML=source(r);
   data.updateStats(r.value);
   mountEvents($('#fm-events'),only=>eventHtml(c,only),prefs,save);
   const lineup=['homeTeam','awayTeam'].map(k=>{
    const t=c.lineup?.[k];
    return t?`<h3>${esc(name(t.name))} · ${esc(t.formation)}</h3>${[...(t.starters||[]),...(t.subs||[])].map(p=>person(p,`#${p.shirtNumber??'—'} · 评分 ${p.performance?.rating??'—'}`)).join('')}`:'';
   }).join('')||empty();
   const context=contextHtml(c);
   for(const [node,html] of [[$('#fm-lineup'),lineup],[$('#fm-context'),context]]){
    if(node.lastMarkup!==html)node.innerHTML=node.lastMarkup=html;
   }
   bind(body());
  };
  load.keepMatchView=true;
  return show(load);
 }
 function matchExtras(root,id,target){const c=matchContext(root,id);target.innerHTML=contextHtml(c);bind(target);return c;}
 async function findFotMobTeam(t,signal){
  const local=catalog.teams.find(x=>x.Id===t.Id||normalize(name(x.Name))===normalize(name(t.Name)));
  const league=scheduleLeagues.find(([key,,id])=>key===(local?.League||t.League)&&id);
  if(!league)return null;
  const response=await cached('https://www.fotmob.com/api/data/leagues?id='+league[2],300000,signal);
  const data=competition(response.value,league[2]);
  const expected=[t.Name,t.ShortName,local?.Name].filter(Boolean).map(n=>normalize(name(n)));
  const sides=[...data.groups.flatMap(g=>g.rows),...data.fixtures.flatMap(f=>[f.home,f.away])];
  const ids=new Set(sides.filter(x=>x&&validId(x.id)&&[x.name,x.shortName].filter(Boolean).some(n=>expected.includes(normalize(name(n))))).map(x=>String(x.id)));
  return ids.size===1?[...ids][0]:null;
 }
 function localTeam(t){
  if(!t)return;
  return show(async(signal,force)=>{
   let result,fixtures;
   if(validId(t.Id)){
    try{
     const url='https://site.api.espn.com/apis/site/v2/sports/soccer/all/teams/'+t.Id+'/schedule?fixture=true';
     result=await cached(url,3600000,signal,force);
     fixtures=upcomingTeamMatches(result.value,t.Id);
    }catch(error){
     if(signal.aborted)return;
     const id=await findFotMobTeam(t,signal);
     if(signal.aborted)return;
     if(id)return loadTeam(id,'fixtures',signal,force);
     throw error;
    }
   }else{
    const id=await findFotMobTeam(t,signal);
    if(signal.aborted)return;
    if(id)return loadTeam(id,'fixtures',signal,force);
    body().innerHTML=empty('暂未匹配到这支球队的资料');
    return;
   }
   if(signal.aborted)return;
   const rows=fixtures.map((m,i)=>{
    const home=m.home.id===String(t.Id),opponent=home?m.away:m.home;
    return {time:m.time,timeValid:m.timeValid,opponent:opponent.name,badge:crest(opponent.logo,'',opponent.id),
     competition:scheduleLeagues.find(([key])=>key===m.league)?.[1]||m.competitionName,
     venue:m.neutralSite?'中立场':home?'主场':'客场',link:`data-team-fixture="${i}"`};
   });
   body().innerHTML=`<div class="profile-heading">${crest(t.Logo||'https://a.espncdn.com/i/teamlogos/soccer/500/'+t.Id+'.png','',t.Id)}<div><h2>${esc(name(t.Name))}</h2></div></div>
    <div class="team-agenda-heading"><div><h3>接下来的比赛</h3><small>北京时间${result.stale?' · 显示上次更新':''}</small></div><button id="team-more">球队资料 ›</button></div>
    ${agenda(rows)}`;
   body().querySelectorAll('[data-team-fixture]').forEach(button=>button.onclick=()=>openMatch(fixtures[Number(button.dataset.teamFixture)]));
   $('#team-more').onclick=()=>show(async(innerSignal,refreshProfile)=>{
    const id=await findFotMobTeam(t,innerSignal);
    if(innerSignal.aborted)return;
    if(id)return loadTeam(id,'overview',innerSignal,refreshProfile);
    body().innerHTML=empty('暂未匹配到这支球队的资料');
   });
  });
 }
 async function searchPlayers(query,signal){
  const url='https://site.api.espn.com/apis/common/v3/search?type=player&limit=8&query='+encodeURIComponent(query);
  const root=await request(url,signal);
  const entries=(root.items||[]).filter(x=>x.sport==='soccer'&&x.displayName).slice(0,4);
  const results=await Promise.all(entries.map(async entry=>{
   try{
    const club=entry.teamRelationships?.find(x=>x.type==='team')?.core;
    if(!club)return null;
    const id=await findFotMobTeam({Id:String(club.id),Name:club.displayName,ShortName:club.shortDisplayName,League:entry.league},signal);
    if(!id||signal.aborted)return null;
    const r=await cached('https://www.fotmob.com/api/data/teams?id='+id,1800000,signal);
    const t=teamProfile(r.value,id);
    const players=t.squad.flatMap(g=>g.members||[]).filter(p=>validId(p.id)&&normalize(p.name)===normalize(entry.displayName));
    return players.length===1?{type:'player',id:String(players[0].id),name:players[0].name,teamName:t.name}:null;
   }catch{return null;}
  }));
  return [...new Map(results.filter(Boolean).map(x=>[x.id,x])).values()];
 }
 function resultRow(x){return `<button class="row info-link" data-info-${x.type}="${x.id}" data-title="${esc(x.name)}">${x.type!=='league'?img(x.type,x.id):'<span>🏆</span>'}<span class="grow"><strong>${esc(x.type==='player'?x.name:name(x.name))}</strong><small>${esc(({player:'球员',team:'球队',league:'赛事'})[x.type])}${x.teamName?' · '+esc(name(x.teamName)):''}</small></span><span>›</span></button>`;}
 function stop(){discoveryCtrl?.abort();clearTimeout(searchTimer);}
 function discover(force=false){newsFeed.render(force);}
 function followCenter(target,kind){if(kind==='matches'){target.innerHTML='<p class="muted">在比赛详情订阅，后台提醒在设置中开启。</p><div id="subscriptions">'+subscriptions()+'</div>';subscribe(target.querySelector('#subscriptions'));return;}target.innerHTML='<p class="muted">收藏球队、球员和赛事资料，点名称即可查看。</p><div id="info-followed">'+(followStore().map(resultRow).join('')||empty('还没有收藏资料，点击顶部搜索开始'))+'</div>';bind(target);}
 function search(initial=''){return show(async signal=>{
  body().innerHTML='<h2>搜索</h2><form id="global-search"><div class="toolbar"><input id="global-query" type="search" placeholder="球队、球员、赛事" aria-label="全局搜索" maxlength="80"><button>搜索</button></div></form><small>支持中文球队名；球员可使用英文姓名。搜索词不保存。</small><div id="global-results"></div>';
  const input=$('#global-query'),target=$('#global-results');input.value=initial;input.focus();
  const run=async()=>{
   discoveryCtrl?.abort();
   discoveryCtrl=new AbortController();
   const own=discoveryCtrl.signal,q=input.value.trim();
   if(!q){target.innerHTML='';return;}
   initial=q;
   const token=q.toLowerCase(),matches=value=>value.toLowerCase().includes(token);
   const teams=catalog.teams.filter(t=>matches(name(t.Name)+' '+t.Name)).slice(0,15).map(t=>`<button class="row info-link" data-catalog-team="${t.Id}"><span class="grow"><strong>${esc(name(t.Name))}</strong><small>球队</small></span><span>›</span></button>`);
   const competitions=leagues.filter(([,title])=>matches(title)).map(([,title,id])=>resultRow({type:'league',name:title,id}));
   const local=[...teams,...competitions].join('');
   target.innerHTML=local+'<div data-player-search><p class="muted">正在搜索球员…</p></div>';
   bind(target);
   const playerList=target.querySelector('[data-player-search]');
   try{
    const players=await searchPlayers(q,AbortSignal.any([own,signal]));
    if(own.aborted||signal.aborted||!target.isConnected)return;
    playerList.innerHTML=players.map(resultRow).join('')||(local?'':empty('未找到结果，可尝试英文姓名'));
    bind(playerList);
   }catch{
    if(!own.aborted&&!signal.aborted&&target.isConnected)playerList.innerHTML=empty('暂时无法搜索球员，请重试');
   }
  };
  $('#global-search').onsubmit=e=>{e.preventDefault();clearTimeout(searchTimer);run();};input.oninput=()=>{clearTimeout(searchTimer);discoveryCtrl?.abort();searchTimer=setTimeout(run,450);};if(initial)run();
 });}
 function toggleSeasons(open){const el=$('#board-season');el.hidden=!open;$('#season-toggle').setAttribute('aria-expanded',String(open));if(open){const selected=el.querySelector('[aria-pressed="true"]');if(selected)el.scrollTop=Math.max(0,selected.offsetTop-(el.clientHeight-selected.offsetHeight)/2);}}
 function renderSeasons(){const el=$('#board-season');if(!el||!boardData)return;$('#season-toggle').textContent=(boardSeason||boardData.season)+' ▾';const markup=boardData.seasons.map(s=>`<button data-board-season="${esc(s)}" aria-pressed="${s===(boardSeason||boardData.season)}" class="${s===(boardSeason||boardData.season)?'active':''}">${esc(s)}</button>`).join('');if(el._options===markup)return;el._options=markup;el.innerHTML=markup;const selected=el.querySelector('[aria-pressed="true"]');if(selected)el.scrollTop=Math.max(0,selected.offsetTop-(el.clientHeight-selected.offsetHeight)/2);el.querySelectorAll('button').forEach(button=>button.onclick=()=>{toggleSeasons(false);if(boardSeason===button.dataset.boardSeason)return;boardSeason=button.dataset.boardSeason;renderSeasons();refresh();});}
 function boardShell(){const known=leagues.find(l=>l[2]===boardId);$('#main').innerHTML=`<section class="board-selectors"><div class="board-filter-row"><button id="season-toggle" aria-controls="board-season" aria-expanded="false">赛季 ▾</button><div id="board-league" class="chips league-scroll" role="group" aria-label="榜单赛事">${leagues.map(l=>`<button data-board-league="${l[2]}" aria-pressed="${l[2]===boardId}" class="${l[2]===boardId?'active':''}">${l[1]}</button>`).join('')}${!known?`<button class="active" aria-pressed="true">赛事 ${boardId}</button>`:''}</div></div><div id="board-season" class="season-grid" hidden role="group" aria-label="榜单赛季"><span class="muted">正在读取赛季…</span></div></section><div class="chips">${[['table','积分榜'],['players','球员榜'],['teams','球队榜'],['fixtures','全部赛程'],['bracket','晋级路线']].map(([k,v])=>`<button data-board-tab="${k}" class="${boardTab===k?'active':''}">${v}</button>`).join('')}</div><div class="chips" id="metric-shortcuts"></div><select id="board-metric" aria-label="统计项目" hidden></select><label id="table-density" class="density"><input id="detailed-table" type="checkbox">详细积分</label><div id="board-follow"></div><p id="board-info" class="muted"></p><div id="board-content">正在读取…</div>`;$('#season-toggle').onclick=()=>toggleSeasons($('#board-season').hidden);const leagueRow=$('#board-league'),selectedLeague=leagueRow.querySelector('[aria-pressed="true"]');if(selectedLeague)leagueRow.scrollLeft=Math.max(0,selectedLeague.offsetLeft-(leagueRow.clientWidth-selectedLeague.offsetWidth)/2);document.querySelectorAll('[data-board-league]').forEach(button=>button.onclick=()=>{if(boardId===button.dataset.boardLeague)return;boardId=button.dataset.boardLeague;boardSeason='';boardData=null;boardShell();refresh();});renderSeasons();document.querySelectorAll('[data-board-tab]').forEach(b=>b.onclick=()=>{boardTab=b.dataset.boardTab;boardShell();refresh();});$('#table-density').hidden=boardTab!=='table';$('#detailed-table').onchange=e=>$('#board-content').classList.toggle('detailed-table',e.target.checked);$('#board-metric').onchange=e=>{boardMetric=e.target.value;refresh();};}
 async function loadBoard(signal,force){const target=$('#board-content'),id=boardId,season=boardSeason,tab=boardTab;const r=await cached('https://www.fotmob.com/api/data/leagues?id='+id+(season?'&season='+encodeURIComponent(season):''),300000,signal,force),b=competition(r.value,id);if(season&&b.season!==season)throw Error('赛季不匹配');if(signal.aborted||!target?.isConnected)return;boardData=b;$('#notice').textContent=r.stale?'连接异常，显示上次缓存':'榜单按需更新 · 点击球队或球员查看资料';renderSeasons();$('#board-info').textContent=b.season+' 赛季 · FotMob · '+dateText(new Date(r.time).toISOString()) ;$('#board-follow').innerHTML=follow('league',id,leagues.find(l=>l[2]===id)?.[1]||r.value.details.name);bind($('#board-follow'));
 if(tab==='table'){target.innerHTML=b.groups.map(g=>`<h3>${esc(label(g.name||'积分榜'))}</h3><div class="scroll"><table><thead><tr>${['排名','球队','场次','胜','平','负','进/失','净胜','积分'].map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${g.rows.map(t=>`<tr><td>${esc(t.idx)}</td><td>${teamLink(t.id,t.name)}</td>${[t.played,t.wins,t.draws,t.losses,t.scoresStr,t.goalConDiff,t.pts].map(v=>'<td>'+esc(v??'—')+'</td>').join('')}</tr>`).join('')}</tbody></table></div>`).join('')||empty('本赛季暂无积分榜');}
 else if(tab==='fixtures'){const grouped=b.fixtures.reduce((g,f)=>{const k=f.roundName||f.round||'赛程';(g[k]??=[]).push(f);return g;},{});target.innerHTML=Object.entries(grouped).map(([k,fs])=>`<details><summary>${/^\d+$/.test(k)?'第 '+esc(k)+' 轮':esc(k)} · ${fs.length} 场</summary>${fs.map(fixture).join('')}</details>`).join('')||empty();}
 else if(tab==='bracket'){target.innerHTML=b.rounds.map(round=>`<details open><summary>${/^\d+$/.test(String(round.stage))?'第 '+esc(round.stage)+' 阶段':esc(round.stage)} · ${esc(round.participantCount??'—')} 队</summary>${(round.matchups||[]).map(m=>`<section class="card"><strong>${esc(name(m.homeTeam))} vs ${esc(name(m.awayTeam))}</strong>${m.aggregatedWinner?`<p class="points">晋级：${esc(name(String(m.aggregatedWinner)===String(m.homeTeamId)?m.homeTeam:m.awayTeam))}</p>`:''}${(m.matches||[]).length>1&&(m.matches||[]).some(f=>f.status?.started||f.status?.finished)?dataRow('总比分',`${m.aggregatedResult?.homeScore??'—'} : ${m.aggregatedResult?.awayScore??'—'}`):''}${(m.matches||[]).map(fixture).join('')}</section>`).join('')}</details>`).join('')||empty('当前赛事或赛季暂无淘汰赛对阵');}
 else{const stats=tab==='teams'?b.teamStats:b.playerStats,metric=stats.find(s=>s.name===boardMetric)||stats[0];const sel=$('#board-metric');sel.hidden=false;sel.innerHTML=stats.map(s=>`<option value="${esc(s.name)}" ${s===metric?'selected':''}>${esc(label(s.name,s.header))}</option>`).join('');if(!metric){target.innerHTML=empty('本赛季暂无此类统计');return;}boardMetric=metric.name;$('#metric-shortcuts').innerHTML=stats.filter(x=>['goals','goal_assist','rating','total_scoring_att','rating_team','goals_team_match','possession_percentage'].includes(x.name)).map(x=>'<button data-quick-metric="'+x.name+'" class="'+(x.name===boardMetric?'active':'')+'">'+esc(label(x.name,x.header))+'</button>').join('');document.querySelectorAll('[data-quick-metric]').forEach(button=>button.onclick=()=>{boardMetric=button.dataset.quickMetric;refresh();});const data=await cached(metric.fetchAllUrl,300000,signal,force);if(signal.aborted||!target.isConnected)return;const rows=leaders(data.value,metric.name);target.innerHTML=rows.map(x=>{const tid=x.TeamId||x.ParticiantId||x.ParticipantId,pid=x.ParticiantId||x.ParticipantId;return `<button class="row info-link" ${validId(tab==='teams'?tid:pid)?`data-info-${tab==='teams'?'team':'player'}="${tab==='teams'?tid:pid}"`:''}><span class="rank">${esc(x.Rank)}</span>${img(tab==='teams'?'team':'player',tab==='teams'?tid:pid)}<span class="grow"><strong>${esc(tab==='teams'?name(x.TeamName||x.ParticipantName):x.ParticipantName)}</strong><small>${tab==='teams'?'':esc(name(x.TeamName))}</small></span><b class="points">${esc(x.StatValue??'—')}</b></button>`;}).join('')||empty();if(data.stale)$('#notice').textContent='部分数据未更新，显示已保存内容';}bind(target);}
 function league(id,title){if(!validId(id))return;return show(async (signal,force)=>{const r=await cached('https://www.fotmob.com/api/data/leagues?id='+id,300000,signal,force),b=competition(r.value,id);if(signal.aborted)return;body().innerHTML=`<h2>${esc(title||r.value.details.name)}</h2>${follow('league',id,title||r.value.details.name)}${source(r)}<p>${esc(b.season)} · ${b.fixtures.length} 场赛程</p><button id="open-league-board">查看积分、统计与晋级路线</button><h3>参赛球队</h3>${b.groups.flatMap(g=>g.rows).map(t=>teamLink(t.id,t.name)).join('')||empty('可从赛程进入球队资料')}`;bind(body());$('#open-league-board').onclick=()=>{boardId=String(id);boardSeason='';close();document.querySelector('[data-page="boards"]').click();};});}
 return {team,player,localTeam,discover,search,followCenter,boardShell,loadBoard,matchExtras,eventHtml,bind,stop:()=>{stop();newsFeed.stop();},close,back:()=>{if(!dialog.open){if($('#board-season')&&!$('#board-season').hidden){toggleSeasons(false);return true;}return false;}$('#profile-back').click();return true;},resume:()=>{newsFeed.resume();if(dialog.open&&route)show(route,false);},pause:()=>{ctrl?.abort();stop();newsFeed.stop();}};
}

