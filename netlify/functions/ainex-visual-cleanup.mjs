import {dependencies,JOBS,COUNTERS} from './_shared/ainex-visual.mjs';
// Scheduled-only: no public trigger. Expired jobs and their private blobs are deleted together.
export const config={schedule:'17 * * * *'};
export default async function(){
 const {db,store}=await dependencies(),now=new Date(),started=Date.now();
 const jobs=await db.collection(JOBS).where('expiresAt','<=',now).limit(30).get();
 for(let i=0;i<jobs.docs.length&&Date.now()-started<18000;i+=5){
   await Promise.all(jobs.docs.slice(i,i+5).map(async doc=>{
     try{await Promise.all(['request','input','output'].map(key=>store.delete(doc.id+'/'+key)));await doc.ref.delete();}
     catch{console.warn('AINEX visual cleanup deferred');}
   }));
 }
 if(Date.now()-started>20000)return new Response(null,{status:204});
 const counts=await db.collection(COUNTERS).where('expiresAt','<=',now).limit(200).get();
 if(counts.size){const batch=db.batch();for(const d of counts.docs)batch.delete(d.ref);await batch.commit();}
 return new Response(null,{status:204});
}
