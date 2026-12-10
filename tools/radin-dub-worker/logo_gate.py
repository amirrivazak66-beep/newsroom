"""Conservative, local detector for the supplied red/white/cyan mark."""
import json
import math
import subprocess

import cv2
import numpy as np

MAX_BYTES = 48 * 1024 * 1024
MAX_VIDEO_SECONDS = 240
MAX_FRAMES = 15000
cv2.setNumThreads(1)


def inspect_frame(frame):
    # The reference's white notch is shorter than its two colored rails;
    # candidate colors alone never justify a positive match.
    b, g, r = (c.astype(np.int16) for c in cv2.split(frame))
    red = ((r >= 115) & (r-g >= 65) & (r-b >= 55)).astype(np.uint8)
    cyan = ((b >= 100) & (g >= 77) & (g-r >= 48) & (b-r >= 75) & (b >= g-15) & (b <= g+88)).astype(np.uint8)
    if min(cv2.countNonZero(red), cv2.countNonZero(cyan)) < 24:
        return None
    _, _, reds, _ = cv2.connectedComponentsWithStats(red)
    _, _, cyans, _ = cv2.connectedComponentsWithStats(cyan)
    def candidates(rows):
        return [(int(x),int(y),int(w),int(h)) for x,y,w,h,a in rows[1:] if h >= 10 and w >= 4 and .22 <= w/h <= .82 and a/(w*h) >= .64]
    left, right = candidates(reds), candidates(cyans)
    if len(left)*len(right) > 1600:
        return "review"
    decision = None
    for x,y,w,h in left:
        for xx,yy,ww,hh in right:
            H=(h+hh)/2
            gap=xx-(x+w)
            if not (-.07*H <= gap <= .35*H and .72 <= h/hh <= 1.39 and .55 <= w/ww <= 1.65 and abs(y-yy) <= .16*H and .74 <= (xx+ww-x)/H <= 1.30):
                continue
            top=min(y,yy)
            mid=round((x+w+xx)/2)
            line=frame[top:top+round(H),max(0,mid-round(H*.045)):mid+max(1,round(H*.045))+1]
            if line.size == 0:
                decision="review"
                continue
            pale=(line.min(axis=2)>=170)&((line.max(axis=2)-line.min(axis=2))<=61)
            rows=np.mean(pale,axis=1)>=.55
            where=np.flatnonzero(rows)
            if len(where)>=.46*H and .06*H<=where[0]<=.32*H and .67*H<=where[-1]<=.94*H and len(where)>=.83*(where[-1]-where[0]+1):
                return "blocked"
            if len(where) >= .28*H:
                decision="review"
    return decision


def scan(path, kind):
    args=["-v","error","-protocol_whitelist","file"]
    # Preserve the whole visible frame rather than scanning only the corners.
    info=json.loads(subprocess.run(["ffprobe",*args,"-select_streams","v:0","-show_entries",
        "stream=width,height:stream_side_data=rotation:format=duration","-of","json",str(path)],
        check=True,capture_output=True,timeout=10).stdout)
    s=info["streams"][0]
    w,h=int(s["width"]),int(s["height"])
    if w<1 or h<1 or w*h>9000000:
        raise ValueError("unscannable dimensions")
    if kind=="video":
        duration=float(info["format"]["duration"])
        if not math.isfinite(duration) or not 0<duration<=MAX_VIDEO_SECONDS:
            raise ValueError("duration outside scan limits")
    # Fixed filter geometry, with orientation applied by ffmpeg. Never skip
    # video frames; unsupported, interrupted or oversized files stay in review.
    rotation=next((x.get("rotation",0) for x in s.get("side_data_list",[]) if "rotation" in x),0)
    if rotation % 90:
        raise ValueError("unscannable dimensions")
    if rotation % 180:
        w,h=h,w
    # Match the previous 512-pixel long edge without pushing black padding
    # through the pipe or scanning those pixels on portrait/landscape files.
    scale=512/max(w,h)
    width,height=max(1,round(w*scale)),max(1,round(h*scale))
    vf=f"scale={width}:{height}"
    read=subprocess.Popen(["ffmpeg",*args,"-xerror","-threads","1","-i",str(path),"-map","0:v:0","-an","-sn","-dn","-filter_threads","1","-vf",vf,
        "-frames:v",str(1 if kind=="photo" else MAX_FRAMES+1),"-fps_mode","passthrough","-pix_fmt","bgr24","-f","rawvideo","pipe:1"],
        stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    import time, select, os
    end=time.monotonic()+80
    size=width*height*3
    uncertain=None
    count=0
    data=bytearray()
    try:
        while True:
            left=end-time.monotonic()
            if left<=0 or not select.select([read.stdout],[],[],left)[0]:
                raise TimeoutError("scan deadline")
            chunk=os.read(read.stdout.fileno(),min(131072,size-len(data)))
            if not chunk:
                break
            data.extend(chunk)
            if len(data)!=size:
                continue
            count+=1
            if count>MAX_FRAMES:
                raise ValueError("frame count outside scan limits")
            mark=inspect_frame(np.frombuffer(data,dtype=np.uint8).reshape((height,width,3)))
            # Frame number is exact; time is intentionally not guessed
            # from average frame rate on variable-frame-rate videos.
            if mark=="blocked":
                return {"decision":"blocked","frame":count}
            if mark=="review" and uncertain is None:
                uncertain=count
            data=bytearray()
        if data or not count or read.wait(timeout=3)!=0:
            raise ValueError("incomplete scan")
        return {"decision":"review","frame":uncertain} if uncertain else {"decision":"clear","frames":count}
    finally:
        if read.poll() is None:
            read.kill()
            read.wait(timeout=3)
        read.stdout.close()
