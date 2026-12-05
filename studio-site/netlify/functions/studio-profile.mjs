import {getStore} from '@netlify/blobs';
import {handler} from './_shared/studio-p9.mjs';
export const config={path:'/promo-by-imamsalesnine/profile'};
export default handler({open:()=>getStore({name:'studio-p9-private',consistency:'strong'})});
