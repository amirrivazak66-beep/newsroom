from pathlib import Path
import hashlib, json, resource, sys, time
import numpy as np
from scipy import fft
from scipy.io.wavfile import read, write
import onnxruntime as rt

def infer(wave, model, meta):
    so=rt.SessionOptions()
    so.intra_op_num_threads=1
    so.inter_op_num_threads=1
    so.enable_cpu_mem_arena=False
    so.enable_mem_pattern=False
    so.graph_optimization_level=rt.GraphOptimizationLevel.ORT_ENABLE_BASIC
    session=rt.InferenceSession(str(model),sess_options=so,providers=["CPUExecutionProvider"])
    entry=session.get_inputs()[0]
    _,c,dim_f,dim_t=entry.shape
    n_fft=meta["mdx_n_fft_scale_set"]
    hop=1024
    span=(dim_t-1)*hop
    win=np.hanning(n_fft+1)[:-1].astype(np.float32)
    ov=np.zeros(span+n_fft,dtype=np.float32)
    for i in range(dim_t):
        section=slice(i*hop,i*hop+n_fft);ov[section]+=win**2
    fade=max(4096,span//8)
    stride=span-2*fade
    total=wave.shape[-1]
    result=np.zeros((2,total),dtype=np.float32)
    weights=np.zeros(total,dtype=np.float32)
    envelope=np.ones(span,dtype=np.float32)
    envelope[:fade]=np.linspace(0,1,fade,dtype=np.float32)
    envelope[-fade:]=envelope[:fade][::-1]
    for start in range(-fade,total,stride):
        left,right=max(start,0),min(start+span,total)
        a,b=left-start,right-start
        frame_audio=np.zeros((2,span),dtype=np.float32)
        frame_audio[:,a:b]=wave[:,left:right]
        padded=np.pad(frame_audio,((0,0),(n_fft//2,n_fft//2)),mode="reflect")
        frames=np.lib.stride_tricks.sliding_window_view(padded,n_fft,axis=-1)[:,::hop,:]
        spec=fft.rfft(frames*win,axis=-1).transpose(0,2,1)[:,:dim_f,:]
        inputs=np.empty((1,c,dim_f,dim_t),dtype=np.float32)
        inputs[0,0::2]=spec.real;inputs[0,1::2]=spec.imag
        inputs[:,:,:3,:]=0
        pred=session.run(None,{entry.name:inputs})[0][0]
        if pred.shape!=(4,dim_f,dim_t) or not np.isfinite(pred).all():
            raise ValueError("invalid_mdx_result")
        freq=np.zeros((2,dim_t,n_fft//2+1),dtype=np.complex64)
        freq[:,:,:dim_f]=pred[0::2].transpose(0,2,1)+1j*pred[1::2].transpose(0,2,1)
        audio=fft.irfft(freq,n=n_fft,axis=-1)*win
        rec=np.zeros((2,span+n_fft),dtype=np.float32)
        for i in range(dim_t):
            section=slice(i*hop,i*hop+n_fft)
            rec[:,section]+=audio[:,i]
        rec/=np.maximum(ov,1e-8)
        rec=rec[:,n_fft//2:n_fft//2+span]
        result[:,left:right]+=rec[:,a:b]*envelope[a:b]
        weights[left:right]+=envelope[a:b]
    result/=np.maximum(weights,1e-8)
    if meta["primary_stem"]=="Vocals":
        return wave-result*float(meta["compensate"])
    return result

UPSTREAM_SHA256="229ad3bb96a037e89d8ed86732d6d3675856e6a07c3e3f02896eac01ec7ee4be"
DERIVED_SHA256="e8e5dd02042cf5dd14d6db7a8f55fcfcf235d1b466f80cd13c4ec587d96af1ad"
META={"mdx_n_fft_scale_set":6144,"primary_stem":"Vocals","compensate":1.03}

def check_hash(path, expected):
    with path.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=expected:
            raise ValueError("unexpected_mdx_model")

def prepare(src, dst):
    import onnx
    check_hash(src,UPSTREAM_SHA256)
    model=onnx.load(src)
    for tensor in (model.graph.input[0],model.graph.output[0]):
        frame_dim=tensor.type.tensor_type.shape.dim[-1]
        if frame_dim.dim_value!=256:
            raise ValueError("unexpected_model_shape")
        frame_dim.dim_value=64
    onnx.checker.check_model(model)
    onnx.save(model,dst)
    check_hash(dst,DERIVED_SHA256)

def main():
    if len(sys.argv)==4 and sys.argv[1]=="prepare":
        prepare(Path(sys.argv[2]),Path(sys.argv[3]));return
    start=time.monotonic()
    model,path,out=map(Path,sys.argv[1:4])
    check_hash(model,DERIVED_SHA256)
    meta=META
    r,x=read(path)
    if not (r==44100 and x.ndim==2 and x.shape[1]==2 and x.dtype==np.int16 and r<=len(x)<=60*r):
        raise ValueError("expected_pcm_stereo_1_to_60_seconds")
    wave=x.T.astype(np.float32)/32768
    result=infer(wave,model,meta)
    write(out,r,(np.clip(result.T,-1,32767/32768)*32768).astype("<i2"))
    print(json.dumps({"elapsed":round(time.monotonic()-start,1),"peak_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"seconds":len(x)/r,"meta":meta}),flush=True)
if __name__=="__main__":main()
