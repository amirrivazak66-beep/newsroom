"""Produce a reusable simplified Europe vector map from Natural Earth 1:50m GeoJSON.

Usage: python project-europe-weather.py downloaded.geojson output.json
Source: https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/
Only geometry and country IDs are emitted; no temperatures or source artwork.
"""
import json, math, sys
from pathlib import Path
PI=math.pi
rad=math.radians
p1,p2,origin=map(rad,(40,67,53))
n=math.log(math.cos(p1)/math.cos(p2))/math.log(math.tan(PI/4+p2/2)/math.tan(PI/4+p1/2))
F=math.cos(p1)*math.tan(PI/4+p1/2)**n/n
rho0=F/math.tan(PI/4+origin/2)**n
def project(lon,lat):
    rho=F/math.tan(PI/4+rad(max(-83,min(83,lat)))/2)**n
    th=n*rad(lon-15)
    return rho*math.sin(th),rho0-rho*math.cos(th)
# Include both North Atlantic islands and the eastern extent of the map.
xmin,xmax,ymin,ymax=-.48,.61,-.32,.42
W,H=1018,880
scale=min(W/(xmax-xmin),H/(ymax-ymin))
def pixel(lon,lat):
    x,y=project(lon,lat)
    return x*scale+(W-(xmax+xmin)*scale)/2,-y*scale+(H+(ymax+ymin)*scale)/2
def ring_path(ring,offset=None):
    if not ring:return ""
    coords=[pixel(*q[:2]) for q in ring]
    if offset is not None:
        coords=[offset(*xy) for xy in coords]
    # Remove subpixel points, retaining every island with visible extent.
    reduced=[coords[0]]
    for x,y in coords[1:]:
        a,b=reduced[-1]
        if (x-a)**2+(y-b)**2>=1.55:reduced.append((x,y))
    if len(reduced)<3:return ""
    if offset is None:
        xs,ys=zip(*reduced)
        if max(xs)<-20 or min(xs)>W+20 or max(ys)<-20 or min(ys)>H+20:return ""
    pts=[f"{x:.1f} {y:.1f}" for x,y in reduced]
    return "M"+"L".join(pts)+"Z"
def polys(geom):
    if geom["type"]=="Polygon":return [geom["coordinates"]]
    if geom["type"]=="MultiPolygon":return geom["coordinates"]
    return []
def polygon_in_vicinity(poly):
    xs,ys=zip(*[q[:2] for q in poly[0]])
    return max(xs)>-35 and min(xs)<82 and max(ys)>25 and min(ys)<83
def build(src):
    geometry={}
    inset={}
    for feature in src['features']:
        prop=feature['properties']; country=prop['ADM0_A3']
        pp=polys(feature['geometry'])
        if country=="GRL" and pp:
            all_coords=[pixel(*point[:2]) for poly in pp for point in poly[0]]
            xs,ys=zip(*all_coords); gscale=94/max(max(xs)-min(xs),max(ys)-min(ys))
            center=((min(xs)+max(xs))/2,(min(ys)+max(ys))/2)
            offset=lambda x,y:(77+(x-center[0])*gscale,89+(y-center[1])*gscale)
            inset["GRL"]="".join(ring_path(r,offset) for poly in pp for r in poly)
            continue
        path="".join(ring_path(r) for poly in pp if polygon_in_vicinity(poly) for r in poly)
        if path:geometry[country]=path
    # Monaco can be below one output pixel at this scale. Retain a point marker,
    # not an exaggerated coastline; explicitly labelled in the small-area legend.
    if "MCO" not in geometry:
        x,y=map(lambda q:round(q,1),pixel(7.42,43.74))
        geometry["MCO"]=f"M{x-1:.1f} {y:.1f}L{x:.1f} {y-1:.1f}L{x+1:.1f} {y:.1f}L{x:.1f} {y+1:.1f}Z"
    return {"width":W,"height":H,"shapeFamily":"map","regions":geometry,"insets":inset}
if __name__=="__main__":
    inp,out=map(Path,sys.argv[1:])
    out.write_text(json.dumps(build(json.loads(inp.read_text())),separators=(",",":"))+"\n")
