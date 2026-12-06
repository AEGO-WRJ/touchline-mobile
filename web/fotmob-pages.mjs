const base='https://www.fotmob.com';
const digits=value=>/^\d{1,12}$/.test(value||'');

export function publicPageFor(url){
 if(url.origin!==base)return null;
 const id=url.searchParams.get(url.pathname.endsWith('/matchDetails')?'matchId':'id');
 if(!digits(id))return null;
 switch(url.pathname){
  case '/api/data/leagues': {
   const season=url.searchParams.get('season')||'';
   if(season&&!/^\d{4}(?:\/\d{4})?$/.test(season))return null;
   return base+'/leagues/'+id+'/overview'+(season?'?season='+encodeURIComponent(season):'');
  }
  case '/api/data/matchDetails': return base+'/match/'+id;
  case '/api/data/teams': return base+'/teams/'+id+'/overview';
  case '/api/data/playerData': return base+'/players/'+id;
  default: return null;
 }
}

export function publicPageData(html,url){
 // Read the public page's data without loading or executing its scripts.
 const raw=/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
 if(!raw)throw Error('FotMob 公开页面暂未提供数据');
 const props=JSON.parse(raw)?.props?.pageProps;
 const id=url.searchParams.get('id'),season=url.searchParams.get('season');
 let data;
 switch(url.pathname){
  case '/api/data/leagues':
   if(String(props?.details?.id)===id&&props.details.selectedSeason&&(!season||props.details.selectedSeason===season))data=props;
   break;
  case '/api/data/matchDetails':
   if(String(props?.general?.matchId)===url.searchParams.get('matchId'))data=props;
   break;
  case '/api/data/teams':
   data=props?.fallback?.['team-'+id]||props;
   if(String(data?.details?.id)!==id)data=null;
   break;
  case '/api/data/playerData':
   data=props?.data||props?.fallback?.['player:'+id];
   if(String(data?.id)!==id)data=null;
   break;
 }
 if(!data)throw Error('FotMob 页面资料不匹配');
 return data;
}
