import {getStore} from '@netlify/blobs';
import {createVideoHandler} from './_shared/studio-video-core.mjs';
export const config={path:'/promo-by-imamsalesnine/video-ai'};
export default createVideoHandler({open:()=>getStore({name:'studio-p18-video',consistency:'strong'}),profileOpen:()=>getStore({name:'studio-p9-private',consistency:'strong'})});
