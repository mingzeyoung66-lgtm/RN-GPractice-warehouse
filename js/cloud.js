/* REST adapter: only derived authentication credentials and opaque study metadata leave browser. */
(function(root){'use strict';const cfg=root.NCLEX_CONFIG||{};const enabled=!!(cfg.url&&cfg.anonKey);const base=(cfg.url||'').replace(/\/$/,'');let token=null,refresh=null,expires=0,user=null;
async function hash(x){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x)))).map(x=>x.toString(16).padStart(2,'0')).join('')}
async function credentials(code){code=code.trim().normalize('NFC');if(!/^NCX-[a-f0-9]{24}\.[a-f0-9]{64}$/i.test(code))throw Error('请输入管理员签发的完整口令');const selector=code.split('.')[0].toLowerCase();return {email:selector.toLowerCase()+'@study.example.com',password:await hash('nclex-auth-v5\0'+code)}}
async function request(path,{body,method='POST',auth=true}={}){if(!enabled||!/^https:\/\//.test(base))throw Error('云服务未配置');const h={apikey:cfg.anonKey,'Content-Type':'application/json'};if(auth&&token)h.Authorization='Bearer '+token;const r=await fetch(base+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok){const e=Error(r.status===401||r.status===403?'账号验证失败或访问权限已撤销':'云端请求失败（'+r.status+'）');e.status=r.status;throw e}return r.status===204?null:r.json()}
function session(s){token=s.access_token;refresh=s.refresh_token;expires=Date.now()+((s.expires_in||3600)-60)*1000;user=s.user||user}
let refreshing=null;async function ensure(){if(Date.now()<expires)return;if(!refresh)throw Error('请重新登录');if(!refreshing)refreshing=request('/auth/v1/token?grant_type=refresh_token',{auth:false,body:{refresh_token:refresh}}).then(session).finally(()=>refreshing=null);await refreshing}
async function rpc(name,body={}){await ensure();return request('/rest/v1/rpc/'+name,{body})}
async function login(code){session(await request('/auth/v1/token?grant_type=password',{auth:false,body:await credentials(code)}));const p=await rpc('study_profile');if(!p||!p.active)throw Object.assign(Error('账号未激活或已撤销'),{status:403});return p}
async function logout(){try{if(token)await request('/auth/v1/logout?scope=local',{body:{}})}catch{}finally{token=refresh=user=null;expires=0}}
root.StudyCloud={enabled,login,logout,rpc,credentials,clear(){token=refresh=user=null;expires=0}};
})(globalThis);
