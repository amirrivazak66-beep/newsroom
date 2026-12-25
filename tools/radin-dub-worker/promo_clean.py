"""Private prototype: deterministic OCR + geometry + conservative background fill.
Never changes original or auto-publishes. No generative model or paid request."""
from PIL import Image,ImageOps
from io import BytesIO
from scipy import ndimage
import numpy as np, subprocess, csv, re, collections, os, time
from pathlib import Path
CRED=r'(?:@[A-Za-z0-9_.]{3,}|(?:https?://|www\.|t\.me/|instagram\.com/)[\w./:@?-]+|\b[A-Za-z0-9][A-Za-z0-9.-]+\.(?:ir|com|net|org|co)\b)'
CTA=r'(?:فالو کنید|دنبال کنید|کامنت کنید|لایک کنید|برای خرید|برای سفارش|follow us|subscribe|order now)'
def promotional_text(s):
 s=s.strip()
 return bool(re.search(CRED,s,re.I) or re.search(CTA,s,re.I) or re.search(r'(?:تماس|تلفن|whatsapp|واتساپ|call)\s*[:：]?\s*[+۰-۹0-9][۰-۹0-9\s-]{8,}',s,re.I))
def ocr_lines(im,offset=0,lang='eng',tessdir=None,timeout=8,psm='11'):
 f=BytesIO();im.save(f,format='PNG');args=['tesseract','stdin','stdout','-l',lang,'--psm',str(psm),'tsv']
 if tessdir:args[3:3]=['--tessdata-dir',str(tessdir)]
 r=subprocess.run(args,input=f.getvalue(),capture_output=True,timeout=timeout,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
 groups=collections.defaultdict(list)
 for row in csv.DictReader(r.stdout.decode().splitlines(),delimiter='\t',quoting=csv.QUOTE_NONE):
  try:
   if row['level']!='5' or not row['text'].strip():continue
   confidence=float(row['conf'])
   explicit_handle=bool(re.fullmatch(r'@[A-Za-z0-9_.]{3,}',row['text'].strip()))
   if confidence<75 and not (confidence>=50 and explicit_handle):continue
   key=tuple(row[k] for k in ('block_num','par_num','line_num'))
   x,y,w,h=(int(row[k]) for k in ('left','top','width','height'));groups[key].append((row['text'],x,y+offset,x+w,y+offset+h))
  except (ValueError,TypeError):continue
 out=[]
 for words in groups.values():
  text=' '.join(k[0] for k in words);box=(min(k[1] for k in words),min(k[2] for k in words),max(k[3] for k in words),max(k[4] for k in words));out.append((text,box))
 return out

def safe_fill(a,box):
 h,w=a.shape[:2];x0,y0,x1,y1=box
 if not (0<=x0<x1<=w and 0<=y0<y1<=h and (x1-x0)*(y1-y0)/(w*h)<=.09):return None
 pad=max(12,round(min(w,h)*.014));l=max(0,x0-pad);r=min(w,x1+pad);t=max(0,y0-pad);b=min(h,y1+pad)
 yy,xx=np.mgrid[t:b,l:r];mask=(xx<x0)|(xx>=x1)|(yy<y0)|(yy>=y1)
 vals=a[t:b,l:r][mask].astype(float);xs=xx[mask];ys=yy[mask]
 if len(vals)<200:return None
 med=np.median(vals,axis=0); good=np.max(np.abs(vals-med),axis=1)<18
 # Reject complex background and adjacent marks. Require nearly all surround to match.
 if np.mean(good)<.96 or np.max(np.std(vals[good],axis=0))>7:return None
 X=np.stack([np.ones(good.sum()),(xs[good]-x0)/max(1,x1-x0),(ys[good]-y0)/max(1,y1-y0)],axis=1)
 coef=np.linalg.lstsq(X,vals[good],rcond=None)[0]; Y,Xs=np.mgrid[y0:y1,x0:x1]
 grid=np.stack([np.ones_like(Y),(Xs-x0)/max(1,x1-x0),(Y-y0)/max(1,y1-y0)],axis=-1)
 patch=np.clip(grid@coef,0,255).astype(np.uint8)
 return patch

def paired_logo(a,text,box):
 h,w=a.shape[:2];x0,y0,x1,y1=box;tw=x1-x0;th=y1-y0
 # Text label alone is not proof: require an isolated, large dense graphic adjacent
 # to a short OCR label in a border band. Graphic-only unknown marks are review.
 if y1>h*.25 or not 1<=len(text.split())<=4 or len(text)>38 or not re.fullmatch(r'[A-Za-z][A-Za-z &.\-]{2,37}',text) or not (th<=h*.045 and tw<=w*.4):return None
 xleft=max(0,x0-int(w*.045));xright=min(w,x1+int(w*.045));yupper=max(0,y0-int(h*.22))
 if y0-yupper<2.5*th:return None
 region=a[yupper:y0,xleft:xright];bg=np.median(region.reshape(-1,3),axis=0);fg=np.max(np.abs(region.astype(float)-bg),axis=-1)>52
 labels,n=ndimage.label(fg)
 comps=ndimage.find_objects(labels)
 marks=[]
 for k,s in enumerate(comps,1):
  if s is None:continue
  yy,xx=s;bw=xx.stop-xx.start;bh=yy.stop-yy.start;count=np.count_nonzero(labels[s]==k)
  if count<.0012*w*h or bw<.25*tw or bh<th:continue
  marks.append((xleft+xx.start,yupper+yy.start,xleft+xx.stop,yupper+yy.stop,count))
 best=[]
 for bx0,by0,bx1,by1,count in marks:
  if y0-by1>max(2*th,h*.025) or abs((bx0+bx1-x0-x1)/2)>tw*.32:continue
  joined={(bx0,by0,bx1,by1,count)}
  changed=True
  while changed:
   changed=False
   for mark in marks:
    if mark in joined:continue
    a0,b0,a1,b1,c=mark
    overlap=max(0,min(a1,bx1)-max(a0,bx0))
    gap=max(0,by0-b1,b0-by1)
    if overlap>=.42*min(a1-a0,bx1-bx0) and gap<max(th,h*.018):
     bx0,by0,bx1,by1,count=min(bx0,a0),min(by0,b0),max(bx1,a1),max(by1,b1),count+c;joined.add(mark);changed=True
   if len(joined)>6:break
  bw,bh=bx1-bx0,by1-by0
  if count<.003*w*h or bh<2.5*th or not .42*tw<=bw<=1.65*tw or count/(bw*bh)<.24:continue
  pad=max(9,round(w*.009))
  merged=(max(0,min(x0,bx0)-pad),max(0,min(y0,by0)-pad),min(w,max(x1,bx1)+pad),min(h,max(y1,by1)+pad))
  if safe_fill(a,merged) is not None:best.append((count,merged))
 return max(best)[1] if best else None

def handle_icon(a,box):
 h,w=a.shape[:2];x0,y0,x1,y1=box;ht=y1-y0
 if not 8<=ht<=h*.09:return None
 candidates=[]
 for l,r in [(max(0,x0-2*ht),x0),(x1,min(w,x1+2*ht))]:
  t=max(0,y0-ht//3);b=min(h,y1+ht//3);roi=a[t:b,l:r]
  if roi.size==0:continue
  bg=np.median(roi.reshape(-1,3),axis=0)
  lab,n=ndimage.label(np.max(np.abs(roi.astype(float)-bg),axis=-1)>55)
  for k,sl in enumerate(ndimage.find_objects(lab),1):
   if sl is None:continue
   yy,xx=sl;bw=xx.stop-xx.start;bh=yy.stop-yy.start
   if not (.7*ht<=bw<=1.4*ht and .7*ht<=bh<=1.4*ht and .75<=bw/bh<=1.25):continue
   gx0,gy0,gx1,gy1=l+xx.start,t+yy.start,l+xx.stop,t+yy.stop
   if abs((gy0+gy1-y0-y1)/2)>.35*ht:continue
   gap=max(x0-gx1,gx0-x1,0)
   if gap>.55*ht or np.count_nonzero(lab[sl]==k)/(bw*bh)<.12:continue
   pad=max(5,round(.12*ht));merged=(max(0,min(gx0,x0)-pad),max(0,min(gy0,y0)-pad),min(w,max(gx1,x1)+pad),min(h,max(gy1,y1)+pad))
   if safe_fill(a,merged) is not None:candidates.append((gap,merged))
 return min(candidates)[1] if candidates else None

def overlaps(a,b):
 x0,y0,x1,y1=a;u0,v0,u1,v1=b
 return max(0,min(x1,u1)-max(x0,u0))*max(0,min(y1,v1)-max(y0,v0))>0

# A single isolated footer account is sometimes printed without @ and framed by
# symmetrical horizontal rules. This is a generic visual signature, not a list
# of specific accounts. Never use it on body text or ordinary editorial labels.
FOOTER_WORDS={'summary','conclusion','references','reference','sources','source','disclaimer','copyright','warning','note','notes','information','infographic','editorial','analysis','article','health','vitamin','vitamins','nutrition','medicine','medical','table','chart','figure','results','method','methods','about','contact','website','news','page','footer','continued','thanks'}
def paired_footer_label(a,text,box):
 h,w=a.shape[:2];x0,y0,x1,y1=box;th=y1-y0;tw=x1-x0
 # Only a single account-shaped token, in bottom 15% and centered.
 if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_.]{4,37}',text) or text.lower() in FOOTER_WORDS:return None
 if not (y0>=.84*h and y1<=.98*h and .018*h<=th<=.055*h and .08*w<=tw<=.46*w and abs((x0+x1)/2-w/2)<.065*w):return None
 # No body content after the footer. Do not delete arbitrary short labels or
 # a caption within a table; require two long rules at the text midline.
 t=min(h,y1+max(5,int(.25*th)));b=min(h,y1+max(20,int(1.3*th)));l=int(w*.08);r=int(w*.92)
 if b-t<8:return None
 tail=a[t:b,l:r].astype(float);bg=np.median(tail.reshape(-1,3),axis=0)
 if np.mean(np.max(np.abs(tail-bg),axis=-1)<18)<.985:return None
 mid=(y0+y1)/2;sy=max(0,int(mid-.32*th));ey=min(h,int(mid+.32*th)+1)
 hits=[]
 for y in range(sy,ey):
  fg=np.max(np.abs(a[y].astype(float)-bg),axis=1)>45
  ix=np.flatnonzero(np.diff(np.r_[False,fg,False].astype(np.int8)))
  runs=[(int(beg),int(end)) for beg,end in zip(ix[::2],ix[1::2]) if end-beg>=.12*w]
  left=[(beg,end) for beg,end in runs if end<x0 and 0<x0-end<=min(2*th,.08*w)]
  right=[(beg,end) for beg,end in runs if beg>x1 and 0<beg-x1<=min(2*th,.08*w)]
  for lb,le in left:
   for rb,re_ in right:
    if not .65<=(le-lb)/(re_-rb)<=1.55 or abs((lb+re_)/2-w/2)>.10*w:continue
    if abs((x0-le)-(rb-x1))>.65*th:continue
    hits.append((y,lb,le,rb,re_))
 if len({k[0] for k in hits})<2:return None
 pad=max(4,round(w*.004))
 merged=(max(0,min(k[1] for k in hits)-pad),max(0,min(y0,min(k[0] for k in hits))-pad),min(w,max(k[4] for k in hits)+pad),min(h,max(y1,max(k[0] for k in hits)+1)+pad))
 if safe_fill(a,merged) is None:return None
 return merged

def nearby_same_line_content(a,box):
 # A corner component can be the first word of a large RTL headline.
 # Reject if a meaningful detached foreground component runs along the
 # same baseline just inside the image. Never guess based on shape alone.
 h,w=a.shape[:2];x0,y0,x1,y1=box;bh=y1-y0
 l=max(0,x0-round(.30*w));r=min(w,x1+round(.30*w))
 t=max(0,y0);b=min(h,y1)
 roi=a[t:b,l:r];bg=np.median(roi.reshape(-1,3),0)
 fg=np.max(np.abs(roi.astype(float)-bg),axis=-1)>48
 fg[:,max(0,x0-l-3):min(r-l,x1-l+3)]=False
 lab,n=ndimage.label(fg)
 for k,sl in enumerate(ndimage.find_objects(lab),1):
  if sl is None:continue
  yy,xx=sl;bw=xx.stop-xx.start;hh=yy.stop-yy.start
  if bw>=.018*w and hh>=.21*bh and np.count_nonzero(lab[sl]==k)>=max(35,.00016*w*h):
   return True
 return False

def isolated_corner_logos(a):
 h,w=a.shape[:2];found=[];rh=round(h*.15);rw=round(w*.25)
 for side in ('left','right'):
  off=0 if side=='left' else w-rw;roi=a[:rh,off:off+rw];bg=np.median(roi.reshape(-1,3),0)
  fg=np.max(np.abs(roi.astype(float)-bg),axis=-1)>50
  labels,n=ndimage.label(fg);marks=[]
  for k,sl in enumerate(ndimage.find_objects(labels),1):
   if sl is None:continue
   yy,xx=sl;ct=np.count_nonzero(labels[sl]==k)
   if ct<max(20,.000025*w*h):continue
   marks.append((xx.start,yy.start,xx.stop,yy.stop,ct))
  roots=[m for m in marks if m[4]>=.00065*w*h and m[1]<.09*h and m[3]<.13*h]
  for x0,y0,x1,y1,ct in roots:
   joined=set()
   for _ in range(4):
    new=0
    for m in marks:
     if m in joined:continue
     a0,b0,a1,b1,c=m
     if max(x0-a1,a0-x1,0)>.012*w or max(y0-b1,b0-y1,0)>.012*h:continue
     x0,y0,x1,y1=min(x0,a0),min(y0,b0),max(x1,a1),max(y1,b1);joined.add(m);new+=1
    if not new:break
   bw,bh=x1-x0,y1-y0
   if x0<.009*w or x1>rw-.009*w or y0<.006*h or y1>.13*h or not (.04*w<=bw<=.19*w and .026*h<=bh<=.095*h and .5<=bw/bh<=3.5):continue
   count=sum(m[4] for m in joined)
   if not .13<=count/(bw*bh)<=.68:continue
   pad=max(5,round(.006*w));box=(off+x0-pad,y0-pad,off+x1+pad,y1+pad)
   if box[0]<0 or box[1]<0 or box[2]>w or box[3]>h or safe_fill(a,box) is None or nearby_same_line_content(a,box):continue
   if not any(overlaps(box,r) for r in found):found.append(box)
 return found

def footer_fill(a,box):
 # The preceding panel can cast a shadow just above an isolated footer.
 # Fit only the surrounding sides and base, never sample that panel.
 h,w=a.shape[:2];x0,y0,x1,y1=box
 if not (.94*h<=y0<y1<=h and x1-x0<=.55*w and (x1-x0)*(y1-y0)<.025*w*h):return None
 pad=max(10,round(w*.012));l=max(0,x0-pad);r=min(w,x1+pad);b=min(h,y1+pad)
 yy,xx=np.mgrid[y0:b,l:r];mask=(xx<x0)|(xx>=x1)|(yy>=y1)
 vals=a[y0:b,l:r][mask].astype(float);xs=xx[mask];ys=yy[mask]
 if len(vals)<200:return None
 med=np.median(vals,axis=0);good=np.max(np.abs(vals-med),axis=1)<18
 if good.mean()<.985 or np.max(np.std(vals[good],axis=0))>6:return None
 X=np.stack([np.ones(good.sum()),(xs[good]-x0)/max(1,x1-x0),(ys[good]-y0)/max(1,y1-y0)],axis=1)
 coef=np.linalg.lstsq(X,vals[good],rcond=None)[0];Y,Xs=np.mgrid[y0:y1,x0:x1]
 grid=np.stack([np.ones_like(Y),(Xs-x0)/max(1,x1-x0),(Y-y0)/max(1,y1-y0)],axis=-1)
 return np.clip(grid@coef,0,255).astype(np.uint8)

def matched_source_footer(im,a,author):
 # Verified account match on a detached, small bottom signature row.
 # Accept OCR confusion of the adjacent Instagram icon, not guessed identities.
 if not isinstance(author,str) or not re.fullmatch(r'[A-Za-z0-9_.]{3,30}',author):return None
 canonical=lambda v: re.sub(r'[^a-z0-9]','',v.lower())
 key=canonical(author)
 if len(key)<5:return None
 h,w=a.shape[:2]
 for fraction in (.042,.055,.075):
  t=round(h*(1-fraction));l=round(w*.15);r=round(w*.85)
  roi=a[t:,l:r];bg=np.median(roi.reshape(-1,3),0)
  fg=np.max(np.abs(roi.astype(float)-bg),axis=-1)>42
  lab,n=ndimage.label(fg);marks=[]
  for k,sl in enumerate(ndimage.find_objects(lab),1):
   if sl is None:continue
   yy,xx=sl;ct=np.count_nonzero(lab[sl]==k)
   if ct>=max(7,.000005*w*h):marks.append((l+xx.start,t+yy.start,l+xx.stop,t+yy.stop,ct))
  if len(marks)<5:continue
  x0=min(m[0] for m in marks);x1=max(m[2] for m in marks)
  y0=min(m[1] for m in marks);y1=max(m[3] for m in marks);ht=y1-y0
  if not (.94*h<=y0<y1<=.997*h and .013*h<=ht<=.055*h and .12*w<=x1-x0<=.55*w and abs((x0+x1)/2-w/2)<.18*w):continue
  if x0<=l+4 or x1>=r-4 or y0<=t+2:continue
  pad=max(4,round(w*.004));box=(x0-pad,y0-pad,x1+pad,min(h,y1+pad))
  if footer_fill(a,box) is None:continue
  crop=ImageOps.autocontrast(im.crop(box).convert('L'))
  # Crop and enlarge ONLY for OCR. Require exact author after normalization;
  # one stray OCR icon-prefix character is allowed.
  recognized=False
  for scale in (2,1,3):
   q=crop.resize((crop.width*scale,crop.height*scale),Image.Resampling.LANCZOS)
   buf=BytesIO();q.save(buf,format='PNG')
   try:
    proc=subprocess.run(['tesseract','stdin','stdout','-l','eng','--psm','7'],input=buf.getvalue(),capture_output=True,timeout=4,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
   except (subprocess.TimeoutExpired,subprocess.CalledProcessError):continue
   for word in proc.stdout.decode().split():
    normalized=canonical(word)
    if normalized==key or (normalized.endswith(key) and len(normalized)==len(key)+1 and normalized[0] in 'oa0'):
     recognized=True;break
   if recognized:break
  if not recognized:continue
  # The left-hand group must contain multiple icon-sized components,
  # otherwise a plain editorial label/credit is not automatically removed.
  icons=[m for m in marks if m[0]<x0+(x1-x0)*.62 and .40*ht<=m[2]-m[0]<=1.5*ht and .65*ht<=m[3]-m[1]<=1.2*ht]
  if len(icons)<2:continue
  return box
 return None

def matched_source_header(im,a,author):
 # Match only an exact trusted imported account token, using a tight top band.
 if not isinstance(author,str) or not re.fullmatch(r'[A-Za-z0-9_.]{3,30}',author):return None
 h,w=a.shape[:2];band=round(h*.11)
 for text,(x0,y0,x1,y1) in ocr_lines(im.crop((0,0,w,band))):
  if text.lower().lstrip('@')!=author.lower() or not (y1<=.10*h and .012*h<=y1-y0<=.045*h and .04*w<=x1-x0<=.45*w):continue
  # The exact token anchors closely connected emblem and ornament fragments,
  # including a logo on the left and underline, but not editorial text below.
  th=y1-y0;left=max(0,x0-round(3*th));right=min(w,x1+round(1.2*th));top=max(0,y0-round(.7*th));bottom=min(band,y1+round(.85*th))
  roi=a[top:bottom,left:right];bg=np.median(roi.reshape(-1,3),0);fg=np.max(np.abs(roi.astype(float)-bg),axis=-1)>45
  yy,xx=np.where(fg)
  if not len(xx):continue
  if xx.min()==0 or xx.max()==roi.shape[1]-1 or yy.min()==0 or yy.max()==roi.shape[0]-1:continue
  pad=max(6,round(.006*w));box=(max(0,left+int(xx.min())-pad),max(0,top+int(yy.min())-pad),min(w,right-(roi.shape[1]-1-int(xx.max()))+pad),min(h,top+int(yy.max())+1+pad))
  if safe_fill(a,box) is not None:return box
 return None

CTA_DIRECT=r"(?:ذخیره|سیو|لایک|کامنت|فالو|اشتراک(?:[‌ ]*گذاری)?|شیر|سابسکرایب|بازنشر)[‌ ]+(?:ب?کن(?:ید|ین|ی)?|بزن(?:ید|ین)?|بگذار(?:ید|ین)?|بزار(?:ید|ین)?)"
def fa_cta(text):
 text=text.translate(str.maketrans({'ي':'ی','ك':'ک','‌':' ','‏':' '}))
 text=re.sub(r'\s+',' ',text)
 return bool(re.search(CTA_DIRECT,text) or re.search(r'(?:save this|like this|leave a comment|comment below|follow us|share this)',text,re.I))

def footer_persian_lines(im):
 # OCR in a bounded footer band; preserve line boxes including low-confidence
 # characters when an imperative is independently recognized with confidence.
 w,h=im.size;y0=round(.76*h);scale=2 if w<1000 else 1
 crop=im.crop((0,y0,w,h));crop=crop.resize((crop.width*scale,crop.height*scale),Image.Resampling.LANCZOS) if scale>1 else crop
 f=BytesIO();crop.save(f,format='PNG');args=['tesseract','stdin','stdout','-l','fas','--psm','11','tsv']
 r=subprocess.run(args,input=f.getvalue(),capture_output=True,timeout=8,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
 groups=collections.defaultdict(list)
 for row in csv.DictReader(r.stdout.decode().splitlines(),delimiter='	',quoting=csv.QUOTE_NONE):
  try:
   if row['level']!='5' or not row['text'].strip():continue
   x,y,bw,bh=(int(row[k]) for k in ('left','top','width','height'));confidence=float(row['conf'])
   groups[tuple(row[k] for k in ('block_num','par_num','line_num'))].append((row['text'],confidence,x/scale,y/scale+y0,(x+bw)/scale,(y+bh)/scale+y0))
  except (ValueError,TypeError,KeyError):continue
 out=[]
 for words in groups.values():
  box=(int(min(k[2] for k in words)),int(min(k[3] for k in words)),int(np.ceil(max(k[4] for k in words))),int(np.ceil(max(k[5] for k in words))))
  confident=' '.join(k[0] for k in words if k[1]>=70)
  if not confident:continue
  # The model's recognition pipeline returns logical right-to-left word order.
  out.append((confident,box))
 return sorted(out,key=lambda x:x[1][1])

def footer_cta_regions(im,a):
 h,w=a.shape[:2];plans=[];reviews=[]
 try:lines=footer_persian_lines(im)
 except (subprocess.TimeoutExpired,subprocess.CalledProcessError):return [],[{'kind':'cta_scan_incomplete','text':'','box':(0,0,0,0)}]
 for i,(text,box) in enumerate(lines):
  if not fa_cta(text):continue
  x0,y0,x1,y1=box;th=y1-y0
  if y0<.81*h or not (th<=.075*h and x1-x0<=.92*w):reviews.append({'kind':'cta_mixed','text':text,'box':box});continue
  # Join a preceding conditional or lead-in only when nearby and aligned;
  # otherwise preserve it instead of deleting a factual sentence.
  if i and not fa_cta(lines[i-1][0]):
   prev,b=lines[i-1];gap=y0-b[3]
   if b[1]>=.80*h and -.20*th<=gap<=.9*th and abs((b[0]+b[2]-x0-x1)/2)<.16*w and re.match(r'^(?:اگه|اگر|برای|واسه|چنانچه|اگ)',prev):
    x0,y0,x1,y1=min(x0,b[0]),min(y0,b[1]),max(x1,b[2]),max(y1,b[3])
  pad=max(5,round(.008*w));candidate=(max(0,x0-pad),max(0,y0-pad),min(w,x1+pad),min(h,y1+pad))
  # A tighter margin still contains all OCR glyph boxes, while avoiding a
  # nearby separate footer logo. Keep the same strict background test.
  accepted=None
  for p in (pad,max(3,round(pad*.67)),max(3,round(pad*.5))):
   q=(max(0,x0-p),max(0,y0-p),min(w,x1+p),min(h,y1+p))
   if safe_fill(a,q) is not None:accepted=q;break
  if accepted:plans.append({'kind':'footer_engagement_sentence','text':text,'box':accepted})
  else:reviews.append({'kind':'cta_unsafe_background','text':text,'box':candidate})
 return plans,reviews

# Classify text actually read in the image. Only bounded ASCII category IDs
# leave the user's server; never send raw OCR text or invent facts.
CATEGORY_KEYS={
 'medical':['فشار خون','فشارخون','قند خون','دیابت','ویتامین','دارو','درمان','پزشکی','آزمایش خون','بیماری','کلسترول','کورتیزول','منیزیم','کلسیم','سکته قلبی','عفونت'],
 'lifestyle':['ترفندهای زمستانی خودرو','ترفند خودرو','راهکارهای ساده','نکات زندگی','سبک زندگی','آشپزی','طرز تهیه','تغذیه سالم','قهوه','خواب بهتر','مراقبت از پوست','نگهداری خودرو'],
 'economic':['درآمد ارزی','درآمد دلاری','مهارت های دلاری','مهارتهای دلاری','کسب و کار','قیمت دلار','قیمت خودرو','تورم','بورس','بازار ارز','اقتصاد','تجارت','سرمایه گذاری','سرمایه‌گذاری','مدیریت ریسک مالی','بازار سرمایه','مهارت های مالی'],
 'political':['انتخابات','مجلس شورای اسلامی','استیضاح','کابینه','هیئت دولت','سیاست داخلی','سخنگوی دولت','شورای نگهبان'],
 'social':['زلزله','سیل','آلودگی هوا','آموزش و پرورش','شهرداری','ترافیک','حوادث','جامعه','دانش آموز'],
 'technology':['هوش مصنوعی','نوشته های پشت خودرو','هیوندای','موتور توربو','خودرو هیبریدی','فناوری','نرم افزار','طراحی سایت','امنیت سایبری','ماهواره','گوشی هوشمند','تکنولوژی'],
 'international':['روابط دیپلماتیک','سیاست خارجی','وزیر امور خارجه','وزیر خارجه','سازمان ملل','شورای امنیت','اتحادیه اروپا','آتش بس','سفارت','غزه','ناتو','اوکراین'],
 'culture':['سینما','فیلم سینمایی','تئاتر','موسیقی','جشنواره فیلم','کتاب','ادبیات','نقاشی','هنر','فرهنگ'],
 'sports':['فوتبال','بسکتبال','والیبال','کشتی آزاد','تیم ملی','لیگ برتر','جام جهانی','المپیک','قهرمان','ورزشگاه','سرمربی']
}
def category_norm(s):
 import unicodedata
 s=unicodedata.normalize('NFKC',str(s)).lower().translate(str.maketrans({'ي':'ی','ى':'ی','ك':'ک','‌':' ','‏':' '}))
 return ' '.join(re.sub(r'[^\w؀-ۿ]+',' ',s).split())
def image_category(lines,h):
 title=category_norm(' '.join(t for t,b in lines if b[1]<.35*h and not fa_cta(t)))
 body=category_norm(' '.join(t for t,b in lines if not fa_cta(t)))
 rank=[]
 for key,terms in CATEGORY_KEYS.items():
  th=sum((' '+category_norm(term)+' ') in (' '+title+' ') for term in terms)
  bh=sum((' '+category_norm(term)+' ') in (' '+body+' ') for term in terms)
  rank.append((min(th,4)*10+min(bh,4)*2,key,th))
 rank.sort(reverse=True);top,second=rank[:2]
 if top[0]>=10 and top[0]-second[0]>=4:return top[1]
 if top[0]>=16 and top[2]>second[2]:return top[1]
 return None

def clean(im,extra_ocr=False,source_author=None,category_meta=None):
 started=time.monotonic();full_lines=[];category_title_lines=[]
 im=ImageOps.exif_transpose(im).convert('RGB');a=np.array(im);h,w=a.shape[:2]
 # Prioritize the small title crop before heavier full-image OCR on free CPU.
 # This preserves category detection even when a longer promo scan times out.
 if category_meta is not None:
  try:category_title_lines=ocr_lines(ImageOps.autocontrast(im.crop((0,0,w,int(h*.34))).convert('L')),lang='fas',timeout=6,psm='6')
  except (subprocess.TimeoutExpired,subprocess.CalledProcessError):pass
 band=int(h*.24);top=ocr_lines(im.crop((0,0,w,band)));bottom=ocr_lines(im.crop((0,h-band,w,h)),h-band)
 planned=[];review=[]
 for text,box in top+bottom:
  x0,y0,x1,y1=box;pad=max(7,round(w*.006))
  if promotional_text(text):
   candidate=(max(0,x0-pad),max(0,y0-pad),min(w,x1+pad),min(h,y1+pad));kind='explicit_promo'
   # Keep editorial copy that merely mentions an address; only standalone identifier or CTA.
   standalone=bool(re.fullmatch(CRED,text,re.I) or re.match(CTA,text,re.I) or re.match(r'(?:تماس|تلفن|whatsapp|واتساپ|call)\s*[:：]',text,re.I))
   if not standalone:
    review.append({'kind':'mixed_editorial_text','text':text,'box':box});continue
   if text.startswith('@'):
    merged=handle_icon(a,candidate)
    if merged:candidate=merged;kind='explicit_handle_and_adjacent_icon'
  else:
   candidate=paired_logo(a,text,box) if (text,box) in top else paired_footer_label(a,text,box);kind='isolated_graphic_with_label' if (text,box) in top else 'isolated_footer_account'
  if candidate and safe_fill(a,candidate) is not None and not any(overlaps(candidate,r['box']) for r in planned):
   planned.append({'kind':kind,'text':text,'box':candidate})
  elif promotional_text(text):review.append({'kind':'unsafe_background','text':text,'box':box})
 if source_author:
  box=matched_source_footer(im,a,source_author)
  if box and not any(overlaps(box,r['box']) for r in planned):planned.append({'kind':'matched_source_footer_icons','text':source_author,'box':box})
  box=matched_source_header(im,a,source_author)
  if box and not any(overlaps(box,r['box']) for r in planned):planned.append({'kind':'matched_source_header','text':source_author,'box':box})
 for box in isolated_corner_logos(a):
  if not any(overlaps(box,r['box']) for r in planned):planned.append({'kind':'isolated_corner_mark','text':'','box':box})
 if extra_ocr:
  cp,cr=footer_cta_regions(im,a)
  for r in cp:
   if not any(overlaps(r['box'],k['box']) for k in planned):planned.append(r)
  review.extend(cr)
 # Additional whole-image local OCR for Persian/side elements. Only identify unhandled
 # candidates; never erase an integrated or ambiguous region automatically.
 if extra_ocr:
  try:
   full_lines=ocr_lines(im,lang='eng+fas',timeout=10)
   for text,box in full_lines:
    if promotional_text(text) and not any(overlaps(box,r['box']) for r in planned+review):
     review.append({'kind':'additional_candidate','text':text,'box':box})
  except (subprocess.TimeoutExpired,subprocess.CalledProcessError):
   review.append({'kind':'additional_scan_incomplete','text':'','box':(0,0,0,0)})
 if category_meta is not None:
  title_lines=[(t,b) for t,b in category_title_lines if not any(overlaps(b,r['box']) for r in planned+review)]
  lines=[(t,b) for t,b in full_lines if not any(overlaps(b,r['box']) for r in planned+review)]
  hint=image_category(title_lines,h) or image_category(lines,h)
  if hint:category_meta['category_hint']=hint
 out=a.copy()
 mask=np.zeros((h,w),bool)
 for r in planned:
  x0,y0,x1,y1=r['box'];patch=footer_fill(a,r['box']) if r['kind']=='matched_source_footer_icons' else safe_fill(a,r['box'])
  if patch is None:raise ValueError('unsafe planned region')
  out[y0:y1,x0:x1]=patch;mask[y0:y1,x0:x1]=True
 if not np.array_equal(a[~mask],out[~mask]):raise ValueError('outside region changed')
 return Image.fromarray(out),planned,review

def process_bytes(raw,extra_ocr=True,source_author=None,category_needed=False):
 import hashlib
 if len(raw)<30 or len(raw)>8*1024*1024:raise ValueError('image size')
 with Image.open(BytesIO(raw)) as im:
  w,h=im.size
  if im.format not in ('JPEG','PNG','WEBP') or not (200<=w<=3000 and 200<=h<=3000 and w*h<=4_000_000) or getattr(im,'n_frames',1)!=1:raise ValueError('image format')
  if im.getexif().get(274,1)!=1:raise ValueError('image orientation')
  # Alpha is not safely restored by a solid background fit.
  if 'A' in im.getbands() or 'transparency' in im.info:
   return raw,{'removed':0,'review':1,'source_sha':hashlib.sha256(raw).hexdigest(),'format':im.format}
  fmt=im.format
  category_meta={} if category_needed else None
  out,plans,reviews=clean(im,extra_ocr,source_author,category_meta)
 if len(plans)>12:raise ValueError('too many regions')
 result=raw
 if plans:
  buf=BytesIO();out.save(buf,format='PNG',compress_level=4);result=buf.getvalue();fmt='PNG'
  if len(result)>8*1024*1024:raise ValueError('output size')
 return result,{'removed':len(plans),'review':min(len(reviews),99),'source_sha':hashlib.sha256(raw).hexdigest(),'format':fmt,**(category_meta or {})}

if __name__=='__main__':
 import sys,json
 source,output,meta=sys.argv[1:]
 data,info=process_bytes(Path(source).read_bytes(),source_author=os.environ.get("RADIN_PROMO_SOURCE_AUTHOR"),category_needed=os.environ.get("RADIN_CATEGORY_NEEDED")=="1")
 Path(output).write_bytes(data)
 Path(meta).write_text(json.dumps(info),encoding='ascii')
