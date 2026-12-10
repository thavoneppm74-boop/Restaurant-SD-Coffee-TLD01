// Rooms Rental v92.59.0 — Finance Ledger, FIFO Receipts & Repair Reimbursements
// Existing rental data APIs are retained. New finance/repair fields are append-only sheet columns; runtime deployment testing is still required.
// Keep this script bound to the same Google Sheet used by the rental app.
// Setup: Extensions > Apps Script > paste this file into Code.gs > Save > run setup() once.
// Then add an HTML file named exactly `index` and paste index.html into it.
// Deploy as Web app (Execute as: Me) and use the deployed URL ending in /exec.

const RENTAL12_CONFIG = {
  tenantHeaders: [
    'id','room','name','phone','secondaryPhone','idCardImage','identityNo','emergencyName','emergencyPhone','address','province','district','village','profileImage','moveIn','moveOut','durationMonths',
    'rent','discount','discountPercent','netRent','rentPaid','rentPaidAt','rentPaidMonth','rentPaidFlag','rentPaidStatus','rentPaidPeriods','whatsappOptIn','previousTenantId','returningTenant','rentDueAt',
    'deposit','depositPaid','depositPaidAt','depositDueAt','depositPaidFlag',
    'waterBefore','waterAfter','waterPrice','waterUsage','waterAmount','waterDueAt','waterPaid','waterPaidAt','waterPaidFlag',
    'electricityBefore','electricityAfter','electricityPrice','electricityUsage','electricityAmount','electricityDueAt','electricityPaid','electricityPaidAt','electricityPaidFlag',
    'garbage','garbagePaid','garbageDueAt','garbagePaidAt','garbagePaidFlag',
    'otherEnabled','other','otherPaid','otherDueAt','otherPaidAt','otherPaidFlag','otherNote','notes','exitWater','exitElectricity','advanceRemaining','refundAmount','retainedAmount','contractStatus','deleted','updatedAt'
  ],
  transactionHeaders: ['id','date','room','type','category','amount','note','deleted','updatedAt','paymentStatus','paymentDate','serviceMonth','employeeEmail','baseSalary','bonus','deduction','sourceId','employeeName','salaryMonths','allocationJson','sourceType','referenceId','paymentReceipts','paymentMethod','payee','recorder','voidedAt'],
  billHeaders: [
    'id','room','month','tenantId','tenantName',
    'periodFrom','periodTo','periodMonths','rentRate','discountAmount','discountPercent','rentDue','rentPaid','rentPaidAt','rentPaidFlag',
    'waterBefore','waterAfter','waterRate','waterUsage','waterExtra','waterDue','waterPaid',
    'electricityBefore','electricityAfter','electricityRate','electricityUsage','electricityExtra','electricityDue','electricityPaid',
    'garbageDue','garbagePaid','utilityDue','utilityPaid','utilityPaidAt','utilityPaidFlag','utilityPaidStatus',
    'otherEnabled','otherNote','otherDue','otherPaid','otherPaidAt','otherPaidFlag',
    'fourDue','totalDue','totalPaid','paymentReceipts','revisionHistory','billStatus','issuedAt','closedAt','finalBill','finalMoveOut','contractId','contractRentRate','rentExcluded','rentExclusionReason','notes','deleted','updatedAt','receiptBaseJson'
  ],
  settingsHeaders: ['id','rentRate','waterPrice','electricityPrice','garbageFee','updatedAt','roomList','deletedRooms','text','lines'],
  roomHeaders: ['id','room','roomType','notes','createdAt','updatedAt','deleted'],
  equipmentHeaders: ['id','roomId','room','equipment','status','notes','updatedAt','deleted'],
  repairHeaders: ['id','roomId','room','equipment','issue','status','assignedTo','reportedAt','repairedAt','quantity','unit','laborCost','partsCost','totalCost','notes','solution','updatedAt','deleted','tenantChargeAmount','tenantChargeNote','ownerPayments','tenantReceipts'],
  contractHeaders: ['id','roomId','room','tenantId','tenantName','phone','secondaryPhone','identityNo','emergencyName','emergencyPhone','address','moveIn','durationMonths','moveOut','rent','discount','netRent','totalContractRent','waterMeterStart','electricityMeterStart','garbageFee','otherFee','deposit','rentPaymentArrangement','rentPaidStatus','rentPaidAt','depositPaidStatus','depositPaidAt','status','endedAt','refundDecision','refundAmount','retainedAmount','advancePaid','advanceRemaining','previousContractId','supersededBy','renewalIntentId','roundNo','contractCode','profileImage','idCardImage','rentalRulesSnapshot','notes','createdAt','updatedAt','deleted'],
  incomingHeaders: ['id','room','sender','message','matchedEquipment','status','receivedAt','processedAt','notes','updatedAt','deleted']
};

const RENTAL12_SPREADSHEET_PROP = 'RENTAL12_SPREADSHEET_ID';

function setup() {
  const props = PropertiesService.getScriptProperties();
  const configuredId = props.getProperty(RENTAL12_SPREADSHEET_PROP) || '';
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss && configuredId && ss.getId() !== configuredId) {
    throw new Error('ຢຸດ setup: ID ຂອງ Sheet ທີ່ເປີດຢູ່ບໍ່ກົງກັບ ' + RENTAL12_SPREADSHEET_PROP + '. ກະລຸນາກວດໃຫ້ແນ່ວ່າເປັນ workbook ທົດລອງກ່ອນ.' );
  }
  if (!ss && configuredId) {
    try {
      ss = SpreadsheetApp.openById(configuredId);
    } catch (err) {
      throw new Error('ເປີດ Spreadsheet ID ທີ່ຕັ້ງໄວ້ບໍ່ສຳເລັດ. ກວດສິດເຂົ້າເຖິງ ແລະ ID ໃນ Script Properties. ' + err.message);
    }
  }
  if (!ss) {
    throw new Error('ບໍ່ມີ Active Spreadsheet ຫຼື Spreadsheet ID. ເປີດ Google Sheet ທົດລອງ > Extensions > Apps Script ແລ້ວ Run setup(), ຫຼືຕັ້ງ Script Property ' + RENTAL12_SPREADSHEET_PROP + ' ໃຫ້ຖືກຕ້ອງ.');
  }
  props.setProperty(RENTAL12_SPREADSHEET_PROP, ss.getId());
  ensureSheet_(ss, 'Tenants', RENTAL12_CONFIG.tenantHeaders);
  ensureSheet_(ss, 'Transactions', RENTAL12_CONFIG.transactionHeaders);
  ensureSheet_(ss, 'MonthlyBills', RENTAL12_CONFIG.billHeaders);
  ensureSheet_(ss, 'AppSettings', RENTAL12_CONFIG.settingsHeaders);
  ensureSheet_(ss, 'Rooms', RENTAL12_CONFIG.roomHeaders);
  ensureSheet_(ss, 'RoomEquipment', RENTAL12_CONFIG.equipmentHeaders);
  ensureSheet_(ss, 'RepairHistory', RENTAL12_CONFIG.repairHeaders);
  ensureSheet_(ss, 'Contracts', RENTAL12_CONFIG.contractHeaders);
  ensureSheet_(ss, 'IncomingMessages', RENTAL12_CONFIG.incomingHeaders);
  SpreadsheetApp.flush();
  return 'OK: Rental12 connected to ' + ss.getName() + ' (' + ss.getId() + ')';
}

function getSpreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty(RENTAL12_SPREADSHEET_PROP);
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (err) {
      throw new Error('ເປີດ Google Sheets ບໍ່ໄດ້. ກະລຸນາເປີດ Sheet ທີ່ຖືກຕ້ອງ ແລ້ວ Run setup() ອີກຄັ້ງ. ' + err.message);
    }
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  throw new Error('ຍັງບໍ່ຕັ້ງ Spreadsheet ID. ກະລຸນາ Run setup() ຈາກ Google Sheets ກ່ອນ.');
}

function doGet(e) {
  const p = e && e.parameter ? e.parameter : {};
  // Main app: deployed /exec URL with no query string.
  if (!p.action || p.action === 'app') {
    return HtmlService.createHtmlOutputFromFile('index')
      .setTitle('ຂໍ້ມູນຜູ້ເຊົ່າຫ້ອງແຖວສ່ວນບຸກຄົນ')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  try {
    const session = rrAuthSession_(p.token || '');
    if (!session) return json_({ok:false,error:'Unauthorized: Session ໝົດອາຍຸ ຫຼື Token ບໍ່ຖືກຕ້ອງ'});
    const payload = p.data ? JSON.parse(p.data) : {};
    if (p.action === 'list') {
      const data = listAll_();
      ['tenants','transactions','bills','settings','rooms','equipment','repairs','contracts','incoming'].forEach(k=>{if(!rrCanAccessCollection_(session,k,'read'))data[k]=[];});
      return json_(data);
    }
    if (p.action === 'upsert') {
      if (!rrCanAccessCollection_(session,p.collection,'write')) return json_({ok:false,error:'ບໍ່ມີສິດແກ້ໄຂ'});
      return json_(upsert_(p.collection, payload));
    }
    if (p.action === 'delete') {
      if (!rrCanAccessCollection_(session,p.collection,'delete')) return json_({ok:false,error:'ບໍ່ມີສິດລຶບ'});
      return json_(deleteById_(p.collection, payload.id));
    }
    return json_({ok:false,error:'Unknown action: ' + p.action});
  } catch (err) {
    return json_({ok:false,error:String(err && err.message ? err.message : err)});
  }
}

// Convert every value returned through google.script.run to a supported primitive.
// HtmlService cannot serialize Date objects; an upsert response may contain Date values
// copied from existing Sheet rows even when the write itself completed successfully.
function toClientSafe_(value) {
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return '';
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
  }
  if (value === undefined) return null;
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(toClientSafe_);
  if (typeof value === 'object') {
    const safe = {};
    Object.keys(value).forEach(key => { safe[key] = toClientSafe_(value[key]); });
    return safe;
  }
  return String(value);
}

// All writes in the current HTML Service app use google.script.run and this function.
function apiFromClient(action, token, collection, item) { return roomsRentalApiV2(action, token, collection, item); }

function roomsRentalApiV2(action, token, collection, item) {
  const startedAt = Date.now();
  const safeAction = String(action || '');
  const safeCollection = String(collection || '');
  // Diagnostic logs intentionally exclude APP_TOKEN, record contents, names and phone numbers.
  try {
    console.log('[Rooms Rental API] START action=' + safeAction + ' collection=' + (safeCollection || '(none)'));

    // Validate the session once. Previously checkToken_() and rrAuthSession_()
    // both re-read RentalUsers, doubling Spreadsheet work on every API call.
    const session = rrAuthSession_(token || '');
    if (!session) {
      console.warn('[Rooms Rental API] AUTH_REJECTED action=' + safeAction);
      return toClientSafe_({ok:false,error:'Session ໝົດອາຍຸ ຫຼືບັນຊີຖືກປິດ. ກະລຸນາ Login ໃໝ່.'});
    }
    let result;
    if (action === 'list') {
      console.log('[Rooms Rental API] LIST_BEGIN');
      result = listAll_();
      // Return only collections the signed-in user is permitted to read.
      ['tenants','transactions','bills','settings','rooms','equipment','repairs','contracts','incoming'].forEach(key => {
        if (!rrCanAccessCollection_(session, key, 'read')) result[key] = [];
      });
      const counts = {};
      ['tenants','transactions','bills','settings','rooms','equipment','repairs','contracts','incoming'].forEach(key => {
        counts[key] = Array.isArray(result && result[key]) ? result[key].length : -1;
      });
      console.log('[Rooms Rental API] LIST_READY counts=' + JSON.stringify(counts));
    } else if (action === 'upsert') {
      if (!rrCanAccessCollection_(session, collection, 'write')) return toClientSafe_({ok:false,error:'ບັນຊີນີ້ບໍ່ມີສິດແກ້ໄຂຂໍ້ມູນສ່ວນນີ້'});
      result = upsert_(collection, item || {});
    } else if (action === 'delete') {
      if (!rrCanAccessCollection_(session, collection, 'delete')) return toClientSafe_({ok:false,error:'ບັນຊີນີ້ບໍ່ມີສິດລຶບຂໍ້ມູນສ່ວນນີ້'});
      result = deleteById_(collection, (item || {}).id);
    } else {
      result = {ok:false,error:'Unknown action: ' + action};
    }

    const safeResult = toClientSafe_(result);
    const resultType = safeResult === null ? 'null' : Array.isArray(safeResult) ? 'array' : typeof safeResult;
    const resultKeys = safeResult && typeof safeResult === 'object' && !Array.isArray(safeResult)
      ? Object.keys(safeResult).join(',')
      : '';
    console.log('[Rooms Rental API] RETURN action=' + safeAction +
      ' type=' + resultType +
      ' ok=' + String(!!(safeResult && safeResult.ok === true)) +
      ' keys=' + resultKeys +
      ' elapsedMs=' + (Date.now() - startedAt));
    return safeResult;
  } catch (err) {
    const message = String(err && err.message ? err.message : err);
    console.error('[Rooms Rental API] ERROR action=' + safeAction +
      ' collection=' + (safeCollection || '(none)') +
      ' elapsedMs=' + (Date.now() - startedAt) +
      ' message=' + message);
    return toClientSafe_({ok:false,error:message});
  }
}

// Transport wrapper: return JSON text instead of a nested object.
// This helps isolate/avoid HtmlService google.script.run object serialization issues.
function roomsRentalApiV2Json(action, token, collection, item) {
  const result = roomsRentalApiV2(action, token, collection, item);
  try {
    return JSON.stringify(result === undefined ? null : result);
  } catch (err) {
    console.error('[Rooms Rental API JSON] SERIALIZE_ERROR: ' + String(err && err.message ? err.message : err));
    return JSON.stringify({ok:false,error:'JSON transport serialization failed'});
  }
}


// v92.50 TEST — per-user authentication and server-side permissions. Existing rental sheets and schemas remain untouched.
const RR_AUTH_SHEET = 'RentalUsers';
const RR_AUTH_HEADERS = ['email','displayName','role','active','permissionsJson','createdAt','updatedAt','passwordSalt','passwordHash','mustChangePassword','profileImage'];
const RR_SESSION_TTL = 21600; // 6 hours
function rrAuthSheet_(){
  const ss=getSpreadsheet_(); let sh=ss.getSheetByName(RR_AUTH_SHEET);
  if(!sh){sh=ss.insertSheet(RR_AUTH_SHEET);sh.getRange(1,1,1,RR_AUTH_HEADERS.length).setValues([RR_AUTH_HEADERS]);sh.setFrozenRows(1);}
  const h=sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].map(String);
  RR_AUTH_HEADERS.forEach(x=>{if(h.indexOf(x)<0){sh.getRange(1,sh.getLastColumn()+1).setValue(x);h.push(x);}});
  return sh;
}
function rrAuthRows_(){
  const started=Date.now(),sh=rrAuthSheet_(),v=sh.getDataRange().getValues(),h=v.shift().map(String);
  const result={sh,h,rows:v.map((r,i)=>{const o={_row:i+2};h.forEach((k,j)=>o[k]=r[j]);return o;})};
  console.log('[Rooms Rental Auth] USERS_READ rows='+result.rows.length+' elapsedMs='+(Date.now()-started));
  return result;
}
function rrAuthPepper_(){return PropertiesService.getScriptProperties().getProperty('RR_AUTH_PEPPER')||'ROOMS_RENTAL_AUTH_V1';}
function rrAuthHash_(password,salt){
  const started=Date.now(),pepper=rrAuthPepper_();let value=String(salt)+'|'+String(password)+'|'+pepper;
  for(let i=0;i<12000;i++){value=Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(value,pepper)).replace(/=+$/,'');}
  console.log('[Rooms Rental Auth] LEGACY_HASH iterations=12000 elapsedMs='+(Date.now()-started));
  return value;
}
// A successful password check is remembered in Script Cache using a peppered HMAC
// fingerprint. The password itself is never stored. Cache misses still use the exact
// v92.50 legacy hash, so existing RentalUsers hashes remain valid and unchanged.
function rrAuthLoginCacheKey_(email,password,salt){
  const pepper=rrAuthPepper_();
  const digest=Utilities.computeHmacSha256Signature('RR_LOGIN_CACHE_V1|'+String(email).toLowerCase()+'|'+String(salt)+'|'+String(password),pepper);
  return 'RR_LOGIN_OK_'+Utilities.base64EncodeWebSafe(digest).replace(/=+$/,'');
}
function rrAuthSafeUser_(u){return {email:String(u.email||''),displayName:String(u.displayName||''),role:String(u.role||'Staff'),active:String(u.active).toLowerCase()!=='false',permissionsJson:String(u.permissionsJson||'[]'),mustChangePassword:String(u.mustChangePassword).toLowerCase()==='true',profileImage:String(u.profileImage||'')};}
function rrAuthSession_(token){
  if(!token)return null;const cache=CacheService.getScriptCache(),key='RR_AUTH_'+token,raw=cache.get(key);if(!raw)return null;
  try{const x=JSON.parse(raw);if(!x||!x.email||!x.active)return null;
    // Re-check active status against the user sheet so disabling an account revokes it immediately.
    const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').toLowerCase()===String(x.email).toLowerCase());
    if(!u||String(u.active).toLowerCase()==='false'){cache.remove(key);return null;}
    // Use current role and permissions from the sheet, so Owner changes take effect immediately.
    return rrAuthSafeUser_(u);
  }catch(e){cache.remove(key);return null;}
}
// Module-to-data mapping. Module grants are enforced on the server, not only by hiding buttons.
const RR_MODULE_COLLECTIONS_ = {
  dashboard:['tenants','transactions','bills','settings','rooms','equipment','repairs','contracts','incoming'],
  rooms:['rooms','equipment','incoming','tenants','contracts'],
  'tenant-records':['tenants','contracts'],
  contracts:['contracts','tenants','bills'],
  tenants:['tenants','contracts','bills'],
  repairs:['repairs','equipment','rooms','incoming'],
  bills:['bills','tenants','contracts','rooms'],
  finance:['transactions','bills'],
  reports:['tenants','transactions','bills','settings','rooms','equipment','repairs','contracts','incoming'],
  settings:['settings']
};
const RR_MODULE_WRITE_COLLECTIONS_ = {dashboard:[],rooms:['rooms','equipment'], 'tenant-records':['tenants'],contracts:['contracts'],tenants:['tenants'],repairs:['repairs'],bills:['bills'],finance:['transactions'],reports:[],settings:['settings']};
function rrPermissions_(user){try{const a=JSON.parse(String(user&&user.permissionsJson||'[]'));return Array.isArray(a)?a.map(x=>String(x).trim().toLowerCase()):[];}catch(e){return [];}}
function rrUserHasModule_(user,module){if(!user)return false;if(String(user.role)==='Owner')return true;const p=rrPermissions_(user);if(p.includes('*')||p.includes(String(module).toLowerCase()))return true;const cols=RR_MODULE_COLLECTIONS_[module]||[];return cols.some(c=>p.includes(c));}
function rrCanAccessCollection_(user,collection,operation){if(!user)return false;if(String(user.role)==='Owner')return true;const c=String(collection||'').toLowerCase(),op=String(operation||'read').toLowerCase();const p=rrPermissions_(user);if(p.includes('*')||p.includes(c+':'+op)||p.includes('*:'+op))return true;
  const modules=Object.keys(RR_MODULE_COLLECTIONS_).filter(m=>RR_MODULE_COLLECTIONS_[m].includes(c));
  // Module grants allow reading supporting data, but writes are limited to that module's primary collections.
  if(modules.some(m=>p.includes(m) && op==='read'))return true;
  if(modules.some(m=>p.includes(m) && (RR_MODULE_WRITE_COLLECTIONS_[m]||[]).includes(c) && ['write','delete'].includes(op)))return true;
  if(p.includes(c))return true;
  return false;
}
function authStatus(){try{const x=rrAuthRows_();return {ok:true,usersCount:x.rows.filter(r=>String(r.email||'').trim()).length};}catch(e){return {ok:false,error:String(e.message||e)}}}
function authBootstrapOwner(email,password,sharedToken){
  const lock=LockService.getScriptLock();lock.waitLock(20000);try{
    if(!checkLegacyBootstrapToken_(sharedToken))return {ok:false,error:'Token ບໍ່ຖືກຕ້ອງ'};
    const data=rrAuthRows_();if(data.rows.some(r=>String(r.email||'').trim()))return {ok:false,error:'ມີບັນຊີແລ້ວ; ບໍ່ສາມາດສ້າງ Owner ຊ້ຳ'};
    email=String(email||'').trim().toLowerCase();password=String(password||'');
    if(!/^\S+@\S+\.\S+$/.test(email))return {ok:false,error:'ກະລຸນາໃສ່ Gmail/Email ໃຫ້ຖືກຕ້ອງ'};
    if(password.length<10)return {ok:false,error:'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 10 ຕົວອັກສອນ'};
    const salt=Utilities.getUuid().replace(/-/g,'');const now=new Date();
    const row={email,displayName:'Owner',role:'Owner',active:true,permissionsJson:'["*"]',createdAt:now,updatedAt:now,passwordSalt:salt,passwordHash:rrAuthHash_(password,salt),mustChangePassword:false};
    const vals=data.h.map(k=>row[k]===undefined?'':row[k]);data.sh.appendRow(vals);return authLogin(email,password);
  }finally{lock.releaseLock();}
}
function checkLegacyBootstrapToken_(token){const expected=PropertiesService.getScriptProperties().getProperty('APP_TOKEN')||'';return !!expected&&String(token||'')===expected;}
function authLogin(email,password){
  const started=Date.now();
  try{
    email=String(email||'').trim().toLowerCase();password=String(password||'');
    const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').trim().toLowerCase()===email);
    if(!u||String(u.active).toLowerCase()==='false')return {ok:false,error:'Email ຫຼືລະຫັດຜ່ານບໍ່ຖືກ ຫຼືບັນຊີຖືກປິດ'};
    const expected=String(u.passwordHash||''),salt=String(u.passwordSalt||''),cache=CacheService.getScriptCache();
    const verifiedKey=rrAuthLoginCacheKey_(email,password,salt);
    const cached=cache.get(verifiedKey)==='1';
    if(!cached){
      if(!expected||rrAuthHash_(password,salt)!==expected){
        console.warn('[Rooms Rental Auth] LOGIN_REJECTED elapsedMs='+(Date.now()-started));
        return {ok:false,error:'Email ຫຼືລະຫັດຜ່ານບໍ່ຖືກ'};
      }
      cache.put(verifiedKey,'1',RR_SESSION_TTL);
    }
    const user=rrAuthSafeUser_(u),token=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
    cache.put('RR_AUTH_'+token,JSON.stringify(user),RR_SESSION_TTL);
    console.log('[Rooms Rental Auth] LOGIN_OK cache='+ (cached?'HIT':'MISS') +' elapsedMs='+(Date.now()-started));
    return {ok:true,token,user,expiresIn:RR_SESSION_TTL};
  }catch(e){console.error('[Rooms Rental Auth] LOGIN_ERROR elapsedMs='+(Date.now()-started)+' message='+String(e.message||e));return {ok:false,error:String(e.message||e)}}
}
function authLogout(token){if(token)CacheService.getScriptCache().remove('RR_AUTH_'+token);return {ok:true};}
function authChangePassword(token,oldPassword,newPassword){const session=rrAuthSession_(token);if(!session)return {ok:false,error:'Session ໝົດອາຍຸ ກະລຸນາ Login ໃໝ່'};newPassword=String(newPassword||'');if(newPassword.length<10)return {ok:false,error:'ລະຫັດໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 10 ຕົວ'};const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email).toLowerCase()===session.email.toLowerCase());if(!u||rrAuthHash_(oldPassword,u.passwordSalt)!==String(u.passwordHash))return {ok:false,error:'ລະຫັດປັດຈຸບັນບໍ່ຖືກ'};const salt=Utilities.getUuid().replace(/-/g,'');const row=u._row;d.sh.getRange(row,d.h.indexOf('passwordSalt')+1).setValue(salt);d.sh.getRange(row,d.h.indexOf('passwordHash')+1).setValue(rrAuthHash_(newPassword,salt));d.sh.getRange(row,d.h.indexOf('mustChangePassword')+1).setValue(false);d.sh.getRange(row,d.h.indexOf('updatedAt')+1).setValue(new Date());return {ok:true};}
function authListUsers(token){const s=rrAuthSession_(token);if(!s||s.role!=='Owner')return {ok:false,error:'ສະເພາະ Owner ເທົ່ານັ້ນ'};const d=rrAuthRows_();return {ok:true,users:d.rows.filter(r=>r.email).map(rrAuthSafeUser_)};}
function authListStaffOptions(token){const s=rrAuthSession_(token);if(!s)return {ok:false,error:'Unauthorized'};const d=rrAuthRows_();return {ok:true,users:d.rows.filter(r=>r.email&&String(r.active).toLowerCase()!=='false'&&['Admin','Staff'].includes(String(r.role||''))).map(r=>({displayName:String(r.displayName||r.email),email:String(r.email),role:String(r.role||'Staff')}))};}
function authCreateUser(token,email,displayName,role,password,permissionsJson,profileImage){const s=rrAuthSession_(token);if(!s||s.role!=='Owner')return {ok:false,error:'ສະເພາະ Owner ເທົ່ານັ້ນ'};email=String(email||'').trim().toLowerCase();password=String(password||'');role=String(role||'Staff');profileImage=String(profileImage||'');if(profileImage.length>45000|| (profileImage&&!/^data:image\/(jpeg|png|webp);base64,/.test(profileImage)))return {ok:false,error:'ຮູບໂປຣໄຟລ໌ໃຫຍ່ເກີນໄປ ຫຼື ຮູບແບບບໍ່ຮອງຮັບ'};if(!/^\S+@\S+\.\S+$/.test(email))return {ok:false,error:'Email ບໍ່ຖືກຕ້ອງ'};if(!['Admin','Staff'].includes(role))return {ok:false,error:'Role ໃໝ່ອະນຸຍາດພຽງ Admin ຫຼື Staff'};if(password.length<10)return {ok:false,error:'ລະຫັດຜ່ານຕ້ອງມີ 10 ຕົວຂຶ້ນໄປ'};const d=rrAuthRows_();if(d.rows.some(r=>String(r.email||'').toLowerCase()===email))return {ok:false,error:'Email ນີ້ມີແລ້ວ'};let perms;try{perms=JSON.parse(permissionsJson||'[]');if(!Array.isArray(perms))throw 0;}catch(e){return {ok:false,error:'Permissions ຕ້ອງເປັນ JSON Array'};}const salt=Utilities.getUuid().replace(/-/g,'');const o={email,displayName:String(displayName||email),role,active:true,permissionsJson:JSON.stringify(perms),createdAt:new Date(),updatedAt:new Date(),passwordSalt:salt,passwordHash:rrAuthHash_(password,salt),mustChangePassword:true,profileImage};d.sh.appendRow(d.h.map(k=>o[k]===undefined?'':o[k]));return {ok:true,user:rrAuthSafeUser_(o)};}
function authUpdateUserAccount(token,oldEmail,updates){
  const session=rrAuthSession_(token);if(!session||session.role!=='Owner')return {ok:false,error:'ສະເພາະ Owner ເທົ່ານັ້ນ'};
  oldEmail=String(oldEmail||'').trim().toLowerCase();updates=updates||{};
  const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').trim().toLowerCase()===oldEmail);
  if(!u)return {ok:false,error:'ບໍ່ພົບບັນຊີ'};
  if(String(u.role)==='Owner')return {ok:false,error:'ບໍ່ສາມາດແກ້ໄຂບັນຊີ Owner ຈາກສ່ວນນີ້'};
  const email=String(updates.email||'').trim().toLowerCase(),displayName=String(updates.displayName||'').trim(),role=String(updates.role||'Staff'),password=String(updates.password||''),profileImage=String(updates.profileImage||u.profileImage||'');
  if(!/^\S+@\S+\.\S+$/.test(email))return {ok:false,error:'Email ບໍ່ຖືກຕ້ອງ'};
  if(d.rows.some(r=>String(r.email||'').trim().toLowerCase()===email&&String(r.email||'').trim().toLowerCase()!==oldEmail))return {ok:false,error:'Email ນີ້ຖືກໃຊ້ແລ້ວ'};
  if(!displayName||displayName.length>80)return {ok:false,error:'ຊື່ສະແດງຕ້ອງມີ 1-80 ຕົວອັກສອນ'};
  if(!['Admin','Staff'].includes(role))return {ok:false,error:'Role ອະນຸຍາດພຽງ Admin ຫຼື Staff'};
  if(password&&password.length<10)return {ok:false,error:'ລະຫັດຜ່ານໃໝ່ຕ້ອງມີ 10 ຕົວຂຶ້ນໄປ'};
  if(profileImage.length>45000||(profileImage&&!/^data:image\/(jpeg|png|webp);base64,/.test(profileImage)))return {ok:false,error:'ຮູບໂປຣໄຟລ໌ໃຫຍ່ເກີນໄປ ຫຼື ຮູບແບບບໍ່ຮອງຮັບ'};
  let perms;try{perms=JSON.parse(String(updates.permissionsJson??u.permissionsJson??'[]'));if(!Array.isArray(perms)||perms.some(x=>typeof x!=='string'))throw 0;}catch(e){return {ok:false,error:'Permissions ຕ້ອງເປັນ JSON Array ຂອງຂໍ້ຄວາມ'};}
  const allowed=['*','dashboard','rooms','tenant-records','contracts','tenants','repairs','bills','finance','reports','settings','tenants:read','tenants:write','tenants:delete','transactions:read','transactions:write','transactions:delete','bills:read','bills:write','bills:delete','settings:read','settings:write','settings:delete','rooms:read','rooms:write','rooms:delete','equipment:read','equipment:write','equipment:delete','repairs:read','repairs:write','repairs:delete','contracts:read','contracts:write','contracts:delete','incoming:read','incoming:write','incoming:delete','dashboard:view','dashboard:add','dashboard:edit','dashboard:delete','dashboard:approve','dashboard:customize','rooms:view','rooms:add','rooms:edit','rooms:delete','rooms:approve','rooms:customize','tenant-records:view','tenant-records:add','tenant-records:edit','tenant-records:delete','tenant-records:approve','tenant-records:customize','contracts:view','contracts:add','contracts:edit','contracts:delete','contracts:approve','contracts:customize','tenants:view','tenants:add','tenants:edit','tenants:delete','tenants:approve','tenants:customize','repairs:view','repairs:add','repairs:edit','repairs:delete','repairs:approve','repairs:customize','bills:view','bills:add','bills:edit','bills:delete','bills:approve','bills:customize','finance:view','finance:add','finance:edit','finance:delete','finance:approve','finance:customize','reports:view','reports:add','reports:edit','reports:delete','reports:approve','reports:customize','settings:view','settings:add','settings:edit','settings:delete','settings:approve','settings:customize'];
  if(perms.some(x=>!allowed.includes(String(x).toLowerCase())))return {ok:false,error:'ມີ Permission ບາງລາຍການບໍ່ຮອງຮັບ'};
  const row=u._row,put=(key,value)=>{const col=d.h.indexOf(key)+1;if(col>0)d.sh.getRange(row,col).setValue(value)};
  put('email',email);put('displayName',displayName);put('role',role);put('active',updates.active!==false);put('permissionsJson',JSON.stringify(perms));put('profileImage',profileImage);put('updatedAt',new Date());
  if(password){const salt=Utilities.getUuid().replace(/-/g,'');put('passwordSalt',salt);put('passwordHash',rrAuthHash_(password,salt));put('mustChangePassword',true);}
  return {ok:true,user:rrAuthSafeUser_(Object.assign({},u,{email,displayName,role,active:updates.active!==false,permissionsJson:JSON.stringify(perms),profileImage,mustChangePassword:password?true:u.mustChangePassword}))};
}
function authUpdateOwnDisplayName(token,displayName){const session=rrAuthSession_(token);if(!session||session.role!=='Owner')return {ok:false,error:'ສະເພາະ Owner ເທົ່ານັ້ນ'};displayName=String(displayName||'').trim();if(!displayName||displayName.length>80)return {ok:false,error:'ຊື່ຜູ້ໃຊ້ຕ້ອງມີ 1-80 ຕົວອັກສອນ'};const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').trim().toLowerCase()===session.email.toLowerCase());if(!u)return {ok:false,error:'ບໍ່ພົບບັນຊີ Owner'};d.sh.getRange(u._row,d.h.indexOf('displayName')+1).setValue(displayName);d.sh.getRange(u._row,d.h.indexOf('updatedAt')+1).setValue(new Date());const updated=rrAuthSafeUser_(Object.assign({},u,{displayName}));CacheService.getScriptCache().put('RR_AUTH_'+token,JSON.stringify(updated),RR_SESSION_TTL);return {ok:true,user:updated};}
function authUpdateProfileImage(token,profileImage){const session=rrAuthSession_(token);if(!session)return {ok:false,error:'Session ໝົດອາຍຸ ກະລຸນາ Login ໃໝ່'};profileImage=String(profileImage||'');if(profileImage.length>45000||!/^data:image\/(jpeg|png|webp);base64,/.test(profileImage))return {ok:false,error:'ຮູບໂປຣໄຟລ໌ໃຫຍ່ເກີນໄປ ຫຼື ຮູບແບບບໍ່ຮອງຮັບ'};const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').toLowerCase()===session.email.toLowerCase());if(!u)return {ok:false,error:'ບໍ່ພົບບັນຊີ'};d.sh.getRange(u._row,d.h.indexOf('profileImage')+1).setValue(profileImage);d.sh.getRange(u._row,d.h.indexOf('updatedAt')+1).setValue(new Date());const updated=rrAuthSafeUser_(Object.assign({},u,{profileImage}));const cache=CacheService.getScriptCache();cache.put('RR_AUTH_'+token,JSON.stringify(updated),RR_SESSION_TTL);return {ok:true,user:updated};}
function authSetUserActive(token,email,active){const s=rrAuthSession_(token);if(!s||s.role!=='Owner')return {ok:false,error:'ສະເພາະ Owner ເທົ່ານັ້ນ'};email=String(email||'').toLowerCase();if(email===s.email.toLowerCase())return {ok:false,error:'ບໍ່ສາມາດປິດບັນຊີ Owner ທີ່ກຳລັງ Login ຢູ່'};const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').toLowerCase()===email);if(!u)return {ok:false,error:'ບໍ່ພົບບັນຊີ'};d.sh.getRange(u._row,d.h.indexOf('active')+1).setValue(!!active);d.sh.getRange(u._row,d.h.indexOf('updatedAt')+1).setValue(new Date());return {ok:true};}
function authUpdateUserPermissions(token,email,permissionsJson){const s=rrAuthSession_(token);if(!s||s.role!=='Owner')return {ok:false,error:'ສະເພາະ Owner ເທົ່ານັ້ນ'};email=String(email||'').trim().toLowerCase();const d=rrAuthRows_(),u=d.rows.find(r=>String(r.email||'').trim().toLowerCase()===email);if(!u)return {ok:false,error:'ບໍ່ພົບບັນຊີ'};if(String(u.role)==='Owner')return {ok:false,error:'ບໍ່ສາມາດປ່ຽນສິດ Owner ຜ່ານໜ້ານີ້'};let perms;try{perms=JSON.parse(String(permissionsJson||'[]'));if(!Array.isArray(perms)||perms.some(x=>typeof x!=='string'))throw 0;}catch(e){return {ok:false,error:'Permissions ຕ້ອງເປັນ JSON Array ຂອງຂໍ້ຄວາມ'};}const allowed=['*','dashboard','rooms','tenant-records','contracts','tenants','repairs','bills','finance','reports','settings','tenants:read','tenants:write','tenants:delete','transactions:read','transactions:write','transactions:delete','bills:read','bills:write','bills:delete','settings:read','settings:write','settings:delete','rooms:read','rooms:write','rooms:delete','equipment:read','equipment:write','equipment:delete','repairs:read','repairs:write','repairs:delete','contracts:read','contracts:write','contracts:delete','incoming:read','incoming:write','incoming:delete','dashboard:view','dashboard:add','dashboard:edit','dashboard:delete','dashboard:approve','dashboard:customize','rooms:view','rooms:add','rooms:edit','rooms:delete','rooms:approve','rooms:customize','tenant-records:view','tenant-records:add','tenant-records:edit','tenant-records:delete','tenant-records:approve','tenant-records:customize','contracts:view','contracts:add','contracts:edit','contracts:delete','contracts:approve','contracts:customize','tenants:view','tenants:add','tenants:edit','tenants:delete','tenants:approve','tenants:customize','repairs:view','repairs:add','repairs:edit','repairs:delete','repairs:approve','repairs:customize','bills:view','bills:add','bills:edit','bills:delete','bills:approve','bills:customize','finance:view','finance:add','finance:edit','finance:delete','finance:approve','finance:customize','reports:view','reports:add','reports:edit','reports:delete','reports:approve','reports:customize','settings:view','settings:add','settings:edit','settings:delete','settings:approve','settings:customize'];if(perms.some(x=>!allowed.includes(String(x).toLowerCase())))return {ok:false,error:'ມີ Permission ບາງລາຍການບໍ່ຮອງຮັບ'};d.sh.getRange(u._row,d.h.indexOf('permissionsJson')+1).setValue(JSON.stringify(perms));d.sh.getRange(u._row,d.h.indexOf('updatedAt')+1).setValue(new Date());return {ok:true};}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0 || sh.getLastColumn() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    const existing = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(String);
    let lastNonempty = existing.reduce((last, value, index) => value.trim() ? index + 1 : last, 0);
    headers.forEach(header => {
      if (existing.indexOf(header) === -1) {
        lastNonempty += 1;
        sh.getRange(1, lastNonempty).setValue(header);
        existing.push(header);
      }
    });
  }
  sh.setFrozenRows(1);
}

function checkToken_(token) {
  // Data API accepts only short-lived per-user sessions; the shared APP_TOKEN is bootstrap-only.
  return !!rrAuthSession_(String(token || ''));
}

function sheetFor_(collection) {
  const ss = getSpreadsheet_();
  const names = {
    tenants: 'Tenants',
    transactions: 'Transactions',
    bills: 'MonthlyBills',
    settings: 'AppSettings',
    rooms: 'Rooms', equipment: 'RoomEquipment', repairs: 'RepairHistory', contracts: 'Contracts', incoming: 'IncomingMessages'
  };
  const name = names[collection];
  if (!name) throw new Error('Collection ບໍ່ຖືກຕ້ອງ: ' + collection);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    const headers = collection === 'tenants' ? RENTAL12_CONFIG.tenantHeaders :
      collection === 'transactions' ? RENTAL12_CONFIG.transactionHeaders :
      collection === 'bills' ? RENTAL12_CONFIG.billHeaders : collection === 'settings' ? RENTAL12_CONFIG.settingsHeaders : collection === 'rooms' ? RENTAL12_CONFIG.roomHeaders : collection === 'equipment' ? RENTAL12_CONFIG.equipmentHeaders : collection === 'repairs' ? RENTAL12_CONFIG.repairHeaders : collection === 'contracts' ? RENTAL12_CONFIG.contractHeaders : RENTAL12_CONFIG.incomingHeaders;
    ensureSheet_(ss, name, headers);
    sh = ss.getSheetByName(name);
  }
  return sh;
}

function listAll_() {
  const ss = getSpreadsheet_();
  // Append missing headers only; preserve every existing row and column.
  ensureSheet_(ss, 'Tenants', RENTAL12_CONFIG.tenantHeaders);
  ensureSheet_(ss, 'Transactions', RENTAL12_CONFIG.transactionHeaders);
  ensureSheet_(ss, 'MonthlyBills', RENTAL12_CONFIG.billHeaders);
  ensureSheet_(ss, 'AppSettings', RENTAL12_CONFIG.settingsHeaders);
  ensureSheet_(ss, 'Rooms', RENTAL12_CONFIG.roomHeaders);
  ensureSheet_(ss, 'RoomEquipment', RENTAL12_CONFIG.equipmentHeaders);
  ensureSheet_(ss, 'RepairHistory', RENTAL12_CONFIG.repairHeaders);
  ensureSheet_(ss, 'Contracts', RENTAL12_CONFIG.contractHeaders);
  ensureSheet_(ss, 'IncomingMessages', RENTAL12_CONFIG.incomingHeaders);
  const data = {
    ok: true,
    tenants: readSheet_('Tenants'),
    transactions: readSheet_('Transactions'),
    bills: readSheet_('MonthlyBills'),
    settings: readSheet_('AppSettings'),
    rooms: readSheet_('Rooms'), equipment: readSheet_('RoomEquipment'), repairs: readSheet_('RepairHistory'), contracts: readSheet_('Contracts'), incoming: readSheet_('IncomingMessages')
  };
  // Recover early move-out dates from final bills created before Contracts had an endedAt column.
  data.contracts.forEach(c => {
    if (c.deleted || !['ended','early_terminated'].includes(String(c.status || '').toLowerCase()) || c.endedAt) return;
    const matches = data.bills.filter(b => b.finalBill && b.finalMoveOut && String(b.room || '').trim().toLowerCase() === String(c.room || '').trim().toLowerCase() && (!c.tenantId || !b.tenantId || String(b.tenantId) === String(c.tenantId)) && String(b.finalMoveOut).slice(0,10) >= String(c.moveIn || '').slice(0,10) && String(b.finalMoveOut).slice(0,10) <= String(c.moveOut || '').slice(0,10));
    if (matches.length) c.endedAt = matches.map(b => String(b.finalMoveOut).slice(0,10)).sort().slice(-1)[0];
  });
  return data;
}

function readSheet_(name) {
  const sh = getSpreadsheet_().getSheetByName(name);
  if (!sh) return [];
  const values = sh.getDataRange().getValues();
  if (values.length <= 1) return [];
  const headers = values[0].map(String);
  return values.slice(1).filter(row => row.some(cell => cell !== '' && cell !== null)).map(row => {
    const obj = {};
    headers.forEach((header, i) => {
      let value = row[i];
      if (value instanceof Date) {
        if (['month','rentPaidMonth'].indexOf(header) >= 0) value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM');
        else if (['moveIn','moveOut','endedAt','finalMoveOut','date','rentPaidAt','rentDueAt','depositDueAt','waterDueAt','waterPaidAt','electricityDueAt','electricityPaidAt','garbageDueAt','garbagePaidAt','otherDueAt','otherPaidAt'].indexOf(header) >= 0) value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        else value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      }
      obj[header] = value;
    });
    if (typeof obj.rentPaidPeriods === 'string' && obj.rentPaidPeriods.trim()) {
      try { obj.rentPaidPeriods = JSON.parse(obj.rentPaidPeriods); } catch (err) { obj.rentPaidPeriods = []; }
    }
    if (typeof obj.paymentReceipts === 'string' && obj.paymentReceipts.trim()) {
      try { obj.paymentReceipts = JSON.parse(obj.paymentReceipts); } catch (err) { obj.paymentReceipts = []; }
    }
    ['ownerPayments','tenantReceipts'].forEach(key => { if (typeof obj[key] === 'string' && obj[key].trim()) { try { obj[key] = JSON.parse(obj[key]); } catch (err) { obj[key] = []; } } });
    if (typeof obj.receiptBaseJson === 'string' && obj.receiptBaseJson.trim()) { try { obj.receiptBaseJson = JSON.parse(obj.receiptBaseJson); } catch (err) { obj.receiptBaseJson = null; } }
    if (typeof obj.revisionHistory === 'string' && obj.revisionHistory.trim()) {
      try { obj.revisionHistory = JSON.parse(obj.revisionHistory); } catch (err) { obj.revisionHistory = []; }
    }
    if (typeof obj.lines === 'string' && obj.lines.trim()) {
      try { obj.lines = JSON.parse(obj.lines); } catch (err) { obj.lines = obj.lines.split(/\r?\n/).map(x => x.trim()).filter(Boolean); }
    }
    if (typeof obj.rentalRulesSnapshot === 'string' && obj.rentalRulesSnapshot.trim()) {
      try { obj.rentalRulesSnapshot = JSON.parse(obj.rentalRulesSnapshot); } catch (err) { obj.rentalRulesSnapshot = []; }
    }
    [
      'durationMonths','periodMonths','rent','discount','discountPercent','netRent','rentPaid','deposit','depositPaid',
      'waterBefore','waterAfter','waterPrice','waterUsage','waterAmount','waterPaid','electricityPaid','garbagePaid',
      'electricityBefore','electricityAfter','electricityPrice','electricityUsage','electricityAmount','electricityPaid',
      'garbage','garbagePaid','other','otherPaid','amount','exitWater','exitElectricity','advancePaid','advanceRemaining','roundNo','refundAmount','retainedAmount',
      'rentRate','discountAmount','rentDue','waterRate','waterExtra','waterDue','electricityRate','electricityExtra','electricityDue',
      'garbageDue','utilityDue','utilityPaid','otherDue','tenantChargeAmount','totalContractRent','refundAmount','retainedAmount','quantity','waterMeterStart','electricityMeterStart','garbageFee','otherFee','fourDue','totalDue','totalPaid',
      'waterPrice','electricityPrice','garbageFee'
    ].forEach(key => { if (key in obj && obj[key] !== '' && obj[key] !== null) obj[key] = Number(obj[key]); });
    [
      'deleted','rentPaidFlag','depositPaidFlag','waterPaidFlag','electricityPaidFlag','garbagePaidFlag',
      'otherEnabled','otherPaidFlag','utilityPaidFlag','whatsappOptIn','finalBill'
    ].forEach(key => { if (key in obj) obj[key] = String(obj[key]).toLowerCase() === 'true'; });
    return obj;
  });
}

function contractDateKey_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return String(value || '').slice(0, 10);
}

function contractActualEndFromFinalBill_(room, tenantId, contractStart, scheduledEnd) {
  const bills = getSpreadsheet_().getSheetByName('MonthlyBills');
  if (!bills || bills.getLastRow() <= 1) return '';
  const values = bills.getDataRange().getValues(), hs = values[0].map(String);
  const roomCol = hs.indexOf('room'), tenantCol = hs.indexOf('tenantId'), finalCol = hs.indexOf('finalBill'), endCol = hs.indexOf('finalMoveOut');
  if (roomCol < 0 || finalCol < 0 || endCol < 0) return '';
  const candidates = [];
  values.slice(1).forEach(row => {
    if (String(row[finalCol]).toLowerCase() !== 'true') return;
    if (String(row[roomCol] || '').trim().toLowerCase() !== String(room || '').trim().toLowerCase()) return;
    if (tenantId && tenantCol >= 0 && row[tenantCol] && String(row[tenantCol]) !== String(tenantId)) return;
    const d = contractDateKey_(row[endCol]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= contractStart && d <= scheduledEnd) candidates.push(d);
  });
  return candidates.sort().slice(-1)[0] || '';
}

function assertContractPeriodAvailable_(sh, headers, item, excludeIds) {
  const roomCol = headers.indexOf('room'), startCol = headers.indexOf('moveIn'), endCol = headers.indexOf('moveOut'), idCol = headers.indexOf('id'), deletedCol = headers.indexOf('deleted'), roomIdCol = headers.indexOf('roomId'), tenantIdCol = headers.indexOf('tenantId'), statusCol = headers.indexOf('status'), endedAtCol = headers.indexOf('endedAt');
  const room = String(item.room || '').trim(), start = contractDateKey_(item.moveIn), end = contractDateKey_(item.moveOut);
  if (!room || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end <= start) throw new Error('ກວດສັນຍາບໍ່ໄດ້: ກະລຸນາກວດຫ້ອງ ແລະວັນເຂົ້າ/ວັນອອກ.');
  if (roomCol < 0 || startCol < 0 || endCol < 0 || idCol < 0) throw new Error('ກວດສັນຍາຊ້ອນບໍ່ໄດ້: ຫົວຄໍລຳ Contracts ຂາດ room, moveIn, moveOut ຫຼື id.');
  const lastRow = sh.getLastRow(); if (lastRow <= 1) return;
  const excluded = new Set((excludeIds || []).filter(Boolean).map(String)), wantedRoomId = String(item.roomId || '').trim(), roomKey = room.toLocaleLowerCase().replace(/\s+/g, ' ');
  const rows = sh.getRange(2, 1, lastRow - 1, headers.length).getValues();
  for (const row of rows) {
    const rowId = String(row[idCol] || ''); if (excluded.has(rowId)) continue;
    if (deletedCol >= 0 && String(row[deletedCol]).toLowerCase() === 'true') continue;
    const otherRoomId = roomIdCol >= 0 ? String(row[roomIdCol] || '').trim() : '';
    const sameRoom = (!!wantedRoomId && !!otherRoomId && wantedRoomId === otherRoomId) || String(row[roomCol] || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ') === roomKey;
    if (!sameRoom) continue;
    const otherStart = contractDateKey_(row[startCol]), scheduledEnd = contractDateKey_(row[endCol]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(otherStart) || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledEnd)) continue;
    const status = statusCol >= 0 ? String(row[statusCol] || '').toLowerCase() : '';
    const savedActualEnd = endedAtCol >= 0 ? contractDateKey_(row[endedAtCol]) : '';
    const actualEnd = /^\d{4}-\d{2}-\d{2}$/.test(savedActualEnd) ? savedActualEnd : (['ended','early_terminated'].includes(status) ? contractActualEndFromFinalBill_(room, tenantIdCol >= 0 ? row[tenantIdCol] : '', otherStart, scheduledEnd) : '');
    const otherEnd = ['ended','early_terminated','superseded'].includes(status) && /^\d{4}-\d{2}-\d{2}$/.test(actualEnd) && actualEnd < scheduledEnd ? actualEnd : scheduledEnd;
    if (start < otherEnd && otherStart < end) throw new Error('ບັນທຶກບໍ່ໄດ້: ຫ້ອງ ' + room + ' ມີສັນຍາ ' + otherStart + ' – ' + otherEnd + ' ທັບຊ້ອນຊ່ວງໃໝ່.');
  }
}


function propagateTenantIdentityToContracts_(tenant) {
  if (!tenant || !tenant.id) return 0;
  const ss = getSpreadsheet_();
  const sh = ss.getSheetByName('Contracts');
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 1) return 0;
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const tenantIdCol = headers.indexOf('tenantId');
  if (tenantIdCol < 0) return 0;
  const identityMap = {
    tenantName: tenant.name,
    phone: tenant.phone,
    secondaryPhone: tenant.secondaryPhone,
    identityNo: tenant.identityNo,
    emergencyName: tenant.emergencyName,
    emergencyPhone: tenant.emergencyPhone,
    address: tenant.address,
    profileImage: tenant.profileImage,
    idCardImage: tenant.idCardImage
  };
  const writable = Object.keys(identityMap).filter(key => headers.indexOf(key) >= 0);
  if (!writable.length) return 0;
  const range = sh.getRange(2, 1, sh.getLastRow() - 1, headers.length);
  const values = range.getValues();
  let changed = 0;
  values.forEach(row => {
    if (String(row[tenantIdCol] || '') !== String(tenant.id)) return;
    writable.forEach(key => {
      const col = headers.indexOf(key);
      const value = identityMap[key] == null ? '' : identityMap[key];
      if (String(row[col] == null ? '' : row[col]) !== String(value)) {
        row[col] = value;
        changed++;
      }
    });
  });
  if (changed) range.setValues(values);
  return changed;
}

function upsert_(collection, item) {
  if (!item || !item.id) throw new Error('Missing id: ລາຍການບໍ່ມີ ID.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheetFor_(collection);
    if (sh.getLastColumn() < 1) throw new Error('Sheet ບໍ່ມີຫົວຄໍລຳ. ກະລຸນາ Run setup().');
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const idCol = headers.indexOf('id') + 1;
    if (idCol < 1) throw new Error('ບໍ່ພົບຄໍລຳ id ໃນ ' + sh.getName() + '. ກະລຸນາ Run setup().');
    const lastRow = sh.getLastRow();
    let targetRow = -1;
    let existingValues = [];
    if (lastRow > 1) {
      const ids = sh.getRange(2, idCol, lastRow - 1, 1).getValues().flat().map(String);
      const index = ids.indexOf(String(item.id));
      if (index >= 0) targetRow = index + 2;
    }
    // Preserve columns that the current UI does not send (including newer v100 fields).
    // A partial update must never blank historical/extension fields just because they
    // are absent from the submitted object.
    const rowObject = {};
    if (targetRow > 0) {
      existingValues = sh.getRange(targetRow, 1, 1, headers.length).getValues()[0];
      headers.forEach((header, index) => { rowObject[header] = existingValues[index]; });
    }
    Object.keys(item).forEach(key => { rowObject[key] = item[key]; });
    if (collection === 'contracts') {
      const roomIndex = headers.indexOf('room'), roomIdIndex = headers.indexOf('roomId'), startIndex = headers.indexOf('moveIn'), endIndex = headers.indexOf('moveOut');
      const changed = targetRow < 0 || roomIndex < 0 || contractDateKey_(existingValues[startIndex]) !== contractDateKey_(rowObject.moveIn) || contractDateKey_(existingValues[endIndex]) !== contractDateKey_(rowObject.moveOut) || String(existingValues[roomIndex] || '').trim() !== String(rowObject.room || '').trim() || (roomIdIndex >= 0 && String(existingValues[roomIdIndex] || '').trim() !== String(rowObject.roomId || '').trim());
      if (changed) assertContractPeriodAvailable_(sh, headers, rowObject, [String(rowObject.id)]);
    }
    rowObject.updatedAt = rowObject.updatedAt || new Date().toISOString();
    // Link new records only when the room name identifies exactly one active room.
    // Duplicate room names (currently A-0001) are deliberately left unresolved.
    if (['equipment','repairs','contracts'].indexOf(collection) >= 0 && !rowObject.roomId && rowObject.room) {
      const resolvedRoomId = resolveUniqueRoomId_(rowObject.room);
      if (!resolvedRoomId) throw new Error('ບັນທຶກບໍ່ໄດ້: ຊື່ຫ້ອງ “' + rowObject.room + '” ບໍ່ມີຫ້ອງທີ່ກົງກັນພຽງ 1 ລາຍການ. ກະລຸນາແກ້ຊື່/ID ໃນ Rooms ກ່ອນ.' );
      rowObject.roomId = resolvedRoomId;
    }
    const row = headers.map(header => {
      const value = rowObject[header];
      if (value === undefined || value === null) return '';
      return (Array.isArray(value) || (typeof value === 'object' && !(value instanceof Date))) ? JSON.stringify(value) : value;
    });
    if (targetRow > 0) sh.getRange(targetRow, 1, 1, headers.length).setValues([row]);
    else sh.appendRow(row);
    // Tenants is the identity master: propagate only identity/photo fields to
    // contracts linked by exact tenantId. Contract dates, rent, status, cycles,
    // meter starts, deposits, and all billing/payment history remain untouched.
    if (collection === 'tenants') propagateTenantIdentityToContracts_(rowObject);
    // Keep records grouped by room after each save; preserve the header and all row data.
    sortCollectionRows_(sh, collection, headers);
    SpreadsheetApp.flush();
    return {ok:true, collection:collection, item:rowObject, spreadsheetName:getSpreadsheet_().getName()};
  } finally {
    lock.releaseLock();
  }
}

/** Group saved records by room, then keep each room's records in a predictable date order.
 * Sorting moves complete rows only, so IDs and linked data remain intact.
 */
function sortCollectionRows_(sh, collection, headers) {
  const lastRow = sh.getLastRow();
  if (lastRow <= 2) return;
  const roomCol = headers.indexOf('room') + 1;
  if (roomCol < 1) return; // Settings are global and are not room records.
  const secondaryName = collection === 'bills' ? 'month' : (collection === 'tenants' ? 'moveIn' : 'date');
  const secondaryCol = headers.indexOf(secondaryName) + 1;
  const sortSpecs = [{column: roomCol, ascending: true}];
  if (secondaryCol > 0) sortSpecs.push({column: secondaryCol, ascending: true});
  const dataRange = sh.getRange(2, 1, lastRow - 1, sh.getLastColumn());
  dataRange.sort(sortSpecs);
}


function resolveUniqueRoomId_(roomName) {
  const sh = getSpreadsheet_().getSheetByName('Rooms');
  if (!sh || sh.getLastRow() < 2) return '';
  const values = sh.getDataRange().getValues();
  const headers = values[0].map(String);
  const idCol = headers.indexOf('id'), roomCol = headers.indexOf('room'), deletedCol = headers.indexOf('deleted');
  if (idCol < 0 || roomCol < 0) return '';
  const matches = values.slice(1).filter(row => String(row[roomCol] || '').trim() === String(roomName || '').trim() &&
    (deletedCol < 0 || String(row[deletedCol]).toLowerCase() !== 'true'));
  return matches.length === 1 ? String(matches[0][idCol] || '') : '';
}

function deleteById_(collection, id) {
  if (!id) throw new Error('Missing id: ບໍ່ມີ ID ສຳລັບລົບ.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheetFor_(collection);
    const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const idCol = headers.indexOf('id') + 1;
    if (idCol < 1) throw new Error('ບໍ່ພົບຄໍລຳ id ໃນ ' + sh.getName());
    const deletedCol = headers.indexOf('deleted') + 1;
    if (deletedCol < 1) throw new Error('ບໍ່ພົບຄໍລຳ deleted ໃນ ' + sh.getName() + '. ຢຸດການລຶບເພື່ອປ້ອງກັນການສູນເສຍປະຫວັດ.');
    const updatedAtCol = headers.indexOf('updatedAt') + 1;
    const lastRow = sh.getLastRow();
    if (lastRow <= 1) return {ok:true, collection:collection, deletedId:String(id), softDeleted:false, spreadsheetName:getSpreadsheet_().getName()};
    const ids = sh.getRange(2, idCol, lastRow - 1, 1).getValues().flat().map(String);
    const idx = ids.indexOf(String(id));
    if (idx < 0) return {ok:true, collection:collection, deletedId:String(id), softDeleted:false, spreadsheetName:getSpreadsheet_().getName()};
    const rowNumber = idx + 2;
    sh.getRange(rowNumber, deletedCol).setValue(true);
    if (updatedAtCol > 0) sh.getRange(rowNumber, updatedAtCol).setValue(new Date().toISOString());
    SpreadsheetApp.flush();
    return {ok:true, collection:collection, deletedId:String(id), softDeleted:true, spreadsheetName:getSpreadsheet_().getName()};
  } finally {
    lock.releaseLock();
  }
}


/**
 * Sends WhatsApp template reminders for unpaid bill balances.
 * Configure Script Properties:
 * WA_ACCESS_TOKEN, WA_PHONE_NUMBER_ID, WA_GRAPH_VERSION,
 * WA_TEMPLATE_NAME, WA_LANGUAGE_CODE (e.g. lo or en).
 * Tenant must have whatsappOptIn=true and a valid phone number.
 * Template body parameters: tenant name, room, bill month, outstanding amount.
 */
function sendScheduledWhatsAppReminders() {
  const props = PropertiesService.getScriptProperties();
  const accessToken = props.getProperty('WA_ACCESS_TOKEN');
  const phoneNumberId = props.getProperty('WA_PHONE_NUMBER_ID');
  const graphVersion = props.getProperty('WA_GRAPH_VERSION');
  const templateName = props.getProperty('WA_TEMPLATE_NAME');
  const languageCode = props.getProperty('WA_LANGUAGE_CODE') || 'lo';
  if (!accessToken || !phoneNumberId || !graphVersion || !templateName) {
    throw new Error('WhatsApp API ຍັງບໍ່ຄົບ: ກະລຸນາຕັ້ງ WA_ACCESS_TOKEN, WA_PHONE_NUMBER_ID, WA_GRAPH_VERSION ແລະ WA_TEMPLATE_NAME ໃນ Script Properties.');
  }

  const ss = getSpreadsheet_();
  const billRows = readSheet_('MonthlyBills');
  const tenantRows = readSheet_('Tenants');
  const tenantsById = {};
  tenantRows.forEach(t => { if (t.id && !t.deleted) tenantsById[String(t.id)] = t; });
  const todayKey = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const sentKey = 'WA_SENT_REMINDERS';
  const sentHistory = JSON.parse(props.getProperty(sentKey) || '{}');
  const reminderIntervalDays = Math.max(1, Number(props.getProperty('WA_REMINDER_INTERVAL_DAYS') || 3));
  const currentMonth = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM');
  const results = [];
  billRows.forEach(b => {
    if (b.deleted || String(b.month || '').slice(0,7) > currentMonth) return;
    const tenant = tenantsById[String(b.tenantId || '')];
    if (!tenant || !tenant.whatsappOptIn || !tenant.phone) return;
    const due = Number(b.totalDue || 0);
    const paid = Number(b.totalPaid || 0);
    const balance = Math.max(0, due - paid);
    if (balance <= 0.0001) return;
    const dedupeKey = String(b.id) + ':' + String(tenant.id);
    const lastSent = sentHistory[dedupeKey] ? new Date(sentHistory[dedupeKey]).getTime() : 0;
    if (lastSent && Date.now() - lastSent < reminderIntervalDays * 86400000) return;
    const phone = normalizeWhatsAppPhone_(tenant.phone);
    if (!phone) {
      results.push({billId:b.id, ok:false, error:'ເບີໂທບໍ່ຖືກຕ້ອງ'});
      return;
    }
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone,
      type: 'template',
      template: {
        name: templateName,
        language: {code: languageCode},
        components: [{
          type: 'body',
          parameters: [
            {type:'text', text:String(tenant.name || '')},
            {type:'text', text:String(b.room || '')},
            {type:'text', text:String(b.month || '')},
            {type:'text', text:String(Math.round(balance).toLocaleString('en-US'))}
          ]
        }]
      }
    };
    try {
      const response = UrlFetchApp.fetch(
        'https://graph.facebook.com/' + graphVersion + '/' + phoneNumberId + '/messages',
        {method:'post', contentType:'application/json', headers:{Authorization:'Bearer ' + accessToken},
         payload:JSON.stringify(payload), muteHttpExceptions:true}
      );
      const code = response.getResponseCode();
      const body = response.getContentText();
      if (code >= 200 && code < 300) {
        sentHistory[dedupeKey] = new Date().toISOString();
        results.push({billId:b.id, ok:true});
      } else {
        results.push({billId:b.id, ok:false, error:'WhatsApp API HTTP ' + code + ': ' + body.slice(0,500)});
      }
    } catch (err) {
      results.push({billId:b.id, ok:false, error:String(err.message || err)});
    }
  });
  props.setProperty(sentKey, JSON.stringify(sentHistory));
  return {ok:true, date:todayKey, results:results};
}

function normalizeWhatsAppPhone_(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  // Laos mobile numbers commonly start with 020; convert to country code 856.
  if (digits.indexOf('020') === 0) digits = '856' + digits.slice(1);
  else if (digits.charAt(0) === '0') digits = '856' + digits.slice(1);
  return digits.length >= 10 && digits.length <= 15 ? digits : '';
}

/** Run once after WhatsApp Script Properties and the approved template are configured. */
function installWhatsAppReminderTrigger() {
  const existing = ScriptApp.getProjectTriggers().some(t =>
    t.getHandlerFunction() === 'sendScheduledWhatsAppReminders'
  );
  if (!existing) {
    ScriptApp.newTrigger('sendScheduledWhatsAppReminders').timeBased().everyDays(1).atHour(9).create();
  }
  return 'WhatsApp reminder trigger is installed (daily, around 09:00 script timezone).';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function testConnection() {
  const ss = getSpreadsheet_();
  const result = {
    ok: true,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    sheets: ss.getSheets().map(sheet => sheet.getName()),
    tokenConfigured: Boolean(PropertiesService.getScriptProperties().getProperty('APP_TOKEN'))
  };
  Logger.log(JSON.stringify(result));
  return result;
}


/**
 * Safely unify the duplicate A-0001 tenant identity after owner confirmation.
 * Keeps the three rental contracts separate and changes only tenant links and
 * non-empty identity fields. Creates timestamped backups before any write.
 * Run once from the Apps Script editor; do NOT run setup() or any billing migration.
 */
function repairA0001TenantLinkOnce() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = getSpreadsheet_();
    const oldTenantId = 'tenant_mwk3bfes_cvn4uo';
    const canonicalTenantId = 'tenant_mwkbdujm_7tqzsq';
    const contractIds = [
      'contract_mwk3gyej_whsgfq',
      'contract_mwkbdujm_3r5edz',
      'contract_mwkm26i8_fayfj6'
    ];
    const tenantSheet = ss.getSheetByName('Tenants');
    const contractSheet = ss.getSheetByName('Contracts');
    const billSheet = ss.getSheetByName('MonthlyBills');
    if (!tenantSheet || !contractSheet) throw new Error('Tenants ຫຼື Contracts sheet ບໍ່ພົບ. ຢຸດໂດຍບໍ່ປ່ຽນຂໍ້ມູນ.');

    function readTable(sh) {
      const values = sh.getDataRange().getValues();
      if (!values.length) throw new Error('Sheet ' + sh.getName() + ' ບໍ່ມີ header.');
      return {headers: values[0].map(String), rows: values.slice(1)};
    }
    const tenants = readTable(tenantSheet), contracts = readTable(contractSheet);
    const bills = billSheet ? readTable(billSheet) : {headers:[], rows:[]};
    const col = (headers, name) => headers.indexOf(name);
    const ti = col(tenants.headers, 'id'), tr = col(tenants.headers, 'room'), tn = col(tenants.headers, 'name'), td = col(tenants.headers, 'deleted');
    const ci = col(contracts.headers, 'id'), cr = col(contracts.headers, 'room'), ct = col(contracts.headers, 'tenantId');
    if ([ti,tr,tn,ci,cr,ct].some(x => x < 0)) throw new Error('ຂາດຄໍລຳທີ່ຈຳເປັນ. ຢຸດໂດຍບໍ່ປ່ຽນຂໍ້ມູນ.');

    const tenantRows = {};
    tenants.rows.forEach((r,i) => { const id=String(r[ti]||''); if (id===oldTenantId || id===canonicalTenantId) tenantRows[id]={row:r,index:i+2}; });
    if (!tenantRows[canonicalTenantId] || !tenantRows[oldTenantId]) throw new Error('ບໍ່ພົບ Tenant ID ເກົ່າ ຫຼື ID ຫຼັກຕາມທີ່ຄາດໄວ້. ບໍ່ມີການປ່ຽນແປງ.');
    const master = tenantRows[canonicalTenantId].row;
    const duplicate = tenantRows[oldTenantId].row;
    if (String(master[tr]||'').trim() !== 'A-0001' || String(master[tn]||'').trim() !== 'ນາງ ຄອນ' || String(duplicate[tr]||'').trim() !== 'A-0001' || String(duplicate[tn]||'').trim() !== 'ນາງ ຄອນ') throw new Error('Tenant ID ເກົ່າ/ຫຼັກບໍ່ກົງກັບ A-0001 / ນາງ ຄອນ. ບໍ່ມີການປ່ຽນແປງ.');

    const contractRowById = {};
    contracts.rows.forEach((r,i) => { const id=String(r[ci]||''); if (contractIds.includes(id)) contractRowById[id]={row:r,index:i+2}; });
    if (contractIds.some(id => !contractRowById[id])) throw new Error('ບໍ່ພົບສັນຍາ A-0001 ຄົບທັງ 3 ID. ບໍ່ມີການປ່ຽນແປງ.');
    contractIds.forEach(id => {
      const r=contractRowById[id].row;
      if (String(r[cr]||'').trim() !== 'A-0001' || ![oldTenantId,canonicalTenantId].includes(String(r[ct]||'')))
        throw new Error('ຂໍ້ມູນສັນຍາ ' + id + ' ບໍ່ກົງກັບທີ່ຄາດ. ບໍ່ມີການປ່ຽນແປງ.');
    });
    // Refuse to merge if the old ID is used by any unrelated contract.
    const unrelatedContracts = contracts.rows.filter(r => String(r[ct]||'')===oldTenantId && !contractIds.includes(String(r[ci]||''))).length;
    if (unrelatedContracts) throw new Error('ພົບສັນຍາອື່ນອີກ ' + unrelatedContracts + ' ລາຍການທີ່ໃຊ້ Tenant ID ເກົ່າ. ຢຸດເພື່ອບໍ່ໃຫ້ລວມຜິດຄົນ.');
    // Validate every explicitly linked bill before the first write.
    const billTenantColCheck=col(bills.headers,'tenantId'), billContractColCheck=col(bills.headers,'contractId');
    if (billSheet && billTenantColCheck>=0 && billContractColCheck>=0) {
      bills.rows.forEach(r => {
        if (!contractIds.includes(String(r[billContractColCheck]||''))) return;
        const existing=String(r[billTenantColCheck]||'');
        if (existing && existing!==oldTenantId && existing!==canonicalTenantId) throw new Error('ບິນທີ່ຜູກກັບສັນຍາ A-0001 ມີ Tenant ID ອື່ນ. ກວດກ່ອນປ່ຽນ.');
      });
    }

    // Make full backups of every sheet that may be touched, before writing.
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss');
    function backup(sh, label) {
      if (!sh) return '';
      let name='Backup_A0001_'+label+'_'+stamp, suffix=1;
      while (ss.getSheetByName(name)) name='Backup_A0001_'+label+'_'+stamp+'_'+(suffix++);
      sh.copyTo(ss).setName(name);
      return name;
    }
    const backups = {
      Tenants: backup(tenantSheet,'Tenants'),
      Contracts: backup(contractSheet,'Contracts'),
      MonthlyBills: backup(billSheet,'MonthlyBills')
    };

    // Update the three separate contract rows to one tenant master ID.
    const identityMap = {
      tenantName:'name', phone:'phone', secondaryPhone:'secondaryPhone', identityNo:'identityNo',
      emergencyName:'emergencyName', emergencyPhone:'emergencyPhone', address:'address',
      profileImage:'profileImage', idCardImage:'idCardImage'
    };
    let contractsUpdated=0, identityCellsUpdated=0;
    contractIds.forEach(id => {
      const target=contractRowById[id];
      const row=target.row.slice();
      if (String(row[ct]||'') !== canonicalTenantId) { row[ct]=canonicalTenantId; contractsUpdated++; }
      Object.keys(identityMap).forEach(contractField => {
        const sourceCol=col(tenants.headers,identityMap[contractField]);
        const targetCol=col(contracts.headers,contractField);
        if (sourceCol < 0 || targetCol < 0) return;
        const masterValue=master[sourceCol];
        // Blank master values never erase an existing historical contract value.
        if (masterValue !== '' && masterValue !== null && masterValue !== undefined && String(row[targetCol]??'') !== String(masterValue)) {
          row[targetCol]=masterValue; identityCellsUpdated++;
        }
      });
      const updatedCol=col(contracts.headers,'updatedAt');
      if (updatedCol>=0) row[updatedCol]=new Date().toISOString();
      contractSheet.getRange(target.index,1,1,contracts.headers.length).setValues([row]);
    });

    // Update only bills explicitly linked to these three contracts. Keep bill amounts,
    // meter readings, periods, payment receipts, and invoice snapshots unchanged.
    let billsUpdated=0, remainingOldBillLinks=0;
    if (billSheet && bills.headers.length) {
      const billTenantCol=col(bills.headers,'tenantId'), billContractCol=col(bills.headers,'contractId');
      if (billTenantCol>=0 && billContractCol>=0) {
        bills.rows.forEach((r,i) => {
          if (!contractIds.includes(String(r[billContractCol]||''))) return;
          if (String(r[billTenantCol]||'') !== canonicalTenantId) {
            billSheet.getRange(i+2,billTenantCol+1).setValue(canonicalTenantId); billsUpdated++;
          }
        });
      }
      if (billTenantCol>=0) remainingOldBillLinks=billSheet.getDataRange().getValues().slice(1).filter(r=>String(r[billTenantCol]||'')===oldTenantId).length;
    }

    // Hide the duplicate Tenants row only when no contract or bill still references it.
    const remainingContractLinks=contractSheet.getDataRange().getValues().slice(1).filter(r=>String(r[ct]||'')===oldTenantId).length;
    let duplicateSoftDeleted=false;
    if (!remainingContractLinks && !remainingOldBillLinks && td>=0) {
      const oldRow=tenantRows[oldTenantId];
      tenantSheet.getRange(oldRow.index,td+1).setValue(true);
      const upd=col(tenants.headers,'updatedAt'); if(upd>=0) tenantSheet.getRange(oldRow.index,upd+1).setValue(new Date().toISOString());
      duplicateSoftDeleted=true;
    }
    SpreadsheetApp.flush();
    return {
      ok:true, message:'A-0001 tenant link repair completed.',
      canonicalTenantId:canonicalTenantId, contractsChecked:contractIds.length,
      contractRowsLinked:contractsUpdated, identityFieldsUpdated:identityCellsUpdated,
      billRowsLinked:billsUpdated, duplicateTenantSoftDeleted:duplicateSoftDeleted,
      remainingOldContractLinks:remainingContractLinks, remainingOldBillLinks:remainingOldBillLinks,
      backups:backups
    };
  } finally {
    lock.releaseLock();
  }
}
