import {label} from './info-model.mjs';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numeric=x=>typeof x==='number'?Number.isFinite(x)?x:null:typeof x==='string'&&/^\d+(\.\d+)?%?$/.test(x.trim())?Number(x.trim().replace('%','')):null;
export function shares(h,a){h=numeric(h);a=numeric(a);if(h===null||a===null||h<0||a<0)return null;return h+a?[100*h/(h+a),100*a/(h+a)]:[0,0];}
export function momentumPoints(root){return [...new Map((root?.main?.data||[]).filter(p=>typeof p.minute==='number'&&Number.isFinite(p.minute)&&p.minute>=0&&p.minute<=150&&typeof p.value==='number'&&Number.isFinite(p.value)).map(p=>[p.minute,{minute:p.minute,value:p.value}])).values()].sort((a,b)=>a.minute-b.minute);}
const extra={top_stats:'核心数据',shots:'射门',passes:'传球',defence:'防守',defense:'防守',yellow_cards:'黄牌',red_cards:'红牌',duels:'对抗',discipline:'纪律',big_chance:'绝佳机会',big_chance_missed_title:'错失绝佳机会',accurate_passes:'准确传球',corners:'角球',fouls:'犯规',offsides:'越位',total_shots:'射门',ShotsOnTarget:'射正',BallPossesion:'控球率',expected_goals:'预期进球 xG',shots_off_target:'射偏',blocked_shots:'射门被封堵',shots_inside_box:'禁区内射门',shots_outside_box:'禁区外射门',keeper_saves:'门将扑救',duel_won:'赢得对抗',aerials_won:'争顶成功',ground_duels_won:'地面对抗成功',accurate_crosses:'准确传中',accurate_long_balls:'准确长传',throw_ins:'界外球',tackles_succeeded:'抢断成功',clearances:'解围',interceptions:'拦截',recoveries:'夺回球权',touches_opp_box:'对方禁区触球'};
const title=s=>coreStats.find(([key])=>key===s.key)?.[1]||extra[s.key]||label(s.key,s.title);
function valueLabel(key,value){
 const number=numeric(value);
 if(number===null)return value??'—';
 if(key==='BallPossesion'||key==='possessionPct')return number+'%';
 if(key==='expected_goals')return number.toFixed(2);
 return value;
}
function row(s){const h=s.stats?.[0],a=s.stats?.[1],ratio=shares(s.rawStats?.[0]?.value??h,s.rawStats?.[1]?.value??a);return `<div class="compare-row"><div><b class="home-value">${esc(valueLabel(s.key,h))}</b><span>${esc(title(s))}</span><b class="away-value">${esc(valueLabel(s.key,a))}</b></div>${ratio?`<div class="compare-bars"><i style="width:${ratio[0]}%"></i><i style="width:${ratio[1]}%"></i></div>`:'<div class="compare-bars" aria-hidden="true"></div>'}</div>`;}
const periodNames={All:'全场',FirstHalf:'上半场',SecondHalf:'下半场',ExtraFirstHalf:'加时上半场',ExtraSecondHalf:'加时下半场'};
const coreStats=[
 ['BallPossesion','控球率',['possessionPct']],
 ['total_shots','射门',['totalShots','shotsTotal','shotsSummary']],
 ['ShotsOnTarget','射正',['shotsOnTarget']],
 ['expected_goals','预期进球 xG',[]],
 ['corners','角球',['wonCorners']],
 ['fouls','犯规',['foulsCommitted']],
 ['yellow_cards','黄牌',['yellowCards']],
 ['red_cards','红牌',['redCards']]
];
function statisticsHTML(groups,fallback){
 const byKey=new Map([...groups].reverse().flatMap(g=>(g.stats||[]).map(s=>[s.key,s])));
 const core=coreStats.map(([key,title,aliases])=>{
  const source=byKey.get(key)||aliases.map(k=>byKey.get(k)).find(Boolean)||fallback.find(s=>[key,...aliases].includes(s.key));
  return row({...source,key,title});
 });
 const used=new Set(coreStats.flatMap(([key,,aliases])=>[key,...aliases]));
 const extraGroups=groups.filter(g=>g.key!=='top_stats'&&g.stats?.length);
 const more=(groups.length?groups.find(g=>g.key==='top_stats')?.stats||[]:fallback).filter(s=>!used.has(s.key));
 if(more.length)extraGroups.unshift({key:'more',title:'其他数据',stats:more});
 return '<section class="data-card"><h3>核心数据</h3>'+core.join('')+'</section>'+extraGroups.map(g=>`<details class="data-card" data-stat-group="${esc(g.key)}"><summary>${esc(g.key==='more'?g.title:extra[g.key]||label(g.key,g.title))}</summary>${g.stats.map(row).join('')}</details>`).join('');
}
export function momentumHTML(momentum,home,away){const points=momentumPoints(momentum);const end=Math.max(90,Math.ceil(points.at(-1)?.minute||0)),scale=Math.max(100,...points.map(p=>Math.abs(p.value))),x=m=>20+m/end*560;return `<section class="data-card"><h3>比赛攻势</h3><div class="side-legend"><span>↑ ${esc(home)}</span><span>↓ ${esc(away)}</span></div><svg class="momentum-chart" viewBox="0 0 600 200" role="img" aria-label="比赛攻势图，上方为${esc(home)}，下方为${esc(away)}"><line x1="20" y1="90" x2="580" y2="90" stroke="currentColor" opacity=".3"/>${[0,45,90,...(end>100?[120]:[])].filter(m=>m<=end).map(m=>`<line x1="${x(m)}" y1="16" x2="${x(m)}" y2="164" stroke="currentColor" opacity=".1"/><text x="${x(m)}" y="188" text-anchor="middle" fill="currentColor" font-size="15">${m}′</text>`).join('')}${!points.length?'<text x="300" y="67" text-anchor="middle" fill="currentColor" font-size="22">攻势数据暂未提供</text>':''}${points.map(p=>{const h=Math.abs(p.value)/scale*70;return `<rect x="${x(p.minute)-1.8}" y="${p.value>=0?90-h:90}" width="3.6" height="${h}" class="${p.value>=0?'home-bar':'away-bar'}"><title>${p.minute}′ · ${esc(p.value>=0?home:away)} · ${Math.abs(p.value)}</title></rect>`;}).join('')}</svg><p class="source">上方绿色为主队，下方蓝色为客队；柱高为来源的相对攻势强度，不是控球率或进球概率。空白分钟不补算。</p></section>`;}
export function mountMatchData(target,root,home,away){
 let period='All',periods={},momentum,fallback=[];
 target.innerHTML=`<div class="data-team-header"><span><i></i>${esc(home)}</span><span>${esc(away)}<i></i></span></div><div class="match-momentum"></div><div class="chips period-tabs" aria-label="比赛时段"></div><div class="match-statistics"></div>`;
 const chart=target.querySelector('.match-momentum'),tabs=target.querySelector('.period-tabs'),stats=target.querySelector('.match-statistics');
 let chartHtml='',tabKeys='',statHtml='';
 const render=()=>{
  const html=statisticsHTML(periods[period]?.stats||[],period==='All'?fallback:[]);
  if(statHtml!==html){
   const open=new Set([...stats.querySelectorAll('details[open]')].map(d=>d.dataset.statGroup));
   stats.innerHTML=statHtml=html;
   stats.querySelectorAll('details').forEach(d=>{d.open=open.has(d.dataset.statGroup);});
  }
  tabs.querySelectorAll('button').forEach(button=>{
   const selected=button.dataset.period===period;
   button.setAttribute('aria-pressed',selected);
   button.classList.toggle('active',selected);
  });
 };
 tabs.onclick=e=>{
  const button=e.target.closest('[data-period]');
  if(button){period=button.dataset.period;render();}
 };
 const update=(data,espn)=>{
  if(espn?.length)fallback=espn;
  for(const [key,value] of Object.entries(data?.content?.stats?.Periods||{})){
   if(value?.stats?.some(group=>group.stats?.length))periods[key]=value;
  }
  if(momentumPoints(data?.content?.momentum).length)momentum=data.content.momentum;
  const graph=momentumHTML(momentum,home,away);
  if(chartHtml!==graph)chart.innerHTML=chartHtml=graph;
  const keys=Object.keys(periodNames).filter(key=>key==='All'||periods[key]);
  if(tabKeys!==keys.join()){
   tabKeys=keys.join();
   tabs.innerHTML=keys.map(key=>`<button data-period="${key}">${periodNames[key]}</button>`).join('');
  }
  render();
 };
 update(root);
 return update;
}
