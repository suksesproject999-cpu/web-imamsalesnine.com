import {getStore} from '@netlify/blobs';
import {createVideoWorker} from './_shared/studio-video-core.mjs';
export const config={background:true,path:'/promo-by-imamsalesnine/video-ai-worker'};
export default createVideoWorker({open:()=>getStore({name:'studio-p18-video',consistency:'strong'})});
