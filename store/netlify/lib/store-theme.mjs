import model from '../../assets/js/core/65-store-theme-model.js';

const bad = (status,code) => Object.assign(new Error(code),{status,code});
const checked = (fn,status=400) => {
  try { return fn(); } catch (error) { throw bad(status,status === 503 ? 'THEME_DATA_INVALID' : error.message); }
};
const revisionOK = value => Number.isSafeInteger(value) && value >= 0;
const HISTORY_LIMIT = 8, LIBRARY_LIMIT = model.libraryLimit;
function readState(data) {
  if (!data) return {revision:0,config:model.defaults(),history:[],library:[]};
  if (data.version !== 66 || !revisionOK(data.revision)) throw bad(503,'THEME_DATA_INVALID');
  return checked(() => {
    const advanced = data.design67;
    const config = model.config(advanced ? advanced.config : data.config);
    const history = (advanced ? advanced.history : data.history || []).slice(0,HISTORY_LIMIT).map(h => {
      if (!revisionOK(h.revision) || !Number.isSafeInteger(h.at)) throw Error();
      return {revision:h.revision,at:h.at,config:model.config(h.config)};
    });
    const library = model.library(advanced ? advanced.library : []);
    return {revision:data.revision,config,history,library};
  },503);
}
function response(state,admin,version) {
  const project = version === 66 ? model.legacy : c => c;
  const publicFields = {success:true,version,revision:state.revision,config:project(state.config),serverNow:Date.now()};
  if (!admin) return publicFields;
  return {...publicFields,history:state.history.map(h=>({...h,config:project(h.config)})),presets:model.presets,
    ...(version === 67 ? {library:state.library,libraryLimit:LIBRARY_LIMIT} : {})};
}
function persisted(state) {
  // Old deployments can read the base fields verbatim, even after saving an advanced palette.
  return {version:66,revision:state.revision,config:model.legacy(state.config),
    history:state.history.map(h=>({...h,config:model.legacy(h.config)})),
    design67:{config:state.config,history:state.history,library:state.library},updatedAt:Date.now()};
}
function operation(body) {
  if (!body || typeof body !== 'object' || ![66,67].includes(body.version) || !revisionOK(body.expectedRevision)) throw bad(400,'THEME_INVALID');
  const keys = Object.keys(body).sort().join(',');
  if (body.action === 'publish' && keys === 'action,config,expectedRevision,version') {
    const config = checked(()=>model.config(body.config));
    if (body.version === 66 && [config.base,config.schedule?.theme].some(t=>t && (t.design || t.source || model.contrast(t.accent,'#101810') < 4.5 || model.contrast(t.header,'#ffffff') < 4.5))) throw bad(400,'THEME_INVALID');
    return {action:'publish',config};
  }
  if (body.action === 'rollback' && keys === 'action,expectedRevision,revision,version' && revisionOK(body.revision)) return body;
  if (body.action === 'restoreBackup' && body.version === 67 && keys === 'action,config,expectedRevision,library,version') {
    return checked(()=>({action:'restoreBackup',config:model.config(body.config),library:model.library(body.library)}));
  }
  if (body.version === 67 && model.validKey(body.key)) {
    if (body.action === 'saveTheme' && keys === 'action,expectedRevision,key,theme,version') return {...body,theme:checked(()=>model.normalize(body.theme))};
    if (body.action === 'deleteTheme' && keys === 'action,expectedRevision,key,version') return body;
  }
  throw bad(400,'THEME_INVALID');
}
export async function handleTheme(request,db,isAdmin) {
  const ref = db.collection('store_appearance').doc('theme');
  if (request.method === 'GET') {
    const version = new URL(request.url).searchParams.get('v') === '67' ? 67 : 66;
    return response(readState((await ref.get()).data()),isAdmin,version);
  }
  if (!isAdmin) throw bad(403,'ADMIN_REQUIRED');
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) throw bad(415,'JSON_REQUIRED');
  if (Number(request.headers.get('content-length')) > 65536) throw bad(413,'REQUEST_TOO_LARGE');
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 65536) throw bad(413,'REQUEST_TOO_LARGE');
  let body;
  try { body=JSON.parse(raw); } catch { throw bad(400,'INVALID_JSON'); }
  if (body?.action !== 'restoreBackup' && Buffer.byteLength(raw) > 8192) throw bad(413,'REQUEST_TOO_LARGE');
  const op = operation(body);
  return db.runTransaction(async tx => {
    const state = readState((await tx.get(ref)).data());
    if (state.revision !== body.expectedRevision) throw bad(409,'THEME_CONFLICT');
    const next = {...state,revision:state.revision+1};
    if (op.action === 'saveTheme' || op.action === 'deleteTheme') {
      const index = state.library.findIndex(row=>row.key === op.key);
      if (op.action === 'deleteTheme' && index < 0) throw bad(404,'THEME_LIBRARY_MISSING');
      next.library = state.library.filter(row=>row.key !== op.key);
      if (op.action === 'saveTheme') next.library.splice(index < 0 ? next.library.length : index,0,{key:op.key,theme:op.theme});
      if (next.library.length > LIBRARY_LIMIT) throw bad(409,'THEME_LIBRARY_FULL');
    } else {
      if (body.version === 66 && [state.config.base,state.config.schedule?.theme].some(t=>t && (t.design || t.source || model.contrast(t.accent,'#101810') < 4.5 || model.contrast(t.header,'#ffffff') < 4.5))) throw bad(409,'THEME_UPGRADE_REQUIRED');
      if (op.action === 'restoreBackup') next.library = op.library;
      next.config = op.action !== 'rollback' ? op.config : state.history.find(h=>h.revision === op.revision)?.config;
      if (!next.config) throw bad(404,'THEME_REVISION_MISSING');
      next.history = [{revision:state.revision,at:Date.now(),config:state.config},...state.history].slice(0,HISTORY_LIMIT);
    }
    tx.set(ref,persisted(next));
    return response(next,true,body.version);
  });
}
