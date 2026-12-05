import {getStore} from '@netlify/blobs';
import {createCreativeHandler} from './_shared/studio-creative-core.mjs';
export const config={path:'/promo-by-imamsalesnine/creative'};
export default createCreativeHandler({open:()=>getStore({name:'studio-creative-p13',consistency:'strong'}),profileOpen:()=>getStore({name:'studio-p9-private',consistency:'strong'})});
