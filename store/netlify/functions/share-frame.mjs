import jpeg from 'jpeg-js';
import '../../assets/js/products/share-frame.js';
const frame=globalThis.ImamStoreShareFrame;

async function readImage(url,maxBytes){
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(6500)});
 if(!res.ok||!/^image\/jpe?g\b/i.test(res.headers.get('content-type')||'')||
    Number(res.headers.get('content-length'))>maxBytes){
  await res.body?.cancel();throw Error('IMAGE_UNAVAILABLE');
 }
 const chunks=[];let length=0;
 for await(const chunk of res.body){
  length+=chunk.byteLength;
  if(length>maxBytes)throw Error('IMAGE_TOO_LARGE');
  chunks.push(chunk);
 }
 return jpeg.decode(Buffer.concat(chunks,length),{useTArray:true,maxResolutionInMP:16,maxMemoryUsageInMB:160});
}

// Netlify resizes the foreground proportionally. Supply the complete landscape canvas
// ourselves so a social app filling a wide card still receives the top and bottom.
function compose(image){
 const {width,height,inset}=frame;
 const scale=Math.min((width-2*inset)/image.width,(height-2*inset)/image.height,1);
 const w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale));
 const x0=Math.floor((width-w)/2),y0=Math.floor((height-h)/2);
 const data=Buffer.alloc(width*height*4);
 const corners=[0,image.width-1,(image.height-1)*image.width,image.width*image.height-1];
 const bg=Buffer.from([0,1,2].map(c=>Math.round(corners.reduce((sum,i)=>sum+image.data[i*4+c],0)/4)).concat(255));
 data.fill(bg);
 for(let y=0;y<h;y++){
  const row=Math.floor(y*image.height/h)*image.width;
  for(let x=0;x<w;x++){
   const i=(row+Math.floor(x*image.width/w))*4;
   const dest=((y+y0)*width+x+x0)*4;
   data[dest]=image.data[i];data[dest+1]=image.data[i+1];data[dest+2]=image.data[i+2];data[dest+3]=255;
  }
 }
 return jpeg.encode({data,width,height},86).data;
}

export default async function handler(request){
 const u=new URL(request.url);
 const error=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
 if(u.origin!==frame.origin)return error(404);
 if(!['GET','HEAD'].includes(request.method))return error(405);
 const args=u.searchParams.getAll('src');
 const src=args.length===1&&frame.localPath(args[0]);
 if(!src||src!==args[0]||[...u.searchParams.keys()].some(k=>k!=='src'))return error(400);
 const cdn=new URL('/.netlify/images',frame.origin);
 cdn.search=new URLSearchParams({url:src,w:String(frame.width-2*frame.inset),h:String(frame.height-2*frame.inset),fit:'contain',fm:'jpg',q:'90'}).toString();
 try{
  let image;
  try{image=await readImage(cdn,2*1024*1024);}
  catch{image=await readImage(new URL(src,frame.origin),6*1024*1024);}
  const bytes=compose(image);
  return new Response(request.method==='HEAD'?null:bytes,{headers:{
   'Content-Type':'image/jpeg','Content-Length':String(bytes.length),'Cache-Control':'public, max-age=300',
   'Netlify-CDN-Cache-Control':'public, s-maxage=3600','Netlify-Vary':'query=src','X-Content-Type-Options':'nosniff'
  }});
 }catch{return error(503);}
}
