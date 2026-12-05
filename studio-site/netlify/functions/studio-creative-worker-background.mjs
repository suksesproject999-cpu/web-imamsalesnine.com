import {getStore} from '@netlify/blobs';
import {createWorker} from './_shared/studio-creative-core.mjs';
export const config={background:true,path:'/promo-by-imamsalesnine/creative-worker'};
export default createWorker({open:()=>getStore({name:'studio-creative-p13',consistency:'strong'})});
