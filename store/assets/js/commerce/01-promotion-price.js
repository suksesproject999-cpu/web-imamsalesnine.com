(()=>{'use strict';
/** Scheduled regular product promotion, evaluated against trusted catalogue amounts.
 * Rule is additive to existing harga.promo metadata: the best valid regular offer wins.
 * Flash Sale is applied by the existing pricing engines afterwards, never stacked.
 */
function promotionPrice(normal,rule,now=Date.now()){
 if(!Number.isSafeInteger(normal)||normal<1||normal>1_000_000_000)return normal;
 if(!rule||typeof rule!=='object'||rule.enabled!==true||
   !['percent','fixed'].includes(rule.type)||!Number.isSafeInteger(rule.value)||
   rule.value<1||rule.value>1_000_000_000||
   (rule.type==='percent'&&rule.value>100))return normal;
 if(typeof rule.startsAt!=='string'||typeof rule.endsAt!=='string'||
   !/Z$/.test(rule.startsAt)||!/Z$/.test(rule.endsAt))return normal;
 const start=Date.parse(rule.startsAt),end=Date.parse(rule.endsAt);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||now<start||now>=end)return normal;
 let discount=rule.type==='percent'?Math.floor(normal*rule.value/100):rule.value;
 if(rule.cap!=null){if(!Number.isSafeInteger(rule.cap)||rule.cap<1)return normal;discount=Math.min(discount,rule.cap)}
 const result=normal-discount;
 return result>=1&&result<normal?result:normal;
}
function promotionalRegular(normal,oldPromo,rule,now=Date.now()){
 // Legacy CMS may have only promo price and no normal price. Preserve its positive price.
 if(!Number.isSafeInteger(normal)||normal<=0)return Number.isSafeInteger(oldPromo)&&oldPromo>0?oldPromo:normal;
 const prior=Number.isSafeInteger(oldPromo)&&oldPromo>0&&oldPromo<normal?oldPromo:normal;
 return Math.min(prior,promotionPrice(normal,rule,now));
}

window.imamstorePromoPricing=Object.freeze({promotionPrice,promotionalRegular});

})();
