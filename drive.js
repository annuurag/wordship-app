// Optional Drive adapter. Loaded only when the writer asks to connect.
const base = 'https://www.googleapis.com';
const scope = 'https://www.googleapis.com/auth/drive.file';
const tag = 'wordship-v23';
const fields = 'id,name,createdTime,size,appProperties,sha256Checksum';
const invalid = () => new Error('Drive session khatam hua. Dobara connect karein.');
const digest = async blob => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),
  b=>b.toString(16).padStart(2,'0')).join('');

export async function prepare(clientId) {
  if (!/^[0-9]+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))
    throw new Error('Google Web Client ID sahi nahi hai.');
  if (!window.google?.accounts?.oauth2) await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.referrerPolicy='origin';
    script.src='https://accounts.google.com/gsi/client';
    script.onload=resolve;
    script.onerror=()=>{script.remove();reject(new Error('Google sign-in load nahi hua. Internet ya browser settings dekhein.'));};
    document.head.append(script);
  });
  return () => new Promise((resolve,reject)=>{
    const fail=()=>reject(new Error('Google ki ijaazat nahi mili. Popup aur account settings dekhein.'));
    const client=window.google.accounts.oauth2.initTokenClient({
      client_id:clientId, scope, include_granted_scopes:false,
      error_callback:fail,
      callback:reply=>{
        if (reply.error || !reply.access_token || !reply.scope?.split(' ').includes(scope)) return fail();
        resolve(session(reply.access_token,Number(reply.expires_in)));
      }
    });
    client.requestAccessToken({prompt:'select_account'});
  });
}

function session(token, seconds) {
  const until=Date.now()+(seconds-30)*1000;
  const controller=new AbortController();
  const valid=()=>Boolean(token && Date.now()<until);
  function close(){token='';controller.abort();}
  async function request(url,opts={}) {
    if (!valid()) throw invalid();
    if (new URL(url).origin!==base) throw new Error('Drive ka pata sahi nahi hai.');
    const response=await fetch(url,{...opts,credentials:'omit',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer', signal:controller.signal,
      headers:{...opts.headers,Authorization:'Bearer '+token}});
    if (response.status===401) {close();throw invalid();}
    if (!response.ok) {
      const errors={403:'Drive ki permission, API setup ya storage jaanchein.',404:'Drive file nahi mili.',429:'Drive abhi vyast hai. Thodi der mein dobara karein.'};
      throw new Error(errors[response.status] || 'Drive request poori nahi hui ('+response.status+').');
    }
    return response;
  }
  async function list(pageToken='') {
    const params=new URLSearchParams({
      q:"trashed = false and appProperties has { key='wordship' and value='"+tag+"' }",
      spaces:'drive',orderBy:'createdTime desc',pageSize:'20',fields:'nextPageToken,files('+fields+')'
    });
    if (pageToken) params.set('pageToken',pageToken);
    return (await request(base+'/drive/v3/files?'+params)).json();
  }
  async function save(file) {
    const sha=await digest(file);
    // Every successful upload creates a new immutable-at-app-level recovery point.
    const init=await request(base+'/upload/drive/v3/files?uploadType=resumable&fields='+encodeURIComponent(fields),{
      method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':'application/json',
        'X-Upload-Content-Length':String(file.size)},
      body:JSON.stringify({name:file.name,mimeType:'application/json',appProperties:{wordship:tag,sha}})
    });
    const link=init.headers.get('Location');
    if (!link || new URL(link).origin!==base || !new URL(link).pathname.startsWith('/upload/drive/v3/'))
      throw new Error('Google Drive upload link nahi mila.');
    const response=await request(link,{method:'PUT',headers:{'Content-Type':'application/json'},body:file});
    const entry=await response.json();
    if (!entry.id || Number(entry.size)!==file.size || entry.sha256Checksum!==sha)
      throw new Error('Upload ki jaanch nahi hui. Drive par file dekhein.');
    return entry;
  }
  async function read(entry) {
    if (!/^[a-zA-Z0-9_-]+$/.test(entry.id)) throw new Error('Drive file ID galat hai.');
    const blob=await (await request(base+'/drive/v3/files/'+entry.id+'?alt=media')).blob();
    if (blob.size!==Number(entry.size) || !entry.appProperties?.sha || await digest(blob)!==entry.appProperties.sha)
      throw new Error('File badli ya adhoori hai. Doosra backup chunein.');
    return JSON.parse(await blob.text());
  }
  return {valid,close,list,save,read};
}
