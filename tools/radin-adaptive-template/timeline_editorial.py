import argparse, hashlib, json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

NAVY='#14253D'; PAPER='#FCF1E4'; CREAM='#FDF7EE'; INK='#172842'; SOFT='#496075'
GREEN='#18725E'; PALE='#E2EEE5'; GOLD='#D5A752'; LIGHT='#F5E7D1'
DIGITS='۰۱۲۳۴۵۶۷۸۹'
LOGO_SHA='70fc6053d6175cbbc7ab237bacb6a66a41a13d7eeaae27e821fbae5f2f626350'

def fa(n): return str(n).translate(str.maketrans('0123456789',DIGITS))

def render(data, logo_file, height):
    if height not in (1350,1920): raise ValueError('unsupported profile')
    rows=data['stages']
    if not 3<=len(rows)<=6: raise ValueError('expected 3 to 6 verified adjacent stages')
    for i,r in enumerate(rows,1):
        if r['number']!=i or not 1<=len(r['body'])<=95: raise ValueError('invalid stage order or copy')
    if hashlib.sha256(Path(logo_file).read_bytes()).hexdigest()!=LOGO_SHA: raise ValueError('approved logo required')
    large=height==1920
    im=Image.new('RGB',(1080,height),PAPER); d=ImageDraw.Draw(im)
    d.rounded_rectangle((24,24,1056,height-24),radius=44,fill=CREAM,outline='#E6D1AA',width=3)
    r=ImageFont.Layout.RAQM
    def font(n,b=False):
        weight='Bold' if b else 'Regular'
        return ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSansArabic-'+weight+'.ttf',n,layout_engine=r)
    def tx(x,y,v,n,color=INK,b=False,anchor='mm',rtl=True):
        f=font(n,b) if rtl else ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if b else '')+'.ttf',n,layout_engine=r)
        d.text((x,y),v,font=f,fill=color,anchor=anchor,direction='rtl' if rtl else 'ltr',language='fa' if rtl else None)
    def wrap(v,width,n,b=False):
        f=font(n,b); out=['']
        for w in v.split():
            line=(out[-1]+' '+w).strip()
            if d.textlength(line,font=f,direction='rtl',language='fa')>width and out[-1]: out.append(w)
            else: out[-1]=line
        if any(d.textlength(x,font=f,direction='rtl',language='fa')>width for x in out): raise ValueError('line too wide')
        return out
    def icon(cx,y,k,size):
        dx=lambda x: round(cx+(x-40)*size/80); dy=lambda t:round(y+(t-40)*size/80)
        box=lambda a,b,c,e:(dx(a),dy(b),dx(c),dy(e))
        points=lambda v:[(dx(a),dy(b)) for a,b in v]
        rr=lambda a,b,c,e,color:d.rounded_rectangle(box(a,b,c,e),radius=max(4,size//11),fill=color)
        ln=lambda v,c,w=5:d.line(points(v),fill=c,width=max(2,size*w//80),joint='curve')
        el=lambda a,b,c,e,color:d.ellipse(box(a,b,c,e),fill=color)
        el(0,0,80,80,PALE)
        if k=='save':
            rr(13,40,59,63,GREEN); rr(17,35,63,54,'#2B9379'); el(33,39,47,50,'#F5F0D8')
            ln([(19,30),(32,22),(43,28),(61,15)],GOLD); d.polygon(points([(55,13),(65,12),(64,22)]),fill=GOLD)
            el(53,53,71,66,GOLD)
        elif k=='reserve':
            rr(15,27,65,58,GREEN); rr(20,33,60,55,'#1D9374')
            d.polygon(points([(40,22),(53,27),(51,45),(40,55),(29,45),(27,27)]),fill=GOLD)
            ln([(34,38),(39,43),(46,34)],NAVY,4)
        elif k=='work':
            rr(18,19,63,49,GREEN); rr(22,23,59,46,'#A9DDC7')
            ln([(38,49),(38,56),(26,60),(56,60)],NAVY,4); el(10,55,26,69,GOLD)
        elif k=='grow':
            rr(27,52,55,64,GOLD); rr(25,46,57,55,'#AA7342')
            ln([(41,50),(41,21)],GREEN,4)
            el(24,22,42,37,'#38A478'); el(40,18,59,31,GREEN); el(34,8,49,22,GOLD)
        elif k=='habit':
            rr(19,22,61,63,GREEN); rr(24,28,56,57,'#D6E8D8')
            for n in (33,43,53):
                ln([(27,n),(31,n+3),(36,n-3)],GREEN,3); ln([(40,n),(51,n)],GOLD,3)
        else:
            el(14,14,66,66,GREEN); ln([(26,42),(35,50),(53,30)],'#F6F5E8')
    h=200 if large else 83
    logo=Image.open(logo_file).convert('RGB'); logo.thumbnail((164,126),Image.Resampling.LANCZOS)
    im.paste(logo,(997-logo.width,h-7))
    d.rounded_rectangle((80,h+25,256,h+73),radius=22,fill=PALE)
    tx(168,h+46,data['topic'],23,GREEN,True)
    title=h+(151 if large else 133)
    tx(540,title,data['title'],66 if large else 61,INK,True)
    tx(540,title+76,data['subtitle'],35 if large else 31,GREEN,True)
    d.rounded_rectangle((491,title+109,589,title+116),radius=4,fill=GOLD)
    note=title+(180 if large else 155)
    d.rounded_rectangle((188,note-26,892,note+28),radius=25,fill=LIGHT)
    tx(540,note,data['key'],26 if large else 24,NAVY,True)
    base=1460 if large else 1081
    xlo,xhi=79,1001
    slot=(xhi-xlo)/len(rows)
    step=(490 if large else 350)/(len(rows)-1)
    first=104 if large else 79
    available=slot-13
    d.line((xlo,base,xhi,base),fill='#C6B38F',width=3)
    for i,row in enumerate(rows):
        cx=round(xhi-slot*(i+0.5)); top=round(base-first-i*step); w=round(slot*0.78)
        d.rounded_rectangle((cx-w//2,top,cx+w//2,base),radius=17,fill=NAVY)
        d.rectangle((cx-w//2,base-22,cx+w//2,base),fill=NAVY)
        d.rounded_rectangle((cx-w//2+6,top+7,cx+w//2-6,top+12),radius=3,fill=GOLD)
        tx(cx,base+39,data.get('stage_prefix','مرحله')+' '+fa(i+1),28 if large else 23,NAVY,True)
        n=(32 if large else 27) if len(rows)<6 else 23
        lines=wrap(row['body'],available,n)
        if len(lines)>5: raise ValueError('stage copy exceeds layout capacity')
        dy=39 if large else 33
        y=top-29-(len(lines)-1)*dy
        for line in lines: tx(cx,y,line,n,INK,True); y+=dy
        icon(cx,top-29-(len(lines)-1)*dy-(71 if large else 61),row.get('icon'),90 if large else 76)
    legend=base+(105 if large else 77)
    tx(540,legend,data['legend'],25 if large else 21,SOFT)
    tx(653,legend+45,'نقل محتوا از منبع:',25 if large else 21,INK,True,anchor='rm')
    tx(445,legend+45,data['source'],23 if large else 20,INK,True,anchor='rm',rtl=False)
    tx(540,legend+85,'تولید محتوا و بازطراحی: تحریریهٔ پایگاه خبری رادین',24 if large else 20,SOFT)
    fy=height-(158 if large else 64)
    d.rounded_rectangle((63,fy-21,1017,fy+21),radius=20,fill=NAVY)
    tx(332,fy,'@radinnews',19,'#FFF8EC',True,rtl=False)
    tx(748,fy,'khabarradin.ir',19,'#FFF8EC',True,rtl=False)
    def outline_icon(x,y,world):
        yc=y
        if world:
            box=(x-10,yc-10,x+10,yc+10); d.ellipse(box,outline=GOLD,width=2)
            d.ellipse((x-5,yc-10,x+5,yc+10),outline=GOLD,width=2); d.line((x-9,yc,x+9,yc),fill=GOLD,width=2)
        else: d.polygon([(x-11,yc-1),(x+11,yc-9),(x+5,yc+10),(x-2,yc+4),(x+5,yc-4),(x-4,yc+1)],fill=GOLD)
    outline_icon(241,fy,False);outline_icon(643,fy,True)
    return im

if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('input'); a.add_argument('logo'); a.add_argument('output')
    a.add_argument('--height',type=int,required=True)
    opt=a.parse_args()
    render(json.loads(Path(opt.input).read_text()),opt.logo,opt.height).save(opt.output)
