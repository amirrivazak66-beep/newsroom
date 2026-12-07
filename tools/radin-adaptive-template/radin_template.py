"""One Radin editorial frame, with separate art and text layout inside it."""
from dataclasses import dataclass
from math import ceil, sin, pi
from pathlib import Path
from hashlib import sha256
import re
from PIL import Image, ImageDraw, ImageFont, ImageColor, features

W=1080
FA='۰۱۲۳۴۵۶۷۸۹'
COLORS={'nutrition':('#b72e0d','#fcf1e4','#f3ded0'),
        'economy':('#23624d','#f3f5ed','#dfead9'),
        'sport':('#185988','#f1f5f7','#deebf3'),
        'culture':('#813f61','#f8eff4','#efdfeb'),
        'politics':('#7a4930','#f7f1e9','#ecdfcf'),
        'social':('#246371','#eff6f5','#dbecee'),
        'general':('#67512d','#f8f2e7','#f1e3cb')}
NAVY='#14253d'
PAPER_INSIDE='#fdf7ee'
BRAND_LOGO_SHA256='70fc6053d6175cbbc7ab237bacb6a66a41a13d7eeaae27e821fbae5f2f626350'
INK='#252022'
TEXT='#604f46'
LINE='#dccbbb'

@dataclass
class Entry:
    title:str
    body:str
    image:Image.Image|None=None

def clean(value, maxlen):
    if not isinstance(value,str):raise ValueError('invalid_text')
    value=' '.join(value.split())
    if not value or len(value)>maxlen or re.search(r'[\u202a-\u202e\u2066-\u2069]',value):raise ValueError('invalid_text')
    return value

def fa_number(x):
    return str(x).translate(str.maketrans('0123456789',FA))

def alpha_fit(im,w,h):
    if not isinstance(im,Image.Image) or min(im.size)<16 or max(im.size)>4096:raise ValueError('invalid_art')
    out=im.convert('RGBA');out.thumbnail((w,h),Image.Resampling.LANCZOS)
    return out

def reference_logo():
    path=Path(__file__).with_name('brand-reference-logo.png')
    if sha256(path.read_bytes()).hexdigest()!=BRAND_LOGO_SHA256:
        raise ValueError('brand_logo_not_approved')
    with Image.open(path) as logo:
        return logo.copy()

def render(entries, *, headline_parts, tag, topic, aspect, font_dir,
           source=None, note=None, input_mode='text'):
    if not features.check('raqm'):raise RuntimeError('rtl_shaping_unavailable')
    if input_mode not in ('text','visual') or not 1<=len(entries)<=10:raise ValueError('invalid_content')
    if input_mode=='visual' and any(x.image is None for x in entries):raise ValueError('reference_art_missing')
    if len(headline_parts)!=2 or aspect not in ('4:5','9:16'):raise ValueError('invalid_package')
    tag=clean(tag,28);head1,head2=[clean(x,48) for x in headline_parts]
    if source and not re.fullmatch(r'@[a-zA-Z0-9._]{1,30}',source):raise ValueError('invalid_source')
    if note and not source:raise ValueError('reference_required')
    rows=ceil(len(entries)/2) if len(entries)>1 else 1
    H=1920 if aspect=='9:16' else 1350;story=H==1920
    accent,paper,chip=COLORS.get(topic,COLORS['general'])
    im=Image.new('RGB',(W,H),paper);d=ImageDraw.Draw(im)
    d.rounded_rectangle((18,18,W-18,H-18),31,fill=PAPER_INSIDE,outline=LINE,width=2)
    font_dir=Path(font_dir)
    def ff(n,b=False):return ImageFont.truetype(str(font_dir/('NotoSansArabic-Bold.ttf' if b else 'NotoSansArabic-Regular.ttf')),n)
    latin='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    def rt(t,x,y,size,fill=INK,b=False,anchor='rt'):
        d.text((int(x),y),t,font=ff(size,b),anchor=anchor,direction='rtl',language='fa',fill=fill)
    def lt(t,x,y,size,fill=NAVY,anchor='mt'):
        d.text((x,y),t,font=ImageFont.truetype(latin,size),fill=fill,anchor=anchor)
    def width(t,size,b=False):return d.textlength(t,font=ff(size,b),direction='rtl')
    def fit_title(t,span,top,lowest,b=True):
        for size in range(top,lowest-1,-1):
            if width(t,size,b)<=span:return size
        raise ValueError('text_needs_review')
    def wrap(t,span,size,lines):
        out=['']
        for w in t.split():
            if width((out[-1]+' '+w).strip(),size)<=span:out[-1]=(out[-1]+' '+w).strip()
            elif width(w,size)<=span:out.append(w)
            else:raise ValueError('text_needs_review')
        if len(out)>lines:raise ValueError('text_needs_review')
        return out
    def wave(y,amp):
        for delta in (0,10):
            d.line([(x,int(y+delta+amp*sin((x-100)*2*pi/980))) for x in range(47,1034,6)],fill=LINE,width=2)
    def art_at(a,cx,cy,w,h,opacity=1):
        a=alpha_fit(a,w,h)
        mask=a.getchannel('A')
        if opacity!=1:mask=mask.point(lambda p:int(p*opacity))
        im.paste(a,(round(cx-a.width/2),round(cy-a.height/2)),mask)
    motif=[x.image for x in entries if x.image is not None]
    def ornaments(y,h):
        wave(y+12,16 if story else 10)
        for k,x in enumerate((154,540,917)):
            if motif:art_at(motif[k%len(motif)],x,y-h//7,h,h,.54)
            else:d.ellipse((x-9,y-8,x+9,y+10),fill=chip,outline=accent,width=2)
    ornaments(108 if story else 61,113 if story else 68)
    head=192 if story else 112
    d.rounded_rectangle((57,head+10,261,head+57),23,fill=chip)
    rt(tag,159,head+14,fit_title(tag,179,25,18),accent,True,'mt')
    # The original logo remains in the same position; never place it over imagery.
    art_at(reference_logo(),933,279 if story else 181,192 if story else 146,145 if story else 111)
    x=521
    rt(head1,x,head+71,fit_title(head1,600,65 if story else 53,36),INK,True,'mt')
    rt(head2,x,head+(157 if story else 139),fit_title(head2,620,80 if story else 63,38),accent,True,'mt')
    under=head+(263 if story else 226)
    d.line([(248,under+3),(450,under-1),(630,under-1),(807,under+3)],fill=accent,width=3)
    y0=under+38; footer=(1584 if story else 1120); last=footer-16
    row_h=(last-y0)//rows
    d.line((50,y0-7,1030,y0-7),fill=LINE,width=2)
    if len(entries)>1:d.line((540,y0+4,540,last),fill=LINE,width=2)
    for i,entry in enumerate(entries):
        col=i//rows; row=i%rows
        x1,x2=((562,1025) if col==0 else (55,520)) if len(entries)>1 else (117,963)
        y=y0+row*row_h
        if row:d.line((x1,y,x2,y),fill=LINE,width=2)
        title=clean(entry.title,45);body=clean(entry.body,240)
        art=entry.image
        reserved=(201 if story else 155) if art is not None else 0
        if art is not None:
            art_at(art,x1+reserved//2,y+row_h//2,reserved-10,min(row_h-16,224 if story else 151))
        number_x=x2-4; text_x=x2-39; span=text_x-x1-reserved-8
        title_sz=fit_title(title,span,37 if story else 31,23)
        bsize=(29 if story else 25) if len(entries)<=6 else (25 if story else 21)
        step=bsize+11
        max_body=max(1,(row_h-62)//step)
        lines=wrap(body,span,bsize,max_body)
        cy=y+max(8,(row_h-(49+len(lines)*step))//2)
        rt(fa_number(i+1),number_x,cy,title_sz,accent,True)
        rt(title,text_x,cy,title_sz,INK,True)
        for j,t in enumerate(lines):rt(t,text_x,cy+47+j*step,bsize,TEXT,True)
    if source:
        d.rounded_rectangle((47,footer,1033,footer+66),19,fill=chip)
        rt('نقل محتوا از منبع',715,footer+8,23,accent,True)
        lt(source,468,footer+13,20,accent,'rt')
        if note:rt(clean(note,105),540,footer+36,21,accent,True,'mt')
    rt('تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین',540,footer+78,23,INK,True,'mt')
    y=footer+119
    d.rounded_rectangle((46,y,1034,y+53),26,fill=NAVY)
    d.line((540,y+9,540,y+44),fill='#587078',width=2)
    # Plane and globe icons stay beside their own destinations.
    d.ellipse((216,y+10,248,y+42),fill='#32799a');d.polygon([(222,y+24),(242,y+16),(235,y+36),(231,y+28),(226,y+32),(228,y+25)],fill='#fdf2d5')
    d.ellipse((868,y+10,900,y+42),fill='#32799a')
    d.polygon([(871,y+21),(879,y+13),(885,y+15),(882,y+26),(875,y+27)],fill='#c0d79e')
    d.polygon([(884,y+29),(897,y+22),(899,y+29),(892,y+38),(887,y+35)],fill='#c0d79e')
    lt('@RadinNews',365,y+15,24,'#fcf2dc');lt('khabarradin.ir',746,y+15,24,'#fcf2dc')
    if story:ornaments(1830,111)
    else:wave(1312,7)
    return im
