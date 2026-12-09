export const SUBTITLE_LAYOUT_VERSION='fa-layout-v2';
export const SUBTITLE_WATERMARK_VERSION='radin-subtitle-layout-v2';
export const VIDEO_LAYOUT=Object.freeze({logo:Object.freeze({width:.20,top:.05,right:.05}),subtitles:Object.freeze({width:.90,bottom:.20,maxLines:2})});
export function subtitleLayerPlacement(start,end){return 'fl_layer_apply,g_south,y_'+VIDEO_LAYOUT.subtitles.bottom.toFixed(2)+',so_'+start.toFixed(3)+',eo_'+end.toFixed(3);}
export function subtitleLogoTransform(){return 'l_newsroom:radin-watermark-v1,fl_relative,w_'+VIDEO_LAYOUT.logo.width.toFixed(2)+',o_75/fl_layer_apply,g_north_east,x_'+VIDEO_LAYOUT.logo.right.toFixed(2)+',y_'+VIDEO_LAYOUT.logo.top.toFixed(2)+'/f_mp4,vc_h264,ac_aac';}
export function videoWatermarkVersion(media){return media?.type==='video'&&/^[a-f0-9-]{36}$/i.test(String(media.subtitle_job_id||''))?SUBTITLE_WATERMARK_VERSION:'radin-v1';}
export function subtitleOutputPath(jobId){if(!/^[a-f0-9-]{36}$/i.test(jobId))throw Error('subtitle_job_invalid');return 'subtitles/'+jobId+'/persian-layout-v2.mp4';}
