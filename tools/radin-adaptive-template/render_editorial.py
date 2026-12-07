"""Generate private previews from a reviewed local JSON plan and local art."""
import argparse
import json
from pathlib import Path
from PIL import Image
from radin_template import Entry,render

def load_image(base,name):
    f=(base/name).resolve(strict=True)
    if base not in f.parents or f.suffix.lower() not in ('.png','.jpg','.jpeg','.webp') or f.stat().st_size>8_000_000:
        raise ValueError('invalid_art')
    with Image.open(f) as im:
        if min(im.size)<16 or max(im.size)>4096:
            raise ValueError('invalid_art')
        return im.convert('RGBA')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('plan',type=Path);p.add_argument('--assets',type=Path,required=True)
    p.add_argument('--logo',required=True,help='Relative to --assets')
    p.add_argument('--fonts',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    arg=p.parse_args()
    base=arg.assets.resolve(strict=True)
    if arg.plan.stat().st_size>50_000:raise ValueError('invalid_plan')
    data=json.loads(arg.plan.read_text(encoding='utf-8'))
    if not isinstance(data.get('entries'),list) or not 1<=len(data['entries'])<=10:
        raise ValueError('invalid_plan')
    options={k:data[k] for k in ('headline_parts','tag','topic','input_mode')}
    for k in ('source','note'):
        if k in data:options[k]=data[k]
    entries=[Entry(x['title'],x['body'],load_image(base,x['image']) if x.get('image') else None) for x in data.pop('entries')]
    logo=load_image(base,arg.logo)
    # First validate both formats; no partial package if either needs review.
    outputs=[(label,render(entries,aspect=asp,logo=logo,font_dir=arg.fonts,**options)) for asp,label in [('4:5','poster'),('9:16','story')]]
    arg.out.mkdir(parents=True,exist_ok=True)
    for label,image in outputs:image.save(arg.out/f'radin-{label}.png',optimize=True)

if __name__=='__main__':main()
