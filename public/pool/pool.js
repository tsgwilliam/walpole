window.WalpoleReady=false;
window.WalpoleReadings=async function(){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),18000);
  try{
    const reply=await fetch('/readings',{cache:'no-store',signal:abort.signal});
    if(!reply.ok)throw Error('Unable to refresh');
    const input=await reply.json();
    const time=Date.now()/1000;
    if(!(input.start<=time&&time<input.end&&Math.abs(time-input.at)<900))throw Error('Outdated forecast');
    return input
  }finally{clearTimeout(timer)}
};

window.WalpoleAdvisory=async function(){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),16000);
  try{
    const reply=await fetch('/advice',{cache:'no-store',signal:abort.signal});
    if(!reply.ok)throw Error('Advisory service unavailable');
    return await reply.json()
  }finally{clearTimeout(timer)}
};

/* Walpole Bay. Dynamic forecast, threefold vertical exaggeration. */
(function () {
"use strict";
const { PI, sin, cos, exp, sqrt, abs, max, min, floor, round, hypot, atan2, pow } = Math;
const TAU = 2*PI, W=1100, H=560, paper="#f6f1e6", carbon="#1d2326", deep="#152f37",
 ink="#16404a", seaInk="#225763", rust="#b53e29", sky="#475555", sand="#816448";
const clamp=(x,a=0,b=1)=>min(b,max(a,x)), mix=(a,b,u)=>a+(b-a)*u;
const ease=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
function random(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}}
function monotone(xs,ys,x){
  let i=0;while(i+2<xs.length && xs[i+1]<x)i++;
  let n=xs.length-1, slope=j=>(ys[j+1]-ys[j])/(xs[j+1]-xs[j]);
  function grad(j){if(j<=0||j>=n)return 0;let a=slope(j-1),b=slope(j);return a*b<=0?0:2*a*b/(a+b)}
  let d=xs[i+1]-xs[i],u=clamp((x-xs[i])/d);
  return mix(ys[i],ys[i+1],u*u*(3-2*u))+d*u*(1-u)*((1-u)*grad(i)-u*grad(i+1));
}
// All internal times are elapsed minutes since UTC midnight on the day of low tide.
// UK civil time is for display only, so a clock change cannot stretch a wave or tide.
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const dateLabel=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'numeric',month:'short'});
const zoneLabel=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',timeZoneName:'short'});
const compass="N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
let data,zero,tideT,tideH,start,end,high,spill,ebb,seconds,minutes;
const asMin=t=>(t-zero)/60;
const instant=m=>zero+m*60;
const civil=m=>clock.format(new Date(instant(m)*1000));
const stamp=m=>dateLabel.format(new Date(instant(m)*1000));
const zone=m=>{
  const key=zoneLabel.formatToParts(new Date(instant(m)*1000)).find(p=>p.type==='timeZoneName').value;
  return key==='GMT+0'||key==='UTC'?'GMT':key==='GMT+1'?'BST':key
};
function crossing(a,b,height,up){
  for(let i=0;i<22;i++){
    const x=(a+b)/2;
    if((monotone(tideT,tideH,x)<height)===up)a=x;else b=x
  }
  return b
}
function load(series){
  data=series;zero=floor((data.origin||data.start)/86400)*86400;
  start=asMin(data.start);high=asMin(data.high);end=asMin(data.end);
  tideT=data.tide.map(row=>asMin(row[0]));tideH=data.tide.map(row=>row[1]);
  const lowMark=max(tideH[0],tideH[tideH.length-1]);
  const peak=monotone(tideT,tideH,high);
  spill=peak>retained&&lowMark<retained?round(crossing(start,high,min((peak+retained)/2,3.42),true)):null;
  ebb=round(crossing(high,end,clamp(2.96,tideH[tideH.length-1]+.13,peak-.13),false));
  // The animation lingers over the short period of intermittent overtopping.
  if(spill!==null&&spill>start+40&&spill<high-40){
    minutes=[start,spill-26,spill-6,spill+6,spill+22,high,ebb,end];
    seconds=[0,6,8,13,15,20,25,32]
  }else{minutes=[start,high,end];seconds=[0,16,32]}
  memo=null;
  const over=peak>retained&&lowMark<retained?crossing(start,high,retained,true):null;
  const covered=peak>=lip&&lowMark<lip?crossing(start,high,lip,true):null;
  const clear=covered===null?null:crossing(high,end,lip,false);
  const times=tideT,values=tideH,height=m=>monotone(times,values,m);
  return {data,start,high,end,spill,ebb,over,covered,clear,asMin,instant,civil,stamp,zone,height}
}
function sample(rows,t,direction){
  let j=0;while(j+2<rows.length&&rows[j+1][0]<t)j++;
  let a=rows[j],b=rows[j+1],u=clamp((t-a[0])/(b[0]-a[0]));
  return a.map((v,i)=>i===direction?(v+u*((b[i]-v+540)%360-180)+360)%360:
    i===7?(u<.5?v:b[i]):mix(v,b[i],u))
}
let memo;
function conditions(m,current=false){
  m=clamp(m,start,end);
  if(memo&&memo.m===m&&memo.current===current)return memo;
  let tide=monotone(tideT,tideH,m),rising=m<high,t=instant(m);
  let [,air,feel,wind,deg,gust,rain,code,cloud,visibility]=sample(data.weather,current?data.weatherAt:t,4);
  let [,sea,wave,period,bearing]=sample(data.waves,current?data.seaAt:t,4);
  let mode=tide>=3.5?"Wall covered":rising&&tide>=3.35?"Waterfall":rising&&tide>=3.1?"First splashes":m>high&&tide>2.22?"Ebb tide":"Sheltered pool";
  const [dawn,dusk]=data.sun.find(pair=>stamp(asMin(pair[0]))===stamp(m))||data.sun[1];
  const bodies=ephemeris(t),light=ease(-6,2,bodies.sun.alt);
  return memo={m,current,time:civil(floor(m)),tide,rising,mode,sea,air,feel,wind,deg,gust,rain,code,cloud,visibility,wave,period,bearing,from:compass[round(deg/22.5)%16],light,dawn,dusk,bodies}
}
function cycle(t){return monotone(seconds,minutes,clamp(t,0,32))}
function position(m){let a=0,b=32;for(let k=0;k<20;k++){let c=(a+b)*.5;if(cycle(c)<m)a=c;else b=c}return b}

function stroke(c,col,width=1,alpha=1){c.lineWidth=width;c.strokeStyle=col;c.globalAlpha=alpha;c.stroke();c.globalAlpha=1}
function fill(c,col,alpha=1){c.globalAlpha=alpha;c.fillStyle=col;c.fill();c.globalAlpha=1}
function line(c,x,y,X,Y,col,w=1,a=1){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);stroke(c,col,w,a)}
function dot(c,x,y,r,col,a=1){c.beginPath();c.arc(x,y,r,0,TAU);fill(c,col,a)}
function makeLayer(draw,ratio=1.65){
  const a=document.createElement("canvas");a.width=round(W*ratio);a.height=round(H*ratio);
  const c=a.getContext("2d");c.scale(ratio,ratio); c.lineCap=c.lineJoin="round";draw(c);return a;
}
function image(c,a){c.drawImage(a,0,0,W,H)}
let paperLayer,grainLayer;
function backing(c){
  if(!paperLayer)paperLayer=makeLayer(g=>{
    g.fillStyle=paper;g.fillRect(0,0,W,H);
    for(let i=0;i<46;i++)line(g,i*25,0,i*25,H,ink,.62,i%4?.067:.113);
    for(let j=0;j<23;j++)line(g,0,j*25,W,j*25,ink,.62,j%4?.067:.113);
    let r=random(4);for(let i=0;i<14000;i++){
      let x=r()*W,y=r()*H;
      if(i%10)dot(g,x,y,.2+r()*.52,sand,r()*.116);
      else line(g,x,y,x+r()*4,y+r()*1.2,sand,.5,r()*.11);
    }
  });
  image(c,paperLayer);
}
function finish(c){
  if(!grainLayer)grainLayer=makeLayer(g=>{
    let r=random(83);for(let i=0;i<19000;i++){
      let x=r()*W,y=r()*H;
      g.globalAlpha=.03+r()*.16;g.fillStyle=i%2?carbon:paper;
      g.fillRect(x,y,.36+r()*.98,.28+r()*.8);
    }g.globalAlpha=1;
  });
  image(c,grainLayer);
}
// Sun and Moon at Walpole, from the selected UTC instant. Approximate geometric
// positions, in degrees clockwise from true north and above a level horizon.
// Solar elements from USNO, Moon from the leading periodic terms of the
// standard lunar theory. The observer translation includes lunar parallax.
const radian=PI/180, toRad=d=>d*radian, norm=d=>(d%360+360)%360;
function ephemeris(utc){
  const ut=utc/86400-10957.5,days=ut+69.2/86400;
  const lat=toRad(51.39292),sid=toRad(norm(280.46061837+360.98564736629*ut+1.40422));
  const ob=toRad(23.439291-.000000356*days);
  const g=toRad(norm(357.5291+.98560028*days));
  const s=toRad(norm(280.459+.98564736*days+1.915*sin(g)+.020*sin(2*g)));
  const radius=149597871*(1.00014-.01671*cos(g)-.00014*cos(2*g));
  const L=toRad(norm(218.31645+13.17639648*days));
  const M=toRad(norm(134.96340+13.06499295*days));
  const D=toRad(norm(297.85019+12.19074912*days));
  const F=toRad(norm(93.27210+13.22935024*days));
  const lon=L+toRad(6.289*sin(M)+1.274*sin(2*D-M)+.658*sin(2*D)+.214*sin(2*M)
    -.185*sin(g)-.114*sin(2*F)+.059*sin(2*D-2*M)+.057*sin(2*D-g-M)
    +.053*sin(2*D+M)+.046*sin(2*D-g)+.041*sin(M-g)-.035*sin(D)
    -.030*sin(g+M)+.015*sin(2*D-2*F)+.011*sin(4*D-M));
  const b=toRad(5.128*sin(F)+.281*sin(M+F)+.278*sin(M-F)+.173*sin(2*D-F)
    +.055*sin(2*D-M+F)+.046*sin(2*D-M-F)+.033*sin(2*D+F)+.017*sin(2*M+F)
    +.009*sin(2*D+M-F)+.009*sin(2*M-F)+.008*sin(2*D-g-F));
  const dist=385001-20905*cos(M)-3699*cos(2*D-M)-2956*cos(2*D)-570*cos(2*M)
    +246*cos(2*M-2*D)-205*cos(g-2*D)-171*cos(M+2*D)-152*cos(M+g-2*D);
  function local(l,beta,km){
    const x=km*cos(l)*cos(beta),y=km*(sin(l)*cos(beta)*cos(ob)-sin(beta)*sin(ob)),
      z=km*(sin(l)*cos(beta)*sin(ob)+sin(beta)*cos(ob));
    const n=6378.137/sqrt(1-.00669438*sin(lat)**2);
    const eq=x*cos(sid)+y*sin(sid)-n*cos(lat),polar=z-n*(1-.00669438)*sin(lat);
    const e=y*cos(sid)-x*sin(sid),north=polar*cos(lat)-eq*sin(lat),up=eq*cos(lat)+polar*sin(lat);
    const az=norm(atan2(e,north)/radian),alt=atan2(up,hypot(e,north))/radian;
    const apparent=alt+(alt>-1.5?max(0,1.02/Math.tan(toRad(alt+10.3/(alt+5.11)))/60):0);
    return {az,alt,apparent,dir:compass[round(az/22.5)%16]}
  }
  const sun=local(s,0,radius),moon=local(lon,b,dist);
  // Fraction of the lunar disc lit by the Sun and position angle of the bright limb.
  const elongation=Math.acos(clamp(cos(lon-s)*cos(b),-1,1));
  const phase=atan2(radius*sin(elongation),dist-radius*cos(elongation));
  moon.lit=(1+cos(phase))/2;
  moon.waxing=sin(lon-s)>0;
  const side=moon.waxing?'Waxing':'Waning';
  moon.phase=moon.lit<.005?'New moon':moon.lit>.995?'Full moon':abs(moon.lit-.5)<.025?
    (moon.waxing?'First quarter':'Last quarter'):side+(moon.lit<.5?' crescent':' gibbous');
  let da=toRad(sun.az-moon.az),as=toRad(sun.alt),am=toRad(moon.alt);
  moon.angle=atan2(sin(am)*cos(as)*cos(da)-cos(am)*sin(as),cos(as)*sin(da));
  return {sun,moon};
}
const bare=[1.658,1.617,1.580,1.528,1.483,1.425,1.375,1.322,1.271,1.215,1.157,1.101,1.042,.980,.914,.843,.774];
// Metres above Chart Datum. The 3x elevation scale applies to the cut face only.
// e is easting relative to BNG 636915, n is northing relative to BNG 171430.5.
// Midpoint of the outer wall and top of solid coping. Locations of slots are illustrative.
const L=166.4, lip=3.5, retained=3.35, breadth=.88;
const seaward=e=>L+.099*e;
const slot=e=>Math.abs(((e+65)%13)-6.5)<.305;
const cap=e=>slot(e)?retained:lip;
function level(d){
  // A short cross-over as the exterior tide fills or drains the pool.
  let z=d.tide, u=ease(3.36,3.74,z);
  return mix(retained,z,u);
}
// The selected forecast supplies both wind and offshore swell.
function motion(s,t,opts={}){
  const {wind,deg}=s,theta=deg*PI/180;
  const ue=sin(theta),un=cos(theta),m=s.tide,inside=level(s),open=ease(3.45,3.84,m);
  const p=opts.angle??TAU*t/s.period,om=TAU/s.period;
  const h=max(.44,m-.34),k=dispersion(om,h),bearing=s.bearing*PI/180;
  const ang=Math.asin(sin(bearing)*Math.tanh(k*h));
  return {s,t,p,m,inside,open,om,k,compact:!!opts.compact,kx:k*sin(ang),ky:k*cos(ang),amp:min(s.wave*.52,h*.31),
    ue,un,deg,wind,
    gustiness:clamp(((s.gust??wind)-wind)/max(wind,3)),
    incidence:clamp(cos(bearing)-.099*sin(bearing)),
    day:s.light,psy:opts.psy??1.16,echo:opts.echo,shore:shoreAt(inside),shield:opts.shield!==false,
    strength:clamp(pow(wind/9,1.19),0,1.72),gustPhase:t*(1.42+.105*wind)};
}
function dispersion(om,h){
  let k=om*om/9.81;
  for(let i=0;i<5;i++){
    let v=Math.tanh(k*h);k-=(9.81*k*v-om*om)/(9.81*(v+k*h*(1-v*v)))
  }
  return k;
}
// For each point, intersect the upwind ray with the tapered side walls,
// the beach and the oblique crest. A submerged wall stops sheltering short waves.
function exposure(f,e,n){
  if(f.wind===0)return 0;
  const {ue,un}=f;
  const w=.17*un-ue,h=ue+.37*un,d=un-.099*ue;
  let dist=300;
  if(w>.0001)dist=min(dist,(e-west(n))/w);
  if(h>.0001)dist=min(dist,(east(n)-e)/h);
  if(d>.0001)dist=min(dist,(seaward(e)-n)/d);
  const shore=un<-.0001?max(0,(n-f.shore)/(-un)):1e4;
  const upwind=max(0,min(shore,dist)),fromLand=max(0,-un);
  const lee=f.shield?mix(1,.15+.85*ease(0,160,n+8),fromLand**1.45):1;
  // The lip interrupts the swell but the onshore wind still reaches
  // the water just behind it. Retain the separate cliff shelter on land winds.
  const fetch=.26+.74*sqrt(clamp(upwind/154));
  const shadow=f.shield&&dist<shore?.58+.42*ease(0,22,dist):1;
  return f.strength*lee*mix(fetch*shadow,.95-.23*fromLand,f.open)
}
// An oblique family of capillary and wind waves. Phase advances opposite
// the source bearing, independently of the long-period swell.
function windWave(f,e,n){
  const a=f.ue*e+f.un*n, b=f.un*e-f.ue*n,p=f.gustPhase;
  return .62*sin(.74*a+1.46*p+.23*sin(.13*b+p*.31))+
   .31*sin(1.03*a+.245*b+1.89*p)+.20*sin(.88*a-.32*b+1.6*p+1.47);
}
// Trial wind field. Longer gust patches pass downwind and modulate a
// family of short crests. The phase is shared by the ink and the surface.
function patch(f,e,n){
  const along=e*f.ue+n*f.un, across=e*f.un-n*f.ue;
  return 1+f.gustiness*(.22*sin(.095*along+.45*f.gustPhase+.81*sin(across*.08))+
    .115*cos(.17*across+.055*along+.21*f.gustPhase));
}
function chop(f,e,n){
  const a=e*f.ue+n*f.un,b=e*f.un-n*f.ue;
  const detail=sin(1.59*a+.47*b+2.23*f.gustPhase+.68*sin(.19*b-.32*f.t));
  const energy=exposure(f,e,n)*patch(f,e,n);
  return (.104*windWave(f,e,n)+.027*detail)*energy;
}
function shoreAt(z){
  let y=z-retained+.774;
  if(y<=bare[16])return 0;
  for(let i=15;i>=0;i--)if(y<=bare[i])return i-16+(bare[i]-y)/(bare[i]-bare[i+1]);
  return -16;
}
function sea(f,e,n,p=f.p){
  let x=n-L-breadth,kx=x*f.ky+e*f.kx,a=kx+p;
  let b=.796*kx+.867*p+1.343+e*.085,c=1.287*kx+1.175*p-e*.105;
  let packet=.94+.145*sin(.19*kx+.136*p+e*.117);
  let z=.76*cos(a)+.237*cos(b)+.158*cos(c)+.115*cos(a*2)+.044*sin(a*3-.5);
  let d=n-seaward(e)-breadth;
  // Small standing component against the seaward face. At high water it fades away.
  let reflection=(1-f.open)*.29*exp(-max(0,d)*.19)*cos(a-2*f.ky*d-.22);
  const dt=(p-f.p)/f.om,along=(n-L-breadth)*f.un+e*f.ue,across=e*f.un-(n-L)*f.ue;
  const ripple=f.strength*.034*sin(1.07*along+.22*across+1.91*(f.gustPhase+dt*(1.42+.105*f.wind)));
  // Local run-up on the seaward face. Amplify only the positive part of
  // an arriving crest, in a narrow band at the lip. No change to the
  // predicted mean tide, offshore wave train, slots or wall elevation.
  const incoming=f.amp*packet*(z+reflection)+ripple;
  let climb=0;
  if(abs(d)<5 && f.open<1 && incoming>0){
    const side=1-ease(40,47,abs(e+5));
    climb=min(.155,incoming*.30)*f.incidence*(1-f.open)*side*
      (1-ease(0,4.5,abs(d)))*ease(.04,.25,incoming);
  }
  return f.m+clamp(incoming+climb,-.56*max(.04,f.m-.34),.66*max(.04,f.m-.34));
}
function crest(f,e){
  const n=seaward(e),top=cap(e),z=sea(f,e,n+breadth);
  // A wetting front travels the width of the coping. The trailing edge can drain
  // inwards even as the next trough uncovers the outside edge.
  const head=(phase)=>max(0,sea(f,e,n+breadth,phase)-top);
  let rise=max(0,z-top),travel=f.om*breadth/1.78;
  // A shallow swash can wet the outside and die away before reaching the pool.
  const loss=.018*(1-f.open);
  let mid=max(0,head(f.p-.5*travel)-loss*.5), exit=max(0,head(f.p-travel)-loss);
  let landed=max(0,head(f.p-travel-f.om*.14)-loss), after=max(0,head(f.p-travel-f.om*.46)-loss);
  let falls=1-ease(3.475,3.65,f.inside);
  let strength=falls*ease(.001,.128,landed),trace=falls*ease(.004,.136,after);
  return {n,top,z,rise,mid,exit,landed,falls,strength,trace,travel};
}
// Evaluate a delayed crossing at the source. This works for a paused
// frame, slow playback and scrubbing, without a hidden history buffer.
function wash(f,e,local,d,age=0){
  if(d>=44 || !local.falls || f.open>=1)return 0;
  const delay=.14+d/3.4+age;
  const source=sea(f,e,local.n+breadth,f.p-local.travel-f.om*delay);
  const height=max(0,source-local.top-.018*(1-f.open));
  return height*local.falls*exp(-d*.089)*(1-ease(32,44,d));
}
function pool(f,e,n,local){
  const d=max(0,local.n-n), fade=ease(f.shore,f.shore+7.5,n);
  if(f.open===1)return mix(f.m,sea(f,e,n),fade);
  const wave=f.open*(sea(f,e,n)-f.m)*mix(.42+.58*exp(-d*.055),1,f.open);
  const pulse=wash(f,e,local,d);
  // A lower trailing trough follows the advancing wave. The shoreward pulse
  // persists as long as a crest cleared the wall, at any mean tide height.
  const wake=d<44 && local.falls ? wash(f,e,local,d,.39*f.s.period):0;
  return f.inside+fade*(wave+(1-f.open)*(chop(f,e,n)+.76*pulse-.26*wake));
}
// Ink streamlines are drawn on the water. Their motion never sets a water height.
function whorl(f,e,n){
  const power=exposure(f,e,n);
  const a=f.ue*e+f.un*n,b=f.un*e-f.ue*n;
  let p=f.gustPhase;
  let lens=.96*sin(b*.094+.76*sin(a*.071+p*.15))+.63*sin(.153*b-.34*p+.5);
  let q=power*(.78*sin(a*.269+.79*p+lens)+.35*sin(.418*a-.187*b+1.15*p)+
      .32*windWave(f,e,n)+.24*sin(a*.136+b*.082+.44*p));
  if(f.echo){
    let r=hypot(n-f.echo.n,e-f.echo.e),age=f.echo.age;
    q+=2.5*cos(r*.91-age*7)*exp(-(((r-age*13)/8)**2)-age*.69);
  }
  return q*f.psy;
}
function polygon(g,points,color,a=1){
  g.beginPath();for(let p of points)g.lineTo(p[0],p[1]);g.closePath();fill(g,color,a)
}
function segment(g,a,b,color,w=1,opacity=1){line(g,...a,...b,color,w,opacity)}
// The section projects the sky onto its south (beach) to north (sea) axis,
// folding east and west into the page. Elevation gets extra room near the horizon.
// The clifftop uses the actual perspective transform of the landscape at infinity.
function skyPositions(bodies,wide){
  let visible=[];
  for(const kind of ['sun','moon']){
    let o=bodies[kind],solar=kind==='sun';
    if(o.alt<=-.833||(!solar&&o.lit<.003))continue;
    const r=wide?(solar?20:17):(solar?36:32);
    const a=toRad(o.az),h=toRad(max(0,o.apparent));
    let x,y,bar;
    if(wide){
      const delta=a-yaw,depth=cos(h)*cos(delta)-tilt*sin(h);
      if(depth<=0)continue;
      x=W/2+focal*sin(delta)*cos(h)/depth;
      y=hz-focal*yScale*sin(h)/depth;
      if(abs(x-W/2)>W/2||y<0)continue;
      bar=hz;
    }else{
      x=W/2+W*.402*cos(h)*cos(a);
      bar=214;
      y=bar-r*ease(0,5,o.apparent)-(bar-54-r)*pow(sin(h),.68)
    }
    y+=r*(1-ease(-.833,-.31,o.alt));
    const clear=ease(-.833,.24,o.alt);
    visible.push({kind,solar,x,y,r,bar,body:o,clear})
  }
  return visible
}
function solarPlate(c,r){
  dot(c,0,0,r,rust);
  c.save();c.beginPath();c.arc(0,0,r,0,TAU);c.clip();
  for(let v=-r;v<=r;v+=2.65)
    line(c,-r,v,r,v+.35,paper,.45+1.05*ease(-.65,1,v/r),.78);
  c.restore()
}
function lunarPlate(c,o,day){
  const {r,body}=o,light='#fffbeb',shade='#244754';
  c.save();c.rotate(body.angle);
  dot(c,0,0,r,shade,1-day*.22);
  c.beginPath();c.arc(0,0,r,0,TAU);c.clip();
  for(let i=-r;i<r;i+=2.9)line(c,-r,i,r,i-.35,paper,.73,.42);
  // The projected terminator is a half ellipse. Its width gives the exact
  // illuminated area, from the thinnest crescent to a full disc.
  c.beginPath();c.arc(0,0,r,-PI/2,PI/2);
  for(let j=0;j<=80;j++){
    const a=PI/2-j*PI/80;
    c.lineTo((1-2*body.lit)*r*cos(a),r*sin(a))
  }
  c.closePath();fill(c,light);c.clip();
  c.rotate(-body.angle);
  const rand=random(1243);
  for(const [a,b,s] of [[-.35,-.29,.24],[.02,-.42,.16],[.31,-.16,.19],[.48,.15,.11],[-.15,.21,.13],[-.48,.02,.15],[.05,.65,.1]]){
    let u=r*a,v=r*b,z=r*s;
    dot(c,u,v,z,ink,.085);
    c.beginPath();c.arc(u,v,z,.2,PI*1.2);stroke(c,ink,.75,.32);
    for(let j=0;j<18;j++){
      const q=TAU*rand(),d=sqrt(rand())*z;
      dot(c,u+d*cos(q),v+d*sin(q),.35+.45*rand(),ink,.33)
    }
  }
  for(let j=0;j<97;j++){
    const a=TAU*rand(),d=r*sqrt(rand());
    dot(c,cos(a)*d,sin(a)*d,.23+rand()*.57,deep,.19+.29*rand())
  }
  c.restore();
  c.beginPath();c.arc(0,0,r,0,TAU);stroke(c,shade,1.45,.95);
}
function printSkyBody(c,o,f,wide){
  const {x,y,r,bar,solar}=o,col=solar?rust:f.day<.55?'#fff6d4':ink;
  c.save();c.beginPath();c.rect(0,0,W,bar);c.clip();c.translate(x,y);
  const count=wide?6:solar?10:7;
  for(let j=0;j<count;j++){
    c.beginPath();
    for(let k=0;k<=148;k++){
      const a=TAU*k/148,bend=sin(3*a+.47*f.t+j*.137)+.52*cos(7*a-.31*f.t+j*.09);
      const R=r+7+j*(wide?3.8:4.63)+bend*(.82+j*.34);
      c.lineTo(cos(a)*R*(1+j*.034),sin(a)*R*(1-j*.012))
    }
    stroke(c,col,j%4?.77:1.15,o.clear*(solar?.49-.021*j:(.38-.025*j)*(1-.42*f.day)))
  }
  const q=random(917);
  for(let i=0;i<48;i++){
    let a=TAU*i/48,b=r+3,l=i%6===0?6:1+2*q();
    line(c,cos(a)*b,sin(a)*b,cos(a)*(b+l),sin(a)*(b+l),col,.88,(solar?.77:.56)*o.clear);
  }
  if(solar)solarPlate(c,r);else lunarPlate(c,o,f.day);
  c.restore()
}
// Each visible body has its own narrow path of glints on the moving water.
function skyTracks(c,f,water){
  for(const o of f.lights){
    const strength=o.clear*f.beam*(o.solar?1:o.body.lit*(1-.91*f.day));
    if(strength<.02)continue;
    const r=random(o.solar?341:892);
    for(let j=0;j<51;j++){
      const u=(j+.4)/51,fan=(24+24*u)*(.64+.38*clamp(f.strength));
      const x=o.x+fan*(r()-.5)*1.6+sin(23*u+f.p*.43)*4.4;
      const len=(3+(.67+.33*cos(f.p*.76+j*1.41))*(7+21*r())*(1-.48*u))*(o.solar?1:.8);
      const alpha=strength*(.4+.5*r())*(.68+.29*sin(j*4.11+f.p*.69))*(1-.51*u);
      const dy=.52*sin(f.p+j),y=water(x,u,len);
      if(y==null)continue;
      line(c,x-len*.6,y,x+len*.6,y+dy,o.solar?paper:'#fffffa',o.solar?2.8:2.25,alpha);
      line(c,x-len*.48,y,x+len*.43,y+dy,o.solar?rust:'#fffef5',1.7,min(.92,alpha*(o.solar?1.55:1.2)))
    }
  }
}
// The front is a perpendicular 3x section. Show a strip of water receding to the
// west behind this plane so each crossing along the length of the wall is visible.
const SX=4,SY=12,shoreX=158,lipY=351,back=46.3;
const U=(e,n)=>shoreX+n*SX+e*1.18,V=(e,z)=>lipY+e*2.973+(lip-z)*SY;
const S=(e,n,z)=>[U(e,n),V(e,z)], toe=U(0,L), outer=U(0,L+breadth);
function bedLevel(n){
  if(n<-30)return 18.16+.11*cos(n*.29);
  if(n<-28)return mix(18.1,6.7,ease(-30,-28,n));
  if(n<-19.45)return 6.70;
  if(n<-18.75)return mix(6.7,4.38,(n+19.45)/.7);
  if(n<-16)return 4.234-(n+16)*.053;
  if(n<=0){let a=clamp(n+16,0,16),i=min(15,floor(a));return retained+mix(bare[i],bare[i+1],a-i)-.774}
  if(n<=L+breadth)return retained-1.98*min(1,n/L);
  return 1.37-1.028*ease(L+breadth,L+8,n)+.03*sin(.46*n);
}
function soil(x){return V(0,bedLevel((x-shoreX)/SX))+.29*sin(x*.73)+.28*cos(.32*x)}
let sectionBase,landscape;
function crossBase(g){
  let r=random(8);
  g.beginPath();g.moveTo(0,H);for(let x=0;x<=W;x++)g.lineTo(x,soil(x));g.lineTo(W,H);g.closePath();
  fill(g,paper);g.save();g.clip();fill(g,sand,.064);
  for(let j=0;j<31;j+=2){
    g.beginPath();
    for(let x=0;x<=W;x+=2){
      let k=j*.293, a=.016*x,b=4.1*sin(a*.69+k)+2.3*cos(a*2.2+.8*k)+1.86*sin(2.87*a-k*.78);
      let delta=(j+1)**1.33*2.71+min(1,j/6)*b+.52*sin(x*.51+k);
      g.lineTo(x,mix(soil(x),lipY+SY*2.4,ease(2,12,j))+delta);
    }
    stroke(g,sand,j%4===0?1.21:.74,.58-.018*j)
  }
  for(let j=0;j<58;j+=2){
    let y=160+4.42*j;g.beginPath();
    for(let x=0;x<55;x++)g.lineTo(x,y+3*cos(.091*x+j*.19)+sin(.5*x+j));
    stroke(g,sand,.87,.51)
  }
  for(let j=0;j<5300;j++){
    let x=W*r(),y=soil(x)+pow(r(),2.25)*201;
    if(j%7===0)line(g,x,y,x+3+r()*6,y-2-r()*4,sand,.74,.49*r());
    else dot(g,x,y,.28+.76*r(),j%2?sand:carbon,r()*.46)
  }
  for(let i=0;i<137;i++){
    let x=W*r(),y=soil(x)+4+r()*14;
    g.beginPath();g.ellipse(x,y,.8+r()*3.4,.35+r()*1.59,r()-.6,0,TAU);fill(g,paper);stroke(g,sand,.78,.83)
  }
  g.restore();g.beginPath();for(let x=0;x<=W;x++)g.lineTo(x,soil(x));stroke(g,carbon,2.35);
  // Seaward wall in the cut plane.
  g.fillStyle=carbon;g.fillRect(toe-1.24,lipY,outer-toe+2.48,2.13*SY+1);
  line(g,toe+.92,lipY+1,toe+.92,lipY+2.1*SY,paper,.55,.76);
  for(let y=lipY+5;y<lipY+25;y+=6.2)line(g,toe,y,outer,y,paper,.69,.73)
  // Paved promenade and safety rail, unconnected to the wall at sea.
  for(let x=47;x<83;x+=15){line(g,x,313,x,299,carbon,1.7);dot(g,x,299,1.6,carbon)}
  for(let dy of [0,6])line(g,46,299+dy,77,299+dy,carbon,1.37);
}
function profileLand(c){
  let r=random(412);
  // Beach slope and the promenade surface retreat behind the front cut.
  for(let j=100;j>=0;j--){
    let e=-back*j/100;
    let v=S(e,0,retained),q=S(e,-18.75,4.38),t=S(e,-19.45,6.7),u=S(e,-28,6.7);
    polygon(c,[[0,H],[0,u[1]],u,t,q,v,[v[0],H]],'#eee5d2');
    if(j%3===0)segment(c,q,v,sand,.78,.58);
    if(j%4===0)segment(c,t,q,carbon,.66,.46);
    if(j%8===0)segment(c,u,t,carbon,1.13,.62);
  }
  for(let i=0;i<670;i++){
    let e=-back*r(),n=-18.7*r();dot(c,...S(e,n,bedLevel(n)),.27+r()*.9,sand,.26+.56*r())
  }
  for(let n of [-28,-19.45,-18.75])segment(c,S(0,n,bedLevel(n)),S(-back,n,bedLevel(n)),carbon,1.6,.92);
  for(let y of [0,6])segment(c,S(0,-19.75,7.85-y/12),S(-back,-19.75,7.85-y/12),carbon,1.5,.94)
  for(let e=0;e>=-back;e-=4){
    segment(c,S(e,-19.75,6.7),S(e,-19.75,7.85),carbon,1.95);
    dot(c,...S(e,-19.75,7.85),1.5,carbon)
  }
  segment(c,S(-21,-19.72,6.7),S(-21,-19.72,8.49),carbon,1.45);
  c.beginPath();c.arc(...S(-21,-19.72,8.39),4.8,0,TAU);stroke(c,rust,2.55);
}
function engravedFace(c,f){
  const r=random(9),local=crest(f,0);
  function front(a,b,inside){
    const surface=x=>{
      let n=(x-shoreX)/SX;
      return V(0,inside&&n<=L?pool(f,0,n,local):sea(f,0,n));
    };
    let base=V(0,inside?f.inside:f.m);
    let yy=[];for(let x=a;x<b+.01;x+=1.25)yy.push([x,surface(x)]);
    yy.push([b,surface(b)]);
    c.save();c.beginPath();for(let q of yy)c.lineTo(...q);
    c.lineTo(b,H);c.lineTo(a,H);c.closePath();fill(c,'#91b2ae');c.clip();
    for(let j=0;j<18;j+=2){
      let z=j/17;
      c.beginPath();
      for(let [x,y] of yy){
        let phase=.112*x-.47*j+f.gustPhase*.76*f.un+.62*sin(x*.047+j*.83+f.p*.35);
        let detail=(.45+1.22*sin(j*.43))*sin(phase)+.58*cos(phase*1.73+f.t);
        c.lineTo(x,mix(y,base,z*.63)+(j+1)*(2.2+j*.038)+detail*f.psy*(inside?mix(exposure(f,0,(x-shoreX)/SX),.6,f.open):.6))
      }
      stroke(c,j%3?ink:deep,j%4?.92:1.29,.68-.24*z)
    }
    for(let i=0;i<185;i++){
      let x=a+r()*(b-a),y=surface(x)+r()*26;line(c,x,y,x+3+4*r(),y+1.3*sin(x*.106+f.p),paper,.88,.62)
    }
    c.restore(); c.beginPath();for(let q of yy)c.lineTo(...q);stroke(c,paper,4.1,.82);stroke(c,deep,2.12)
  }
  if(f.open===1){
    front(U(0,f.shore),W,true);
    if(!sectionBase)sectionBase=makeLayer(crossBase);
    image(c,sectionBase);
    return
  }
  front(U(0,f.shore),toe,true);front(outer,W,false);
  // The crest and any sheet on it are connected at the same position and phase.
  const {rise,mid,exit,top,n}=local;
  let wet=V(0,pool(f,0,n-.58,local));
  const z=(i)=>mix(top+[exit,mid,rise][i],sea(f,0,n+breadth*(i*.5)),f.open);
  const y0=V(0,max(top,z(0))),y1=V(0,max(top,z(1))),y2=V(0,max(top,z(2)));
  let v=[[toe,y0],[(toe+outer)/2,y1],[outer,y2]];
  if(rise+mid+exit>0){
    polygon(c,[...v,[outer,lipY],[toe,lipY]],seaInk);
    c.beginPath();for(let a of v)c.lineTo(...a);stroke(c,deep,1.75);
    if(local.exit>0){
      c.beginPath();c.moveTo(...v[0]);c.quadraticCurveTo(toe-1.9,y0,toe-2.5,wet);
      stroke(c,paper,1.48,local.falls*ease(0,.035,local.exit))
    }
  }
  if(!sectionBase)sectionBase=makeLayer(crossBase);
  image(c,sectionBase)
}
// At high water use a single path, consistent ink and uniform sampling across
// the entire bay. The submerged concrete remains visible in the cut face.
// Draw exposed coping only in a trough that actually falls below it.
function openInk(f,j){
  if(j===84)return .79;
  return (.17+.30*clamp(f.strength))*(.83+.17*cos(.49*j))
}
function joinedRow(c,f,e,j,rows,x0,local){
  const edge=local.n, stride=f.compact?6:4, points=[];
  const steps=Math.ceil((W+3-x0)/(SX*.74));
  const amplitude=pow(max(0,sin(PI*j/rows)),.66)*1.8;
  for(let k=0;k<=steps;k++){
    let x=mix(x0,W+3,k/steps),n=(x-shoreX-e*1.18)/SX;
    const z=n<edge?pool(f,e,n,local):sea(f,e,n);
    let offset=amplitude*ease(f.shore,f.shore+12,n)*whorl(f,e,n);
    points.push([x,V(e,z)+offset])
  }
  c.beginPath();for(let p of points)c.lineTo(...p);
  c.lineTo(W+3,H);c.lineTo(x0,H);c.closePath();fill(c,'#d6e4dc');
  if(j>0&&(j%stride===0||j===rows)){
    c.beginPath();for(let p of points)c.lineTo(...p);
    stroke(c,deep,j%(3*stride)===0?1.61:1.18,openInk(f,j));
    for(let k=1;k<steps;k++){
      const [x,y]=points[k];
      if(y<points[k-1][1]&&y<points[k+1][1]&&
         .6*sin(.74*e+.042*x+f.p*.41)+.65*sin(e*1.38+.9*f.p+x*.034)>.5)
        line(c,x-2,y+.52,x+2,y,paper,1.38,.32+.54*clamp(f.strength))
    }
  }
  // Wind-ruffled highlights extend right across the joined surface.
  if(j>0&&j<rows&&f.wind>.1&&j%2===0){
    for(let k=1+(j%3);k<steps-1;k+=3){
      const [x,y]=points[k],n=(x-shoreX-e*1.18)/SX;
      const power=exposure(f,e,n)*patch(f,e,n);
      const tilt=windWave(f,e,n),strength=clamp(power*ease(.1,.92,tilt)*1.5);
      if(strength<.03)continue;
      const dx=1.55+1.23*sin(.461*x+1.25*j+.52*f.gustPhase);
      const dy=(points[k+1][1]-points[k-1][1])*.152*dx;
      line(c,x-dx,y-dy+.48,x+dx,y+dy+.48,deep,1.0,.54*strength);
      const light=ease(.06,.98,cos(2.37*j+.56*x+3.29*f.gustPhase+tilt));
      line(c,x-dx*.63,y-dy*.63-.25,x+dx*.63,y+dy*.63-.25,paper,1.07,f.sheen*strength*(.24+light));
    }
  }
  const z=sea(f,e,edge+breadth*.5);
  if(z<local.top)segment(c,S(e,edge,local.top),S(e,edge+breadth,local.top),carbon,1.8,ease(0,.065,local.top-z))
}
function section(c,f){
  const h=V(-back,3.5);air(c,f,h+22,false);
  if(!landscape)landscape=makeLayer(profileLand);image(c,landscape);
  // The slant of the wall follows the easting of the mapped outer wall.
  const rows=84, cols=229, tonal=shelteredInk(f);
  let arrival=[];
  // Front slices stop at the waterline on the beach, including the high-water swash.
  c.save();c.beginPath();c.moveTo(W,0);c.lineTo(U(-back,f.shore)-2,0);
  for(let j=rows;j>=0;j--){
    let e=-back*j/rows;
    c.lineTo(U(e,f.shore+.19*cos(.49*e+.52*f.p)),V(e,f.inside)-.3)
  }
  c.lineTo(U(0,f.shore),H);c.lineTo(W,H);c.closePath();c.clip();
  for(let j=rows;j>=0;j--){
    let e=-back*j/rows, local=crest(f,e),n=local.n;
    const front=U(e,n),end=U(e,n+breadth),z=local.top;
    const behind=V(e,pool(f,e,n,local)),ext=V(e,local.z);

    let x0=U(e,f.shore+.19*cos(.49*e+.52*f.p)),inside=[];
    if(f.open===1){joinedRow(c,f,e,j,rows,x0,local);continue}
    // The linework undulates on the plane of the water. We taper this displacement
    // to zero along the cut plane, the sand, and the wall itself.
    let warp=pow(max(0,sin(PI*j/rows)),.66)*7.6;
    c.beginPath();c.moveTo(x0,H);
    for(let i=0;i<=cols;i++){
      let a=mix(f.shore,n,i/cols),x=U(e,a),d=n-a;
      let w=warp*mix(1.02*ease(0,7,d),1.8/7.6,f.open)*ease(f.shore,f.shore+8,a)*whorl(f,e,a);
      const along=f.ue*e+f.un*a,cross=f.un*e-f.ue*a;
      const grain=.69*sin(1.59*along+.47*cross+2.23*f.gustPhase+.68*sin(.19*cross-.32*f.t))
                 +.43*cos(1.03*along+.245*cross+1.89*f.gustPhase+sin(.29*cross));
      w+=warp*.30*(1-f.open)*ease(0,6,d)*ease(f.shore,f.shore+7,a)*exposure(f,e,a)*grain;
      let y=V(e,pool(f,e,a,local))+w;inside.push(y);
      c.lineTo(i?x:x0,y)
    }
    c.lineTo(front,H);c.closePath();fill(c,'#e0e9dc');if(f.open>.001)fill(c,'#d6e4dc',f.open);
    // The seaward waves meet the local outer face, with no independent spray source.
    let marine=[];c.beginPath();c.moveTo(end,H);
    for(let i=0;i<=104;i++){
      let a=n+breadth+i*.91,y=V(e,sea(f,e,a));
      if(f.open>0)y+=warp*f.open*1.8/7.6*whorl(f,e,a);
      marine.push(y);c.lineTo(U(e,a),y)
    }
    c.lineTo(W+3,H);c.closePath();fill(c,'#c3d8d2');if(f.open>.001)fill(c,'#d6e4dc',f.open);
    let innerY=V(e,z+local.exit),midY=V(e,z+local.mid),outerY=V(e,z+local.rise);
    let wet=local.rise+local.mid+local.exit;
    if(f.open>.001){
      const y=V(e,sea(f,e,n+breadth*.5));
      innerY=mix(innerY,behind,f.open);midY=mix(midY,y,f.open);outerY=mix(outerY,ext,f.open);
    }
    let left=V(e,z);

    polygon(c,[[front-.65,left],[end+.55,left],[end+.55,H],[front-.65,H]],carbon);
    if(!wet)line(c,front+.3,left,end-.2,left,'#959776',2.7,.87);
    if(wet>.001)polygon(c,[[front-.5,innerY],[(front+end)/2,midY],[end+.5,outerY],[end+.5,left+2],[front-.5,left+2]],'#d8e3d9');
    if(j>0){
      // Sparse contours. Opacity and the spacing of broken dashes reveal shelter.
      const stride=f.compact?6:4;
      if(j%stride===0||j===rows){
        for(let i=0;i<cols;i+=6){
          let endi=min(i+6,cols),a=mix(f.shore,n,(i+endi)/(2*cols)),power=exposure(f,e,a);
          const signal=clamp(power+.32*f.open);
          let alpha=(j===rows?.78:(.10+.52*signal)*(.68+.31*sin(i*.087+j*.79)));
          c.beginPath();
          for(let k=i;k<=endi;k++)c.lineTo(mix(x0,front,k/cols),inside[k]);
          const contrast=tonal&&j!==rows?mix(1,rippleInk(f,e,a,power),tonal):1;
          alpha*=.45+.55*contrast;
          const grit=(1-f.open)*clamp(power*1.7*contrast)*(j===rows?0:1);
          const glint=sin(.39*i+.79*j+.75*f.gustPhase+sin(.16*i+1.3*j));
          alpha*=1-grit*(.14+.24*glint);
          stroke(c,deep,(j%(stride*3)?1.18:1.67)*(1-.16*grit),mix(alpha,openInk(f,j),f.open));
          if(grit>.01&&glint>.1){
            const u=min(i+2,endi);
            line(c,mix(x0,front,i/cols),inside[i]-1.1,mix(x0,front,u/cols),inside[u]-1.1,
              paper,1.25,grit*(glint-.1)*.74);
          }
          // Follow the surface between sampled points without displacing it.
          if(tonal && grit>.06 && i+6<cols && a>f.shore+5 && a<n-4){
            const slope=windWave(f,e,a), tint=tonal*grit;
            const u=2+.93*slope+.33*sin(.81*i+1.38*j+.88*f.gustPhase),k=i+floor(u);
            const x=mix(x0,front,(i+u)/cols),y=mix(inside[k],inside[k+1],u-floor(u));
            const dx=1.48+.51*sin(.246*i+1.33*j+.67*f.gustPhase);
            line(c,x-dx,y+.62,x+dx,y+.43,ink,1.09,tint*(.24+.15*slope));
            line(c,x-dx*.8,y-.41,x+dx*.63,y-.66,paper,.89,tint*(.43+.25*slope)*f.sheen);
          }
          // Same diffuse highlights in the section. Keep the cut face and wall dry.
          if(f.sheen*grit>.04 && i+5<cols && a>f.shore+5 && a<n-5){
            const slope=sin(71.27*i+19.33*j),p=f.gustPhase;
            const phi=1.17*i+4.61*j+(5.2+1.05*slope)*p+.71*glint;
            for(let part=0;part<2;part++){
              const phase=phi+part*(2.87+1.14*p+.64*glint);
              const light=ease(.10,.99,cos(phase))*grit*f.sheen*(.69+.31*glint);
              if(light<.025)continue;
              const h=i+1+part*2+round(slope),u=.5+.42*sin(phase);
              const x=mix(x0,front,(h+u)/cols),y=mix(inside[h],inside[h+1],u);
              const dx=1.08+.31*slope-.17*part,dy=(inside[h+1]-inside[h])*.28;
              line(c,x-dx,y-dy,x+dx,y+dy,'#fffff6',1.01,min(1,light*1.41));
            }
          }
        }
        c.beginPath();for(let i=0;i<=104;i++)c.lineTo(end+i*.91*SX,marine[i]);
        stroke(c,deep,j%(3*stride)===0?1.58:1.22,mix(j===rows?.86:.25+.48*clamp(f.strength),openInk(f,j),f.open));
      }
      for(let i=1;i<104;i++)if(marine[i]<marine[i-1]&&marine[i]<marine[i+1]&&.6*sin(e*.74+i*.13+f.p*.41)+.65*sin(e*1.38+.9*f.p+i*.082)>.44){
        let x=end+i*.91*SX;line(c,x-2,marine[i]+.52,x+2,marine[i],paper,1.38,.32+.57*clamp(f.strength))
      }
      let roof=1-ease(.004,.095,wet);
      line(c,front,left,end,left,paper,.73,roof*.78);
      if(wet>.01&&j%stride===0){
        c.beginPath();c.moveTo(front,innerY);c.lineTo((front+end)/2,midY);c.lineTo(end,outerY);
        stroke(c,deep,1.18,.64)
      }
    }
    arrival.push({e,local,front,end,behind,ext,innerY,midY,outerY,roof:left});
  }
  skyTracks(c,f,(x,y,len)=>{
    let e=-back*(1-y),n=(x-shoreX-e*1.18)/SX;
    const margin=len*.6/SX+.45;
    if(n<f.shore+margin)return null;
    if(f.open<1&&n>seaward(e)-margin&&n<seaward(e)+breadth+margin)return null;
    if(n<seaward(e))return V(e,pool(f,e,n,crest(f,e)));
    return V(e,sea(f,e,n));
  });
  windMarks(c,f,0);
  // A thin film spilling over the inner edge, moving froth and its short wake.
  // All generated from the same local, delayed wave head as the wet coping.
  for(let j=0;j<arrival.length;j++){
    let a=arrival[j],l=a.local, strength=l.strength, tail=l.trace;
    let flight=ease(.002,.16,l.exit)*l.falls;
    if(l.rise+l.mid+l.exit<.002&&j<arrival.length-1){
      const b=arrival[j+1];
      segment(c,[a.front-.66,a.roof],[b.front-.66,b.roof],carbon,2.85,.95);
      segment(c,[a.front+1.4,a.roof],[b.front+1.4,b.roof],'#647558',2.38,.94);
      segment(c,[a.end+.08,a.roof],[b.end+.08,b.roof],carbon,2.03,.92);
    }
    if(flight>.005){
      const land=a.front-.64-2.6*flight, y=a.behind;
      c.beginPath();c.moveTo(a.front+1,a.innerY);
      c.quadraticCurveTo(land,a.innerY+.28,land-.42,y+.3);
      stroke(c,deep,2.36,flight*.85);stroke(c,paper,1.36,flight)
    }
    let foam=.92*strength+.64*tail;
    if(foam<.01)continue;
    for(let k=0;k<3;k++){
      let u=(f.t*(1.47+.22*k)+j*.713+k*.413)%1;
      let x=a.front-1.9-u*(4+k*2.12)*foam;
      let y=a.behind-(1.28+k*.78)*4*u*(1-u)*foam;
      dot(c,x,y,1.77+(j%3)*.19,paper,foam);dot(c,x-.6,y+.12,.6,ink,foam*.74)
    }
  }
  // A short breaking line rolls shoreward from the point where the sheet hits.
  // It is advected from the past wave head, so a trough leaves a decaying wake.
  if(f.open<.96){
    for(let j=1;j<arrival.length;j++){
      let {e,local:l,front}=arrival[j];
      if(l.falls<.001)continue;
      for(let i=1;i<16;i++){
        let d=i*.51;
        let w=ease(.004,.125,wash(f,e,l,d))*exp(-.23*d);
        if(w<.035)continue;
        const x=front-1.6-d*SX,y=V(e,pool(f,e,l.n-d,l));
        line(c,x-1.37,y+.86*sin(1.42*d+2.7*j),x+.51,y-.32,deep,2.5,w*.71);
        line(c,x-1.47,y-.66,x+1.17,y-.31,paper,2.26,w);
      }
    }
  }
  c.restore();
  engravedFace(c,f);
  sectionFittings(c,f);
}
// Directional crestlets start just inside the upwind boundary and travel downwind.
// The thin wave marks are an optical cue rather than a height scale.
function windMarks(c,f,v){
  if(!f.wind||f.open===1)return;
  const r=random(772);
  const project=v?P:S;
  for(let i=0;i<(v?410:203);i++){
    let x=r(),y=r(),life=2.1+r()*2.5,step=(f.t/life+r())%1;
    let e=(v?-76:-back)+(v?168:back)*x-(step-.5)*life*(.76+.106*f.wind)*f.ue;
    let n=y*171-(step-.5)*life*(.76+.106*f.wind)*f.un;
    let span=.44+.94*r(),len=span*(.57+.43*sin(PI*step));
    if(n<4||n>seaward(e)-3||e<west(n)+3||e>east(n)-3||(!v&&(e<-back+2||e>-2.6)))continue;
    let power=exposure(f,e,n),alpha=ease(.05,1.17,power)*sin(PI*step);
    if(alpha<.03)continue;
    let z=f.inside+.09*windWave(f,e,n)*power;
    let b=project(e-len*f.un,n+len*f.ue,z),d=project(e+len*f.un,n-len*f.ue,z);
    let m=project(e,n,z+.062);
    c.beginPath();c.moveTo(...b);c.quadraticCurveTo(...m,...d);
    stroke(c,i%3?paper:deep,i%3?1.96:1.24,alpha*.69*(1-f.open))
  }
}
function basket(g,x,bottom,height,w,side){
  let y=bottom-height,k=w/10;
  g.save();g.translate(x,y);
  line(g,0,height,0,0,paper,3.6*k,.88);
  line(g,0,height,0,0,carbon,2.16*k);
  for(let j=0;j<5;j++){
    let dy=height/5;
    line(g,0,dy*j+.4*k,0,dy*(j+1)-.4*k,j%2===0?rust:paper,1.58*k)
  }
  polygon(g,[[-w*.51,-w*.73],[w*.51,-w*.73],[w*.29,0],[-w*.29,0]],paper,.96);
  for(let j=-2;j<=2;j++){
    line(g,w*j*.253,-w*.73,w*j*.146,0,side?rust:deep,1.04*k)
  }
  for(let h of [0,.36,.73]){
    let size=w*(.31+.28*h);
    line(g,-size,-w*h,size,-w*h,carbon,1.26*k)
  }
  g.beginPath();g.ellipse(0,-w*.73,w*.52,1.09*k,0,0,TAU);stroke(g,side?rust:deep,1.16*k);
  g.restore()
}
function notice(g,x,base,h,w){
  const y=base-h;
  line(g,x,base,x,y,deep,max(1.64,w*.143));line(g,x-.48,base,x-.48,y,paper,.59,.83);
  g.save();g.translate(x,y);g.rotate(-.029);
  g.fillStyle=paper;g.fillRect(-w/2,-w*.58,w,w*1.16);
  g.beginPath();g.rect(-w/2,-w*.58,w,w*1.16);stroke(g,carbon,max(.88,w*.068));
  g.fillStyle=rust;g.fillRect(-w*.43,-w*.49,w*.86,w*.21);
  polygon(g,[[-w*.36,w*.11],[-w*.235,-w*.17],[-w*.105,w*.11]],'#c48620');
  line(g,-w*.04,-w*.036,w*.36,-w*.036,carbon,max(.67,w*.067));
  line(g,-w*.36,w*.23,w*.37,w*.23,rust,max(1,w*.128));
  line(g,-w*.36,w*.415,w*.36,w*.415,deep,.8);
  g.restore()
}
function ladder(g,x,y,unit,dir,exposed=0){
  g.save();g.translate(x,y);g.scale(dir*unit,unit);
  for(let x0 of [-4,3.5]){
    g.beginPath();g.moveTo(x0+4,0);g.lineTo(x0+4,-6.6);g.bezierCurveTo(x0+3.8,-12.6,x0-2,-12.7,x0-2,-6.4);g.lineTo(x0-2,1+exposed);
    stroke(g,paper,3.5,.94);stroke(g,deep,1.63)
  }
  for(let y=1.8;y<exposed+.5;y+=3.05)line(g,-6,y,1.5,y,deep,1.52,.84);
  g.restore()
}
function sectionFittings(c,f){
  // A single western corner, one escape ladder and the central warning.
  // Fix each fitting to the concrete. Vary only the visible length as
  // individual waves pass, keeping the top of the pole at a fixed height.
  const base=e=>max(lip,mix(f.inside,sea(f,e,seaward(e)+.45),f.open));
  const point=e=>S(e,seaward(e)+.45,base(e));
  basket(c,...point(-46.1),max(0,12*(lip+3.68-base(-46.1))),10.2,1);
  let rail=point(-39.3),railTop=V(-39.3,lip+1.08);
  if(rail[1]>railTop){
    c.save();c.beginPath();c.rect(rail[0]-20,railTop-5,40,rail[1]-railTop+6+1.4*(1-f.open));c.clip();
    ladder(c,rail[0],V(-39.3,lip),1.19,-1,1.3*(1-f.open));
    c.restore()
  }
  if(f.open===1){
    const [x,y]=point(-4.3);
    line(c,x,y,x,V(-4.3,lip),deep,1.32,.46);
    line(c,x-4,y+.21,x+3.8,y-.08,paper,1.2,.87);
    line(c,x-2.8,y+1.14,x+3.3,y+1.08,deep,.68,.62);
  }
  notice(c,...point(-4.3),12*(lip+2.06-base(-4.3)),9.25)
}

// EA DTM (2022 composite), OGL v3.0. BNG 3 m samples for exposed reefs.
const reefs=[50,50,49,50,51,50,51,50,49,49,48,45,48,66,65,65,65,66,65,66,65,66,66,65,65,65,66,65,65,65,65,66,65,65,66,65,65,66,66,65,65,65,65,66,66,65,65,66,65,65,65,66,65,65,65,66,66,65,65,66,65,65,65,65,65,65,65,65,58,49,49,49,51,52,51,50,51,54,49,49,48,49,49,49,50,49,48,49,48,44,43,68,66,65,66,66,65,65,66,65,66,65,66,66,65,66,65,65,65,66,65,65,65,65,66,66,66,66,66,65,66,66,66,65,65,66,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,62,61,47,48,48,51,52,51,50,51,52,48,48,48,48,48,47,48,47,47,48,47,43,41,69,65,65,65,66,66,65,65,65,65,66,65,66,65,65,66,66,66,65,66,65,65,65,65,65,65,65,65,65,65,66,66,65,65,66,65,65,65,66,65,65,66,65,65,65,65,66,65,65,65,65,65,65,65,66,60,47,51,51,51,52,52,52,51,52,48,48,46,47,46,47,46,46,46,46,46,43,41,68,65,65,66,66,65,65,65,65,66,65,65,66,65,65,65,66,66,66,66,65,65,65,65,66,65,65,66,65,66,66,65,65,65,65,65,66,65,65,65,65,65,66,66,66,65,65,65,65,65,65,65,65,64,62,47,48,51,51,52,52,53,52,52,53,47,46,46,46,45,45,44,44,44,44,44,43,40,69,65,65,65,66,66,66,66,65,65,65,66,66,66,65,65,66,65,65,66,65,65,65,65,65,65,65,65,65,65,66,66,66,65,65,66,65,65,66,66,66,65,65,65,66,66,65,65,65,65,66,65,65,65,56,46,48,50,50,51,52,52,51,52,51,45,45,44,44,44,44,43,44,43,42,43,42,39,53,66,65,65,66,66,66,65,65,65,66,66,65,65,66,65,66,66,65,65,65,65,65,65,65,65,65,65,65,65,65,66,65,66,65,65,65,65,65,66,65,65,65,65,65,65,66,66,65,65,65,65,65,59,47,46,50,52,52,52,52,51,51,51,51,44,43,44,43,42,41,42,42,41,41,41,42,38,38,67,65,66,66,65,66,65,66,66,65,66,66,65,66,66,66,66,66,66,65,65,65,65,65,65,65,66,66,65,66,65,65,66,66,66,65,65,66,66,65,65,66,66,66,66,65,66,65,65,65,65,65,54,46,47,51,53,52,53,53,51,51,50,49,43,44,44,43,41,42,42,42,42,41,40,42,38,37,68,65,65,65,65,66,65,65,66,66,66,65,66,66,65,66,66,66,65,66,65,65,65,65,66,65,66,66,66,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,51,46,45,51,53,53,52,50,51,50,50,49,45,44,44,43,40,42,42,42,42,42,39,38,37,36,70,65,65,65,65,65,66,65,65,65,65,66,65,65,65,66,65,66,65,65,65,65,65,65,65,65,65,66,66,65,66,65,65,65,66,65,65,66,65,65,65,65,65,65,66,65,66,65,65,65,65,65,45,45,45,46,48,51,51,50,50,49,49,48,45,44,41,41,41,41,41,40,41,39,38,38,37,35,69,65,65,66,65,66,66,65,65,66,65,65,66,65,65,65,66,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,66,65,66,65,66,65,65,65,54,46,45,44,48,49,49,50,50,49,49,47,47,43,43,43,41,41,38,39,40,39,37,38,37,36,35,69,65,65,65,65,66,65,66,65,65,66,65,66,65,65,66,66,66,65,66,65,66,65,66,66,66,65,65,65,66,65,65,65,66,65,65,65,65,65,65,65,66,66,65,66,66,65,65,65,65,65,49,47,45,44,49,50,49,50,51,49,47,48,48,42,44,44,42,39,37,37,37,37,36,36,36,35,34,69,66,65,65,66,66,65,65,66,65,65,65,65,66,65,66,65,66,66,65,65,65,66,65,66,66,66,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,66,65,65,65,64,57,44,45,45,43,48,50,51,50,50,50,48,48,47,43,43,44,42,39,38,36,36,36,35,36,36,35,34,53,66,65,65,65,66,65,66,66,65,66,65,66,66,65,65,65,65,65,65,65,65,66,65,66,66,66,65,65,65,65,65,65,65,65,66,66,65,65,65,65,65,65,65,65,65,66,66,65,65,60,44,45,44,43,47,48,50,49,50,50,50,47,49,42,44,45,44,38,37,36,36,36,38,40,40,36,33,32,67,66,65,66,66,66,65,65,65,65,66,65,65,65,66,66,65,65,65,66,65,65,65,66,66,65,65,65,65,65,66,66,66,65,65,65,66,65,65,65,65,65,65,66,66,66,65,66,69,43,44,45,46,42,46,49,49,48,50,50,49,48,47,41,45,43,42,39,38,37,39,41,41,41,40,35,32,32,67,66,65,66,66,66,66,65,65,65,65,66,66,65,65,66,65,65,65,66,65,65,65,65,66,65,66,66,65,65,65,66,66,65,65,65,66,65,65,65,65,65,65,65,66,65,65,67,69,42,43,47,46,42,44,48,48,49,49,49,48,47,47,41,41,42,42,42,41,42,40,43,42,41,36,33,31,31,68,65,65,66,65,65,65,65,66,66,66,66,65,66,65,65,66,65,66,66,65,65,65,65,65,66,65,65,65,65,66,66,65,65,66,65,65,65,65,66,66,65,65,66,65,65,66,68,56,42,45,46,45,42,42,46,49,49,48,48,48,48,48,41,41,41,42,43,42,39,40,42,41,39,32,31,31,30,68,66,65,66,66,66,65,65,65,65,65,65,66,66,66,65,65,65,65,65,65,65,65,66,65,65,65,66,65,65,65,65,65,66,65,65,65,65,66,65,65,65,65,65,65,65,67,69,42,43,46,45,42,41,41,43,44,47,48,48,49,48,47,40,41,42,42,41,38,38,37,37,39,33,31,33,30,29,62,66,66,66,65,66,65,66,66,65,65,65,65,65,66,65,65,66,66,65,66,65,65,66,65,65,65,65,66,65,66,66,65,65,65,66,65,65,65,65,65,65,65,65,65,65,67,70,42,43,45,44,42,41,40,43,44,47,48,47,48,47,48,40,40,43,41,41,39,36,35,34,34,34,36,32,29,29,34,66,66,65,66,65,65,65,66,65,65,66,65,65,66,65,65,66,66,65,66,65,65,66,65,65,65,66,65,66,65,66,65,65,65,66,65,66,65,65,65,65,65,65,66,65,68,53,40,43,45,44,44,41,40,43,45,47,45,46,47,46,47,39,38,40,41,39,38,36,34,34,34,36,36,32,28,28,29,68,65,66,65,65,65,65,65,65,66,66,65,66,65,65,65,66,66,65,66,65,65,66,66,65,65,65,65,65,65,66,65,65,65,65,65,65,65,66,66,65,65,65,65,66,70,40,40,44,46,46,46,40,39,42,45,46,46,44,45,45,44,39,39,37,40,37,37,34,34,34,37,38,37,32,29,28,27,68,66,65,66,65,65,65,65,65,66,65,66,66,65,66,66,65,65,65,65,65,65,65,65,65,65,66,65,65,65,66,65,65,65,66,66,65,65,65,65,65,65,65,66,67,70,39,42,48,47,48,45,39,39,43,44,45,46,45,44,43,43,36,36,36,39,38,36,35,37,35,38,36,34,31,27,27,27,68,65,65,65,66,66,66,66,65,65,65,65,65,66,66,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,66,65,65,65,65,65,65,65,65,66,69,38,39,42,46,47,47,42,40,38,44,45,46,46,44,44,43,43,35,36,35,38,36,36,39,37,35,35,36,32,30,29,27,26,69,65,65,66,65,66,65,66,66,66,66,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,66,66,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,67,69,38,41,42,45,48,47,43,38,37,43,45,47,44,44,43,43,43,35,35,34,34,36,39,39,39,36,34,34,32,33,33,31,26,38,66,66,65,66,66,66,65,65,65,65,66,65,65,66,65,65,65,66,66,65,66,66,66,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,66,67,57,37,41,40,46,47,45,42,38,37,41,43,45,43,44,44,43,42,34,34,34,35,37,37,40,39,36,34,32,33,33,33,32,25,39,68,65,66,66,66,66,65,65,66,66,65,65,65,65,65,66,65,65,65,65,65,65,66,66,65,65,66,66,65,66,65,65,65,65,65,65,65,65,65,65,66,66,69,35,35,40,40,44,46,45,39,37,37,40,40,42,44,45,43,44,42,34,34,34,34,35,36,35,36,33,34,32,32,33,32,28,25,25,66,65,65,66,65,65,65,65,66,65,66,65,65,65,65,66,65,66,65,66,65,65,66,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,67,64,34,37,41,42,39,41,42,39,37,37,39,41,43,43,45,43,44,43,34,33,33,32,34,35,34,35,33,34,33,31,31,30,30,26,25,67,66,65,66,66,65,65,65,65,66,65,65,65,65,66,65,65,65,65,65,65,65,66,66,65,65,65,66,65,66,65,65,65,65,65,65,65,65,65,65,66,69,52,34,38,39,38,38,41,43,37,36,37,38,43,44,44,44,44,44,43,32,32,32,31,32,35,35,33,31,32,31,27,29,30,31,28,24,69,66,65,65,65,65,65,65,65,65,66,65,65,65,66,66,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,67,70,34,34,37,40,41,38,40,39,36,36,40,40,44,43,45,45,44,44,42,31,30,31,31,32,32,33,32,29,28,27,26,28,29,29,27,23,55,66,65,65,65,65,66,66,66,65,66,66,66,66,66,65,65,65,65,65,65,65,65,65,65,65,65,65,66,66,65,65,65,65,65,65,65,65,65,65,68,65,33,36,39,40,44,41,39,36,36,36,40,42,42,44,44,44,45,44,42,32,29,30,30,30,30,30,30,27,26,25,27,26,28,25,25,23,59,66,65,65,66,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,65,66,70,33,33,37,40,41,44,38,36,36,38,36,40,43,43,44,44,45,45,45,42,31,29,29,29,27,28,28,29,28,26,25,26,25,26,26,25,22,25,67,65,66,65,66,65,65,65,66,65,65,66,65,66,65,65,65,66,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,67,70,31,32,37,39,38,41,37,36,39,38,35,40,43,43,44,44,44,45,44,43,30,30,27,28,27,27,28,28,27,27,25,26,25,26,26,24,22,21,69,65,65,65,66,65,66,66,65,65,65,65,65,66,65,65,66,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,69,54,30,34,37,37,40,37,37,36,38,38,35,41,43,43,43,43,44,44,43,44,29,29,26,26,26,27,26,27,27,27,25,25,25,24,25,23,22,21,69,66,66,65,65,66,66,66,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,66,66,65,66,65,66,65,65,65,65,65,65,65,65,67,69,30,29,35,36,38,39,40,42,37,38,38,35,39,43,44,44,43,43,43,42,41,29,30,26,25,25,25,24,25,27,26,24,24,24,23,24,24,21,21,69,66,66,65,66,65,65,65,65,65,65,65,65,65,65,66,65,65,65,66,65,65,66,66,65,66,65,65,65,65,65,65,65,65,65,65,65,68,69,29,29,34,35,36,40,43,42,37,39,38,35,39,41,43,43,44,44,43,42,41,30,29,25,25,25,25,24,25,25,26,24,23,24,23,24,25,21,20,69,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,69,45,27,30,34,30,36,39,42,42,36,37,37,35,38,39,41,43,43,42,42,42,40,36,33,29,25,24,23,23,24,24,25,25,23,23,22,24,24,21,19,57,66,65,66,65,65,65,65,65,65,65,65,65,66,65,66,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,66,69,35,27,31,29,28,33,38,41,42,35,38,38,34,36,38,42,45,42,43,45,41,40,36,31,29,28,24,23,22,23,24,26,26,22,22,20,23,23,20,18,26,68,65,66,65,65,65,66,65,65,65,65,65,66,65,66,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,66,68,60,27,28,29,28,29,32,38,40,42,34,37,36,34,36,38,41,42,42,43,43,42,40,35,33,29,28,26,24,22,20,24,25,25,23,19,19,21,21,18,18,22,69,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,69,36,26,29,29,28,31,34,40,42,38,34,36,34,34,34,37,40,40,42,42,40,41,41,34,36,29,28,29,26,20,19,23,24,25,22,18,18,18,19,18,18,20,68,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,66,65,65,67,69,26,26,28,28,29,31,37,40,39,37,34,35,34,35,33,35,39,40,41,41,41,44,40,32,36,31,26,25,20,18,18,22,23,23,23,18,17,18,18,17,17,20,69,66,65,65,65,65,66,66,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,68,55,23,27,28,28,29,34,36,38,37,36,34,34,34,36,33,34,36,40,39,40,42,41,40,35,35,34,22,22,21,20,18,19,19,20,19,17,17,19,18,17,17,18,69,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,66,65,65,65,65,65,65,66,69,24,23,26,29,29,28,34,34,34,33,34,34,34,33,37,32,32,37,40,40,40,40,41,40,31,35,34,21,20,18,18,17,17,17,17,17,17,17,18,17,18,17,16,43,66,65,65,65,65,65,65,66,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,68,56,23,23,26,29,29,28,34,35,35,34,34,33,33,34,34,33,32,37,40,39,41,40,40,40,24,32,26,17,17,17,16,17,18,20,20,19,18,18,20,22,21,20,14,14,69,65,65,66,66,65,65,65,53,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,65,69,22,23,25,26,28,30,30,33,34,34,34,33,33,34,34,34,33,32,37,39,39,40,39,39,40,19,20,18,16,17,16,17,17,19,20,20,21,19,19,21,22,19,18,15,14,25,69,69,69,69,69,65,53,53,61,66,67,66,66,67,65,65,65,66,66,66,66,65,65,65,65,65,65,65,65,65,67,70,14,21,26,27,28,29,30,31,31,32,33,34,34,34,33,34,37,32,37,37,39,39,40,40,42,20,23,19,22,18,17,18,17,19,21,21,21,19,19,18,18,18,19,16,14,13,14,13,13,12,17,49,49,47,56,69,69,69,68,69,69,68,69,69,66,65,65,66,65,65,65,65,65,65,65,66,69,55,14,18,25,27,28,29,29,30,31,32,33,33,33,33,34,36,37,32,32,33,38,42,40,40,44,27,27,23,24,23,22,19,18,20,21,24,23,20,17,17,23,23,21,18,15,14,12,11,10,10,14,9,9,9,10,10,9,8,7,9,15,30,40,69,69,69,70,70,70,69,69,68,67,66,67,66,70,13,15,19,24,28,28,29,27,28,30,31,33,33,33,34,35,35,35,32,32,34,39,42,43,40,44,30,26,25,24,27,26,24,19,20,24,26,23,20,17,21,26,24,21,19,15,15,12,10,10,10,10,9,8,8,8,8,8,8,7,6,9,8,8,7,7,9,10,10,10,12,13,17,51,69,69,59,21,12,14,19,23,29,31,29,27,26,28,31,32,33,33,34,34,35,34,32,36,39,41,44,44,40,44,27,28,28,28,29,28,27,25,20,21,24,23,18,19,18,27,25,22,20,16,14,12,11,11,11,10,11,10,10,9,8,8,7,6,6,6,6,6,8,8,8,8,8,8,8,8,8,8,8,10,10,11,13,17,18,24,31,31,29,27,25,28,30,31,33,33,34,35,34,36,37,35,40,39,43,42,43,44,26,27,26,26,29,28,28,25,17,19,22,18,18,22,19,27,27,25,23,17,14,13,11,10,11,12,13,11,12,11,8,8,8,7,8,6,6,6,8,8,8,8,7,8,7,8,7,9,9,9,10,13,15,18,19,27,30,30,29,27,25,27,31,31,32,33,35,34,34,37,37,34,39,39,40,40,43,41,27,26,26,26,30,28,26,23,17,18,20,18,19,19,23,27,26,26,24,16,14,17,14,13,12,13,12,11,13,10,9,8,9,8,9,8,7,8,8,7,7,9,7,8,10,8,9,11,14,10,11,14,16,19,19,28,29,28,27,26,25,28,29,30,30,32,35,34,34,36,33,33,40,40,40,39,43,41,25,26,26,26,32,28,24,19,16,16,17,19,18,18,20,25,25,26,23,15,15,18,14,14,12,12,10,10,12,10,9,8,8,7,7,8,7,8,7,8,7,8,8,7,10,8,11,12,13,12,11,14,17,20,19,24,27,27,26,25,25,28,29,30,31,32,34,34,34,36,30,35,38,40,38,40,41,42,26,26,24,22,26,25,22,18,15,14,16,18,17,18,19,24,25,22,18,15,15,16,13,15,12,10,10,10,11,9,7,8,7,6,8,8,8,8,8,7,8,7,8,8,9,9,10,12,14,13,11,13,15,20,19,24,25,26,26,26,24,28,28,30,30,31,34,34,34,34,29,35,36,40,39,40,41,43,24,24,22,19,22,19,17,16,14,16,16,18,17,18,18,20,23,19,17,15,15,17,12,13,10,10,11,9,8,8,7,6,6,6,9,9,8,8,8,8,8,7,8,8,10,10,12,12,14,13,10,12,14,20,20,21,23,28,29,26,25,30,29,30,30,32,34,33,34,34,29,34,36,40,37,39,39,41,24,24,21,16,16,16,16,16,15,16,16,18,17,18,17,17,19,18,17,15,15,16,13,14,9,10,10,9,9,7,6,6,7,6,9,7,7,7,7,7,8,7,8,7,9,10,11,12,13,14,11,12,14,19,20,19,24,29,27,24,29,31,29,30,30,32,32,32,33,30,30,35,39,39,35,36,36,39,23,22,21,16,16,16,17,17,15,15,16,15,15,18,16,13,17,19,16,15,16,12,14,14,10,13,9,11,10,5,6,6,7,6,8,7,7,6,7,8,7,7,7,6,9,9,8,12,14,12,11,11,14,17,19,19,26,29,28,24,28,30,30,30,31,32,32,32,32,28,29,32,37,33,30,31,35,36,20,21,21,17,15,16,19,17,17,14,17,17,14,16,14,16,21,20,17,16,17,12,16,15,11,14,9,8,8,6,5,6,6,6,7,8,6,6,7,8,7,6,6,7,8,8,8,10,11,11,10,10,12,17,19,19,25,27,25,23,29,30,29,30,31,32,32,31,28,26,28,30,34,29,29,32,35,35,20,21,20,17,16,19,20,17,17,14,15,15,15,15,15,19,18,19,21,16,17,14,17,16,11,14,10,8,8,7,6,6,6,6,6,7,8,8,8,7,6,6,7,8,8,8,8,11,11,11,10,10,13,18,20,19,19,24,22,22,29,30,28,29,30,31,31,27,26,26,26,27,30,32,33,36,35,34,20,21,21,17,16,21,20,18,14,13,13,13,13,16,15,18,17,20,21,18,18,16,18,16,12,14,10,8,12,6,6,6,6,6,7,8,8,7,7,7,6,6,6,8,8,9,9,10,10,11,10,9,9,17,19,20,20,21,19,19,24,29,27,29,28,29,29,26,26,26,27,29,30,34,34,40,41,38,21,21,20,17,17,21,20,19,14,14,13,13,13,14,15,17,20,21,22,18,18,16,16,14,15,15,15,8,9,7,6,5,6,6,6,6,5,6,7,6,6,6,6,8,8,8,10,9,9,8,8,7,10,15,19,21,21,23,19,19,27,29,26,27,26,26,26,26,27,26,27,33,36,37,37,40,43,39,20,21,20,18,18,21,20,21,17,13,12,15,12,15,13,16,17,19,22,19,19,20,17,17,13,12,15,9,8,6,6,6,7,6,6,5,6,6,7,6,6,7,6,7,7,8,9,10,7,7,8,8,8,12,18,21,22,21,17,19,24,25,25,26,25,26,26,28,28,27,31,36,35,36,36,42,41,38,20,20,20,19,17,22,21,19,17,14,15,14,12,14,13,16,16,18,19,17,17,18,18,17,13,15,11,9,11,6,6,6,5,5,6,6,6,6,6,6,6,6,6,6,6,7,8,7,6,8,9,8,9,13,18,21,19,18,15,16,22,25,26,27,26,26,30,35,35,27,35,36,35,36,38,42,40,42,20,20,21,20,18,19,20,18,18,16,15,13,11,13,13,15,16,17,19,15,17,17,17,19,13,12,10,7,9,6,6,6,6,6,6,6,6,6,7,6,6,6,7,6,6,6,6,6,6,8,9,9,10,16,18,19,14,14,14,17,22,24,24,27,27,29,35,37,36,29,36,37,36,37,38,42,43,40,20,21,23,24,18,17,21,20,19,17,13,11,11,13,13,14,15,19,18,17,17,17,18,18,14,10,10,7,7,7,6,6,7,8,10,6,6,7,10,6,6,6,6,6,6,7,6,6,5,7,6,9,13,15,15,12,12,13,15,18,24,24,24,28,28,33,38,38,35,30,37,39,37,38,40,41,40,37,21,20,22,21,18,17,20,21,21,16,10,11,11,12,13,12,16,18,16,17,15,17,17,18,13,9,10,10,6,6,6,6,6,7,7,6,7,8,10,7,6,7,6,7,7,7,7,7,6,6,6,8,10,10,12,13,14,15,15,17,23,24,23,28,29,36,37,38,32,29,36,40,36,40,43,45,40,36,21,21,21,20,19,17,17,18,20,18,11,11,10,14,16,10,14,17,18,17,16,15,15,15,14,8,7,8,7,6,6,6,6,6,6,7,7,7,9,6,6,6,7,6,7,6,6,6,7,6,6,9,12,15,15,20,18,20,18,17,21,24,22,28,31,36,37,37,34,30,38,40,35,42,42,40,38,37,22,21,21,24,21,18,17,17,17,16,10,10,11,14,14,8,11,17,14,17,16,16,15,13,14,8,7,7,6,7,6,6,6,6,6,7,6,6,6,6,6,7,6,6,6,6,6,6,6,6,5,7,13,17,17,21,21,22,18,16,19,21,22,28,31,34,37,37,32,29,35,39,35,37,41,39,40,37,22,21,22,25,24,19,18,18,16,14,11,10,11,12,13,10,12,15,15,16,15,16,16,13,14,7,7,8,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,7,8,6,6,7,5,6,7,8,14,18,18,20,21,23,17,16,19,21,28,29,29,31,36,34,30,29,35,36,35,38,40,39,40,36,22,22,22,24,23,21,19,18,15,17,14,11,10,9,8,7,11,14,14,13,13,15,15,12,13,8,6,6,6,6,6,6,7,7,6,6,8,6,6,6,6,6,5,8,8,6,6,9,7,6,6,9,12,18,17,20,21,24,17,17,17,23,28,29,28,28,34,31,30,30,34,36,34,38,39,39,38,36,23,22,22,23,22,21,20,21,18,17,16,15,9,9,9,7,10,11,14,11,8,12,9,9,14,6,6,6,6,6,6,6,6,6,6,7,8,6,6,6,6,6,5,7,6,6,7,8,8,8,9,10,12,14,17,19,22,23,16,17,18,22,28,29,29,29,33,30,31,30,33,34,33,38,40,37,37,34];

// North-west from the east cliffs. Camera location corresponds to the geotag
// TR 37067 71430 (Robin Webster, Geograph 7654817). Heading, focal length
// and height estimated using the vanishing points and photographed edge positions.
const eyeE=152,eyeN=-.5,eyeZ=19.75,tilt=.132,focal=971,hz=152;
const yaw=-56.5*PI/180,cosY=cos(yaw),sinY=sin(yaw),yScale=sqrt(1+tilt*tilt);
function P(e,n,z){
  let u=e-eyeE,v=n-eyeN,h=eyeZ-z,d=max(1,u*sinY+v*cosY+h*tilt);
  return [550+focal*(u*cosY-v*sinY)/d,hz+focal*h*yScale/d];
}
function ray(x,y,z){
  let h=eyeZ-z,d=focal*h*yScale/max(1,y-hz),u=(x-550)*d/focal,v=d-tilt*h;
  return [eyeE+u*cosY+v*sinY,eyeN-u*sinY+v*cosY];
}
const west=n=>-76.3+.170*(n-6.5), east=n=>94.7-.37*(n-32.9);
const walls=[[-76.3,6.5],[-50.9,156.1],[-48.9,159.8],[-46.3,161.9],[36,170.1],[41.3,169.4],[45.6,166.1],[94.7,32.9],[88.2,12.8]];
function ledge(e,n){
  let x=clamp((e+111)/3,0,77),y=clamp((n-31)/3,0,68),
      i=min(76,floor(x)),j=min(67,floor(y)),p=i+78*j;
  return .05*mix(mix(reefs[p],reefs[p+1],x-i),mix(reefs[p+78],reefs[p+79],x-i),y-j)
}
function path(c,pts){c.beginPath();for(let v of pts)c.lineTo(...v)}
// Trial 6. A high-tide skin of small wind crests, continuous across the
// submerged coping. The underlying sea(), pool() and crest() are unaltered.
const joinedWeight=f=>ease(.47,.99,f.open);
function openChop(c,f){
  const join=joinedWeight(f),power=clamp(f.strength);
  if(join<=0||power<.004)return;
  const r=random(2349), phase=f.gustPhase, total=f.compact?2230:3550;
  // Distribute a lasting set of seeds in perspective, then transport them
  // in metres along the wind. Respawn at zero opacity, including on scrubs.
  for(let i=0;i<total;i++){
    const a=r(),b=r(),seed=r(),twist=r(),shift=r(),glow=r();
    const y0=hz+21+357*b**1.46,x0=a*(W+90)-45;
    const [e0,n0]=ray(x0,y0,f.m);
    const life=2.1+seed*3.6,u=(shift+f.t/life)%1;
    const turn=.54*(twist-.5)+.11*sin(n0*.16+e0*.13+phase*.33);
    const de=f.ue+turn*f.un,dn=f.un-turn*f.ue;
    const drift=(u-.5)*life*(.82+.14*f.wind)*(.71+.54*glow);
    const e=e0-de*drift,n=n0-dn*drift;
    const along=e*f.ue+n*f.un,cross=e*f.un-n*f.ue;
    const gust=patch(f,e,n);
    // Exposure keeps the lee of the cliffs. Above the lip it no longer
    // depends on the concrete. Two larger moving slicks break up the ink.
    const ripple=windWave(f,e,n);
    const band=.5+.29*sin(.197*along+.045*cross+.72*phase+.64*sin(.076*cross))
                      +.21*cos(.081*along-.118*cross+.26*phase);
    const energy=clamp(exposure(f,e,n)*gust*1.49)*join;
    const fade=sin(PI*u)*ease(13,47,y0-hz);
    const fold=sin(41*seed+.28*cross+.79*phase);
    const bloom=fade*(.31+.69*band)*(.75+.25*fold);
    const alpha=energy*bloom;
    if(alpha<.024)continue;
    const z=sea(f,e,n)+.025*ripple*power;
    const [x,y]=P(e,n,z);
    if(y<164||x< -27||x>W+27||y>558)continue;
    const scale=clamp((y-hz)*.007,.82,1.95);
    const len=(.39+1.16*glow+.43*bloom)*(.84+.36*cos(21*seed+.31*phase));
    const [ax,ay]=P(e+dn*len,n-de*len,z);
    const width=clamp(abs(ax-x),1.41+1.71*glow,10.5*scale);
    const dx=(ax>=x?1:-1)*width;
    const dy=clamp(ay-y,-1.17*scale,1.17*scale)+.42*scale*fold;
    const A=[x-dx,y-dy],B=[x+dx,y+dy+.35*scale*ripple],mx=x+.55*fold*dx,my=y-scale*(.4+1.38*bloom);
    c.beginPath();c.moveTo(...A);c.quadraticCurveTo(mx,my,...B);
    c.quadraticCurveTo(x,my+scale*(1.6+1.5*bloom),...A);fill(c,deep,alpha*(1.23-.34*ease(225,385,y)));
    if(glow>.19){
      c.beginPath();c.moveTo(...A);c.quadraticCurveTo(mx,my-.74*scale,...B);
      stroke(c,paper,scale*.82,alpha*(.58+.4*glow));
    }
    catchLight(c,f,A,mx,my,B,scale,seed,energy*fade*(.5+.5*band),bloom,fold,ripple,along,cross);
  }
}

// The foreground is the promenade on the eastern side. Sample the same
// advancing crest now and a little earlier. The bright edge rises first,
// then a ragged trace of foam drifts back towards the sea for ~1.6 s.
function shoreWash(c,f){
  const tide=ease(3.82,4.46,f.m);
  if(tide<=0||f.amp<.026)return;
  const r=random(4856),edge=x=>450+.094*x;
  const now=[],prior=[],wash=[],span=140;
  for(let j=0;j<=span;j++){
    const x=j*8, [e,n]=ray(x,edge(x),f.m);
    const head=lag=>ease(.054,.304,sea(f,e,n,f.p-lag*f.om)-f.m);
    now.push(tide*head(0)); prior.push(tide*head(.35));
    wash.push(tide*(.46*head(.52)+.33*head(1.02)+.21*head(1.55)));
  }
  const read=(a,u)=>mix(a[floor(u)],a[floor(u)+1],u-floor(u));
  // Trial 8. A crest leaves a patch of aerated water behind the rail.
  // Sample the same wave at increasing delays out from the promenade.
  // A smooth age profile lets the leading edge spread and fade even when
  // the viewer scrubs backwards. No separate motion clock or random resets.
  const foamSeed=random(7621),fronts=[];
  for(let i=0;i<=12;i++)fronts.push([]);
  for(let j=0;j<=span;j++){
    const x=j*8, [e,n]=ray(x,edge(x),f.m);
    for(let i=0;i<fronts.length;i++){
      const z=sea(f,e,n,f.p-f.om*(.1+i*.255));
      fronts[i].push(tide*ease(.048,.268,z-f.m));
    }
  }
  // A thin broken wash at the foot of the wall, widening into soft,
  // irregular curls with gaps of undisturbed water. Keep the rail on top.
  for(let g=0;g<58;g++){
    const root=g*19.7-8+10*(foamSeed()-.5),zone=foamSeed(),angle=foamSeed()*TAU;
    const origin=clamp(root/8,0,span-1);
    const reach=(.58+.43*zone)*(.92+.17*cos(.042*root+.34*f.p));
    const shelf=.59+.30*cos(.031*root-.43*f.p)+.11*sin(.082*root+.31*f.p);
    // Narrow pockets by the steps and wall keep some foam between sets.
    const residue=(read(fronts[3],origin)+read(fronts[6],origin)+
      .85*read(fronts[9],origin)+.58*read(fronts[12],origin))*.22;
    for(let i=0;i<12;i++){
      const u=i/12,phase=angle+.73*i+f.t*1.38;
      const h=read(fronts[i],origin),before=read(fronts[i+1],origin);
      const after=i?read(fronts[i-1],origin):read(now,origin);
      const froth=(.56*h+.26*before+.18*after)*(.64+.48*shelf)*(.91+.18*zone);
      const held=residue*(1-u)**1.25*(.48+.74*zone+.26*cos(phase+angle));
      const mass=held+froth*(1-.79*u)*(.84+.16*cos(phase));
      const gain=.81*clamp(1.47*mass)*(.76+.24*sin(phase*.86+angle));
      const x=root+u*(13*sin(angle)-8*f.ue)+5.3*sin(phase*.54)+4.6*cos(i*4.15+angle);
      // The first contact stays put. Spread the receding patch out from
      // the rail and feather its outer edge. Preserve the wave and spray.
      const fan=ease(.02,.50,u);
      const spread=fan*(.18+.087*zone+.038*sin(.039*root+.33*f.p+angle));
      const depth=(4+62*(1-(1-u)**1.48)*reach*(1+spread))*(1+.11*sin(phase));
      const y=edge(x)-depth;
      const width=(6+9*foamSeed()+7*u)*(1+.38*spread);
      const curl=1.6*sin(phase)+1.37*cos(.14*root+i*.34+f.t);
      const light=foamSeed(), split=foamSeed(),tilt=foamSeed()-.5;
      if(gain<.018)continue;
      // The water in each fan brightens before the bright rim breaks up.
      c.beginPath();c.moveTo(x-width,y-width*.094);
      c.quadraticCurveTo(x,y-6.7-3*light+curl,x+width,y+width*.094);
      c.quadraticCurveTo(x+4,y+7.5+3*light+curl,x-width,y-width*.094);
      fill(c,'#eff8ef',gain*.39);
      const l=width*(.37+.53*split);
      const dy=l*(.094+.46*tilt);
      c.beginPath();c.moveTo(x-l,y-dy);c.quadraticCurveTo(x+tilt*l,y+curl*1.94,x+l,y+dy);
      stroke(c,'#fffef8',1.27+1.5*light,gain*.90);
      // Leave small pockets of pale water between the outer curls
      // and the denser wash. Use the existing seeds and no new clock.
      if(spread>.025 && light>.24){
        const length=l*(.48+.34*light);
        const base=y+depth*spread*(.44+.19*split);
        const offset=tilt*width;
        const a=gain*spread*(1.35+light);
        c.beginPath();c.moveTo(x+offset-length,base-.56*dy);
        c.quadraticCurveTo(x+offset,base-1.07*curl,x+offset+length,base+.56*dy);
        stroke(c,'#fffdf1',1.21+1.1*split,a);
      }
      if(split>.28){
        const xx=x+tilt*width,yy=y-3.4+.59*curl;
        line(c,xx-.25*l,yy-.46,xx+.38*l,yy+.37*dy,'#fffff9',1.31,gain*.85);
        dot(c,xx+l*.68,yy+.4*dy+.56*curl,.48+.88*light,paper,gain*.93);
      }
    }
  }
  // Local roughness and the steps break the run-up into short fans.
  // Their roots follow the rail. Only a few coincident peaks spray
  // appreciably above it, leaving some white wash between pulses.
  for(let j=0;j<27;j++){
    const x0=42*j+8*sin(j*2.9)+6;
    const noise=.58+.23*sin(j*4.75)+.19*sin(j*2.17+1.63);
    const u=clamp(x0/8,0,span-1),a=read(now,u),b=read(prior,u),w=read(wash,u);
    const zone=.5+.3*cos(x0*.021+.88*f.p-.97)+.2*sin(x0*.039-.45*f.p);
    const hit=clamp(1.83*(.63*a+.37*b)*noise*(.31+.69*ease(.23,.87,zone)));
    const drift=.72*w+.28*b;
    const h=6+33*hit+12*noise;
    const spread=18+26*noise;
    for(let k=0;k<23;k++){
      const seed=r(),q=r(),turn=r(),salt=r();
      const t=(f.t*(.93+q*.6)+seed)%1;
      const offset=(turn-.5)*spread, x=x0+offset*(1+t);
      const crown=hit*(1-.88*abs(turn-.5));
      const rise=h*(.43+.71*salt)*4*t*(1-t)*crown;
      const y=edge(x)-4-rise;
      const len=(1.5+5*q)*(1.2-.42*t);
      const alpha=clamp(1.84*crown*(1-.62*t));
      if(alpha>.035){
        const lean=offset*.22+.6*sin(k*2.97);
        const dx=lean*.32,dy=(1-2*t)*len;
        line(c,x-dx,y+dy,x+dx,y-dy,seaInk,2.2,alpha*.32);
        line(c,x-dx,y+dy-1,x+dx,y-dy-1,'#fffdf4',1.06+2.48*q,alpha);
        dot(c,x+lean,y-1-4*salt,1.3*salt+.32,paper,.93*alpha);
      }
      const pale=clamp((1.27-.79*t)*drift*(.61+.77*salt));
      if(pale>.025){
        const level=edge(x)-4-(13+37*noise)*t-.14*offset-3*sin(41*salt+f.t);
        const length=1.46*len;
        const foam=pale*sin(PI*t);
        line(c,x-length,level+1,x+length,level+1.5+1.8*turn,deep,1.7,foam*.55);
        line(c,x-length,level-1,x+length,level-.5+1.8*turn,'#fffff5',2.15,foam);
      }
    }
  }
  for(let i=0;i<910;i++){
    const x=r()*1108-4,u=clamp(x/8,0,span-1),d=r(),seed=r(),size=r(),m=r();
    const a=read(now,u),b=read(prior,u),tail=read(wash,u);
    const splash=.7*a+.3*b;
    const impact=splash*(1-d)**2,scum=tail*ease(.05,.36,d)*(1-.67*d);
    const foam=clamp(impact*1.80+scum*1.91);
    if(foam<.02)continue;
    const wobble=sin(15*seed+2.74*f.t+.076*x);
    const near=edge(x);
    const water=d*(9+21*tail+12*b)*(1+.24*wobble);
    const y=near-1.5-water-.72*wobble;
    const len=(2+size*9)*(.83+.22*wobble),h=.91+.65*m+.72*impact;
    const offset=.094*len+.9*wobble;
    line(c,x,y+h,x+len,y+offset+h,seaInk,h,foam*.53);
    line(c,x,y,x+len,y+offset,'#fffdf2',h*1.4,min(.99,foam*(.78+.41*m)));
    if(splash>.08&&d<.27){
      // A short spray at contact, then a downward arc. The pavement
      // and rail are drawn in front to keep the water on the seaward side.
      const life=(f.t*(1.6+.65*size)+seed*11)%1;
      const lift=(5+21*m)*4*life*(1-life)*splash;
      const xx=x+life*(size-.52)*11;
      dot(c,xx,near-1-lift,.49+1.25*size,paper,splash*(1-life*.64));
    }
  }
}

function horizon(c,f){
  air(c,f,hz,true);
  for(let j=0;j<3;j++){
    let x=[114,428,980][j]+.7*sin(.04*f.t+j),u=[.71,.53,.66][j];
    polygon(c,[[x,hz],[x-4*u,hz-3*u],[x+36*u,hz-3*u],[x+32*u,hz]],deep,.84);
    c.fillStyle=deep;c.fillRect(x+2*u,hz-6*u,5*u,4*u);line(c,x+5*u,hz-4*u,x+5*u,hz-9*u,deep,.98,.85);
    for(let k=0;k<4;k++)c.fillRect(x+(9+5*k)*u,hz-5*u,4.44*u,u*2.4)
  }
  line(c,0,hz,W,hz,deep,1.7,.9);
  let g=c.createLinearGradient(0,hz,0,520);
  g.addColorStop(0,'#b3cbcb');g.addColorStop(.3,'#9ebdbb');g.addColorStop(1,'#cfdfd0');
  c.fillStyle=g;c.fillRect(0,hz+1,W,H);
  const r=random(154),joined=joinedWeight(f)*ease(.02,.32,f.strength);
  for(let y=hz+3,j=0;y<544;y+=2.6+(y-hz)*.029,j++){
    const row=[];
    for(let x=-4;x<W+5;x+=4){
      let [e,n]=ray(x,y,f.m),dy=0;
      if(y<hz+46)dy=(.4+.44*f.strength)*(.7*sin(x*.046+f.t+1.36*j)+.34*sin(1.95*j-x*.103+f.t));
      else dy=P(e,n,sea(f,e,n))[1]-y;
      if(joined>0&&y>hz+24){
        const wind=exposure(f,e,n)*patch(f,e,n);
        const pen=.58*windWave(f,e,n)+.49*whorl(f,e,n);
        dy+=joined*ease(27,75,y-hz)*(1.38+1.1*ease(62,295,y-hz))*
              (pen+.94*wind*sin(.146*x+j*2+.5*sin(.049*x+.4*f.t)+f.gustPhase*.61))
      }
      row.push([x,y+dy+.39*cos(.17*x+j*f.p*.025+j)*f.strength])
    }
    for(let k=0;k<row.length-1;){
      let a=k,b=min(row.length-1,k+6+floor(r()*22));
      k=b+floor(r()*9);
      const soften=joined*ease(4,52,y-hz);
      const w=1+r()*.73,alpha=(.16+.42*r())*(.46+.54*clamp(f.strength));
      path(c,row.slice(a,b+1));stroke(c,j%4===0?deep:ink,w,alpha*(1-.73*soften));
      if(r()>.53)segment(c,row[a],row[a+2]||row[b],paper,1.46,.61*(1-.65*soften))
    }
  }
}
// The eastern shore has a broad low rock platform. Dry seams come from the terrain
// extract, with a receding edge where it ends. Small-scale rock marks are drawn.
// Small breaking ridges on the incident wave train just outside the pool.
// Follow the direction and phase in sea(). Only crests receive a light edge.
// Sample along the tangent so the face turns when the wave bearing changes.
function breakers(c,f){
  if(f.amp<.035||f.open===1)return;
  const x=f.kx/f.k,y=f.ky/f.k,start=floor(f.p/TAU);
  const cells=Math.ceil(f.k*272/TAU)+1;
  for(let i=start-cells;i<=start+cells;i++){
    const a=(i*TAU-f.p)/f.k;
    for(let j=-66;j<70;j++){
      const b=j*4.2+1.5*sin(8.18*i+12.31*j);
      const e=a*x+b*y,n=L+breadth+a*y-b*x;
      if(n<18||n>410||e< -202||e>149) continue;
      const inside=min(seaward(e)-n+.38,e-west(n),east(n)-e);
      if(inside>0)continue;
      const pos=P(e,n,f.m);
      if(pos[0]<-60||pos[0]>1160||pos[1]>430)continue;
      const z=sea(f,e,n),h=z-f.m;
      const energy=ease(.17,.46,h)*(.32+.68*clamp(f.strength))*ease(18,48,n)*(1-f.open);
      if(energy<.03)continue;
      const fwd=.5+sin(i*2.72+b*.21+f.t*.97)*.5;
      const w=.64+.96*energy+.43*fwd;
      const gaps=ease(-.55,.62,sin(.194*b+.76*f.t+1.21*i)+.48*cos(b*.89-f.t*.7));
      const opacity=energy*gaps*ease(0,19,abs(inside)+4)*ease(175,200,pos[1]);
      if(opacity<.045)continue;
      const B=P(e,n,z),A=P(e-w*y,n+w*x,z-.07),C=P(e+w*y,n-w*x,z-.06);
      const width=clamp((B[1]-hz)*.014,.63,2);
      const crestY=B[1]-width*(.7+fwd*1.15);
      A[1]+=.86*cos(.82*b-f.t);C[1]+=.97*sin(.91*b-.62*f.t);
      c.beginPath();c.moveTo(...A);c.quadraticCurveTo(B[0],crestY+.72*width,...C);
      stroke(c,ink,1.51*width,opacity*.62);
      c.beginPath();c.moveTo(...A);c.quadraticCurveTo(B[0],crestY-.56*width,...C);
      stroke(c,'#fffae9',1.05*width,opacity*.93);
      if(fwd>.24)dot(c,B[0]+.55*width,crestY+.34*width,.72*width,paper,opacity*.82)
    }
  }
}

// Trial 11. The 3 m terrain grid still controls the broad extent of exposure.
// Finer fractures, rock pools and the channel outside the east wall are an
// illustration informed by the 27 December views, not surveyed soundings.
// Bake the cliff projection once. Only the wet margin and reflections change.
let reefPlate;
function carveReef(){
  const scale=1.6,top=200,width=round(W*scale),height=round(360*scale);
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d');
  const count=width*height;
  const bank=new Float32Array(count),bed=new Float32Array(count);
  const shape=new Uint8Array(count),wash=new Uint8Array(count);
  const r=random(273612),table=new Float32Array(65536);
  for(let i=0;i<table.length;i++)table[i]=r()*2-1;
  function mottling(x,y){
    const i=floor(x),j=floor(y),u=x-i,v=y-j;
    const a=(j&255)*256,b=((j+1)&255)*256,s=i&255,t=(i+1)&255;
    return mix(mix(table[a+s],table[a+t],u),mix(table[b+s],table[b+t],u),v);
  }
  const ground=c.createImageData(width,height),rgba=ground.data;
  const colours=[[52,64,60],[67,75,63],[98,99,77],[130,127,94],[166,153,113],[195,177,133],[219,203,163]];
  const glints=[],inlet=new Uint8Array(count);
  for(let j=0;j<height;j++){
    const y=top+(j+.5)/scale;
    const h=mix(1.12,2.53,ease(228,401,y));
    for(let i=0;i<width;i++){
      const x=(i+.5)/scale,idx=j*width+i,px=4*idx;
      const [e,n]=ray(x,y,h);
      if(n>240||e< -134||n<1||y>456+.094*x)continue;
      const d=e-(n>32.9?east(n):94.7+.323*(n-32.9));
      if(n<seaward(e)-2 && d< -1.5 && e>west(n)+1)continue;
      const u=e+.34*n,v=n-.27*e;
      // Larger ledges, fractured plates and little seams of exposed chalk.
      const a=mottling(u*.102,v*.078);
      const b=mottling(.272*u+.72*a,.244*v-.26*a);
      const k=mottling(.87*u+.91*b,.76*v+.25*a);
      const chips=mottling(2.12*u+.73*k,2.12*v-.35*b);
      const rough=.52*b+.30*k+.18*chips;
      const shade=.50*a+.32*b+.12*k+.06*chips;
      const near=1-ease(26,61,n+4*b);
      const coarse=ledge(e,n)+.115*rough+.068*shade;
      // The wall-side groove opens out near the seaward end. A subsidiary
      // branch crosses the lower shelf. Neither passes through the coping.
      const spine=11.9+2.75*sin(.082*n+.6)+1.35*cos(.173*n)-.049*(n-83);
      const main=1.48+1.06*a+.57*sin(.19*n)+2.2*ease(135,168,n)
        -abs(d-spine+1.88*rough+.61*shade+.33*chips);
      const fork=1.14+.54*a-abs(d-spine-.36*(n-92)+1.12*sin(n*.128)+2.45*rough);
      const neck=.43+.54*b-abs(d-1.48+.56*k+.28*chips)+1.23*ease(118,156,n);
      const spur=.67+.46*a-abs(d-spine-.49*(n-49)-1.65*cos(.24*n)+1.49*rough);
      const inlets=max(main,fork-5*(1-ease(84,105,n)),neck,
        spur-4*(1-ease(44,54,n)+ease(74,86,n)));
      const groove=e>30?inlets:-10;
      const shorePool=near*(.655+.107*sin(.36*u))+shade+.24*rough;
      const pocket=.76*b+.31*a+.34*k+.19*chips-.728;
      const cavity=max(groove*.66,.94*shorePool-.68+.087*chips,pocket);
      // The low basins keep reflective water when the surrounding chalk dries.
      const land=1-ease(-.028,.036,cavity);
      const limit=min(239-n,e+133);
      const z=min(2.94,coarse-max(0,5-limit)*.22-max(0,e-119)*.022);
      if(z<-.48)continue;
      bank[idx]=z+.08*k+.05*chips-.19*(1-land)-.044*clamp(2+groove,0,2);
      bed[idx]=z+.035*b;
      shape[idx]=round(255*land);
      inlet[idx]=round(255*ease(-.27,.57,groove));
      const sky=clamp(.59+.29*a+.14*k+.11*near+.08*sin(.18*x+.88*y));
      wash[idx]=round(255*sky);
      // Lighter patches in the landward band, interrupted by wet shelves.
      const seam=abs(n-48+4.9*sin(e*.18)+3.65*a+1.23*b);
      const sandBar=(1-ease(.7,7.5,seam))*ease(14,23,d);
      const strand=near*ease(-.23,.32,shade+.15*b)+sandBar*1.34;
      const light=max(0,.51*k+.44*chips+.2*b);
      const tone=clamp(1.37-1.43*a+.78*b+.59*chips+1.24*light+2.82*strand,0,5.99);
      const l=floor(tone),q=.35*(tone-l),A=colours[l],B=colours[l+1];
      for(let p=0;p<3;p++)rgba[px+p]=mix(A[p],B[p],q);
      rgba[px+3]=255;
    }
  }
  c.putImageData(ground,0,0);
  c.scale(scale,scale);c.translate(0,-top);c.lineJoin=c.lineCap='round';
  // Low, uneven faces in foreshortening. Draw their lower edges first,
  // then a broken sunward plane, chalk chips and split, dark seams.
  const stone=random(71331);
  for(let j=0;j<26300;j++){
    const x=stone()*W,y=top+stone()*345;
    const idx=floor((y-top)*scale)*width+floor(x*scale);
    if(!shape[idx]||bank[idx]<.05)continue;
    const perspective=clamp((y-hz)/174,.45,1.95);
    const size=stone(),w=(.61+4.12*size*size)*perspective;
    const ht=(.34+.21*stone())*w*clamp(perspective,.57,1.16);
    const a=stone(),b=stone(),t=stone(),p=stone(),tilt=(a-.5)*ht*.67;
    const groundTone=ground.data[idx*4];
    if(groundTone>165&&t<.81)continue;
    const pale=groundTone>120||p>.91-.27*ease(52,90,groundTone);
    c.beginPath();c.moveTo(x-w,y+tilt);c.lineTo(x-w*.67,y-ht*(.83+.45*b));
    c.lineTo(x+w*(.14+t*.42),y-ht*(.54+a*.84));
    c.lineTo(x+w,y-tilt);c.lineTo(x+.77*w,y+ht*.44);
    c.lineTo(x-w*b*.83,y+.35*ht);c.closePath();
    fill(c,pale?'#584f3c':'#203837',.5+.38*b);
    c.beginPath();c.moveTo(x-w,y+tilt);c.lineTo(x-w*.67,y-ht*(.83+.45*b));
    c.lineTo(x+w*(.14+t*.42),y-ht*(.54+a*.84));
    c.lineTo(x+w*.72,y-.4*ht-tilt);c.lineTo(x-w*.32,y-.14*ht);c.closePath();
    fill(c,pale?(t>.44?'#ece1b9':'#cbbb8e'):(t>.35?'#878569':'#afb08b'),.41+.51*p);
    if(w>1.45&&p>.34)line(c,x-.64*w,y-ht*(.83+.45*b),x+.22*w,y-ht*(.54+a*.84),paper,.63+.34*a,.32+.45*t);
    if(w>2.4&&a>.56)line(c,x-.44*w,y+.18*ht,x+.46*w,y-.12*ht,deep,.65,.57);
  }
  // Broken ink line and fine pale edge on the small retaining ledges.
  for(let k=0;k<23500;k++){
    const x=r()*W,y=top+r()*336,i=floor((y-top)*scale)*width+floor(x*scale);
    if(!bed[i]||!shape[i])continue;
    const l=r()*1.84+.42;
    if(shape[i+width*3]<140){
      line(c,x-l,y,x+l,y+.38,deep,1.1,.7);
      if(k%2)line(c,x-l*.61,y+1.36,x+l,y+1.09,paper,.77,.72)
    }else if(shape[i-width*3]<130)line(c,x-l*.48,y-.57,x+l,y-.82,paper,.78,.66);
    else if(r()>.53)line(c,x-l*.43,y,x+l*.51,y-.21,(k%4?deep:paper),.58,.49);
  }
  const rock=c.getImageData(0,0,width,height).data;
  // Stable locations for small travelling highlights. Limit each stroke
  // to the part of a shallow channel which can actually catch the sky.
  for(let j=0;j<3550;j++){
    const x=r()*W,y=top+r()*338,idx=floor((y-top)*scale)*width+floor(x*scale);
    if(bed[idx]>.12&&shape[idx]<95)glints.push([x,y,idx,r(),r()]);
  }
  return {canvas,c,top,width,height,bank,bed,shape,wash,rock,ground,glints,inlet,last:-999};
}
function platform(c,f){
  if(f.m>=3.15)return;
  const a=reefPlate||(reefPlate=carveReef());
  const level=round(f.m*500)/500;
  if(a.last!==level){
    // Shallow edges darken before drowning. A soft tidal margin replaces
    // the dry stipple with the moving sea already drawn underneath.
    const {bank,bed,shape,wash,rock,ground}=a,out=ground.data;
    for(let i=0;i<bank.length;i++){
      const p=i*4,water=bed[i]-level;
      if(!bed[i]||water<-.17){out[p+3]=0;continue}
      const rise=bank[i]-level;
      const dry=shape[i]/255*ease(-.018,.083,rise);
      const wet=.83+.17*ease(.03,.41,rise);
      const blue=wash[i]/255,pearl=1-ease(.01,.19,rise);
      const sky=blue*31-10*pearl;
      const clear=ease(-.17,.045,water);
      out[p]=mix(161+sky,rock[p]*wet,dry);
      out[p+1]=mix(189+sky*.89,rock[p+1]*wet,dry);
      out[p+2]=mix(188+sky*.84,rock[p+2]*wet,dry);
      out[p+3]=255*clear*(.90+.10*dry);
    }
    a.c.putImageData(ground,0,0);
    a.last=level;
  }
  c.drawImage(a.canvas,0,a.top,W,360);
  reefSurf(c,f,a);
  const light=f.sheen;
  if(light<=.01)return;
  for(const [x,y,index,u,v] of a.glints){
    const cover=ease(-.08,.17,a.bed[index]-level);
    const phase=u*39+f.t*(.83+.79*v+.049*f.wind);
    const gleam=light*cover*ease(-.14,.99,sin(phase+.45*sin(.18*x+.014*y+.64*f.t)));
    if(gleam<.03)continue;
    const w=(.56+2.39*v)*(.58+.60*gleam),xx=x+.66*cos(phase);
    if(u>.55)line(c,xx-w*1.25,y+.84,xx+w*.94,y+.66,ink,.87,.31*gleam);
    line(c,xx-w,y,xx+w,y-.12,paper,.81+.38*u,.74*gleam);
  }
}
// The forecast supplies the incoming wave train. A connected footprint
// restricts its run-up to ledges and cuts the sea can reach. This is an
// illustration in the existing camera projection, not a depth survey.
function reefPaths(a){
  const w=W,h=360,size=w*h,canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const g=canvas.getContext('2d'),frame=g.createImageData(w,h);
  const bottom=new Int16Array(size),sill=new Uint16Array(size);
  const worldE=new Float32Array(size),worldN=new Float32Array(size);
  const grain=new Float32Array(size),samples=new Int32Array(size);
  const bands=Array.from({length:355},()=>[]);
  const q=new Int32Array(size),indices=new Int32Array(size);
  let count=0;
  sill.fill(65535);bottom.fill(9999);
  // Find the lowest connected route back to the open sea by gradually
  // raising the flood height (centimetre buckets). A closed rock pool
  // keeps its sky reflection even when its floor lies below sea level.
  for(let j=0;j<h;j++){
    const y=a.top+j+.5,z=mix(1.12,2.53,ease(228,401,y));
    const row=floor((j+.5)*1.6)*a.width;
    for(let x=0;x<w;x++){
      const i=j*w+x,s=row+floor((x+.5)*1.6);
      if(!a.bed[s])continue;
      const [e,n]=ray(x+.5,y,z);
      if(n<seaward(e)+.35&&e>west(n)-.35&&e<(n>32.9?east(n):94.7+.323*(n-32.9))+.35)continue;
      const channel=a.inlet[s]/255,stone=a.shape[s]/255;
      const low=mix(a.bed[s]-.11-.34*channel,a.bank[s],stone);
      bottom[i]=clamp(round(low*100),0,354);
      worldE[i]=e;worldN[i]=n;samples[i]=s;
      indices[count++]=i;
      grain[i]=.38*sin(.72*e+.41*n)+.21*cos(e*1.6-n*.75)+.27*sin(n*1.32-.48*e)
        +.14*cos(e*.28+n*.36);
      if(n>231||!j||e< -131){
        sill[i]=bottom[i];bands[sill[i]].push(i);
      }
    }
  }
  function feed(i,b){
    if(bottom[i]>354||sill[i]!==65535)return;
    const threshold=max(bottom[i],b);
    sill[i]=threshold;bands[threshold].push(i)
  }
  for(let b=0;b<bands.length;b++){
    const layer=bands[b];
    for(let j=0;j<layer.length;j++){
      const i=layer[j],x=i%w;
      if(x>0)feed(i-1,b);
      if(x<w-1)feed(i+1,b);
      if(i>=w)feed(i-w,b);
      if(i<size-w)feed(i+w,b);
    }
  }
  return {w,h,canvas,g,frame,indices,count,samples,bottom,sill,worldE,worldN,grain,q,
    last:NaN,lastAmp:NaN,length:0};
}
function reefSurf(c,f,a){
  if(f.m>=3.13||f.amp<=.012)return;
  const v=a.paths||(a.paths=reefPaths(a));
  const {frame,g,canvas,indices,count,samples,bottom,sill,worldE,worldN,grain,q}=v;
  const d=frame.data,amp=min(.48,f.amp),level=round(f.m*200)*.005;
  const reach=round(amp*100)/100;
  const flood=f.s.rising?1:.74;
  const force=ease(.022,.185,amp)*(1-ease(2.65,3.08,level));
  if(force<=0)return;
  // Cache only the wet margin and the water in the channels. The highest
  // dry rock faces and deeper water need no per-frame shading.
  if(v.last!==level||v.lastAmp!==reach){
    v.last=level;v.lastAmp=reach;v.length=0;d.fill(0);
    for(let j=0;j<count;j++){
      const i=indices[j],s=samples[i];
      const gap=a.bed[s]-level;
      if(gap< -(.20+reach*1.58))continue;
      if(sill[i]*.01-level>.05+reach*1.44 && (a.shape[s]>125||!a.inlet[s]))continue;
      q[v.length++]=i;
    }
  }
  const front=f.p,ky=f.ky,kx=f.kx;
  const strength=.73+.27*clamp(f.strength);
  const attenuation=1-.43*ease(2.12,2.54,level);
  const drift=clamp(f.strength*1.05)*(.91+.09*cos(f.gustPhase*.43));
  // Keep the ink flecks at reproducible locations as the tide is scrubbed.
  const stipple=v.stipple||(v.stipple=new Float32Array(v.w*v.h));
  if(!v.grained){
    const r=random(11973);
    for(let j=0;j<count;j++)stipple[indices[j]]=r()-.5;
    v.grained=true;
  }
  const accents=a.accents||(a.accents=document.createElement('canvas'));
  if(!a.fleck){
    accents.width=W*1.6;accents.height=360*1.6;
    a.fleck=accents.getContext('2d');a.fleck.scale(1.6,1.6);a.fleck.translate(0,-a.top);
    a.fleck.lineCap='round'
  }
  a.fleck.clearRect(0,a.top,W,360);
  for(let j=0;j<v.length;j++){
    const i=q[j],s=samples[i],p=i*4,e=worldE[i],n=worldN[i],noise=grain[i];
    const cut=a.inlet[s]/255,rock=a.shape[s]/255;
    const depth=level-.01*bottom[i],height=a.bed[s]-level;
    const gap=.01*sill[i]-level;
    const linked=1-ease(.03*amp,amp*1.12+.01,gap);
    const rim=1-ease(.09+amp*.45,.18+amp*1.55,-height);
    const channel=cut*(1-rock);
    // Turn the front towards the shore through the shallow eastern runnels.
    // The offset is continuous along each fork. The carrier stays locked
    // to the same phase, period and bearing as the sea outside the wall.
    const bypass=ease(33,53,e)*(1-ease(134,172,n));
    const bend=bypass*(n-161)*(.12*ky+.15*abs(kx));
    const path=(n-L-breadth)*ky+e*kx+bend;
    const u=path+front+.49*noise+.31*sin(e*.25+n*.14);
    const lump=sin(.176*e+.103*n+.32*front+.12*path);
    const train=.75+.18*lump+.115*sin(.44*e-.19*n-.31*front);
    const peak=cos(u),wake=sin(u);
    const flake=stipple[i];
    const fray=.47*sin(.56*e+.94*n+.55*front)+.29*cos(1.64*e-1.05*n-.49*front)+.64*flake;
    const ridge=.77*peak+.23*cos(.81*path+.867*front+1.343+e*.085);
    const push=amp*train*(.87*ridge+.18*peak*peak+.11*wake);
    const swash=linked*ease(-.022,.055,depth+push)*rim;
    const lift=ease(-.16,.22,ridge);
    const surge=swash*ease(-.055,.07,push)*lift;
    // Short breaking lips form only where a crest meets the shoal.
    // A ragged white crest trails off into aerated water behind the front.
    const shore=ease(-.12*amp,amp*.45+.06,height+.95*amp+.045)
      *(1-ease(.02,.07+amp*.95,height));
    const breaking=shore*linked*strength*attenuation*(1-.71*channel)
      *ease(.57,.92,train+.20*noise+.13*fray)*ease(.53,.89,ridge-.12*wake+.15*fray+.12*noise);
    const lace=ease(.18,.88,ridge+.54*wake+.39*noise)*shore*linked*ease(.51,.92,train)*attenuation;
    // Most of the travelling water is clear. A dark leading stroke and
    // narrow pale folds run inland, then drain back past the same stones.
    const retreat=cos(.61*path-.41*front-.89*noise);
    const run=channel*rim*linked*flood;
    // When a sill still separates this cut from the sea, only little
    // wind ripples are visible. No incoming pulse jumps the dry shelf.
    let flutter=0;
    if(channel>0 && linked<1){
      const w=.98*(e*f.ue+n*f.un)+1.62*f.gustPhase+.74*noise;
      flutter=channel*(1-linked)*drift*(.68*sin(w)+.36*sin(1.77*w+.32*n+noise));
    }
    const stream=flutter+run*(.69*peak+.23*cos(2*u+.5*noise)+.23*retreat+.18*fray);
    const glint=.61*max(0,flutter)+run*ease(.51,1.06,peak-.20*wake+.26*noise+.19*fray)*(.56+.44*train);
    const lip=ease(.52,.94,peak-.32*wake+.22*fray+.17*noise);
    const margin=linked*rim*ease(-.04,.04,push+depth)*(1-ease(.04,.18,depth+push));
    const spray=margin*ease(.08,.57,noise+fray+.18)*lip*strength*attenuation;
    const wet=rock*surge*(1-ease(.015,.15+amp*.28,depth))*.92;
    const shadow=swash*ease(.05,.73,-wake)*ease(-.48,.37,ridge)*shore;
    const milk=clamp((1.36*breaking+.28*lace+.62*glint+.73*spray)*(.92+.32*fray));
    const dark=clamp(.65*shadow+max(0,-stream)*.62);
    const clear=clamp(wet+abs(stream)*.26+surge*.26*shore+.17*lace);
    const white=milk*(1-.21*dark),blue=clear*(1-white),green=dark*(1-white)*(1-clear);
    const alpha=white+blue+green;
    if(alpha<.012){d[p+3]=0;continue}
    // A fine paper edge and short broken hatch marks catch the curling lip.
    const mark=force*(.92*breaking+.52*lace+.74*glint+.75*spray);
    if(mark>.14&&flake>.29+.045*ease(230,384,a.top+floor(i/W))){
      const c=a.fleck,x=i%W,y=a.top+floor(i/W),grainY=.61*fray;
      const length=(1.55+2.78*(flake-.18)+1.86*noise)*clamp((y-hz)/119,.74,1.45);
      const opacity=clamp((mark-.14)*1.45);
      const curl=(.25*noise+.43*fray)*length;
      if(flake>.39)line(c,x-.52*length,y+1.1,x+.58*length,y+curl+1.08,deep,.72,.41*opacity);
      c.beginPath();c.moveTo(x-.71*length,y+grainY);
      c.quadraticCurveTo(x,y-.73+grainY,x+.72*length,y+curl+.16);
      stroke(c,'#fffceb',.65+.66*flake,opacity);
      if(flake>.416)dot(c,x+.34*length,y-.73-.96*abs(noise),.37+.56*flake,'#fffeee',.87*opacity);
    }
    const foam=238+13*noise+11*fray;
    d[p]=(white*foam+blue*(153+noise*23)+green*32)/alpha;
    d[p+1]=(white*(foam+3)+blue*(189+noise*14)+green*79)/alpha;
    d[p+2]=(white*(foam-12)+blue*(181+noise*10)+green*83)/alpha;
    d[p+3]=round(255*alpha*force);
  }
  g.putImageData(frame,0,0);
  c.drawImage(canvas,0,a.top);c.drawImage(accents,0,a.top,W,360)
}
function outline(z){
  return walls.map(q=>P(...q,z))
}
// Trial 3. Follow the four wind-wave components already in chop().
// Their phase travels downwind. Different bearings, speeds and broken
// stroke lengths let the crests overlap without a repeating screen grid.
// These marks never feed back into pool level, spill or wall drainage.
const trains=[
  // along / across wave numbers, phase speed factor, offset, spacing, ink weight
  [.74,  0,    1.46,0,    3.35,1.00],
  [1.03, .245, 1.89,0,    2.93, .78],
  [.88, -.32,  1.60,1.47, 3.25, .68],
  [1.59, .47,  2.23,0,    2.12, .53]
];
// Trial 5. Catch fine reflections of the sky at different places on an
// existing crest. The crest itself keeps the same path and elevation.
// The sun and moon have their own separate tracks.
function skySheen(w){
  return w.day*(.73+.27*w.beam)*(1-.87*w.fog)*(1-.49*w.rain);
}
function catchLight(c,f,A,cx,mid,C,h,seed,energy,bloom,fold,detail,along,cross){
  const available=f.sheen*energy;
  if(available<.043)return;
  const p=f.gustPhase;
  const phi=seed*TAU*7.3+p*(4.1+1.55*seed)
     +.84*fold+.71*detail+.44*sin(.35*cross+.23*along+p);
  const swell=.57+.43*sin(.53*along+.28*cross+1.2*p+1.2*fold);
  const light=available*(.48+.52*bloom)*(.61+.39*swell);
  const r=clamp(h,.84,1.54);
  // Short tilts travel through a common, slower swell. Opposite ends
  // catch the light out of phase, sometimes leaving a pair of slivers.
  const spread=ease(6,14,abs(C[0]-A[0]));
  const count=spread>.01?3:2;
  for(let j=0;j<count;j++){
    const phase=j===0?phi:phi+j*(2.21+seed*2.84)+
      p*(1.04+.53*j)+.69*sin(1.11*cross-.73*p+4*seed+j*1.45)+.9*detail;
    const angle=cos(phase);
    if(angle<.08)continue;
    const glint=ease(.08,.983,angle)*light*(j===2?spread:1);
    if(glint<.028)continue;
    const tilt=sin(phase),ragged=sin(37*seed+fold+j*8.16);
    const off=j===0?.45+.05*spread:(j===1?.17:.82);
    const u=clamp(off+.085*ragged+(.105+.022*j)*tilt,.052,.948),v=1-u;
    const x=v*v*A[0]+2*u*v*cx+u*u*C[0];
    const y=v*v*A[1]+2*u*v*mid+u*u*C[1]+(.17+.29*ragged+.19*tilt)*h;
    const tx=v*(cx-A[0])+u*(C[0]-cx),ty=v*(mid-A[1])+u*(C[1]-mid);
    const length=(j===0?1.10:.70)*(.78+.22*angle+.27*ragged+.19*swell);
    const frac=min(j===0?.18:.136,length*r/max(.95,abs(tx)));
    const dx=tx*frac,dy=ty*frac;
    // A soft shoulder under the central stroke, then a finer broken edge.
    if(j===0)line(c,x-1.23*dx,y-1.23*dy,x+1.15*dx,y+1.15*dy,'#edfffc',1.08*r,glint*.51);
    line(c,x-dx,y-dy-.08*r,x+dx,y+dy-.08*r,'#fffcf2',
      r*(j===0?.94:.82+.08*ragged),min(1,(j===0?1.68:1.52)*glint));
  }
}

// Trial 9. Only change the fine ink in retained water. Once a swell can
// run up to the slots, leave the previous breaking and wash drawing alone.
// Fade at very low wind and when the existing ink is already strongly driven.
function shelteredInk(f){
  return ease(.04,.94,retained-f.m-1.6*f.amp)*ease(.035,.245,f.strength)
    *(1-ease(.38,.91,f.strength));
}
// Project the varying sky reflection on the same wind field as the water.
// The windward edge can switch sides. Work in metres, not screen space,
// so the broad smooth patches stay in the same places in both projections.
function rippleInk(f,e,n,access){
  const a=f.ue*e+f.un*n,b=f.un*e-f.ue*n,p=f.gustPhase;
  const w=.106*a+.212*p+.92*sin(.103*b+.35*sin(.043*a+.07*p));
  const roll=.51*sin(w)+.30*cos(.177*b-.068*a-.129*p+.77*sin(w))
            +.19*sin(.218*a+.135*b+.393*p+.83*cos(.17*b));
  const fetch=clamp(access/max(.001,f.strength));
  const beach=ease(5,52,n-f.shore+6.5*roll);
  const pool=ease(.32,.83,fetch+.147*roll-.073*(1-beach));
  const streak=ease(-.39,.68,roll);
  return .21+(.19+.81*beach)*(.23+.38*streak)+pool*(1.12+.76*streak);
}

function creases(c,f,tonal){
  if(f.wind<.1||f.open>=1)return;
  const {ue,un,gustPhase:p}=f;
  // Bounds of the mapped pool projected on the wave normal and tangent.
  // A whole crest keeps its identity as the time advances or scrubs.
  for(let r=0;r<trains.length;r++){
    const [ka,kb,omega,phase,step,weight]=trains[r];
    const k=hypot(ka,kb),de=(ka*ue+kb*un)/k,dn=(ka*un-kb*ue)/k;
    const origin=omega*p+phase-PI/2;
    let near=1e3,far=-1e3,lo=1e3,hi=-1e3;
    for(const [e,n] of walls){
      const u=e*de+n*dn,v=e*dn-n*de;
      near=min(near,u);far=max(far,u);lo=min(lo,v);hi=max(hi,v);
    }
    const j0=floor((lo-12)/step),j1=Math.ceil((hi+12)/step);
    for(let i=floor((origin+k*(near-12))/TAU);i<=(origin+k*(far+12))/TAU;i++){
      const along=(i*TAU-origin)/k;
      const run=sin(18.37*i+7.97*r),drift=cos(i*8.27+r*2.64);
      for(let j=j0;j<=j1;j++){
        const salt=sin(13.72*i+91.917*j+3.44*r)*4783.82;
        const seed=salt-floor(salt);
        const skew=sin(21.59*seed+3.1*run);
        const b=(j+.46*drift+.83*(seed-.5))*step+.34*sin(.42*p+skew*5+run);
        const bend=sin(.32*b+3.8*run+.34*p);
        const fold=sin(.86*b-.39*p+drift*4.1+1.5*bend);
        const a=along+(.84*bend+.59*fold+.54*skew+.65*run)/k;
        const e=de*a+dn*b,n=dn*a-de*b,d=seaward(e)-n;
        if(n<1||d<0||e<west(n)||e>east(n))continue;
        const [x,y]=P(e,n,f.inside);
        if(x< -42||x>W+42||y>430)continue;
        const access=exposure(f,e,n),power=access*patch(f,e,n);
        const light=tonal?rippleInk(f,e,n,access):1;
        const gain=mix(1,light,tonal);
        const energy=min(1,ease(.012,.83,power)*gain)*ease(0,7,n)*ease(0,4,d)*ease(0,3.4,min(e-west(n),east(n)-e))*(1-f.open);
        if(energy<.012)continue;
        const bloom=.55+.30*sin(.61*p+27*seed+3*run)+.15*cos(.34*p+1.73*b+drift);
        const signal=(.23+.77*bloom)*energy;
        if(signal<.02)continue;
        const half=step*(.21+.26*bloom+.11*skew+.074*fold)*(1-tonal*(.044+.17*seed));
        const lean=.31*skew+.17*bend+.17*cos(.81*b+.34*p+drift);
        // Project a local tangent with slightly different curvature at each end.
        const alongW=f.ue*e+f.un*n,crossW=f.un*e-f.ue*n;
        const detail=sin(1.59*alongW+.47*crossW+2.23*p+.68*sin(.19*crossW-.32*f.t));
        const z=f.inside+(.104*windWave(f,e,n)+.027*detail)*power;
        const A=P(e-half*(dn+de*lean),n-half*(-de+dn*lean),z-.022*fold);
        const C=P(e+half*(dn+de*lean),n+half*(-de+dn*lean),z+.024*skew);
        const h=clamp((y-hz)*.0086,.74,2.13)*(.77+.33*weight);
        const tip=h*(.46+.88*bloom+.53*fold)*(1-.27*tonal);
        const mid=(A[1]+C[1])*.5-tip;
        const cx=x+h*skew;
        const alpha=signal*weight*(.85-.13*ease(247,385,y));
        // Pointed brush strokes, with a sliver of pale paper along the crest.
        c.beginPath();c.moveTo(...A);c.quadraticCurveTo(cx,mid,...C);
        c.quadraticCurveTo(cx+h*skew,mid+h*(2.3+.76*bloom)*(1-.24*tonal),...A);
        fill(c,ink,(.76+.178*tonal)*alpha);
        if(r<=1 || seed>=.53){
          c.beginPath();c.moveTo(A[0],A[1]-.16*h);
          c.quadraticCurveTo(cx,mid-.92*h,C[0],C[1]-.14*h);
          stroke(c,paper,h*(.61+.23*seed),(.79+.18*fold+.17*tonal)*alpha);
        }
        // Short companion facets follow the parent crest. Opposite slopes
        // catch the light at different times, leaving breaks in the ink.
        const extra=tonal*signal*(.48+.52*weight);
        if(extra>.045){
          const twist=sin(4.73*fold+.47*p+seed*19);
          const lit=ease(-.65,.92,twist+.31*detail);
          const k=.28+.41*seed;
          const dx=(C[0]-A[0])*.39,dy=(C[1]-A[1])*.31;
          const u=mix(A[0],C[0],k)+h*(skew+.73*twist);
          const v=mix(A[1],C[1],k)+h*(2.73+.69*fold+.56*detail);
          c.beginPath();c.moveTo(u-dx,v-dy);c.quadraticCurveTo(u+.34*dx,v-h*(.53+.59*lit),u+dx,v+dy);
          stroke(c,seaInk,(.68+.42*seed)*h,extra*(.24+.34*lit));
          if(lit>.13)line(c,u-.64*dx,v-.64*dy-1.16*h,u+.7*dx,v+.7*dy-h,paper,h*.89,extra*f.sheen*lit*1.07);
        }
        catchLight(c,f,A,cx,mid,C,h,seed,energy,bloom,fold,detail,alongW,crossW);
      }
    }
  }
}

// White water stays coupled to the edge at which a wave actually landed.
// Sample its earlier phases to leave a short, drifting wake on the pool side.
function innerWash(c,f){
  if(f.open===1)return;
  for(let i=0;i<165;i++){
    const e=-46.2+.5*i, l=crest(f,e);
    const edge=l.n;
    if(l.falls<.001)continue;
    for(let j=0;j<11;j++){
      let d=.4+j*.93+.24*sin(i*.49+j*.7+f.t);
      const pulse=wash(f,e,l,d),tail=wash(f,e,l,d,.55);
      const alpha=(ease(.002,.08,pulse)+.71*ease(.003,.08,tail)+
        .33*ease(.003,.12,wash(f,e,l,d,1.08)))*exp(-.091*d);
      if(alpha<.018)continue;
      const x=e+clamp(-f.kx/f.k,-.55,.55)*.38*d, y=edge-d;
      const z=f.inside+.6*pulse+.019*sin(i*1.72+j+f.t);
      const A=P(x-.21,y,z),B=P(x+.47,y+.28*sin(2*i+.94*f.t+j),z);
      const opacity=clamp(alpha*(.76+.22*sin(i*2.39+f.t*1.92+j*.47)));
      if(j%3===1)line(c,A[0],A[1]+.9,B[0],B[1]+1,seaInk,1.28,opacity*.63);
      segment(c,A,B,'#fffdf2',1.67+.93*cos(.64*i+j+f.t),opacity);
    }
  }
}

function insideLines(c,f){
  if(f.open===1)return;
  const points=[...outline(f.inside),[-68,415+10*f.open]],liquid=1-ease(.05,.93,f.open);
  c.save();path(c,points);c.closePath();c.clip();
  // Tint fades as the crest is inundated.
  let g=c.createLinearGradient(0,214,0,433);
  g.addColorStop(0,'#c4dcd5');g.addColorStop(.58,'#cfe0d6');g.addColorStop(1,'#e5e6cd');
  c.globalAlpha=liquid;c.fillStyle=g;c.fillRect(0,164,W,H);c.globalAlpha=1;
  const tonal=shelteredInk(f);
  let r=random(241),heads=[];for(let j=-81;j<=96;j++)heads.push(crest(f,j));
  for(let y=206,j=0;y<=437;y+=(f.compact?6.5:4.2)+(y-206)*.018,j++){
    let row=[];
    for(let x=-5;x<=1105;x+=5){
      const [e,n]=ray(x,y,f.inside),l=heads[clamp(round(e)+81,0,heads.length-1)];
      if(n>l.n+7||n< -12||e<west(n)-4||e>east(n)+4){row.push([x,y]);continue}
      const field=pool(f,e,min(n,l.n),l),base=P(e,n,field)[1];
      let dy=whorl(f,e,n)*(2.88+2.38*ease(217,400,y))*ease(0,12,l.n-n)*ease(2,17,n);
      // The wake deforms the pool contour as well as carrying white water.
      dy-=clamp((field-f.inside)*23,-2.7,3.5)*ease(0,2,l.n-n);
      const drift=(1-f.open)*clamp(1.45*exposure(f,e,n));
      const turn=sin(.13*x+2.76*j+.62*sin(.076*x-.42*f.gustPhase));
      const irregular=.93*turn+.47*sin(.42*x+sin(x*.133+j)+.83*f.gustPhase+j*.97);
      row.push([x,base+dy+drift*irregular])
    }
    for(let k=0;k<row.length-2;){
      const a=k,b=min(row.length-1,k+2+floor(r()*6));
      k=b+(r()<.67?floor(1+r()*5):0);
      const [e,n]=ray(row[(a+b)>>1][0],y,f.inside);
      let alpha=(.055+.23*clamp(exposure(f,e,n)+.34*f.open))*(.41+.59*r());
      alpha*=.90+.10*clamp(exposure(f,e,n)*1.6)*sin(.77*f.gustPhase+e*.73+j*1.7);
      // Let the broader etched lines recede between packets of ripples.
      if(tonal)alpha*=mix(1,.27+.33*rippleInk(f,e,n,exposure(f,e,n)),tonal);
      path(c,row.slice(a,b+1));stroke(c,j%4===0?deep:ink,j%4===0?1.13:.91,alpha*liquid);
      if(r()>.58)segment(c,row[b-2],row[b],paper,1.20,alpha*liquid)
    }
  }
  creases(c,f,tonal);innerWash(c,f);c.restore()
}
// Trial 2. Only the eastern outer face. Sample recent local contacts with the
// wall at earlier wave phases. This is an optical footprint, never a head
// of water. Seeking in a replay reproduces the same patch of residual foam.
function eastRemnant(f,e,n,z){
  if(f.open>=1 || f.s.wave<=.06)return 0;
  const zone=1-.62*ease(12,60,abs(n-92));
  let acc=0;
  const dt=min(.56,.14*f.s.period);
  for(let i=0;i<17;i++){
    const age=(i+.5)*dt;
    const impact=sea(f,e,n,f.p-f.om*age);
    acc+=ease(z-.285,z+.03,impact)*ease(.055,.245,impact-f.m)*exp(-age/4.6)*dt;
  }
  return (1-exp(-2.88*acc))*zone*(1-f.open)*ease(.06,.42,f.s.wave);
}
// Break up the foam margin with sweeping eddies and smaller, drifting flecks.
// Outward offsets are in metres along the sea-side normal of the wall.
function lace(c,xy,u,v,n,level,f,foam){
  if(foam<.015)return;
  const t=f.t,a=n+.63*t,b=n-.32*t;
  const curl=.49*sin(.84*a+sin(.29*b))+.31*sin(1.74*b-.67*t)+.2*cos(3.72*a);
  const spread=(1.17+3.55*foam)*(1+.41*curl+.16*sin(.28*n+1.15*t));
  const at=(s,w)=>xy(s,breadth+w,level-.024*w+.04*sin(.83*a-w));
  const key=.52*a+.88*cos(1.3*b+.31*t);
  const edge=.11+.05*sin(3*b);
  const root=at(u,edge),far=at(v,edge);
  polygon(c,[root,far,at(v,spread),at(u,spread)],'#edf2df',foam*(.45+.14*curl));
  segment(c,root,far,'#fffef7',2.7+1.4*curl,foam*.92);
  for(let k=0;k<6;k++){
    const p=key*(1.5+.28*k)-t*(.54+.09*k)+k*7.5;
    const off=(.45+k+.35*sin(p))*spread/5;
    const reach=.11+.38*(1+sin(2.53*p));
    const light=foam*(1-.119*k)*(.73+.21*cos(2.8*p));
    segment(c,at(u,off),at(v,off+reach),k>1&&cos(4.7*p)>.7?seaInk:'#fffef6',
      1.45+.7*sin(p)+.45*cos(3.12*p),light);
  }
}
function ramp(c,a,b,f,index){
  const dx=b[0]-a[0],dy=b[1]-a[1],len=hypot(dx,dy);
  const across=[-dy/len,dx/len];
  const xy=(s,w,z)=>P(a[0]+s*dx+w*across[0],a[1]+s*dy+w*across[1],z);
  const solid=1-ease(3.52,3.85,f.m),count=max(4,Math.ceil(len/.46)),front=index===3,near=index>=5;
  if(solid<.0001)return;
  for(let j=0;j<count;j++){
    const u=j/count,v=min(1,(j+1.03)/count);
    const e=mix(a[0],b[0],u),n=mix(a[1],b[1],u);
    const l=front?crest(f,e):null;
    const z=front?l.top:lip;
    const zSea=front?l.z:sea(f,e,n);
    const head=front?l.rise:max(0,zSea-z);
    const mid=front?l.mid:0,inward=front?l.exit:0;
    const film=max(head,.94*mid,.9*inward);
    const expose=solid*(1-.96*ease(.002,.093,film));
    const top=[xy(u,0,z),xy(v,0,z),xy(v,breadth,z),xy(u,breadth,z)];
    const faceHeight=near?min(z,max(zSea,ledge(e+2,n),lip-.31-1.82*clamp((n-10)/120))):min(z,f.inside);
    const t=near?breadth:0;
    const face=[xy(u,t,z),xy(v,t,z),xy(v,t,faceHeight),xy(u,t,faceHeight)];
    if(z-faceHeight>.002){
      polygon(c,face,deep,expose);
      segment(c,face[3],face[2],carbon,1.28,expose);
      if(near&&j%4===0)segment(c,face[0],face[3],'#8ba497',.94,.66*expose);
    }
    polygon(c,top,j%4===0?'#858766':'#68785e',expose);
    segment(c,top[0],top[1],carbon,1.37,expose);
    segment(c,top[3],top[2],deep,1.37,expose);
    if(j%6===0)segment(c,top[0],top[3],paper,.84,expose*.58);
    if(front){
      // Draw the wetted part of each half of the crest separately. An
      // advancing front can stop before reaching the inner edge.
      const q=[head,mid,inward];
      for(let m=0;m<2;m++){
        const h=q[m],k=q[m+1];
        if(h+k<.001)continue;
        const x=breadth*(1-.5*m);
        const wet=solid*ease(.0005,.057,max(h,k));
        const out=xy(u,x,z+h),inside=xy(u,x-.5*breadth,z+k);
        polygon(c,[out,xy(v,x,z+h),xy(v,x-.5*breadth,z+k),inside],'#78a69f',wet);
        segment(c,out,inside,paper,1.84,wet*(.71+.19*sin(j*.97+3*f.t)));
      }
      if(inward>.001&&l.falls){
        const air=ease(0,.075,inward)*l.falls;
        const start=xy(u,0,z+inward),end=P(e,n-.72*air,f.inside+.45*l.landed);
        c.beginPath();c.moveTo(...start);c.quadraticCurveTo(end[0],start[1],...end);
        stroke(c,'#fffef7',2,air*.94)
      }
    }
    // Transient foam along the seaward face. It can persist as the
    // water draws back, even when there is no flow into the pool.
    if((front||near)&&f.open<.99){
      const faceN=front?l.n+breadth:n;
      const impulse=ease(z-.22,z+.045,zSea)*ease(.06,.31,zSea-f.m);
      const before=sea(f,e,faceN,f.p-f.om*.48), older=sea(f,e,faceN,f.p-f.om*1.10);
      const trailing=ease(z-.19,z+.046,before)*ease(.055,.26,before-f.m);
      const froth=max(impulse,trailing*.92,ease(z-.20,z+.045,older)*ease(.06,.29,older-f.m)*.79,
        .56*ease(z-.12,z+.034,sea(f,e,faceN,f.p-f.om*1.65))*ease(.16,.42,z-f.m));
      const fade=froth*(1-f.open)*ease(.025,.39,f.s.wave)*solid;
      const memory=index===6?eastRemnant(f,e,n,z)*solid:0;
      if(memory>.015)lace(c,xy,u,v,n,max(zSea,faceHeight),f,memory);
      if(fade>.01){
        const key=e*.49+n*.29;
        const width=1.65+1.23*trailing+.61*sin(3*key+2.8*f.t);
        const high=max(zSea,near?faceHeight:min(z-.07,zSea+.06));
        const p=xy(u,breadth,high);
        segment(c,p,xy(v,breadth,high),'#fffef7',width+1.35,.9*fade);
        for(let k=0;k<4;k++){
          const phase=key*(3.1+2*k)+k*1.9+f.t*(1.5+.19*k);
          const w=breadth+.27+(.66+1.05*trailing)*k+.64*sin(phase);
          const y=high-.055*k+.034*sin(phase*.67);
          const s=xy(u,w,y),end=xy(v,w+.28*cos(phase),y-.015);
          segment(c,s,end,k===3&&j%4===0?seaInk:paper,1.05+.9*(1+sin(phase))*.5,fade*(1-.175*k)*(.74+.25*cos(2*phase)));
        }
      }
      if(near && index===6 && faceHeight<z-.015){
        // Thin drainage is constrained to a previously wetted edge or a
        // lower gap where the retained water actually reaches the outlet.
        // The film runs down the OUTER face, shortening on the next rise.
        const atGap=abs(((j*len/count+4.7)%13)-6.5)<.36;
        const above=atGap?max(0,f.inside+chop(f,e-1,n)-retained):0;
        const ebb=ease(.03,.2,f.inside-zSea);
        const runoff=max(ease(z-.075,z+.07,before),.84*ease(z-.055,z+.10,older),
            .52*ease(z-.028,z+.10,sea(f,e,faceN,f.p-f.om*1.49)));
        // Some of the receding film remains visible as strands. Only
        // drain a wet crest. The aerated water below may outlast this.
        const lastWet=max(ease(z-.035,z+.065,sea(f,e,n,f.p-f.om*1.94)),
                           .68*ease(z-.02,z+.07,sea(f,e,n,f.p-f.om*2.37)));
        const fringe=.53+.27*sin(n*1.42+.31*f.t)+.2*cos(n*4.27-.78*f.t);
        const sheet=ebb*max(.98*ease(.002,.05,above),runoff,.85*lastWet*fringe)*solid;
        // A splash falling back down the outside can leave the face damp
        // below a dry crest. Render glints below the local splash height,
        // distinct from the bright, crest-to-water drainage strands.
        if(memory>.04){
          const a=.5*(u+v),height=z-faceHeight;
          const reached=min(z-.012,max(before,older,faceHeight));
          const shine=memory*ebb*fringe*ease(.025,.17,height);
          if(reached>faceHeight+.01){
            const toe=xy(a,breadth+.04,faceHeight);
            segment(c,xy(a,breadth,reached),toe,'#c5ddd6',2.5,.68*shine);
            const trace=.5+.5*sin(7.4*f.t+1.71*n+.4*sin(3*n));
            segment(c,xy(a,breadth,mix(faceHeight,reached,trace)),toe,paper,1.2,.75*shine);
          }
        }
        if(sheet>.005){
          const where=(u+v)/2;
          const end=xy(where,breadth+.09,faceHeight);
          segment(c,xy(where,0,z),xy(where,breadth,z),paper,1.52,.63*sheet);
          segment(c,xy(where,breadth,z),end,paper,1.96+1.05*fringe,.93*sheet);
          const run=(f.t*2.65+j*.27)%1;
          segment(c,xy(where,breadth+.035,mix(z,faceHeight,run*.62)),
            xy(where,breadth+.08,mix(z,faceHeight,run)),paper,1.05,sheet*.84);
          segment(c,end,xy(v,breadth+.27,faceHeight+.01),paper,2.05,.89*sheet);
        }
      }
    }
  }
}
function fittings(c,f){
  let z=max(lip,f.inside,f.m);
  // Posts remain visible when the wall disappears. Exact elevations are estimates.
  for(let [e,n] of [[-46.3,161.9],[41.3,169.4]]){
    let [x,y]=P(e,n,z),h=y-P(e,n,lip+3.68)[1];
    basket(c,x,y,h*1.22,7.25,true)
  }
  for(let [e,n] of [[-4.4,seaward(-4.4)],[east(96),96],[west(82),82],[88.2,12.8]]){
    let [x,y]=P(e,n,z),h=y-P(e,n,lip+2.08)[1],w=clamp((y-hz)*.058,5.8,15.2);
    notice(c,x,y,h*1.06,w);
    for(let j=1;j<6;j++)line(c,x-1+sin(j+f.t),y+j*1.35,x+1.2+sin(j+f.t),y+j*1.35,deep,1.05,.33*(1-j/6))
  }
  for(let [e,n,d] of [[-42.7,162.3,1],[37.8,169.9,-1],[east(91),91,1],[west(74),74,-1]]){
    const [x,y]=P(e,n,z),unit=clamp((y-hz)/165,.52,1.39)*(1-.32*ease(3.5,4.23,f.inside));
    ladder(c,x,y,unit,d,0)
  }
}
function nearCoast(c,f){
  const r=random(421),y0=407+18*ease(3.37,4.18,f.inside);
  if(f.m<3.35){
    const a=1-ease(2.6,3.35,f.m);
    polygon(c,[[-5,392],[170,401],[175,412],[-5,421]],'#cfded4',a*.65);
  }
  // The eastern end of the sand and the return in the promenade. Only this
  // sliver of beach is visible from the chosen easterly viewpoint.
  let sandEdge=[];
  for(let x=-10;x<330;x+=3.5){
    let y=y0+.025*x+.24*max(0,x-154)+3.4*sin(.024*x)+1.45*sin(x*.052+.34*f.p);
    sandEdge.push([x,y]);
  }
  const amount=1-ease(3.51,4.02,f.inside);
  if(amount>0){
    polygon(c,[...sandEdge,[500,557],[-10,555]],'#e9dfc9',amount);
    for(let i=0;i<720;i++){
      let x=r()*207,y=y0+12+x*.12+r()*46;
      dot(c,x,y,.25+r()*.89,sand,r()*.59*amount)
    }
  }
  const top=x=>450+.094*x;
  polygon(c,[[-10,top(-10)],[1110,top(1110)],[1110,H],[-10,H]],'#e5dfd0');
  for(let j=0;j<13;j++)line(c,0,top(0)+j*9.9,W,top(W)+j*10.7,sand,.83,j%4?.22:.51);
  for(let x=-90;x<W;x+=96)line(c,x,top(x),x+95,H,deep,.76,.36);
  line(c,0,top(0),W,top(W),deep,2.27);
  for(let x=0;x<W;x+=62){
    if(x>80&&x<174)continue;
    let y=top(x);line(c,x,y-23,x+1,y,carbon,2.9);dot(c,x,y-23,1.64,carbon);
    line(c,x+1,y,x+12,y+6,sand,1.67,.72)
  }
  for(let dy of [10,21]){
    for(let [x,X] of [[0,62],[186,W]]){
      line(c,x,top(x)-dy,X,top(X)-dy,paper,4.65);
      line(c,x,top(x)-dy,X,top(X)-dy,deep,dy===10?1.47:1.94)
    }
  }
  // Short double handrail down the access steps and a small beach board.
  for(let i=0;i<6;i++)line(c,63+i*3,top(62)-i*4,184+i*1.9,top(185)-i*4,sand,1.11);
  for(let x of [62,186]){
    line(c,x,top(x)-22,x+18,top(x)-37,carbon,2.36);
    line(c,x+18,top(x)-37,x+18,top(x)-18,carbon,2.01)
  }
  notice(c,33,top(33),39,17)
}
function lookout(c,f){
  horizon(c,f);breakers(c,f);platform(c,f);insideLines(c,f);openChop(c,f);
  // Reflection crosses open water and the pool with a break at the wall.
  skyTracks(c,f,(x,u)=>{
    let y=hz+4+u*135,[e,n]=ray(x,y,f.inside);
    let inBay=n<=seaward(e)&&e<east(n)&&e>west(n);
    if(!inBay&&y>hz+54&&ledge(e,n)>f.m)return null;
    return y+.87*sin(15*u+.75*f.p);
  });
  // Continuous substructure through the corner and alongside the eastern ledge.
  const a=P(...walls[6],lip),b=P(...walls[7],lip),d=P(...walls[8],lip);
  const dry=1-ease(2.28,3.02,f.m);
  polygon(c,[a,b,d,[d[0],d[1]+7],[b[0],b[1]+14],[a[0]+6,a[1]+12]],deep,dry);
  for(let i=0;i+1<walls.length;i++)ramp(c,walls[i],walls[i+1],f,i);
  fittings(c,f);shoreWash(c,f);nearCoast(c,f)
}

// North up. Same mapped polygon, wind shelter and speed as the two perspective views.
function windPlan(c,f) {
  const at=(e,n)=>[528+2.44*e,473-2.44*n],r=random(548);
  const w=walls.map(p=>at(...p));
  const beach=at(0,0)[1];
  function text(x,y,s,size=20,align='center',color=deep,font='monospace'){
    c.font=size+'px '+font;c.textAlign=align;c.fillStyle=color;c.fillText(s,x,y)
  }
  const g=c.createLinearGradient(0,0,0,beach);
  g.addColorStop(0,'#bccfc9');g.addColorStop(1,'#e4e7d7');
  c.fillStyle=g;c.fillRect(0,0,W,beach);
  for(let i=0;i<1400;i++){
    let x=r()*W-7,y=r()*beach;
    line(c,x,y,x+5+r()*18,y+1.5*sin(i*.78+f.t),i%3?ink:paper,.88,.12+r()*.2)
  }
  c.save();path(c,w);c.lineTo(w[w.length-1][0],beach);c.lineTo(w[0][0],beach);c.closePath();c.clip();
  c.fillStyle='#ebebda';c.fillRect(0,0,W,H);
  for(let n=0;n<=173;n+=2){
    for(let e=-77;e<98;e+=2){
      let p=exposure(f,e,n),[x,y]=at(e,n);
      c.fillStyle='rgba(57,124,134,'+min(.58,.035+.39*p)+')';c.fillRect(x,y,5,5)
    }
  }
  for(let n=3;n<171;n+=4.5){
    for(let e=-75;e<96;e+=13){
      let power=exposure(f,e,n),len=8+r()*6;
      c.beginPath();
      for(let i=0;i<=9;i++)c.lineTo(...at(e+i*len/9,n+windWave(f,e+i*len/9,n)*power*1.55));
      stroke(c,deep,.95,.075+.42*clamp(power))
    }
  }
  c.restore();
  c.fillStyle='#e9dcc2';c.fillRect(0,beach,W,H-beach);
  for(let j=0;j<850;j++)dot(c,r()*W,beach+r()*(H-beach),.3+r(),sand,.38);
  line(c,0,beach,W,beach,deep,1.8);
  path(c,w);stroke(c,paper,9,.85-f.open*.53);
  c.setLineDash(f.open>.45?[9,5]:[]);path(c,w);stroke(c,deep,4.5,1-.66*f.open);c.setLineDash([]);
  for(const i of [0,3,5,8]){dot(c,...w[i],6.5,paper);dot(c,...w[i],4.8,rust)}
  const dx=-f.ue,dy=f.un,l=min(152,43+7*f.wind),cx=545,cy=262;
  c.save();c.translate(cx,cy);c.rotate(atan2(dy,dx));
  if(f.wind>.08){
    for(let [color,lineWidth] of [[paper,10],[rust,4]]){
      line(c,-l,0,l,0,color,lineWidth);line(c,l,0,l-24,13,color,lineWidth);line(c,l,0,l-24,-13,color,lineWidth);
    }
    let p=((f.t*.35)%1)*l*2-l;dot(c,p,0,6,rust)
  }
  c.restore();
  const small=f.compact;
  const name=compass[round(f.deg/22.5)%16];
  c.fillStyle=paper;c.globalAlpha=.90;c.fillRect(30,147,249,164);c.globalAlpha=1;
  text(52,183,'WIND FROM',small?34:20,'left',sky);
  text(52,235,f.wind>.08?name:'Calm',small?53:49,'left',deep,'Georgia');
  text(52,283,f.wind.toFixed(1)+' m/s',small?38:30,'left',rust);
  text(543,37,'OPEN SEA',small?32:20);text(540,527,'BEACH  /  CLIFFS',small?34:22);
  text(938,65,'N',small?40:27);
  line(c,938,78,938,147,deep,2.5);polygon(c,[[938,78],[929,104],[938,100],[947,104]],deep);
  for(let i=0;i<100;i++){c.fillStyle='rgba(57,124,134,'+(.04+.53*i/99)+')';c.fillRect(831+i*2,260,2,19)}
  text(933,244,small?'EXPOSURE':'WIND EXPOSURE',small?34:21);
  text(831,319,'Less',small?35:21,'left');text(1031,319,'More',small?35:21,'right');
  if(!small)text(932,408,'Illustrative',20);
}

// A changing three-colour print. Use the selected instant, never the animation
// frame count, to decide the light, cloud, precipitation and visibility.
function atmosphere(s){
  const solar=s.bodies.sun.alt,code=s.code;
  const day=ease(-7,6,solar),night=1-ease(-12,-2,solar);
  const gold=ease(-10,-1.2,solar)*(1-ease(.4,10,solar));
  const cloud=Number.isFinite(s.cloud)?clamp(s.cloud/100):[0,.2,.6,1][code]??.95;
  const fog=max(code===45||code===48?.8:0,1-ease(300,4800,s.visibility??20000));
  const snow=(code>=71&&code<=77)||code===85||code===86;
  const wet=code>=51&&(code<=67||code>=71);
  const storm=code>=95;
  const rate=wet?max(.01,s.rain*(s.current?3600/(data.airInterval||900):1)):0;
  const rain=wet?clamp(.12+.4*sqrt(rate)+(storm?.26:0),.12,1):0;
  const beam=(1-.94*ease(.42,1.12,cloud))*(1-.83*fog)*(1-.76*rain);
  return {day,night,gold,cloud,fog,rain,storm,snow,beam}
}
const blendInk=(a,b,u)=>a.map((v,i)=>mix(v,b[i],clamp(u)));
const tint=a=>'rgb('+a.map(x=>round(x)).join(',')+')';
// Sketched banks of cloud. Small detached wisps move faster than the high veil.
function vapour(c,f,h,w){
  const {day,cloud,fog,gold,night}=w,randomCloud=random(32791);
  if(cloud<.015)return;
  const drift=w.cross*(f.wind*1.22+.2);
  for(let i=0;i<12;i++){
    const z=i%3,spread=120+randomCloud()*190+115*cloud;
    const at=(i*457+155+94*randomCloud()-f.t*drift*(.48+.28*z))%(W+850);
    const cx=(at+W+850)%(W+850)-425;
    const thresh=.013+.073*((i*7)%12),scale=ease(thresh,thresh+.21,cloud);
    const cy=h*(.1+.252*z+.18*randomCloud()),height=h*(.06+.13*randomCloud())*(1-.11*z);
    let phase=5.5*randomCloud()+.073*f.t;
    if(!scale||cx+spread<0||cx-spread>W)continue;
    const edge=[],bottom=[];
    for(let k=0;k<=64;k++){
      const u=k/64,a=sin(PI*u),x=cx+spread*(2*u-1);
      const shape=.71+.19*sin(14*u+phase)+.11*cos(25*u+phase*.36)+.069*sin(55*u+i)+.015*cos(81*u);
      const y=cy-3.5*sin(7*u+phase)+2.6*sin(17*u+phase);
      edge.push([x,y-height*pow(a,.53)*shape]);
      bottom.push([x,y+height*a*(.23+.12*sin(9*u+phase))])
    }
    const dark=blendInk([27,45,65],[92,125,129],day);
    const pale=blendInk([100,135,153],[255,252,234],day);
    const bright=tint(blendInk(pale,[252,182,127],gold*.62));
    const alpha=scale*(1-.7*fog),body=tint(blendInk(dark,pale,(z===2?.62:.24)+.13*sin(i)));
    polygon(c,[...edge,...bottom.slice().reverse()],body,alpha*(.23+.32*cloud));
    path(c,edge);stroke(c,bright,1.65,.53*alpha);
    path(c,bottom);stroke(c,tint(dark),1.27,.46*alpha);
    for(let j=1;j<=3;j++){
      c.beginPath();
      for(let k=2+j*3;k<=62-j*3;k++)c.lineTo(edge[k][0],mix(edge[k][1],bottom[k][1],.13*j)+.94*cos(k*.37+phase));
      stroke(c,bright,.9,alpha*(.38-.057*j))
    }
    for(let j=0;j<4;j++)line(c,cx-spread*(.68-j*.11),cy+height*(.32+.09*j),cx+spread*(.55-.1*j),cy+height*(.32+.09*j)+1,night>.5?bright:sky,1,.22*alpha)
  }
}
function air(c,f,horizon,wide){
  const w=atmosphere(f.s),{day,cloud,night,gold,rain,fog}=w;
  w.cross=wide?f.ue*cosY-f.un*sinY:f.un;
  f.weather=w;f.beam=w.beam;f.sheen=skySheen(w);
  const bodies=skyPositions(f.s.bodies,wide);f.lights=bodies;
  const h=wide?hz:V(-back,f.inside);
  c.save();c.beginPath();c.rect(0,0,W,horizon);c.clip();
  const wash=c.createLinearGradient(0,0,0,h);
  const tone=(a,b,evening,y)=>{
    let col=blendInk(a,b,day);
    col=blendInk(col,blendInk([59,81,99],[168,187,187],day),cloud*(.15+.28*day)*(1-.68*y));
    col=blendInk(col,evening,gold*(.25+.75*y)*(1-.46*cloud));
    return tint(blendInk(col,[40,62,87],rain*(.16+.15*y)))
  };
  wash.addColorStop(0,tone([14,36,58],[152,201,211],[183,132,112],0));
  wash.addColorStop(.65,tone([45,78,98],[224,233,222],[237,158,110],.65));
  wash.addColorStop(1,tone([91,126,141],[252,242,216],[253,186,115],1));
  c.fillStyle=wash;c.globalAlpha=.93;c.fillRect(0,0,W,horizon);c.globalAlpha=1;
  const r=random(101);
  for(let i=0;i<62;i++){
    const x=r()*W,y=r()*h,len=14+r()*150;
    line(c,x,y,x+len,y+.7*sin(i),i%3?paper:deep,.6+.6*r(),.08+.09*r());
  }
  for(let i=0;i<100;i++){
    const x=8+r()*1084,y=7+r()*(h-15),a=(.6+.32*sin(.71*f.t+42*r()))*night*(1-cloud)**2;
    if(a<.02||bodies.some(o=>hypot(x-o.x,y-o.y)<o.r+12))continue;
    if(i%9)dot(c,x,y,.6+1.69*r(),'#fff9da',a);
    else{line(c,x-4,y,x+4,y,paper,1.5,a);line(c,x,y-6,x,y+6,paper,1.5,a)}
  }
  for(const o of bodies){
    const glow=c.createRadialGradient(o.x,o.y,o.r*.65,o.x,o.y,o.r*4.9);
    glow.addColorStop(0,o.solar?'rgba(255,211,143,.74)':'rgba(253,249,215,.52)');
    glow.addColorStop(1,'rgba(253,247,216,0)');
    c.fillStyle=glow;c.globalAlpha=.45+.55*w.beam;c.fillRect(0,0,W,h);c.globalAlpha=1;
    printSkyBody(c,o,f,wide)
  }
  vapour(c,f,h,w);
  // Veil the sun and moon with the same ink as the sky in overcast conditions.
  c.fillStyle=wash;c.globalAlpha=.68*ease(.79,1,cloud)+.07*rain;c.fillRect(0,0,W,horizon);c.globalAlpha=1;
  if(cloud>.65)vapour(c,f,h,{...w,cloud:.56*cloud});
  for(let i=0;i<4;i++){
    const x=(wide?249+47*i:796+43*i)+24*sin(.24*f.t+i)+21*sin(i*1.7);
    const y=h*.42+23*sin(i*3.96+1)+8*sin(f.t*.54+i),u=1-i*.165,v=5+6*sin(f.t*2.24-i*.92);
    const opacity=bodies.reduce((a,o)=>a*ease(o.r+4,o.r+36,hypot(x-o.x,y-o.y)),1);
    c.beginPath();c.moveTo(x-17*u,y-u*v);c.quadraticCurveTo(x-7*u,y-10*u,x,y);c.quadraticCurveTo(x+6*u,y-10*u,x+17*u,y-.86*u*v);
    stroke(c,carbon,2.42*u,.86*opacity*day*(1-.74*rain)*(1-fog))
  }
  c.restore()
}
function weatherLight(c,f,wide){
  const w=f.weather,{day,cloud,rain,fog,snow}=w;
  const horizon=wide?hz:V(-back,f.inside),front=wide?H:V(0,f.inside);
  // Preserve the section's paper below the cut plane.
  const grad=c.createLinearGradient(0,horizon-9,0,front+48);
  const depth=clamp(.45*(1-day)+.094*cloud+.065*rain);
  grad.addColorStop(0,'rgba(15,47,68,0)');
  grad.addColorStop(.105,'rgba(15,47,68,'+depth+')');
  grad.addColorStop(.85,'rgba(21,57,76,'+depth*.82+')');
  grad.addColorStop(1,'rgba(43,62,74,'+depth*(wide?.59:.04)+')');
  c.fillStyle=grad;c.fillRect(0,0,W,H);
  if(fog>.01){
    const fogG=c.createLinearGradient(0,0,0,front);
    fogG.addColorStop(0,'rgba(192,196,181,.55)');fogG.addColorStop(horizon/front,'rgba(213,213,195,.99)');fogG.addColorStop(1,'rgba(219,216,195,.05)');
    c.fillStyle=fogG;c.globalAlpha=fog;c.fillRect(0,0,W,H);c.globalAlpha=1
  }
  if(rain<=0)return;
  // Wind is reported FROM its bearing. Rain travels downwind in both views.
  const rng=random(7851),slope=clamp(-w.cross*f.wind*.067,-1.04,1.04);
  const speed=snow?48:261,inkDrop=snow||day<.55?'#fffce9':'#284952';
  for(let i=0;i<50+245*rain;i++){
    const z=rng(),d=front*(.63+.37*rng()),y=(rng()*d+f.t*speed*(.55+z*.7))%d;
    let x=(rng()*W+y*slope+W)%W;
    if(snow)dot(c,x+12*sin(i+f.t*1.31),y,1.68+z*2.05,inkDrop,.51+.33*z);
    else{
      const l=(7+11*z)*(1+.45*rain);
      line(c,x,y,x+l*slope,y+l,inkDrop,1.08+z*.9,(.27+.29*z)*(.68+.63*rain))
    }
  }
  if(snow)return;
  for(let i=0;i<22+rain*58;i++){
    const x=175+865*rng(),y=horizon+28+rng()*(wide?117:98),age=(f.t*(1.9+rng())+rng())%1;
    c.beginPath();c.ellipse(x,y,1+age*10,.3+age*2.3,0,0,TAU);stroke(c,paper,1.6,(1-age)*.76)
  }
}
// Advisory symbol, deliberately oversized. It marks the whole bathing water.
function signalFlag(c,f,variant){
  let [x,y]=variant===0?S(-46.1,seaward(-46.1)+.45,lip+3.68):variant===1?P(41.3,169.4,lip+3.68):[616,64];
  const h=variant===2?0:min(118,y-12),dir=variant===2||x<345?1:-1;
  c.save();c.translate(x,y);c.scale(dir,1);
  if(h){line(c,0,0,0,-h,paper,9);line(c,0,0,0,-h,deep,4.7)}
  c.translate(0,-h);
  const ripple=x=>x*.078*sin(x*.063-f.t*(1.85+.18*f.wind))-.034*x;
  const cloth=[];
  for(let i=0;i<=120;i+=3)cloth.push([i,4+ripple(i)]);
  cloth.push([94,39+ripple(94)]);
  for(let i=120;i>=0;i-=3)cloth.push([i,74+ripple(i)]);
  polygon(c,cloth,'#b4261b');stroke(c,paper,4.75);
  const v=ripple(41);
  line(c,41,20+v,41,41+v,paper,9);dot(c,41,56+v,5.1,paper);
  for(let j=0;j<3;j++)line(c,68+j*8,14+ripple(68+j*8),61+j*8,61+ripple(61+j*8),paper,1.35,.44);
  dot(c,0,0,5.5,deep);c.restore()
}

function draw(canvas,variant,m,t,opts={}){
 const c=canvas.getContext("2d");
 c.save();c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
 c.lineJoin=c.lineCap="round";
 let f=motion(conditions(m,opts.current),t,opts);backing(c);
 if(variant===0)section(c,f);else if(variant===1)lookout(c,f);else windPlan(c,f);
 if(variant!==2)weatherLight(c,f,variant===1);
 if(opts.flag)signalFlag(c,f,variant);
 finish(c);c.restore()
}
function touch(i,m,x,y){
  const water=level(conditions(m));
  if(!i){
    const e=clamp((y-V(0,water))/2.973,-44,-3);
    return {e,n:clamp((x-shoreX-e*1.18)/SX,10,L-9)};
  }
  let [e,n]=ray(x,y,water);
  return {e:clamp(e,-58,77),n:clamp(n,7,L-12)}
}
window.TidalInk={atmosphere,ephemeris,skyPositions,load,draw,conditions,cycle,position,crest,motion,sea,pool,touch,exposure,whorl,windWave,P,ray};
})();

window.startWalpole=function(){
const marks={
  tide:'<path d="M2 10q2.5-3 5 0t5 0 5 0 5 0M2 15q2.5-3 5 0t5 0 5 0 5 0M2 20q2.5-3 5 0t5 0 5 0 5 0M12 7V1m-3 3 3-3 3 3"/>',
  sea:'<path d="M3 19q3-3 6 0t6 0t6 0M3 15q3-3 6 0t6 0t6 0M5 10a7 7 0 0 1 14 0M8 10a4 4 0 0 1 8 0M2 11h20"/>',
  air:'<path d="M10 13V5a2 2 0 1 1 4 0v8a4.5 4.5 0 1 1-4 0ZM12 9v7m5-10h4m-4 4h2m-2 4h4"/><circle cx="12" cy="17" r="1.4" fill="currentColor"/>',
  wind:'<path d="M2 9h10a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2.5-2.5M2 15h10a3 3 0 1 1-3 3"/>',
  waves:'<path d="M2 19h20M2 16c8-1 6-12 15-11 3 .2 4 2 4 4-6-3-7 6 1 7H2Zm3 0q5-2 6-6M13 16q-2-3 1-6"/>',
  sunrise:'<path d="M2 17h20M4 20h16M6 15a6 6 0 0 1 12 0M12 7V1m-3 3 3-3 3 3M3 6l3 3m15-3-3 3M1 13h3m16 0h3"/>',
  sunset:'<path d="M2 17h20M4 20h16M6 15a6 6 0 0 1 12 0M12 7V1M9 4l3 3 3-3M3 6l3 3m15-3-3 3M1 13h3m16 0h3"/>',
  moon:'<circle cx="12" cy="12" r="9"/><path d="M12 3Q2 11 12 21M6 6l2 1m-4 2 3 1m-4 2 4 1m-3 2 4 1"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.2"/><path d="m5 5 3.4 3.4m7.2 7.2L19 19m-14 0 3.4-3.4m7.2-7.2L19 5"/>',
  play:'<path d="M5 3v18l15-9z" fill="currentColor"/>',
  pause:'<path d="M6 4h3v16H6zM15 4h3v16h-3z" fill="currentColor"/>'
};
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.45">'+marks[k]+'</svg>';
(()=>{
"use strict";
const root=document.getElementById('walpole-pocket'),q=sel=>root.querySelector(sel),all=sel=>[...root.querySelectorAll(sel)];
const set=(sel,v)=>{const a=q(sel);if(a.textContent!==String(v))a.textContent=v};
const tag=(type,cl,t)=>{let el=document.createElement(type);if(cl)el.className=cl;if(t!=null)el.textContent=t;return el};
const p=t=>tag('p','',t),pressed=(b,v)=>b.setAttribute('aria-pressed',String(v));
const E=window.TidalInk,canvas=q('.scene'),plate=document.createElement('canvas'),motion=matchMedia('(prefers-reduced-motion: reduce)');
const desktop=matchMedia('(min-width:900px)');
const live=typeof window.WalpoleReadings==='function';
const limited=(x,a,b)=>Math.min(b,Math.max(a,x));
let data=window.WalpoleInputs,model,models=[],zero=0,idx=-1,failed=live&&!window.WalpoleReady,busy=false;
const state={tab:'today',view:0,m:0,now:true,run:false,paused:motion.matches,slow:false,step:3,moreTimes:false};
let last=0,second=5,theta=1.07,echo=null,pos=0,visible=true,pastChart='',firstPlay=true;
const forecast=()=>live&&!failed;
const minutes=s=>(s-zero)/60,epoch=m=>zero+m*60;
const current=()=>minutes(forecast()?Date.now()/1000:data.at);
const input=i=>({...data,...data.cycles[i],origin:data.start});
function select(i){
  if(i===idx)return;
  idx=i;model=E.load(input(i));pastChart=''
}
function forMinute(m){let i=models.findIndex(a=>m<a.end);return i<0?models.length-1:i}
function setData(d,reset){
  const target=state.now?null:epoch(state.m);
  data=d;zero=Math.floor(data.start/86400)*86400;
  models=data.cycles.map((_,i)=>E.load(input(i)));
  const m=target===null?current():minutes(target);
  if(reset||m<models[0].start||m>models.at(-1).end){state.now=true;state.run=false}
  state.m=state.now?current():m;
  idx=-1;select(forMinute(state.m));pos=E.position(state.m)
}
setData(data,true);
const clock=m=>model.civil(Math.round(m)),day=m=>model.stamp(m),when=m=>day(m)+' '+clock(m);
const today=()=>day(current());
const offsetTime=m=>day(m)===today()?clock(m):fmtDate(m,{weekday:'short'})+' '+clock(m);
const windName=deg=>'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ')[Math.round(deg/22.5)%16];
const fmtDate=(m,opt={weekday:'short',day:'numeric',month:'short'})=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',...opt}).format(new Date(epoch(m)*1000));
function shortTime(s){return clock(Math.floor(minutes(s)))}
function weather(code){
  return code===0?'Clear':code===1?'Mainly clear':code===2?'Partly cloudy':code===3?'Overcast':code<50?'Fog':code<60?'Drizzle':code<70?'Rain':code<80?'Snow':code<=82?'Showers':code<90?'Snow showers':'Thunderstorms'
}
function byHour(m){
  const t=epoch(m),row=data.extra.find(r=>r[0]>=t);
  return row||[]
}
function wall(d){
  return d.tide>=3.5?'Wall covered':d.rising&&d.tide>=3.35?'Waterfall':d.tide>=3?'Near the crest':'Wall exposed'
}
function tendency(d){return Math.abs(d.m-model.high)<.51?'High tide':Math.min(Math.abs(d.m-model.start),Math.abs(d.m-model.end))<.51?'Low tide':d.rising?'Rising':'Falling'}
function night(d){return epoch(d.m)<d.dawn||epoch(d.m)>=d.dusk}
function phaseTimes(M){
  const times=[[M.start,'Low tide'],[M.over,'Overflow'],[M.covered,'Wall covered'],[M.high,'High tide'],[M.clear,'Wall emerges'],[M.end,'Low tide']];
  return times.filter(a=>a[0]!==null).sort((a,b)=>a[0]-b[0])
}
function ahead(m){
  const next=models.flatMap(phaseTimes).find(p=>p[0]>m+.5);
  if(!next)return 'End of this tide cycle.';
  const [at,label]=next,wait=Math.round(at-m),dur=(wait>=60?Math.floor(wait/60)+'h ':'')+(wait%60?wait%60+'m':'');
  return label+' around '+offsetTime(at)+' · '+dur.trim()+' away'
}
function assessment(d){
  set('.clock',clock(state.now?Math.floor(d.m):d.m));
  q('.clock').dateTime=new Date(epoch(d.m)*1000).toISOString();
  q('.earlier-tide').hidden=!(model.data.firstSample && epoch(d.m)<model.data.firstSample);
  set('.mode',wall(d));set('.next',ahead(d.m));
  const key=q('.scrub');key.min=model.start;key.max=model.end;key.value=Math.round(d.m);
  key.setAttribute('aria-valuetext',when(d.m)+' '+wall(d)+' '+d.tide.toFixed(2)+' metres above Chart Datum');
  all('[data-stop]').forEach(el=>{
    const when=model[el.dataset.stop];
    el.hidden=when===null;
    if(when!==null){
      const nextDay=day(when)!==day(model.start);
      if(el.dataset.stop==='end')el.firstChild.data=nextDay?'Low · '+fmtDate(when,{weekday:'short'}):'Low tide';
      el.querySelector('small').textContent=clock(when);
      el.setAttribute('aria-label',el.firstChild.data+' on '+day(when)+' at '+clock(when));
      pressed(el,Math.round(d.m)===Math.round(when))
    }
  });
  const play=q('.play'),pause=q('.pause');
  if(play.dataset.run!==String(state.run)){
    play.dataset.run=String(state.run);play.innerHTML=icon(state.run?'pause':'play')+(state.run?'Hold tide':'Play tide')
  }
  if(pause.dataset.paused!==String(state.paused)){
    pause.dataset.paused=String(state.paused);pause.innerHTML=icon(state.paused?'play':'pause');
    pause.setAttribute('aria-label',state.paused?'Resume waves':'Pause waves')
  }
  set('.speed',state.slow?'¼×':'1×');pressed(q('.speed'),state.slow);

  all('[data-view]').forEach(b=>pressed(b,+b.dataset.view===state.view));
  canvas.setAttribute('aria-label',['Beach to sea, threefold vertical scale','View north-west from the cliffs','Wind exposure, north up'][state.view]+'. '+wall(d)+' at '+clock(state.m)+'.');
  const picture=q('.plate');
  picture.disabled=state.view===2;
  picture.setAttribute('aria-label',picture.disabled?'Wind exposure map. Wind from '+d.from+' at '+d.wind.toFixed(1)+' metres per second.':'Send a ripple across the water');
  curve()
}
function curve(){
  const svg=q('.profile'),w=svg.clientWidth,h=svg.clientHeight;
  if(!w||!h)return;
  const {start,end,height}=model,px=8,x=m=>px+(m-start)/(end-start)*(w-px*2),maxH=Math.max(4.7,height(model.high)+.5),
    y=z=>h-8-(h-15)*Math.max(0,z)/maxH;
  const k=zero+':'+idx+':'+w+':'+h+':'+data.at;
  if(k!==pastChart){
    let path='',ticks='';
    for(let i=0;i<=220;i++){
      let m=start+i/220*(end-start);path+=(i===0?'M':'L')+x(m).toFixed(1)+' '+y(height(m)).toFixed(2)
    }
    for(let m=Math.ceil(start/60)*60;m<end;m+=60){
      ticks+='<path d="M'+x(m)+' '+(h-7)+'v5" stroke="#88897e"/>'
    }
    const lineY=y(3.50).toFixed(2),title=w<350?'Wall':'Wall 3.5 m';
    const peak=x(model.high);
    q('[data-stop=high]').style.left=peak+'px';
    if(model.spill!==null){
      const at=x(model.spill);
      q('[data-stop=spill]').style.left=limited(at,80,Math.max(80,peak-62))+'px';
      ticks+='<path d="M'+at+' '+(y(height(model.spill))+3)+'V'+(h-3)+'" stroke="#346167" stroke-width="1" stroke-dasharray="2 3"/><circle cx="'+at+'" cy="'+y(height(model.spill))+'" r="3.1" fill="#235c61"/>';
    }
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    svg.innerHTML='<defs><pattern id="wb-hatch" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 7L7 -1" stroke="#235c61" stroke-opacity=".23" stroke-width=".7"/></pattern></defs>'+
      '<path d="'+path+'L'+(w-px)+' '+(h-7)+'H'+px+'Z" fill="#deebe4"/><path d="'+path+'L'+(w-px)+' '+(h-7)+'H'+px+'Z" fill="url(#wb-hatch)"/>'+
      '<path d="M'+px+' '+lineY+'H'+(w-px)+'" stroke="#9a573f" stroke-width="1" stroke-dasharray="3.5 4"/>'+
      '<text x="9" y="'+(Number(lineY)-6)+'" fill="#8e3728" font-family="monospace" font-size="11">'+title+'</text>'+
      '<path d="M'+px+' '+(h-7)+'H'+(w-px)+'" stroke="#81897e"/>'+ticks+
      '<path d="'+path+'" fill="none" stroke="#21545a" stroke-width="1.9"/>'+
      [start,model.high,end].map(m=>'<circle cx="'+x(m)+'" cy="'+y(height(m))+'" r="3.3" fill="#21545a"/>').join('')+
      '<g class="cursor-time"><path stroke="#ad3821" stroke-width="1.3"/><circle fill="#b53e29" stroke="#f6f1e6" stroke-width="2.4" r="6.9"/></g>';
    pastChart=k
  }
  const text=svg.querySelector('text'),flip=x(state.m)<90;
  text.setAttribute('x',flip?w-9:9);text.setAttribute('text-anchor',flip?'end':'start');
  const c=svg.querySelector('.cursor-time');c.setAttribute('transform','translate('+x(state.m)+',0)');
  c.firstChild.setAttribute('d','M0 3V'+(h-7));c.lastChild.setAttribute('cy',y(height(state.m)))
}
function statistic(sel,z,unit){
  let el=q(sel),v=z+'<span>'+unit+'</span>';if(el.innerHTML!==v)el.innerHTML=v
}
function details(d){
  const {wind,deg:dir}=d,moon=d.bodies.moon,extra=byHour(d.m);
  set('.conditions-title',(state.now?'At the bay':day(d.m))+' · '+q('.clock').textContent);
  set('.light-label',night(d)?epoch(d.m)<d.dawn?'Before sunrise':'After sunset':'Daylight');
  statistic('.sea',d.sea.toFixed(1),'°C');
  statistic('.air',d.air.toFixed(1),'°C');set('.feels','Feels like '+d.feel.toFixed(1)+'°C');
  statistic('.wind',wind.toFixed(1),' m/s');
  statistic('.waves',d.wave.toFixed(2),' m');set('.period',windName(d.bearing)+' · '+d.period.toFixed(1)+' s period');
  set('.weather-title',weather(d.code));set('.rain',extra[1]==null?'Rain chance unknown':extra[1]+'% rain');
  const normal=Math.cos(dir*Math.PI/180);
  set('.wind-direction',!wind?'Calm':windName(dir)+' · '+(normal>.63?'towards shore':normal<-.63?'out to sea':dir>180?'east along shore':'west along shore'));
  set('.dawn',clock(minutes(d.dawn)));set('.dusk',clock(minutes(d.dusk)));set('.moon-phase',moon.phase);
  set('.moon-light',Math.round(moon.lit*100)+'% lit');
  const sky=o=>o.alt<-.83?'below the horizon':o.dir+' at '+Math.max(0,Math.round(o.apparent))+'°';
  q('.weather-detail').replaceChildren(
    p('Forecast wind from '+d.from+' at '+d.wind.toFixed(1)+' m/s, gusting to '+d.gust.toFixed(1)+' m/s. '+(extra[3]==null?'':'Hourly precipitation '+extra[3].toFixed(1)+' mm. ')+(extra[2]==null?'':'UV index '+extra[2].toFixed(1)+'.')),
    p('Cloud cover '+Math.round(d.cloud)+'%. Visibility about '+(d.visibility/1000).toFixed(1)+' km.'),
    p('Sun '+sky(d.bodies.sun)+' · Moon '+sky(moon)+'. The section shows south on the left, north on the right. Both discs are enlarged.'),
    p('Sea temperature is modelled '+data.distance+' km from the pool. Freshwater springs and the time since the last tide can change the temperature inside the pool.'),
    p('The diagram shows relative wind exposure. Waves and shelter are estimates. The animation cannot show local currents or safe swimming depths.')
  )
}
// Show the next sunrise on the wide sheet, using the same forecast as the planner.
function sunriseForecast(){
  const button=q('.next-sun');
  const dawn=desktop.matches && data.sun.map(([t])=>Math.round(minutes(t))+5)
    .find(m=>m>current() && m<=models.at(-1).end);
  button.hidden=!Number.isFinite(dawn);
  if(button.hidden)return;
  const selected=idx;
  select(forMinute(dawn));
  const d=E.conditions(dawn);
  set('.sun-when','Sunrise + 5 min · '+fmtDate(dawn,{weekday:'short'})+' '+clock(dawn));
  set('.sun-wall',wall(d));
  set('.sun-expect',d.sea.toFixed(1)+'°C offshore · '+d.from+' '+d.wind.toFixed(1)+' m/s');
  button.onclick=()=>visit(dawn);
  select(selected)
}
function title(){
  sunriseForecast();
  let ref=minutes(data.at);set('#wb-date',fmtDate(ref));
  set('#wb-updated',(failed?'Saved ':live?'Updated ':'As at ')+shortTime(data.at)+(desktop.matches?' '+model.zone(ref):''));
  q('.offline').hidden=!failed;
  q('.credits').replaceChildren(
    p('Tide predictions come from Margate station 0103, 1.8 km away. Heights use Chart Datum (CD). The pool model puts the overflow slots at 3.35 m and the wall at 3.50 m. Waves and local sea levels can change the timing.'),
    p('Tide retrieved '+when(minutes(data.tideAt))+' · Weather model '+when(minutes(data.weatherAt))+' · Marine model '+when(minutes(data.seaAt))+'. All times are local to Margate.'),
    p('The red flag shows Environment Agency advice against bathing at Walpole Bay. If the latest check fails, the last warning stays visible.'),
    p('The animation illustrates predicted conditions. Check the water, signs and access at the beach before entering.')
  )
}
function update(announce=false){
  if(state.tab==='today'){
    const d=E.conditions(state.m,state.now);assessment(d);details(d);conditionSummary(d);
    if(announce)set('.sr',day(d.m)+' '+q('.clock').textContent+'. '+wall(d)+'. '+q('.next').textContent)
  }
}
function button(cl,text){
  const b=tag('button',(cl+' cursor-interaction').trim(),text);b.type='button';return b
}
function planner(){
  const original=idx,from=current(),until=Math.min(from+1440,models.at(-1).end);
  set('.forecast-date',when(Math.floor(from))+' – '+when(Math.floor(until))+' · '+model.zone(from));
  set('[data-sheet=plan] h3',until<from+1439?'Available forecast':'The next 24 hours');
  const schedule=q('.schedule'),rows=q('.hours');schedule.replaceChildren();rows.replaceChildren();
  const events=models.flatMap(phaseTimes).filter(([m])=>m>from&&m<=until);
  const unique=events.filter(([m],i)=>i===0||events[i-1][0]!==m);
  const extra=q('.show-times');
  extra.hidden=unique.length<=4;
  extra.setAttribute('aria-expanded',String(state.moreTimes));
  extra.textContent=state.moreTimes?'Fewer tide times −':'All tide times +';
  const nextEvents=state.moreTimes?unique:unique.slice(0,4);
  for(const [m,name] of nextEvents){
    const b=button('');b.append(tag('span','',name),tag('b','',clock(m)),tag('small','',day(m)+' · '+models[forMinute(m)].height(m).toFixed(2)+' m'));
    b.onclick=()=>visit(m);schedule.append(b)
  }
  schedule.hidden=!schedule.childElementCount;
  all('[data-step]').forEach(b=>pressed(b,state.step===+b.dataset.step));
  let prev='';
  for(let m=Math.floor(from/60)*60+60;m<=until;m+=60){
    if(state.step===3&&Number(clock(m).slice(0,2))%3!==0)continue;
    select(forMinute(m));
    if(day(m)!==prev){
      prev=day(m);
      rows.append(tag('div','day kicker',fmtDate(m,{weekday:'long',day:'numeric',month:'short'})));
      const head=tag('div','hour-row legend');
      ['Time','Wall','Tide m','Wind m/s','Air °C','Sea °C','Rain',''].forEach((s,i)=>{
        const el=tag('span',i===7?'arr':i>=5?'optional':i===4?'desktop-temp':'',s);
        head.append(el);
        if(i===4)head.append(tag('span','phone-temp','Sea / Air'))
      });
      rows.append(head)
    }
    const d=E.conditions(m),b=button('hour-row'),rain=byHour(m)[1];
    const cell=(value,note='',cls='')=>{
      const z=tag('span',cls);z.append(tag('b','',value));if(note)z.append(tag('small','',note));b.append(z)
    };
    b.dataset.hour=clock(m);
    if(!state.now&&Math.round(state.m)===m){b.classList.add('selected');b.setAttribute('aria-current','time')}
    cell(clock(m),night(d)?'Dark':'Daylight');
    b.append(tag('span','period-name',wall(d).replace('Wall c','C').replace('Wall e','E').replace('Near the crest','Near top')));
    cell(d.tide.toFixed(2),tendency(d));
    cell(d.wind.toFixed(1)+' '+d.from,'Gust '+d.gust.toFixed(1));
    cell(d.air.toFixed(1),'Feels '+d.feel.toFixed(0)+'°','desktop-temp');
    cell(d.sea.toFixed(1)+'°',d.air.toFixed(1)+'°','phone-temp');
    cell(d.sea.toFixed(1),d.wave.toFixed(2)+' m waves','optional');
    cell(rain==null?'—':rain+'%','','optional');
    b.append(tag('span','arr','→'));
    b.setAttribute('aria-label',when(m)+' '+model.zone(m)+'. '+(night(d)?'Dark. ':'Daylight. ')+wall(d)+'. Tide '+d.tide.toFixed(2)+' metres, '+tendency(d)+'. Wind '+d.wind.toFixed(1)+' metres per second from '+d.from+'. Air '+d.air.toFixed(1)+' degrees. Offshore sea '+d.sea.toFixed(1)+' degrees. View in animation.');
    b.onclick=()=>visit(m);rows.append(b)
  }
  if(!rows.childElementCount)rows.append(p('No further hours available at this interval.'));
  select(original)
}
function worksActive(){return data.at<Date.UTC(2027,3,1)/1000}
function water(){
  const prior=idx;select(forMinute(current()));const d=E.conditions(current(),true);
  const stamp=t=>fmtDate(minutes(t),{day:'numeric',month:'short',year:'numeric'})+' · '+shortTime(t);
  const records=data.monitors,output=q('.outfalls');output.replaceChildren();
  set('.water-date','Forecast · '+stamp(data.at));
  if(!records?.sites?.length)output.append(p('Monitor data unavailable. Check Rivers and Seas Watch.'));
  else{
    output.append(p('Reports within 3 km of the pool, retrieved '+stamp(records.at)+'. These describe individual outlets. They cannot tell us whether a release reached Walpole Bay.'));
    for(const site of records.sites){
      const tr=tag('div','station'),label=({'1':'Start reported','0':'Stop reported','-1':'Offline'})[site.status]||'Unknown';
      tr.append(tag('span','',site.id),tag('span','',site.km.toFixed(2)+' km'),tag('span','',label),tag('small','',site.updated?'Last update '+stamp(site.updated):'Last update unknown'));
      output.append(tr)
    }
    const source=tag('a','','CC BY 4.0');
    source.href='https://creativecommons.org/licenses/by/4.0/';source.target='_blank';source.rel='noopener noreferrer';
    const credit=p('© Southern Water '+new Date(records.at*1000).getUTCFullYear()+' · ');credit.append(source);output.append(credit)
  }
  q('.rain24').replaceChildren(p(data.rain24==null?'Recent rainfall unavailable.':'Modelled rain in the 24 hours to '+shortTime(data.rainUntil)+' on '+day(minutes(data.rainUntil))+' was '+data.rain24.toFixed(1)+' mm.'));
  set('.cold-label',d.sea.toFixed(1)+'°C · offshore model at '+shortTime(data.seaAt));
  set('.cold-title',d.sea<15?'Cold water shock is a risk below 15°C':'Plan for the water temperature');
  q('.works').hidden=q('.council').hidden=!worksActive();
  q('.oil').hidden=data.at>=Date.UTC(2027,0,15)/1000;
  select(prior)
}
// The log never enters the forecast request, the tide model or the chat state.
const form=q('form.log'),obs=form.elements.seen,storeKey='walpole.private.swims.v1';
let notes=[],persist=live;
if(persist){
  try{
    const a=JSON.parse(localStorage.getItem(storeKey)||'[]');
    if(!Array.isArray(a))throw Error('Unreadable notes');
    notes=a.filter(z=>z&&typeof z.seen==='string'&&typeof z.place==='string')
  }catch{persist=false}
}
function logTime(){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute
}
function saveNotes(){
  if(persist){try{localStorage.setItem(storeKey,JSON.stringify(notes))}catch{persist=false}}
  book()
}
function book(){
  obs.max=logTime();if(!obs.value)obs.value=obs.max;
  set('.storage-note',persist?'Saved only in this browser on this device. Nothing is uploaded.':'Notes last only while this page stays open. Nothing is shared.');
  let list=q('.entries');list.replaceChildren();
  if(!notes.length)list.append(p('No entries yet. A pool reading here can help you compare it with the offshore forecast.'));
  for(const z of notes){
    let item=tag('div','entry'),remove=button('','Remove'),cancel=button('','Keep');
    let date=new Date(z.seen+'Z');
    const label=isNaN(date)?z.seen:date.toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'})+' · '+z.seen.slice(11);
    item.append(tag('b','',label),p([z.place,z.wall?'Wall · '+z.wall.toLowerCase():'',z.temp!==''?z.temp+'°C measured':''].filter(Boolean).join(' · ')));
    if(z.details)item.append(p(z.details));
    if(z.context)item.append(tag('p','fine',z.context));
    cancel.hidden=true;
    remove.onclick=()=>{
      if(cancel.hidden){cancel.hidden=false;remove.textContent='Confirm removal'}
      else{notes=notes.filter(a=>a!==z);saveNotes()}
    };
    cancel.onclick=()=>{cancel.hidden=true;remove.textContent='Remove'};
    item.append(remove,cancel);list.append(item)
  }
}
form.oninput=()=>{set('.log-error','');obs.max=logTime()};
form.onsubmit=e=>{e.preventDefault();q('.log button').click()};
q('.log button').onclick=()=>{
  obs.max=logTime();if(!form.reportValidity())return;
  const record=Object.fromEntries(new FormData(form));record.details=record.details.trim();
  if(record.seen>logTime()){set('.log-error','Choose a time in the past.');return}
  if(!record.wall&&!record.details&&record.temp===''){set('.log-error','Add a wall observation, temperature or note.');return}
  // Match a local clock reading only if it maps to a unique time, including across a UK clock change.
  const base=minutes(Date.parse(record.seen+'Z')/1000);
  const match=[base,base-60].filter(m=>m>=models[0].start&&m<=current()&&m<=models.at(-1).end&&m+(model.zone(m)==='BST'?60:0)===base);
  if(match.length===1){
    const prior=idx;select(forMinute(match[0]));const d=E.conditions(match[0]);
    record.context='Model at '+clock(d.m)+' · '+d.sea.toFixed(1)+'°C offshore · '+d.tide.toFixed(2)+' m CD · '+wall(d).toLowerCase();
    select(prior)
  }
  notes.unshift(record);notes.sort((a,b)=>b.seen.localeCompare(a.seen));form.reset();set('.log-error','');saveNotes()
};
const tune={ink:1.27};
function render(){
  if(state.tab!=='today'||!canvas.clientWidth)return;
  const w=limited(Math.round(canvas.clientWidth*(window.devicePixelRatio||1)),260,2100);
  if(canvas.width!==w){canvas.width=w;canvas.height=Math.round(w*560/1100)}
  const target=w<1050?plate:canvas;
  if(target===plate&&target.width!==2*w){target.width=2*w;target.height=canvas.height*2}
  const age=echo?second-echo.t:99;
  E.draw(target,state.view,state.m,second,{angle:theta,flag:root.dataset.flag==='true',current:state.now,psy:tune.ink,echo:age<5?{e:echo.e,n:echo.n,age}:null,compact:state.view===2?canvas.clientWidth<560:w<530});
  if(target===plate){
    const g=canvas.getContext('2d');g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(plate,0,0,canvas.width,canvas.height)
  }
}
function remember(){}
function paint(announce=true,save=true){update(announce);render();if(save)remember()}
function display(){
  all('[data-sheet]').forEach(s=>s.hidden=s.dataset.sheet!==state.tab);
  all('[data-tab]').forEach(b=>pressed(b,b.dataset.tab===state.tab));
  signal();
  if(state.tab==='today')paint(true,false);
  else if(state.tab==='plan')planner();
  else if(state.tab==='book')book();
  else if(state.tab==='water')water()
}
function changeTab(tab){
  state.run=false;state.tab=tab;display();remember();
  if(live&&root.getBoundingClientRect().top<-45)window.scrollTo(0,0)
}
function jump(m,i=idx){
  state.now=false;state.run=false;firstPlay=false;select(i);
  state.m=limited(m,model.start,model.end);pos=E.position(state.m);echo=null
}
function visit(m){
  jump(m,forMinute(m));changeTab('today')
}
function goNow(){
  state.now=true;state.run=false;firstPlay=true;
  state.m=current();select(forMinute(state.m));pos=E.position(state.m);paint()
}
all('button,summary,a,input[type=range]').forEach(el=>el.classList.add('cursor-interaction'));
all('a').forEach(el=>{el.target='_blank';el.rel='noopener noreferrer'});
all('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
q('.warning-icon').innerHTML=icon('info');
all('[data-tab],[data-page]').forEach(b=>b.onclick=()=>changeTab(b.dataset.tab||b.dataset.page));
all('[data-step]').forEach(b=>b.onclick=()=>{state.step=+b.dataset.step;planner();remember()});
all('[data-view]').forEach(b=>b.onclick=()=>{
  state.view=+b.dataset.view;
  paint()
});
q('.show-times').onclick=()=>{state.moreTimes=!state.moreTimes;planner();remember()};
all('[data-stop]').forEach(b=>b.onclick=()=>{jump(model[b.dataset.stop]);paint()});
q('.scrub').oninput=e=>{jump(e.target.valueAsNumber);paint(false,false)};
q('.scrub').onchange=()=>{update(true);remember()};
q('.back-now').onclick=goNow;
q('.play').onclick=()=>{
  if(!state.run){
    if(pos>31.96||firstPlay){state.m=model.start;pos=0}
    state.now=false;state.paused=false
  }
  firstPlay=false;state.run=!state.run;paint()
};
q('.pause').onclick=()=>{state.paused=!state.paused;if(state.paused)state.run=false;paint()};
q('.speed').onclick=()=>{state.slow=!state.slow;paint()};
q('.plate').onclick=e=>{
  if(state.view===2)return;
  const r=canvas.getBoundingClientRect(),x=e.detail?(e.clientX-r.left)*1100/r.width:489,y=e.detail?(e.clientY-r.top)*560/r.height:294;
  echo={...E.touch(state.view,state.m,x,y),t:second};
  if(state.paused){state.paused=false;paint()}
};
function tick(now){
  const dt=Math.min(.085,Math.max(0,(now-last)/1000))*(state.slow?.25:1);
  if(state.tab!=='today'||document.hidden||state.paused||!visible)last=now;
  else if(now-last>=1000/40-.2){
    last=now;second+=dt;theta+=dt*Math.PI*2/E.conditions(state.m,state.now).period;
    if(state.run){
      const prev=Math.round(state.m);pos=Math.min(32,pos+dt);state.m=E.cycle(pos);
      if(pos>=32){state.run=false;update(true);remember()}
      else if(Math.round(state.m)!==prev)update()
    }
    render()
  }
  requestAnimationFrame(tick)
}
if(live){
  const refresh=q('.refresh');
  async function latest(){
    if(busy)return;
    busy=true;refresh.disabled=true;refresh.textContent='…';
    try{
      const series=await window.WalpoleReadings();failed=false;setData(series,false)
    }catch{
      failed=true;
      if(state.now){state.m=current();select(forMinute(state.m));pos=E.position(state.m)}
    }finally{
      busy=false;refresh.disabled=false;refresh.textContent='↻';refresh.setAttribute('aria-label',failed?'Retry refresh':'Refresh conditions');
      title();display()
    }
  }
  function sync(){
    if(document.hidden)return;
    const time=Date.now()/1000;
    if(failed||time-data.at>=300||time>=data.end){latest();return}
    if(state.now){state.m=current();select(forMinute(state.m));pos=E.position(state.m);paint(false,false)}
    if(state.tab==='book')obs.max=logTime()
  }
  refresh.onclick=()=>{checkAdvice();latest()};setInterval(sync,30000);
  document.addEventListener('visibilitychange',sync)
}
// Advisory time is independent of forecast playback and the log.
let report=data.advice,querying=false;
const validReport=r=>r?.site==='ukj4210-12630'&&typeof r.active==='boolean'&&Number.isFinite(r.at)&&Array.isArray(r.reasons);
function advisoryState(){
  if(!validReport(report)||report.at>(live?Date.now()/1000:data.at)+60)return 'unknown';
  if(report.stale||(live&&Date.now()/1000-report.at>180))return report.active?'previous':'unknown';
  return report.active?'advisory':'none'
}
function signal(){
  const a=advisoryState(),warning=a==='advisory'||a==='previous';
  root.dataset.flag=String(warning);
  root.dataset.advice=a;
  q('.banner').hidden=!warning;
  const time=validReport(report)?day(minutes(report.at))+' at '+shortTime(report.at):'';
  const label=a==='previous'?'Last alert':live?'EA alert':'Saved';
  set('.flag-word',label);
  set('.flag-caption',a==='previous'?'Check bathing advice':'Advice against bathing');
  set('.quality-state',a==='advisory'?(live?'Avoid bathing':'Saved warning'):a==='previous'?'Check latest':'Unconfirmed');
  set('.advice-copy',a==='advisory'?'The Environment Agency advised against bathing at Walpole Bay when checked on '+time+'. '+report.reasons.join(' · ')+'.':
    a==='previous'?'The last available check on '+time+' showed advice against bathing. The latest status is unavailable.':
    a==='none'?'The Environment Agency listed no advice against bathing here when checked on '+time+'.':'The latest Environment Agency bathing advice is unavailable.');
  set('.alert-link b',warning?'Check bathing advice':'Water & access');
  set('.notice-copy',(a==='advisory'?'Advice against bathing':a==='previous'?'Last check showed a warning':a==='unknown'?'Advisory feed unavailable':'Water quality unknown')+(worksActive()?' · Winter works':''));
  q('.banner').setAttribute('aria-label',label+' · '+q('.flag-caption').textContent+'. Open water and access.');
}
async function checkAdvice(){
  if(!live||querying||document.hidden)return;
  querying=true;
  let next=null;
  try{next=await window.WalpoleAdvisory()}catch{}
  const old=advisoryState();
  if(validReport(next)&&Math.abs(Date.now()/1000-next.at)<=180)report=next;
  else if(report?.active)report={...report,stale:true};
  else report=null;
  querying=false;signal();
  if(old!==advisoryState()){
    if(state.tab==='today')paint(false,false);
    set('.sr',q('.advice-copy').textContent)
  }
}
const symbols={
  cloud:'<path d="M6 18a4.5 4.5 0 0 1-.65-9 6.7 6.7 0 0 1 12.9 1A4 4 0 1 1 19 18Z"/>',
  rain:'<path d="M6 14a4.1 4.1 0 0 1-.45-8.2A6.4 6.4 0 0 1 17.4 8 3.5 3.5 0 0 1 19 14H6M7 17l-1.5 3M13 17l-2 4.5M19 17l-1.5 3"/>',
  sun:'<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  moon:'<path d="M10 3a9.4 9.4 0 0 0 11 12 9.7 9.7 0 1 1-11-12Z"/>',
  fog:'<path d="M3 5h13M8 10h14M2 15h17M5 20h10"/>',
  snow:'<path d="M12 2v20M3 7l18 10M3 17 21 7M8 4l4 4 4-4M8 20l4-4 4 4"/>',
  storm:'<path d="M14 2 4 14h7l-1 8 10-13h-7Z"/>'
};
function conditionSummary(d){
  const mode=state.now?forecast()?'Now':'Saved':d.m<current()?'Earlier':'Forecast';
  const wide=desktop.matches,rising=tendency(d);
  set('.moment',mode+' · '+day(d.m)+(wide?' · '+rising:''));
  set('.height',d.tide.toFixed(2)+' m CD');
  set('.sea-note',wide?'Offshore model · '+data.distance+' km':'Offshore model');
  q('.sea').setAttribute('aria-label','Sea surface temperature '+d.sea.toFixed(1)+'°C modelled '+data.distance+' kilometres away');
  set('.gust',d.from+' · gust '+d.gust.toFixed(1)+(wide?' m/s':''));
  statistic('.tide-level',d.tide.toFixed(2),' m');
  q('.tide-level').setAttribute('aria-label',d.tide.toFixed(2)+' metres above Chart Datum');
  set('.trend',(rising==='Rising'?'↗ ':rising==='Falling'?'↘ ':'')+rising);
  q('.immediate [data-icon=tide] svg').style.transform=rising==='Falling'?'scaleY(-1)':'none';
  set('.cloud-cover',Math.round(d.cloud)+'% cloud');
  let glyph=d.code>=95?'storm':(d.code>=71&&d.code<=77||d.code>=85)?'snow':d.code>=51?'rain':d.code>=45?'fog':d.code>=2?'cloud':night(d)?'moon':'sun';
  const stamp=q('.air-symbol');
  if(stamp.dataset.kind!==glyph){
    stamp.dataset.kind=glyph;
    stamp.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">'+symbols[glyph]+'</svg>'
  }
  set('.sky-label',weather(d.code)+' · '+d.air.toFixed(1)+'°C');
  q('.forecast-ink').hidden=state.view===2;
  set('.back-now',forecast()?'Now':'At '+shortTime(data.at));
  canvas.setAttribute('aria-label',canvas.getAttribute('aria-label')+' '+weather(d.code)+'. '+Math.round(d.cloud)+'% cloud. '+(root.dataset.flag==='true'?q('.banner').getAttribute('aria-label'):''))
}
if(live){
  window.addEventListener('advice-ready',event=>{
    const value=event.detail;
    if(validReport(value)&&(!validReport(report)||value.at>report.at)){
      report=value;signal();paint(false,false)
    }
  },{once:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){signal();checkAdvice()}});
  setInterval(checkAdvice,61000)
}

// Reuse the same readings, links and animation at both widths. Moving the
// weather panel out of its disclosure leaves the phone's open state intact.
function arrangeConditions(){
  const panel=q('.right'),details=q('.extra-weather'),alert=q('.alert-link');
  const sea=q('.sea').closest('.reading'),wind=q('.wind').closest('.reading');
  if(desktop.matches){
    details.before(panel);
    panel.prepend(alert);
    q('.readings').prepend(sea);
    q('.waves').closest('.reading').before(wind);
    q('.event-main').prepend(q('.moment'))
  }else{
    details.before(alert);
    details.append(panel);
    q('.immediate').prepend(sea,wind);
    q('.event-clock').prepend(q('.moment'))
  }
}
if(desktop.matches)arrangeConditions();
desktop.addEventListener('change',()=>{
  arrangeConditions();
  title();
  if(state.tab==='today')paint(false,false)
});
motion.addEventListener('change',()=>{if(motion.matches){state.paused=true;state.run=false;update()}});
new ResizeObserver(()=>{if(state.tab==='today'){curve();render()}}).observe(root);
if(window.IntersectionObserver)new IntersectionObserver(items=>{visible=items[0].isIntersecting;if(visible)render()}).observe(canvas);
title();display();requestAnimationFrame(tick);
})();
};
(()=>{
  const splash=document.getElementById('splash'),retry=document.getElementById('retry'),message=document.getElementById('waiting');
  let waiting=false;
  async function start(){
    if(waiting)return;
    waiting=true;retry.hidden=true;message.textContent='Checking the tide and forecast…';
    const advice=window.WalpoleAdvisory().catch(()=>null);
    let current;
    try{
      current=await window.WalpoleReadings();
    }catch{
      message.textContent='Live conditions are unavailable. Please try again.';
      retry.hidden=false;waiting=false;
      return
    }
    // Avoid blocking the forecast if the independent EA service is slow.
    const first=await Promise.race([advice,new Promise(done=>setTimeout(()=>done(null),1700))]);
    current.advice=first;
    window.WalpoleInputs=current;
    window.WalpoleReady=true;
    document.getElementById('walpole-pocket').hidden=false;
    splash.hidden=true;
    window.startWalpole();
    if(!first)advice.then(r=>{if(r)window.dispatchEvent(new CustomEvent('advice-ready',{detail:r}))});
  }
  retry.onclick=start;
  window.addEventListener('online',()=>{if(!splash.hidden)start()});
  start()
})();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
