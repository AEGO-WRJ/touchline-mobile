import {publicPageFor,publicPageData} from './fotmob-pages.mjs';
import {restore,persist,clearStore} from './cache-store.mjs';
import {scheduleTTL,fresh,allFinal} from './cache-policy.mjs';
const allowed=['site.api.espn.com','www.fotmob.com','data.fotmob.com','api.github.com','api.dongqiudi.com','api.cntv.cn'];
export async function request(url,signal){
 const u=new URL(url);
 if(u.protocol!=='https:'||!allowed.includes(u.hostname))throw Error('无效的数据地址');
 const page=publicPageFor(u),timeout=AbortSignal.timeout(18000);
 const combined=signal?AbortSignal.any([signal,timeout]):timeout;
 const response=await fetch('/api?url='+encodeURIComponent(page||url),{signal:combined});
 if(!response.ok)throw Error('数据连接失败 '+response.status);
 return page?publicPageData(await response.text(),u):response.json();
}
const memory=new Map();let generation=0;
function compact(url,value){
 if(url.includes('api.cntv.cn/'))return {data:{list:value.data?.list?.map(a=>({id:a.id,title:a.title,url:a.url,image:a.image,focus_date:a.focus_date}))}};
 if(url.includes('/scoreboard?'))return {events:value.events};
 if(url.includes('/schedule?fixture=true'))return {team:{id:value.team?.id},events:value.events};
 if(url.includes('/summary?'))return {header:value.header,rosters:value.rosters,boxscore:value.boxscore};
 if(url.includes('/matchDetails?'))return {general:value.general,header:value.header,content:{lineup:value.content?.lineup,matchFacts:value.content?.matchFacts,h2h:value.content?.h2h,stats:value.content?.stats,momentum:value.content?.momentum}};
 if(url.includes('/leagues?'))return {details:value.details,fixtures:{allMatches:value.fixtures?.allMatches},table:value.table,allAvailableSeasons:value.allAvailableSeasons,playoff:value.playoff,stats:{players:value.stats?.players?.map(s=>({name:s.name,header:s.header,fetchAllUrl:s.fetchAllUrl})),teams:value.stats?.teams?.map(s=>({name:s.name,header:s.header,fetchAllUrl:s.fetchAllUrl}))}};
 if(url.includes('/teams?'))return {details:value.details,overview:{venue:value.overview?.venue},squad:value.squad,fixtures:value.fixtures,transfers:value.transfers,history:value.history};
 if(url.includes('/playerData?'))return {id:value.id,name:value.name,primaryTeam:value.primaryTeam,positionDescription:value.positionDescription,playerInformation:value.playerInformation,birthDate:value.birthDate,injuryInformation:value.injuryInformation,mainLeague:value.mainLeague,firstSeasonStats:{statsSection:value.firstSeasonStats?.statsSection},careerHistory:value.careerHistory,initialMatchesPage:value.initialMatchesPage,recentMatches:value.recentMatches};
 if(url.includes('/news?'))return {articles:value.articles?.map(a=>({id:a.id,headline:a.headline,published:a.published,links:{web:a.links?.web},images:a.images?.slice(0,1)}))};
 if(url.includes('api.dongqiudi.com/'))return {next:value.next,articles:value.articles?.map(a=>({id:a.id,title:a.title,category:a.category,channel:a.channel,is_business_ad:a.is_business_ad,is_redirect_h5:a.is_redirect_h5,thumb:a.thumb,show_time:a.show_time,published_at:a.published_at,created_at:a.created_at,secondary_category:a.secondary_category}))};
 return value;
}
function retention(item){if(item.url.startsWith("rounds:"))return 14*86400000;if(item.url.includes("/news?")||item.url.includes("api.dongqiudi.com/")||item.url.includes("api.cntv.cn/"))return 3600000;if(item.url.includes('/scoreboard?')){if(item.value.events?.some(e=>(e.competitions?.[0]?.status||e.status)?.type?.state==='in'))return 21600000;return 14*86400000;}if(item.url.includes('/summary?')||item.url.includes('/matchDetails?'))return 7200000;return 43200000;}
const sizes=new WeakMap();function bytes(item){if(!sizes.has(item))sizes.set(item,new TextEncoder().encode(JSON.stringify(item)).length);return sizes.get(item);}
function prune(){const now=Date.now(),removed=[];let size=0,count=0;for(const [url,item] of [...memory].sort((a,b)=>b[1].time-a[1].time)){const n=bytes(item);if(now-item.time<0||now-item.time>retention(item)||size+n>16*1024*1024||count>=400){removed.push(url);}else{size+=n;count++;}}for(const url of removed)memory.delete(url);if(removed.length)persist([],removed);return size;}
for(const item of await restore())memory.set(item.url,item);prune();
export function peek(url){const item=memory.get(url);if(item&&(Date.now()-item.time<0||Date.now()-item.time>retention(item))){memory.delete(url);persist([],[url]);return null;}return item;}
export function remember(url,value){const item={url,value,time:Date.now()};memory.set(url,item);prune();if(memory.has(url))persist([item]);}
export function cacheSize(){return prune();}
export async function clearCache(){generation++;await clearStore();memory.clear();}
export async function cached(url,ttl,signal,force=false){const item=peek(url),policy=url.includes('/scoreboard?')?scheduleTTL(item,url):ttl;const compatible=!(url.includes('/matchDetails?')||url.includes('/leagues?'))||item?.shape===3;if(!force&&compatible&&fresh(item,policy))return {...item,stale:false};const epoch=generation;try{const value=compact(url,await request(url,signal));if(signal?.aborted||epoch!==generation)throw new DOMException('已取消','AbortError');if(url.includes('/scoreboard?')&&!Array.isArray(value.events))throw Error('赛程暂不可用');const teamId=/\/teams\/(\d+)\/schedule\?fixture=true$/.exec(url)?.[1];if(teamId&&(String(value.team?.id)!==teamId||!Array.isArray(value.events)))throw Error('球队赛程不匹配');const now=Date.now(),saved={url,value,shape:3,time:now,finalSince:allFinal(value)?item?.finalSince||now:null};memory.set(url,saved);prune();if(memory.has(url))persist([saved]);return {...saved,stale:false};}catch(e){if(signal?.aborted||epoch!==generation)throw e;if(item)return {...item,stale:true};throw e;}}
export const native=(name,value)=>{if(window.Touchline?.[name])window.Touchline[name](JSON.stringify(value));else if(window.webkit?.messageHandlers?.touchline)window.webkit.messageHandlers.touchline.postMessage({name,value});};
