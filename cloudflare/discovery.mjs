const fault=(status,message)=>Object.assign(new Error(message),{status});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const handle=/^[a-z0-9][a-z0-9_-]{2,29}$/;
const projectFacets=['genre','fandom','tags','age','source','warnings'];
const profileFacets=['bio','role','genre','interest','specialty','theme'];
const themes=['Journal','Midnight','Zine'];
const slots={project:['cover'],profile:['avatar','banner','gallery-1','gallery-2','gallery-3']};
const pageSize=20;

function field(value,max){
 if(typeof value!=='string'||value.length>max)throw fault(400,'One of the discovery fields is invalid or too long.');
 return value.normalize('NFKC').trim();
}
function tags(value){
 const entries=[...new Set(field(value,360).split(',').map(tag=>tag.trim().replace(/\s+/g,' ').toLowerCase()).filter(Boolean))];
 if(entries.length>8||entries.some(tag=>tag.length>40))throw fault(400,'Use up to eight tags with at most 40 characters each.');
 return entries;
}
function metadata(data,facets){
 return Object.fromEntries(facets.map(key=>[key,['genre','tags','warnings','role','interest','specialty'].includes(key)?
  tags(data[key]??''):field(data[key]??'',key==='bio'?1200:100)]));
}
export function projectDiscoveryMetadata(data){
 const result=metadata(data,projectFacets);
 result.tags=[...new Set([...result.tags,...tags(data.theme??''),...tags(data.trope??'')])].slice(0,8);
 return result;
}
function imageValue(value){
 if(typeof value!=='string'||value.length>350000)throw fault(413,'Choose an image smaller than 250 KB.');
 const match=/^data:image\/(png|jpeg|webp|gif);base64,([a-z0-9+/]+={0,2})$/i.exec(value);
 if(!match)throw fault(400,'Choose a PNG, JPEG, WebP, or GIF image.');
 let bytes;
 try{bytes=Uint8Array.from(atob(match[2]),char=>char.charCodeAt(0));}catch{throw fault(400,'The image is not readable.');}
 const type=match[1].toLowerCase(),prefix=new TextDecoder('latin1').decode(bytes.subarray(0,12));
 const signatures={png:()=>bytes[0]===137&&prefix.slice(1,4)==='PNG',jpeg:()=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255,
  gif:()=>/^GIF8[79]a/.test(prefix),webp:()=>prefix.startsWith('RIFF')&&prefix.slice(8)==='WEBP'};
 if(bytes.length>250000||!signatures[type]())throw fault(400,'The image type or size could not be verified.');
 return {type:'image/'+type,bytes};
}
const url=(entity,id,slot)=>'/api/shared/discovery/media/'+entity+'/'+id+'/'+slot;
const pageExpr=(alias,pages)=>`EXISTS(SELECT 1 FROM ${pages} seed WHERE seed.project=${alias}.id AND seed.parent IS NULL AND seed.status='published')`;

export async function discoveryRequest(db,{method,path,query,user,input,pages,access,limit,atomic,localSpaces=false,hostedRoles=false}){
 const account=user?.id||'';
 const read=method==='GET';
 const publicProject=id=>db.get(`SELECT p.id FROM projects p WHERE p.id=? AND p.audience='Public' AND ${pageExpr('p',pages)}`,id);
 const discoveryProfile=id=>db.get(`SELECT a.id,a.name,a.handle,COALESCE(d.metadata,'{}') AS metadata,
   EXISTS(SELECT 1 FROM author_follows WHERE follower=? AND author=a.id) AS followed
   FROM accounts a LEFT JOIN discovery_profiles d ON d.account=a.id
   WHERE a.${uuid.test(id)?'id':'handle'}=? AND (a.id=? OR d.listed=1 OR EXISTS(
    SELECT 1 FROM projects p JOIN ${pages} r ON r.project=p.id AND r.status='published'
    WHERE p.audience='Public' AND (p.owner=a.id OR r.author=a.id) AND ${pageExpr('p',pages)}))`,account,id,account);
 const publicMetadata=async row=>{
  const images=await db.all("SELECT slot,alt FROM discovery_media WHERE entity='profile' AND id=? ORDER BY slot",row.id);
  return {...row,metadata:JSON.parse(row.metadata),images:images.map(image=>({...image,url:url('profile',row.id,image.slot)}))};
 };
 const cards=rows=>rows.map(({metadata,cover,cover_alt,...project})=>({...project,...JSON.parse(metadata),cover:cover?url('project',project.id,'cover'):null,coverAlt:cover_alt||''}));
 const projectSelect=`SELECT p.id,p.title,p.summary,p.kind,p.audience,p.created,a.name AS authorName,a.handle AS authorHandle,
  COALESCE(d.metadata,'{}') AS metadata,COALESCE(d.feedback,0) AS feedback,
  image.id AS cover,image.alt AS cover_alt,
  EXISTS(SELECT 1 FROM project_follows WHERE project=p.id AND account=?) AS followed,
  EXISTS(SELECT 1 FROM author_follows WHERE follower=? AND author=p.owner) AS authorFollowed,
  EXISTS(SELECT 1 FROM discovery_shelf WHERE project=p.id AND account=?) AS saved`;
 const projectJoins=`FROM projects p JOIN accounts a ON a.id=p.owner
  LEFT JOIN discovery_projects d ON d.project=p.id
  LEFT JOIN discovery_media image ON image.entity='project' AND image.id=p.id AND image.slot='cover'`;
 const identityArgs=[account,account,account];
 if(read&&path==='catalog'){
  const mode=query.get('mode')||'projects',following=query.get('following')==='1';
  if(!['projects','writers'].includes(mode))throw fault(400,'Choose projects or writers.');
  const search=field(query.get('q')||'',160).toLowerCase().split(/\s+/).filter(Boolean).slice(0,12);
  const offset=Math.min(100000,Math.max(0,Math.floor(Number(query.get('offset'))||0)));
  const predicates=[],values=[];
  const queryWords=expression=>{
   for(const word of search){predicates.push('instr(lower('+expression+'),?)>0');values.push(word);}
  };
  const joinWhere=()=>predicates.length?' AND '+predicates.join(' AND '):'';
  if(mode==='writers'){
   queryWords("a.name||' '||a.handle||' '||COALESCE(d.metadata,'{}')");
   if(following){predicates.push('EXISTS(SELECT 1 FROM author_follows WHERE follower=? AND author=a.id)');values.push(account);}
   const base=`FROM accounts a LEFT JOIN discovery_profiles d ON d.account=a.id
    LEFT JOIN discovery_media image ON image.entity='profile' AND image.id=a.id AND image.slot='avatar'
    WHERE (d.listed=1 OR EXISTS(SELECT 1 FROM projects p JOIN ${pages} r ON r.project=p.id AND r.status='published'
     WHERE p.audience='Public' AND (p.owner=a.id OR r.author=a.id) AND ${pageExpr('p',pages)}))${joinWhere()}`;
   const rows=await db.all(`SELECT a.name,a.handle,a.id,COALESCE(d.metadata,'{}') AS metadata,image.id AS avatar,
    EXISTS(SELECT 1 FROM author_follows WHERE follower=? AND author=a.id) AS followed
    ${base} ORDER BY a.name COLLATE NOCASE,a.handle LIMIT ? OFFSET ?`,account,...values,pageSize,offset);
   return {items:rows.map(({metadata,avatar,...writer})=>({...writer,...JSON.parse(metadata),avatar:avatar?url('profile',writer.id,'avatar'):null})),
    total:(await db.get('SELECT COUNT(*) AS count '+base,...values)).count,pageSize};
  }
  queryWords("p.title||' '||p.summary||' '||a.name||' '||a.handle||' '||p.kind||' '||COALESCE(d.metadata,'{}')");
  for(const key of [...projectFacets,'format']){
   const value=field(query.get(key)||'',100).toLowerCase();
   if(!value)continue;
   if(['genre','tags','warnings'].includes(key))
    predicates.push(`${key==='warnings'?'NOT ':''}EXISTS(SELECT 1 FROM json_each(d.metadata,'$.${key}') WHERE lower(value)=?)`);
   else predicates.push(key==='format'?'lower(p.kind)=?':`lower(COALESCE(json_extract(d.metadata,'$.${key}'),''))=?`);
   values.push(value);
  }
  if(following){predicates.push('(EXISTS(SELECT 1 FROM project_follows WHERE account=? AND project=p.id) OR EXISTS(SELECT 1 FROM author_follows WHERE follower=? AND author=p.owner))');values.push(account,account);}
  const scope=query.get('scope');
  if(scope==='saved'){predicates.push('EXISTS(SELECT 1 FROM discovery_shelf WHERE account=? AND project=p.id)');values.push(account);}
  if(scope==='feedback')predicates.push('d.feedback=1');
  const base=`${projectJoins} WHERE p.audience='Public' AND ${pageExpr('p',pages)}${joinWhere()}`;
  return {items:cards(await db.all(`${projectSelect} ${base} ORDER BY p.created DESC,p.id DESC LIMIT ? OFFSET ?`,...identityArgs,...values,pageSize,offset)),
   total:(await db.get('SELECT COUNT(*) AS count '+base,...values)).count,pageSize};
 }
 if(read&&path==='facets'){
  const rows=await db.all(`SELECT DISTINCT fields.key AS facet, items.value AS value
   FROM projects p LEFT JOIN discovery_projects d ON d.project=p.id
   JOIN json_each(json_set(COALESCE(d.metadata,'{}'),'$.format',p.kind)) fields
   JOIN json_each(CASE WHEN fields.type='array' THEN fields.value ELSE json_array(fields.value) END) items
   WHERE p.audience='Public' AND ${pageExpr('p',pages)}
    AND fields.key IN ('genre','fandom','tags','age','source','warnings','format')
    AND items.value IS NOT NULL AND items.value<>'' ORDER BY facet,value COLLATE NOCASE`);
  const facets={};
  for(const row of rows)(facets[row.facet]??=[]).push(row);
  return {facets};
 }
 const person=/^author\/([a-z0-9_-]+)$/.exec(path);
 if(read&&person&&handle.test(person[1])){
  const row=await discoveryProfile(person[1]);
  if(!row)throw fault(404,'This writer’s profile is unavailable.');
  const works=await db.all(`${projectSelect} ${projectJoins}
   WHERE p.audience='Public' AND ${pageExpr('p',pages)} AND (p.owner=? OR EXISTS(
    SELECT 1 FROM ${pages} c WHERE c.project=p.id AND c.author=? AND c.status='published'))
   ORDER BY p.created DESC,p.id DESC LIMIT 30`,...identityArgs,row.id,row.id);
  return {writer:await publicMetadata(row),works:cards(works)};
 }
 const media=/^media\/(project|profile)\/([a-f0-9-]{36})\/([a-z0-9-]+)$/.exec(path);
 if(read&&media){
  const [,entity,id,slot]=media;
  if(!slots[entity].includes(slot))throw fault(404,'Image unavailable.');
  if(entity==='profile'?!await discoveryProfile(id):!(await publicProject(id)||account&&await access(id).catch(()=>null)))
   throw fault(404,'Image unavailable.');
  const row=await db.get('SELECT image FROM discovery_media WHERE entity=? AND id=? AND slot=?',entity,id,slot);
  if(!row)throw fault(404,'Image unavailable.');
  return {media:imageValue(row.image)};
 }
 if(!account)throw fault(401,'Sign in to continue.');
 if(!read&&path==='import'){
  const title=field(input.title,180),body=input.body;
  if(!title||typeof body!=='string'||!body.trim()||body.length>60000||body.includes('\0')||body.includes('\ufffd'))
   throw fault(400,'Enter a title and provide 1–60,000 characters of manuscript text.');
  const project=crypto.randomUUID(),draft=crypto.randomUUID(),created=Date.now();
  await limit();
  await atomic([
   ['INSERT INTO projects (id,owner,title,kind,audience,summary,created) VALUES (?,?,?,?,?,?,?)',project,account,title,'Branching story','Personal','',created],
   ['INSERT INTO drafts (id,project,owner,title,body,version,updated) VALUES (?,?,?,?,?,1,?)',draft,project,account,title,body,created]
  ]);
  return {project,draft};
 }
 if(!read&&path==='resume'){
  const {project,position}=input;
  if(!uuid.test(project||'')||!position||!uuid.test(position.selected||'')||
   !Number.isFinite(position.zoom)||position.zoom<.15||position.zoom>2||typeof position.fullscreen!=='boolean'||
   ![position.scroll?.x,position.scroll?.y].every(value=>Number.isFinite(value)&&value>=0&&value<100000000)||
   !Array.isArray(position.open)||position.open.length>2048||!position.open.every(id=>typeof id==='string'&&uuid.test(id))||
   !Array.isArray(position.groups)||position.groups.length>2048||!position.groups.every(pair=>Array.isArray(pair)&&pair.length===2&&
    typeof pair[0]==='string'&&uuid.test(pair[0])&&Number.isSafeInteger(pair[1])&&pair[1]>=0))
   throw fault(400,'This map position cannot be saved.');
  const permission=await access(project);
  if(permission.role==='visitor')throw fault(403,'Only members of this project can save its map.');
  const page=await db.get(`SELECT title FROM ${pages} WHERE id=? AND project=? AND status='published'`,position.selected,project);
  if(!page)throw fault(404,'This page is unavailable.');
  await limit();
  const {selected,zoom,scroll,fullscreen,open,groups}=position;
  await db.run(`INSERT INTO discovery_map_resume VALUES (?,?,?,?) ON CONFLICT(account)
    DO UPDATE SET project=excluded.project,position=excluded.position,updated=excluded.updated`,
   account,project,JSON.stringify({selected,zoom,scroll,fullscreen,open,groups,title:page.title}),Date.now());
  return {saved:true};
 }
 if(read&&path==='library'&&hostedRoles){
  const own=await db.all(`${projectSelect},r.role,space.kind AS community_kind,
    (SELECT COUNT(*) FROM ${pages} pending WHERE pending.project=p.id AND pending.status='pending'
     AND r.role IN ('owner','steward')) AS pending
    ${projectJoins} JOIN hosted_project_roles r ON r.project=p.id AND r.account=?
    LEFT JOIN community_spaces space ON space.id=p.space_id ORDER BY p.created DESC,p.id DESC`,...identityArgs,account);
  const last=await db.get('SELECT project,position,updated FROM discovery_map_resume WHERE account=?',account);
  return {projects:cards(own.map(({community_kind,...project})=>({...project,audience:community_kind||project.audience}))),
   resume:last&&own.some(project=>project.id===last.project)?{...last,position:JSON.parse(last.position)}:null};
 }
 if(read&&path==='library'){
  const implicit=localSpaces?' OR (space.id IS NOT NULL AND (space.owner=? OR spaceMember.account IS NOT NULL))':'';
  const explicit=localSpaces?"(member.account IS NOT NULL AND p.audience NOT IN ('Group','Guild','Personal'))":'member.account IS NOT NULL';
  const roomJoins=localSpaces?`LEFT JOIN community_spaces space ON space.id=p.space_id AND space.kind=p.audience
   LEFT JOIN community_members spaceMember ON spaceMember.space=space.id AND spaceMember.account=?`:'';
  const own=await db.all(`${projectSelect},CASE WHEN p.owner=? THEN 'owner' ELSE ${localSpaces?"COALESCE(member.role,'contributor')":'member.role'} END AS role,
   (SELECT COUNT(*) FROM ${pages} pending WHERE pending.project=p.id AND pending.status='pending'
    AND (p.owner=? OR member.role='steward')) AS pending
   ${projectJoins} LEFT JOIN members member ON member.project=p.id AND member.account=?
   ${roomJoins} WHERE p.owner=? OR ${explicit}${implicit} ORDER BY p.created DESC,p.id DESC`,
   ...identityArgs,account,account,account,...(localSpaces?[account,account,account]:[account]));
  const last=await db.get('SELECT project,position,updated FROM discovery_map_resume WHERE account=?',account);
  return {projects:cards(own),resume:last&&own.some(project=>project.id===last.project)?
   {...last,position:JSON.parse(last.position)}:null};
 }
 if(read&&path==='profile'){
  const writer=await discoveryProfile(account);
  return {writer:await publicMetadata(writer),listed:Boolean((await db.get('SELECT listed FROM discovery_profiles WHERE account=?',account))?.listed)};
 }
 if(read){
  const project=/^project\/([a-f0-9-]{36})$/.exec(path);
  if(project){
   const allowed=await access(project[1]);
   if(allowed.role!=='owner')throw fault(403,'Only the project owner can edit discovery settings.');
   const row=await db.get('SELECT metadata,feedback FROM discovery_projects WHERE project=?',project[1]);
   const image=await db.get("SELECT alt FROM discovery_media WHERE entity='project' AND id=? AND slot='cover'",project[1]);
   return {metadata:JSON.parse(row?.metadata||'{}'),feedback:Boolean(row?.feedback),image:image?{...image,url:url('project',project[1],'cover')}:null};
  }
 }
 if(!read&&path==='profile'){
  const fields=metadata(input,profileFacets);
  if(fields.theme&&!themes.includes(fields.theme))throw fault(400,'Choose a profile theme.');
  await limit();
  await db.run(`INSERT INTO discovery_profiles VALUES (?,?,?) ON CONFLICT(account)
   DO UPDATE SET metadata=excluded.metadata,listed=excluded.listed`,account,JSON.stringify(fields),Number(input.listed===true));
  return {saved:true};
 }
 const project=/^project\/([a-f0-9-]{36})$/.exec(path);
 if(!read&&project){
  const id=project[1],projectAccess=await access(id);
  if(projectAccess.role!=='owner')throw fault(403,'Only the project owner can edit discovery settings.');
  const fields=projectDiscoveryMetadata(input);
  await limit();
  await db.run(`INSERT INTO discovery_projects VALUES (?,?,?) ON CONFLICT(project)
   DO UPDATE SET metadata=excluded.metadata,feedback=excluded.feedback`,id,JSON.stringify(fields),Number(input.feedback===true));
  return {saved:true};
 }
 if(!read&&media){
  const [,entity,id,slot]=media;
  if(!slots[entity].includes(slot))throw fault(404,'Image slot unavailable.');
  if(entity==='profile'?id!==account:(await access(id)).role!=='owner')throw fault(403,'You cannot edit this image.');
  await limit();
  if(input.remove===true){
   await db.run('DELETE FROM discovery_media WHERE entity=? AND id=? AND slot=?',entity,id,slot);
  }else{
   const alt=field(input.alt??'',180);
   if(!alt&&slot!=='avatar')throw fault(400,'Add a short image description.');
   imageValue(input.image);
   await db.run(`INSERT INTO discovery_media VALUES (?,?,?,?,?) ON CONFLICT(entity,id,slot)
    DO UPDATE SET image=excluded.image,alt=excluded.alt`,entity,id,slot,input.image,alt);
  }
  return {saved:true};
 }
 if(!read&&['follow-project','follow-author','save-project'].includes(path)){
  const id=input.id;
  if(!uuid.test(id||'')||typeof input.active!=='boolean')throw fault(400,'Choose a valid follow or save action.');
  const author=path==='follow-author',saved=path==='save-project';
  if(input.active&&!(author?(id!==account&&await discoveryProfile(id)):await publicProject(id)))throw fault(404,'This item is unavailable.');
  await limit();
  const table=author?'author_follows':saved?'discovery_shelf':'project_follows';
  if(input.active)await db.run(`INSERT OR IGNORE INTO ${table} VALUES (?,?${saved?',?':''})`,account,id,...(saved?[Date.now()]:[]));
  else await db.run(`DELETE FROM ${table} WHERE ${author?'follower=? AND author':'account=? AND project'}=?`,account,id);
  return {active:input.active};
 }
 throw fault(404,'This discovery action is unavailable.');
}
