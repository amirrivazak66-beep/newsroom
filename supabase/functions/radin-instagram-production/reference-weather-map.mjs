import { validateReferenceMap } from "./reference-structure.mjs";

export const REFERENCE_WEATHER_PALETTE=Object.freeze({
  coldest:"#081c57",cold:"#3264c7",atlantic:"#0d5eb0",cool:"#a5cee2",
  mild:"#cceac4",warm:"#fed9a5",warmest:"#fc9a99",
});
const fa=s=>String(s).replace(/[0-9]/gu,n=>"۰۱۲۳۴۵۶۷۸۹"[+n]).replace(/^-([۰-۹])/u,"−$1");
const xml=s=>String(s).replace(/[&<>"']/gu,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
const windowBox=(x,y,w,h)=>({a:x-w/2,b:y-h/2,c:x+w/2,d:y+h/2});
const overlap=(a,b)=>a.a<b.c+3&&a.c>b.a-3&&a.b<b.d+2&&a.d>b.b-2;
function placeMapLabels(geometry,readings) {
  const regions=readings.filter(r=>!r.microLabel);
  const placed=[{a:14,b:5,c:160,d:70}];
  const out=[];
  for(const r of [...regions].sort((a,b)=>(b.font??24)-(a.font??24))){
    const size=Math.max(16,Math.min(62,r.font??25)),width=String(r.value).length*(size*.56)+size*.53+12,h=size*1.03+5;
    const [ox,oy]=r.preferred??r.anchor,candidates=[[ox,oy],r.anchor];
    for(const rad of [8,14,22,32,44,58,72,90,110])for(let i=0;i<16;i++){
      const angle=Math.PI*i/8;
      candidates.push([ox+rad*Math.cos(angle),oy+rad*Math.sin(angle)]);
    }
    const match=candidates.find(([x,y])=>{
      const b=windowBox(x,y,width,h);
      return b.a>=7&&b.b>=7&&b.c<=geometry.width-7&&b.d<=geometry.height-8&&!placed.some(p=>overlap(p,b));
    });
    if(!match)throw Error("reference_map_label_density_needs_review");
    const [x,y]=match,b=windowBox(x,y,width,h);
    placed.push(b);out.push({r,x,y,w:width,h,size,moved:r.region==="GRL"||Math.hypot(x-r.anchor[0],y-r.anchor[1])>size*.40});
  }
  return out;
}
export function renderReferenceWeatherMap({geometry,readings,palette=REFERENCE_WEATHER_PALETTE,logoData,title="نقشهٔ کمینهٔ دما",period="",dateNote="",sourceNote="کمینهٔ دما بر حسب درجهٔ سانتی‌گراد، بر پایهٔ نقشهٔ ارسالی",insetLabel="گرینلند",profile="telegram"}){
  validateReferenceMap(geometry,readings,palette);
  const story=profile==="story";
  if(!story&&profile!=="telegram")throw Error("reference_map_format_unsupported");
  if(!/^data:image\/png;base64,[a-z0-9+/=]+$/iu.test(logoData))throw Error("reference_map_brand_asset_invalid");
  const byId=new Map(readings.map(row=>[row.region,row]));
  const labels=placeMapLabels(geometry,readings);
  const micros=readings.filter(r=>r.microLabel);
  if(micros.length>10)throw Error("reference_map_label_density_needs_review");
  const t=(s,x,y,fs,weight=700,fill="#18384b",dir="rtl")=>'<text x="'+x+'" y="'+y+'" font-size="'+fs+'" font-weight="'+weight+'" font-family="Vazirmatn" text-anchor="middle" direction="'+dir+'" fill="'+fill+'">'+xml(fa(s))+"</text>";
  const mapPaths=Object.entries(geometry.regions).map(([id,path])=>{
    const row=byId.get(id);
    return '<path data-region="'+id+'" d="'+path+'" fill="'+(row?palette[row.band]:"#edf0ed")+'" stroke="#fffdf3" stroke-width="'+(row?1.55:1.04)+'" stroke-linejoin="round" fill-rule="evenodd"/>';
  }).join("");
  const inset=Object.entries(geometry.insets??{}).map(([id,path])=>{
    const row=byId.get(id);
    return '<path data-region="'+id+'" d="'+path+'" fill="'+(row?palette[row.band]:"#edf0ed")+'" stroke="#fffdf3" stroke-width="1.25" fill-rule="evenodd"/>';
  }).join("");
  const markerLines=labels.filter(l=>l.moved).map(({r,x,y})=>'<path d="M'+r.anchor[0]+' '+r.anchor[1]+'L'+x.toFixed(1)+' '+y.toFixed(1)+'" stroke="#1b364d" stroke-width="1.3"/><circle cx="'+r.anchor[0]+'" cy="'+r.anchor[1]+'" r="2.1" fill="#163249"/>').join("");
  const nums=labels.map(({r,x,y,w,h,size,moved})=>{
    const dark=["cold","coldest","atlantic"].includes(r.band);
    const bubble=moved?'<rect x="'+(x-w/2).toFixed(1)+'" y="'+(y-h/2).toFixed(1)+'" width="'+w+'" height="'+h+'" rx="'+(h*.32).toFixed(1)+'" fill="#fffdf4" stroke="'+palette[r.band]+'" stroke-width="2"/>':"";
    return '<g data-measure="'+r.region+'">'+bubble+t(String(r.value)+"°",x.toFixed(1),(y+size*.34).toFixed(1),size,900,moved?"#142f45":dark?"#fffdf5":"#102c3c","ltr")+'</g>';
  }).join("");
  const dots=micros.map(r=>'<circle cx="'+r.anchor[0]+'" cy="'+r.anchor[1]+'" r="3.1" fill="'+palette[r.band]+'" stroke="#1a3551" stroke-width="1.3"/>').join("");
  const rows=micros.map((r,i)=>{
    const x=893-(i%4)*232,y=(story?1347:1118)+Math.floor(i/4)*35;
    return '<g data-measure="'+r.region+'">'+t(r.microLabel,x-28,y,20,700)+t(String(r.value)+"°",x+68,y,21,900,"#17384c","ltr")+
      '<circle cx="'+(x+106)+'" cy="'+(y-7)+'" r="5" fill="'+palette[r.band]+'" stroke="#8293a0" stroke-width=".6"/></g>';
  }).join("");
  const legend=(label,band,x)=>'<rect x="'+(x+68)+'" y="1063" width="34" height="22" rx="8" fill="'+palette[band]+'"/>'+t(label,x,1080,24,700);
  const site='<g transform="translate(884 '+(story?1635:1288)+')"><circle cx="18" cy="18" r="17" fill="#227aa5" stroke="#a8dcec"/><path d="M6 13l6-8 7-1 2 4-6 3-2 5-6 1zm8 5 7 3-4 7-2 4-3-7zm9-8 4-4 5 7-2 6-5-3-5-1zm0 10 5 3-4 6-2-4z" fill="#bdea9b"/></g>';
  const tg='<g transform="translate(217 '+(story?1635:1288)+')"><circle cx="18" cy="18" r="17" fill="#204b5d" stroke="#99d0e7"/><path d="M7 17l21-8-4 18-7-5-3 3 1-6 10-8-13 7z" fill="#d3efff"/></g>';
  const shapeLayer = mapPaths+(Object.keys(geometry.insets??{}).length?
    '<rect x="17" y="28" width="148" height="149" rx="21" fill="#fffdf5" stroke="#cbd9db"/>'+t(insetLabel,88,52,19,700)+inset:"")+markerLines+dots+nums;
  if(story){
    const summary=(band,label,x)=>{
      const r=readings.find(q=>q.band===band);
      if(!r)return "";
      const light=band==="warmest",fg=light?"#652a37":"#f8fbff";
      return '<rect x="'+x+'" y="1408" width="474" height="91" rx="22" fill="'+palette[band]+'"/>'+
        t(label,x+313,1465,29,700,fg)+t(String(r.value)+"°",x+115,1469,40,900,fg,"ltr");
    };
    return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">'+
    '<defs><clipPath id="ref-map-story"><rect width="'+geometry.width+'" height="'+geometry.height+'" rx="28"/></clipPath></defs>'+
    '<rect width="1080" height="1920" fill="#f3f5ef"/>'+
    '<g fill="none" stroke="#b6cade" stroke-width="1.7" opacity=".65"><path d="M0 128Q270 99 540 139T1080 102M0 159Q270 131 540 169T1080 134M0 1808Q275 1764 540 1813T1080 1776M0 1845Q260 1791 540 1853T1080 1814"/><circle cx="264" cy="111" r="15"/><circle cx="812" cy="148" r="12"/><circle cx="397" cy="1795" r="14"/></g>'+
    '<rect x="855" y="214" width="167" height="105" rx="26" fill="#15354b"/><image x="861" y="209" width="155" height="114" preserveAspectRatio="xMidYMid meet" href="'+logoData+'"/>'+
    '<rect x="48" y="228" width="191" height="48" rx="24" fill="#3264c7"/>'+t("هواشناسی",144,261,27,700,"#fffdf2")+
    '<g transform="translate(291 253)" stroke="#3264c7" stroke-width="2.8" fill="none" stroke-linecap="round"><path d="M-19 0H19M-9.5-16.5l19 33M9.5-16.5l-19 33M-13-5l5 5-5 5M13-5l-5 5 5 5M-2-12l-2 5-6 1M2 12l2-5 6-1M2-12l2 5 6 1M-2 12l-2-5-6-1"/></g>'+
    t(title,540,355,60,900,"#142f53")+t(period,540,402,32,700,"#3d5a77")+
    '<rect x="19" y="425" width="1042" height="888" rx="34" fill="#eaf0ef" stroke="#c5d4d7"/>'+
    '<g transform="translate(31 428)" clip-path="url(#ref-map-story)"><rect width="'+geometry.width+'" height="'+geometry.height+'" fill="#f8faf5"/>'+shapeLayer+'</g>'+
    '<path d="M64 1322H1016M64 1395H1016" stroke="#b9c9cc"/>'+rows+
    summary("warmest","گرم‌ترینِ نقشه",48)+summary("coldest","سردترینِ نقشه",558)+
    t(sourceNote,540,1535,26,700)+t(dateNote,540,1570,23,500)+
    t("تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین",540,1618,28,700,"#274656")+
    '<rect x="52" y="1626" width="976" height="62" rx="26" fill="#15354b"/>'+tg+site+t("@RadinNews",368,1667,30,700,"#fff5dc","ltr")+t("khabarradin.ir",763,1667,30,700,"#fff5dc","ltr")+'</svg>';
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">' +
  '<defs><clipPath id="ref-map-clip"><rect x="0" y="0" width="'+geometry.width+'" height="'+geometry.height+'" rx="28"/></clipPath></defs>'+
  '<rect width="1080" height="1350" fill="#f3f5ef"/><rect x="20" y="180" width="1040" height="874" rx="34" fill="#eaf0ef" stroke="#c5d4d7"/>'+
  '<rect x="858" y="23" width="163" height="105" rx="26" fill="#15354b"/><image x="866" y="19" width="147" height="112" preserveAspectRatio="xMidYMid meet" href="'+logoData+'"/>'+
  '<rect x="48" y="32" width="182" height="43" rx="21" fill="#3264c7"/>'+t("هواشناسی",139,62,25,700,"#fffdf2")+
  '<g transform="translate(255 54)" stroke="#3264c7" stroke-width="2.6" fill="none" stroke-linecap="round"><path d="M-17 0H17M-8.5-14.7l17 29.4M8.5-14.7l-17 29.4M-12-5l4 5-4 5M12-5l-4 5 4 5M-2-12l-2 5-6 1M2 12l2-5 6-1M2-12l2 5 6 1M-2 12l-2-5-6-1"/></g>'+
  t(title,535,111,52,900,"#142f53")+t(period,535,156,29,700,"#3d5a77")+
  '<g transform="translate(31 182) scale(1 .978)" clip-path="url(#ref-map-clip)"><rect width="'+geometry.width+'" height="'+geometry.height+'" fill="#f8faf5"/>'+
  shapeLayer+'</g>'+
  legend("گرم‌ترینِ نقشه","warmest",327)+legend("سردترینِ نقشه","coldest",696)+
  '<path d="M70 1091H1010M70 1168H1010" stroke="#b9c9cc"/>'+rows+
  t(sourceNote,540,1201,25,700)+
  t(dateNote,540,1234,23,500)+
  t("تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین",540,1273,25,700,"#274656")+
  '<rect x="52" y="1280" width="976" height="57" rx="25" fill="#15354b"/>'+tg+site+t("@RadinNews",368,1317,29,700,"#fff5dc","ltr")+t("khabarradin.ir",763,1317,29,700,"#fff5dc","ltr")+'</svg>';
}
