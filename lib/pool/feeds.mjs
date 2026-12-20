const urls={
  "marine": "https://marine-api.open-meteo.com/v1/marine?latitude=51.39292&longitude=1.40422&timezone=GMT&timeformat=unixtime&past_days=1&forecast_days=3&current=sea_surface_temperature,wave_height,wave_period,wave_direction&hourly=sea_surface_temperature,wave_height,wave_period,wave_direction&cell_selection=sea",
  "air": "https://api.open-meteo.com/v1/forecast?latitude=51.39292&longitude=1.40422&timezone=GMT&timeformat=unixtime&past_days=1&forecast_days=3&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,weather_code,cloud_cover,visibility&hourly=temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,weather_code,cloud_cover,visibility,precipitation_probability,uv_index&wind_speed_unit=ms&daily=sunrise,sunset",
  "monitors": "https://services-eu1.arcgis.com/6qJmARkS2dt2IjVA/arcgis/rest/services/SouthernWater_StormOverflowActivity_PROD_view/FeatureServer/0/query?where=1%3D1&geometry=1.35%2C51.36%2C1.46%2C51.43&geometryType=esriGeometryEnvelope&inSR=4326&outSR=4326&outFields=%2A&returnGeometry=true&f=json",
  "advice": "https://environment.data.gov.uk/doc/bathing-water-quality/advice-against-bathing/bathing-water/ukj4210-12630/situations.json",
  "tide": "https://easytide.admiralty.co.uk/Home/GetPredictionData?stationId=0103"
};
const site='ukj4210-12630';
const epoch=()=>Math.floor(Date.now()/1000);
const finite=Number.isFinite;
const date=s=>Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(s)?s:s+'Z')/1000;
const ok=(test,name)=>{if(!test)throw new Error(name)};
const distance=(x,y)=>111.195*Math.hypot(y-51.39292,(x-1.40422)*Math.cos(51.39292*Math.PI/180));
const digits=(x,n)=>Number(x.toFixed(n));
const byTime=(x,y)=>x[0]-y[0];
function timeline(rows) {
  return rows.length>2&&rows.every((r,i)=>r.every(finite)&&(!i||(r[0]>rows[i-1][0]&&r[0]-rows[i-1][0]<=3600)));
}
function series(key,src,start,end,now){
  const fields=new URL(urls[key]).searchParams.get('current').split(',');
  const current=src.current,grid=src.hourly;
  ok(Math.abs(now-current.time)<3600,key+' delayed');
  const units=key==='marine'?['°C','m','s','°']:['°C','°C','m/s','°','m/s','mm','wmo code','%','m'];
  for(const u of [src.hourly_units,src.current_units]){
    ok(u.time==='unixtime'&&fields.every((f,j)=>u[f]===units[j]),key+' units');
  }
  const xs=new Map();
  for(const [i,t] of grid.time.entries()){
    if(t>=start-3600&&t<=end+3600)xs.set(t,fields.map(f=>grid[f][i]));
  }
  xs.set(current.time,fields.map(f=>current[f]));
  const rows=Array.from(xs,([t,row])=>[t,...row]).sort(byTime);
  ok(timeline(rows)&&rows[0][0]<=start&&rows.at(-1)[0]>=end,key+' missing hours');
  return rows;
}
function cycles(tide,now,last,previous=[]){
  const events=tide.tidalEventList.filter(e=>[0,1].includes(e.eventType)).map(e=>[date(e.dateTime),e.height,e.eventType]).sort(byTime);
  const points=tide.tidalHeightOccurrenceList.map(p=>[date(p.dateTime),p.height]).sort(byTime);
  const lows=events.filter(r=>r[2]===1);
  const first=lows.findLastIndex(e=>e[0]<=now);
  ok(first>=0&&points[0][0]<=now&&points.at(-1)[0]>now,'Margate tide range');
  // EasyTide retains yesterday's high/low events but drops earlier samples
  // overnight. Reuse previous predictions only BEFORE the first fresh sample.
  const firstLive=points[0][0];
  const dict=new Map(previous.filter(([t])=>t<firstLive&&t>=lows[first][0]));
  for(const [t,h] of [...points,...events])dict.set(t,h);
  const output=[];
  for(let j=first;j<Math.min(first+3,lows.length-1);j++){
    const start=lows[j][0],end=lows[j+1][0];
    const high=events.find(e=>e[2]===0&&e[0]>start&&e[0]<end)?.[0];
    if(!high||end>last)break;
    const values=Array.from(dict).filter(([t])=>t>=start&&t<=end).sort(byTime);
    // On a cold start, replay can interpolate between published tide turns
    // in the past. Current and future hours always require the full feed.
    const sparse=values.some(([t],i)=>i>0&&t<=firstLive&&t-values[i-1][0]>3600);
    if(!values.every(([t,h],i)=>finite(t)&&finite(h)&&h>-3&&h<9&&
        (!i||t-values[i-1][0]<=(t<=firstLive?9*3600:3600))))break;
    if(end-start>16*3600||end-start<8*3600)break;
    output.push({start,end,high,tide:values,...(sparse?{firstSample:firstLive}:{})});
  }
  ok(output.length&&output[0].start<=now&&now<output[0].end,'Incomplete tide');
  return output;
}
function monitors(raw,now){
  if(!Array.isArray(raw?.features)||raw.exceededTransferLimit)return null;
  const sites=[];
  for(const {attributes:a,geometry:g} of raw.features){
    if(!a||!finite(g?.x)||!finite(g?.y))continue;
    let km=distance(g.x,g.y);
    if(km>3)continue;
    const dt=v=>v?Math.floor(v/1000):null;
    sites.push({id:String(a.Id),km:digits(km,2),status:a.Status,updated:dt(a.LastUpdated),started:dt(a.LatestEventStart),ended:dt(a.LatestEventEnd)});
  }
  return sites.length?{at:now,sites:sites.sort((a,b)=>a.km-b.km)}:null;
}
function advice(raw,now){
  const items=raw?.result?.items;
  ok(raw?.format==='linked-data-api'&&Array.isArray(items),'EA response');
  const reasons=new Set();
  for(const item of items){
    const local=[item.bathingWater,item.stp_bathingWater].some(b=>b?.eubwidNotation===site||String(b?._about||b||'').endsWith('/'+site));
    if(!local)continue;
    const tags=[item.type].flat().map(t=>String(t?._about||t).split('/').pop());
    reasons.add(tags.includes('RiskPrediction')?'Increased pollution risk':tags.includes('PollutionIncident')?'Pollution incident':tags.includes('SuspensionOfMonitoring')?'Monitoring suspended':'Bathing advisory');
  }
  ok(!items.length||reasons.size,'EA location');
  return {site,at:now,active:reasons.size>0,reasons:[...reasons]};
}
function assemble(raw,at,previous=[]){
  const {air,marine,tide}=raw,grid=air.hourly;
  const tides=cycles(tide,at,Math.min(grid.time.at(-1),marine.hourly.time.at(-1)),previous);
  const start=tides[0].start,end=tides.at(-1).end;
  const waves=series('marine',marine,start,end,at),weather=series('air',air,start,end,at);
  ok(waves.every(([,s,w,p,b])=>s>-4&&s<40&&w>=0&&p>0&&p<40&&b>=0&&b<=360),'Marine range');
  ok(weather.every(r=>r[3]>=0&&r[3]<=90&&r[4]>=0&&r[4]<=360&&r[8]>=0&&r[8]<=100&&r[9]>=0),'Weather range');
  const km=distance(marine.longitude,marine.latitude);
  ok(km<25,'Marine location');
  const sun=air.daily.sunrise.map((t,i)=>[t,air.daily.sunset[i]]);
  ok(sun.length>=3&&sun.flat().every(finite),'Sunrise');
  const extra=[],rain=[];
  for(const [i,t] of grid.time.entries()){
    if(t>=start-3600&&t<=end+3600)extra.push([t,grid.precipitation_probability[i],grid.uv_index[i],grid.precipitation[i]]);
    if(t>at-86400&&t<=at)rain.push(grid.precipitation[i]);
  }
  const rain24=rain.length===24&&rain.every(finite)?digits(rain.reduce((s,r)=>s+r,0),1):null;
  return {at,tideAt:at,weatherAt:air.current.time,seaAt:marine.current.time,distance:digits(km,1),point:[marine.latitude,marine.longitude],
    ...tides[0],cycles:tides,weather,waves,sun,airInterval:air.current.interval||900,extra,rain24,rainUntil:Math.floor(at/3600)*3600,sourceAt:at,monitors:monitors(raw.monitors,at)};
}
// No user-defined hosts, parameters, credentials, cookies or form values are forwarded.
async function read(key){
  const r=await fetch(urls[key],{cache:"no-store",headers:{Accept:'application/json','User-Agent':'WalpoleBayConditions/0.2 (leisure conditions)'},signal:AbortSignal.timeout(key==='monitors'?5500:10500)});
  if(!r.ok)throw new Error(key+' '+r.status);
  return r.json()
}
let previous=[];
async function collect(){
  const [tide,air,marine,monitors]=await Promise.all([read('tide'),read('air'),read('marine'),read('monitors').catch(()=>null)]);
  const data=assemble({tide,air,marine,monitors},epoch(),previous);
  previous=data.tide;
  return data;
}
async function advisory(){return advice(await read('advice'),epoch())}
export {assemble,advice,advisory,collect,cycles};
