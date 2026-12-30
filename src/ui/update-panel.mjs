// Only display actual main-process release metadata and checksum results. All
// third-party content is literal text, never HTML/Markdown or automatic links.
const statusText={
  'cancelled':'Release check cancelled. No request was sent.',
  'no-release':'GitHub returned no public stable release. No update is offered.',
  'not-stable':'The returned release is a draft or prerelease. No stable update is offered.',
  'unsupported':'This platform, architecture or installed version is not supported by the manual stable release checker.',
  'current':'The latest stable release has the same version as this app.',
  'ahead':'This app is newer than the latest stable release. No downgrade is offered.',
  'no-package':'A newer stable release exists, but has no matching Electron archive for this platform and architecture.',
  'available':'A newer stable release has an exact matching Electron archive, with a GitHub-published SHA-256 digest.',
  'available-unverified':'A newer stable release has an exact matching Electron archive, but GitHub did not publish a SHA-256 asset digest. This app cannot verify it.',
  'invalid':'Release metadata was malformed or inconsistent. No package is offered.',
  'redirect-refused':'The fixed release endpoint returned a redirect. It was not followed; no package is offered.',
  'offline':'The public release check could not finish. This may be a network issue or GitHub limitation. No update is offered.',
};
const verifyText={
  'match':'SHA-256 and size match the selected release asset at the time of verification. This is an integrity check, not a publisher signature, code signing or a security review. Nothing was installed.',
  'mismatch':'The file does not match the published archive. Do not use it.',
  'wrong-file':'Choose the exact named portable archive, not an extracted file, another edition or an outer CI artifact.',
  'unsafe-file':'The selected file was not a regular, stable file. No verifying claim is made.',
  'verify-timeout':'Verification exceeded its time limit. No verifying claim is made.',
  'cancelled':'No local archive was selected.',
  'unreadable':'The local archive could not be read safely. No verifying claim is made.',
  'expired':'The checked release expired while the picker was open. Check again first.',
};
export async function updatePanel({call,open,node,button,text,row,box}){
  const info=await call('updateInfo');
  const out=node('div',null,{class:'update-center'});
  const status=node('p','Not checked yet. This app does not check for updates in the background.',{role:'status','aria-live':'polite'});
  const detail=node('section',null,{class:'update-details'});
  const lines=(label,value)=>{
    const el=node('textarea',null,{rows:3,readonly:true,'aria-label':label});
    el.value=value;return el;
  };
  let busy=false;
  const controls=()=>{check.disabled=busy||!info.supported;};
  const check=button('Check official GitHub release',async()=>{
    if(busy||!out.isConnected)return;
    busy=true;controls();detail.replaceChildren();
    status.textContent='Waiting for your confirmation, then checking the official GitHub release metadata…';
    try{
      const v=await call('updateCheck',true);
      status.textContent=statusText[v.status]??'Unknown release result. No package is offered.';
      if(v.latest)detail.append(node('h3','Latest stable release v'+v.latest),text('Published '+v.publishedAt,true),
        text('Read the official release in your own browser by copying this address.',true),lines('Official release page URL',v.page),
        node('h3','Release notes (untrusted text)'),node('pre',v.notes||'No release notes.',{class:'update-release-notes'}),
        ...(v.notesTruncated?[text('Release notes truncated to 12,000 characters.',true)]:[]));
      if(!['available','available-unverified'].includes(v.status)||!v.asset)return;
      detail.append(node('h3','Matching portable archive'),text(v.asset.name),text(String(v.asset.bytes)+' bytes'),
        text('Download manually in your own browser only if you trust the release. Nothing is downloaded by this app.',true),
        lines('Official archive download URL',v.asset.downloadUrl));
      if(v.status==='available-unverified'){
        detail.append(text('No automatic verification is available for this release. Obtain the release’s verified checksum separately before using the package.'));return;
      }
      detail.append(text('Published SHA-256'),lines('Published SHA-256',v.asset.sha256));
      const answer=node('p','Select the exact downloaded package to compare its bytes locally.',{role:'status','aria-live':'polite'});
      const verify=button('Choose downloaded archive and verify SHA-256',async()=>{
        if(busy||!out.isConnected)return;
        busy=true;controls();verify.disabled=true;answer.textContent='Waiting for your local file selection, then reading its bytes…';
        try{
          const checked=await call('updateVerify',v.checkId,true);
          answer.textContent=verifyText[checked.status]??'Verification did not finish. Nothing was installed.';
        }catch(e){answer.textContent=e.message;}
        finally{busy=false;controls();verify.disabled=false;}
      });
      detail.append(row(verify),answer,text('The verified digest is published by GitHub for this release asset, not a signing guarantee. The check does not read your profile or upload the selected file. Check again if more than one hour passes.',true));
    }catch(e){status.textContent=e.message;}
    finally{busy=false;controls();}
  },true,!info.supported);
  out.append(box(node('h3','Installed edition'),text('Electron · '+(info.currentVersion??'unsupported version')+' · '+info.platform+' / '+info.arch),
    text('No background requests, credentials, automatic downloads, extraction, installation or restarts. Click Check and confirm in the system dialog to send a public request to GitHub; it may expose your network address in the ordinary way.',true)),
    text('Official releases page (copy into your browser):',true),lines('Official releases URL',info.officialReleases),
    row(check),status,detail,
    node('h3','Before manually upgrading'),text('Back up each world in Time Machine. Review the list of skipped files and copy any you need separately. Keep a private copy of the old profile while the app and workers are closed. Keep the old app and backup. Unpack a verified package beside the old version, do not overwrite it.'),
    text('Try the new app with a disposable profile first. A newer version can migrate your profile; do not open migrated data with the old app. Normal platform security must stay enabled. Unsigned previews and matching checksums are not proof of authenticity.',true),
    row(button('Open Time Machine',()=>open('timemachine')),
      button('Open Maintenance',()=>open('maintenance')),
      button('Open Relay Tower for worker links',()=>open('relay')),
      button('Open Staff Tower for tool and transcript diagnostics',()=>open('staff'))));
  return out;
}
