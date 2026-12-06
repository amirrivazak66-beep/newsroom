import {intervalsFromVerifiedRows} from './interval-chart.mjs';
import {TOPICS,NARRATIVES,relationshipGroup} from './visual-family.mjs';
export const VISUAL_KINDS=Object.freeze(['photo','table','chart','designed','mixed','unknown']);
const latin=s=>String(s??'').replace(/[۰-۹٠-٩]/g,d=>'0123456789'['۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'.indexOf(d)%10]);
const flat=s=>String(s??'').normalize('NFKC').replace(/[\u200c\u200d]/g,'').replace(/ك/g,'ک').replace(/[يى]/g,'ی').replace(/\s+/g,' ').trim();
const unique=items=>[...new Set(items)];
const relations=s=>/روابط|رابطه|دوست دوران|دوست کودکی|همسر/.test(s)&&/زندگی|خانواده|افراد|عاطف/.test(s);
export function classifySourceVisual(slide){
 if(!slide||slide.unreadable!==false)return 'unknown';
 const source=flat(slide.text),numbers=latin(source).match(/\b\d+(?:[.٫]\d+)?\b/g)??[];
 // Axes, densely repeated numeric marks with explicit axes, and role/count notation defeat "photo" guesses.
 const structure=/محور\s*[xXyY]\b|محور افقی|محور عمودی|مقیاس نمودار|راهنمای نمودار|ردیف و ستون|نوع رابطه.*بازه/u.test(source)
  ||(numbers.length>=6&&(/سن شما/.test(source)&&/افراد در زندگی شما/.test(source)))
  ||(numbers.length>=5&&/جدول|مقایسه|رتبهبندی|رتبه‌بندی/.test(source)&&/درصد|تومان|واحد|میلیون|رتبه/.test(source));
 if(structure)return 'chart';
 if(VISUAL_KINDS.includes(slide.visual_kind))return slide.visual_kind;
 return 'unknown';
}
export function sourceNeedsIntervalAxis(slide){
 if(classifySourceVisual(slide)!=='chart')return false;
 const s=flat(slide.text),nums=latin(s).match(/\b\d+\b/g)??[];
 return nums.length>=4&&(/سن شما/.test(s)&&/افراد در زندگی شما/.test(s)||/محور/.test(s)&&/بازه|آغاز.{0,18}پایان|شروع.{0,18}پایان/.test(s));
}
function inferredTopic(s){
 if(relations(s))return 'society';
 if(/موعد|ارسال|دریافت بسته|مرسوله/.test(s))return 'logistics';
 if(/تیم|مسابقه|گلزنی|لیگ/.test(s))return 'sports';
 if(/مجلس|هیئت دولت|انتخابات|سیاستگذاری|نشست شورا/.test(s))return 'politics';
 if(/مسکن|ارز|قیمت|درآمد|بودجه/.test(s))return 'economy';
 if(/درمان|بیمار|واکسن|دارو/.test(s))return 'health';
 return 'general';
}
const tags={society:'اجتماعی',economy:'اقتصاد',politics:'سیاست',sports:'ورزش',health:'سلامت',career:'آیندهٔ کار',technology:'فناوری',culture:'فرهنگ و هنر',logistics:'ارسال و لجستیک',general:'خبر روز'};
function splitTitle(s,max=82){
 const w=s.trim().split(/\s+/),parts=[];
 for(const a of w){if([...parts,a].join(' ').length>max)break;parts.push(a);}
 return parts.join(' ');
}
const stop=new Set(['که','برای','همه','ما','شما','روز','زندگی','در','این','با','و','به','از','آن','است','شود','شد']);
function supportedTitle(title,source){
 const tok=flat(title).match(/[\p{L}\p{N}]+/gu)??[];
 return unique(tok.filter(t=>t.length>=3&&!stop.has(t))).some(t=>source.includes(t));
}
function sourceTitle(slides){
 for(const slide of slides)for(const l of String(slide?.text??'').split(/[\r\n]+/)){
  const s=l.trim().replace(/^[-•\s]+/,'');
  if(s.length>=10&&s.length<=110&&/\p{L}/u.test(s)&&!/^(?:منبع|@|تدوین|گردآوری|نویسنده|منابع|عنوان)/.test(s))return splitTitle(s);
 }
 return '';
}
const digest=topic=>({kind:'none',narrative:'digest',topic,title:'',unit:'',rows:[]});
function synthesisFallback(slide,topic){
 const full=String(slide?.text??''),single=full.split(/\r?\n/).filter(l=>l.length>65&&l.split(/[,،]/).length>=4);
 const candidates=[];
 for(const line of single)for(const fragment of line.split(/[,،]/)){
  const label=fragment.trim().replace(/^[-•\s]+/,'').split('(')[0].trim();
  if(label.length<3||label.length>32||!/\p{L}/u.test(label)||/[\p{N}]/u.test(label)||/^(منبع|گردآوری|نویسنده|پرسش)/.test(label))continue;
  if(!candidates.some(r=>r.label===label))candidates.push({label,value:'',source_index:slide.index,evidence:label});
 }
 if(candidates.length<2)return digest(topic);
 if(topic==='society'){
  const groups=[0,1,2,3].map(i=>candidates.filter(r=>relationshipGroup(r.label)===i).slice(0,4));
  if(groups.filter(g=>g.length).length>=2){
   const points=[];
   for(let rank=0;rank<4;rank++)for(const g of groups)if(g[rank]&&points.length<10)points.push(g[rank]);
   return {kind:'graphic',narrative:'map',topic,title:'نمونه‌هایی از رابطه‌ها در زندگی',unit:'نقشهٔ مفهومی؛ نه مدت یا سن قطعی',rows:points};
  }
 }
 const points=candidates.length<=6?candidates:Array.from({length:6},(_,i)=>candidates[Math.floor(i*(candidates.length-1)/5)]);
 return {kind:'graphic',narrative:'digest',topic,title:'نمونه‌هایی از محتوا',unit:'نمایش مفهومی؛ بدون برآورد عددی',rows:points};
}
export function dropInputByline(value,posters=[]){
 const names=posters.map(p=>flat(p?.source_label)).filter(n=>n.length>=3);
 return String(value??'').split(/\r?\n/).filter(line=>{
  const l=flat(line);
  if(/^@[a-z\d_.]{3,30}$/i.test(l))return false;
  if(/^(?:نویسنده|گردآوری|طراحی|تهیه|حساب کاربری|پیج|تولید محتوا|امضا)\s*[:：|—-]/u.test(l))return false;
  return !names.some(n=>l===n);
 }).join('\n').trim();
}
export function preflightEditorialPoster(p,slides,caption=''){
 if(!Array.isArray(slides)||!slides.length)return p;
 const chosen=slides[p.source_index-1],kind=classifySourceVisual(chosen);
 const source=flat(slides.map(s=>s.text).join(' ')),context=source+' '+flat(caption);
 const explicit=TOPICS.includes(p.graphic?.topic)?p.graphic.topic:null,topic=relations(source)?'society':explicit||inferredTopic(context);
 const badge=relations(source)?'روابط انسانی':tags[topic];
 let graphic=p.graphic;
 const early=['table','chart','designed','mixed'].includes(kind);
 const legacy=p.graphic?.narrative===undefined&&chosen?.visual_kind===undefined;
 // Existing clean text-only album copies keep their reviewed legacy look. Old obvious charts do not get pasted.
 if(legacy&&!early)return p;
 if(!graphic?.rows?.length){
  graphic=early?synthesisFallback(chosen,topic):digest(topic);
 }else if(NARRATIVES.includes(graphic.narrative))graphic={...graphic,topic};
 const headline=supportedTitle(p.headline,source)?p.headline:sourceTitle(slides)||p.headline;
 const groundedMetric=/\d/.test(latin(p.highlight));
 // When the axis carries the point of the graphic, a qualitative substitute is not an equivalent output.
 const chart_needs_calibration=sourceNeedsIntervalAxis(chosen)&&!intervalsFromVerifiedRows(graphic);
 return {...p,headline,kicker:badge,chart_needs_calibration,source_label:'',graphic,photo_usable:!early&&kind==='photo'&&p.photo_usable===true,
  ...(headline!==p.headline?{headline_top:'',headline_bottom:''}:{}),
  ...(!groundedMetric?{highlight:'',highlight_label:''}:{})};
}
