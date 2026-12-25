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
def ocr_lines(im,offset=0,lang='eng',tessdir=None,timeout=8):
 f=BytesIO();im.save(f,format='PNG');args=['tesseract','stdin','stdout','-l',lang,'--psm','11','tsv']
 if tessdir:args[3:3]=['--tessdata-dir',str(tessdir)]
 r=subprocess.run(args,input=f.getvalue(),capture_output=True,timeout=timeout,check=True,env={**os.environ,'OMP_THREAD_LIMIT':'1'})
 groups=collections.defaultdict(list)
 for row in csv.DictReader(r.stdout.decode().splitlines(),delimiter='\t'):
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

def clean(im,extra_ocr=False):
 im=ImageOps.exif_transpose(im).convert('RGB');a=np.array(im);h,w=a.shape[:2]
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
 # Additional whole-image local OCR for Persian/side elements. Only identify unhandled
 # candidates; never erase an integrated or ambiguous region automatically.
 if extra_ocr:
  try:
   for text,box in ocr_lines(im,lang='eng+fas',timeout=10):
    if promotional_text(text) and not any(overlaps(box,r['box']) for r in planned+review):
     review.append({'kind':'additional_candidate','text':text,'box':box})
  except (subprocess.TimeoutExpired,subprocess.CalledProcessError):
   review.append({'kind':'additional_scan_incomplete','text':'','box':(0,0,0,0)})
 out=a.copy()
 mask=np.zeros((h,w),bool)
 for r in planned:
  x0,y0,x1,y1=r['box'];patch=safe_fill(a,r['box'])
  if patch is None:raise ValueError('unsafe planned region')
  out[y0:y1,x0:x1]=patch;mask[y0:y1,x0:x1]=True
 if not np.array_equal(a[~mask],out[~mask]):raise ValueError('outside region changed')
 return Image.fromarray(out),planned,review

def process_bytes(raw,extra_ocr=True):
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
  out,plans,reviews=clean(im,extra_ocr)
 if len(plans)>12:raise ValueError('too many regions')
 result=raw
 if plans:
  buf=BytesIO();out.save(buf,format='PNG',compress_level=4);result=buf.getvalue();fmt='PNG'
  if len(result)>8*1024*1024:raise ValueError('output size')
 return result,{'removed':len(plans),'review':min(len(reviews),99),'source_sha':hashlib.sha256(raw).hexdigest(),'format':fmt}

if __name__=='__main__':
 import sys,json
 source,output,meta=sys.argv[1:]
 data,info=process_bytes(Path(source).read_bytes())
 Path(output).write_bytes(data)
 Path(meta).write_text(json.dumps(info),encoding='ascii')
