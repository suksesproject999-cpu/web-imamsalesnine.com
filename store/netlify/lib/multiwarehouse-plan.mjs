/** ImamStore R17A: trusted multi-origin grouping. Read-only groundwork.
 * Never use customer-provided warehouse IDs or shipping prices.
 * One warehouse ID represents one independent fulfillment parcel group.
 */
import {ShippingError,parcelItems,shippingTotals} from './shipping-quote.mjs';
const WAREHOUSE_ID=/^[A-Za-z0-9_-]{2,40}$/;
const POSTAL=/^\d{5}$/;
const reject=(code,status=422)=>{throw new ShippingError(code,status)};

/** Identify assignments from server-verified product/variant documents. */
export function warehouseAssignments(verifiedItems,productDocuments){
 if(!Array.isArray(verifiedItems)||verifiedItems.length<1||verifiedItems.length>10)reject('ITEMS_INVALID');
 const result=[];
 for(const item of verifiedItems){
  const product=productDocuments.get(String(item.productId||''));
  if(!product)reject('PRODUCT_NOT_FOUND');
  let selected=null;
  if(item.variantId&&item.variantId!=='default'){
   const variants=Array.isArray(product.varian)?product.varian:[];
   selected=variants.find(v=>v&&typeof v==='object'&&String(v.variantId||'')===String(item.variantId));
   if(!selected)reject('SHIPPING_VARIANT_NOT_FOUND',409);
  }
  const warehouseId=String(selected?.shippingWarehouseId||product.shippingWarehouseId||'');
  if(!WAREHOUSE_ID.test(warehouseId))reject('SHIPPING_WAREHOUSE_REQUIRED');
  result.push(warehouseId);
 }
 return result;
}

export function warehouseGroups(verifiedItems,productDocuments,warehouseDocuments){
 const assignments=warehouseAssignments(verifiedItems,productDocuments);
 const packages=parcelItems(verifiedItems,productDocuments,{allowMultiWarehouse:true});
 const groups=new Map();
 assignments.forEach((id,index)=>{
  const warehouse=warehouseDocuments.get(id);
  if(!warehouse||warehouse.active!==true||!POSTAL.test(String(warehouse.originPostal||'')))reject('SHIPPING_WAREHOUSE_UNAVAILABLE');
  const storedId=String(warehouse.id||id);
  if(storedId!==id)reject('SHIPPING_WAREHOUSE_ID_CONFLICT',503);
  if(!groups.has(id))groups.set(id,{warehouseId:id,originPostal:warehouse.originPostal,warehouseLabel:String(warehouse.name||id).slice(0,70),items:[]});
  groups.get(id).items.push(packages[index]);
 });
 if(groups.size>10)reject('SHIPPING_TOO_MANY_WAREHOUSES');
 return [...groups.values()].sort((a,b)=>a.warehouseId.localeCompare(b.warehouseId));
}

/** Preview the minimum cost across independently priced warehouse groups.
 * Returns an estimate, NEVER an amount authorized for payment.
 */
export function previewTotals(productTotal,groups,shippingVoucherPotential){
 if(!Array.isArray(groups)||groups.length<1)reject('SHIPPING_GROUPS_EMPTY');
 let fee=0,eligible=0;
 for(const group of groups){
  if(!Array.isArray(group.options)||!group.options.length)reject('SHIPPING_NO_SERVICE');
  const cheapest=[...group.options].sort((a,b)=>a.price-b.price)[0];
  if(!Number.isSafeInteger(cheapest.price)||!Number.isSafeInteger(cheapest.shippingEligibleFee))reject('SHIPPING_FEE_INVALID');
  fee+=cheapest.price;eligible+=cheapest.shippingEligibleFee;
 }
 return shippingTotals(productTotal,fee,shippingVoucherPotential,eligible);
}

/** R20: ALL cart lines must have complete, trusted shipping metadata.
 * An incomplete mixed cart uses the legacy confirmation flow AS A WHOLE; never
 * compute or accept payment for just the ready portion of the cart.
 * Warehouse active/postal data are checked later from Firestore by quote endpoint
 * and rechecked during the atomic create-order transaction.
 */
export function autoShippingCartReady(verifiedItems,productDocuments){
 if(!Array.isArray(verifiedItems)||verifiedItems.length<1||verifiedItems.length>10)return false;
 try{
  const parcels=parcelItems(verifiedItems,productDocuments,{allowMultiWarehouse:true});
  return parcels.length===verifiedItems.length;
 }catch(e){
  if(e instanceof ShippingError && [
   'SHIPPING_WAREHOUSE_REQUIRED','PRODUCT_WEIGHT_UNAVAILABLE',
   'SHIPPING_VARIANT_NOT_FOUND','PRODUCT_NOT_FOUND'
  ].includes(e.code))return false;
  throw e;
 }
}

/** R22: buyer selects ONE store-configured, active fulfillment location for the whole order.
 * Product data NEVER selects the warehouse. Product/variant weights remain trusted on server.
 */
export function selectedWarehouseGroups(verifiedItems,productDocuments,warehouseId,warehouseDocuments){
 if(!WAREHOUSE_ID.test(String(warehouseId||'')))reject('SHIPPING_WAREHOUSE_REQUIRED');
 const warehouse=warehouseDocuments.get(warehouseId);
 if(!warehouse||warehouse.active!==true||!POSTAL.test(String(warehouse.originPostal||'')))reject('SHIPPING_WAREHOUSE_UNAVAILABLE');
 if(String(warehouse.id||warehouseId)!==warehouseId)reject('SHIPPING_WAREHOUSE_ID_CONFLICT',503);
 const items=parcelItems(verifiedItems,productDocuments,{allowMultiWarehouse:true});
 if(items.length!==verifiedItems.length)reject('SHIPPING_GROUPS_INVALID');
 return [{warehouseId,originPostal:String(warehouse.originPostal),
  warehouseLabel:String(warehouse.name||warehouse.city||warehouseId).slice(0,70),items}];
}
