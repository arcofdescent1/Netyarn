'use strict';

// Supported manuscript markup is rendered from tokens. Raw HTML always remains text.
const headingLine=/^\s{0,3}(#{1,4})[ \t]+(.+?)\s*$/;
const manuscriptDivider=/^\s*(?:\*\s*\*\s*\*|---+|___+)\s*$/;
const manuscriptList=/^\s{0,3}([-*+]|\d+\.)[ \t]+(.+)$/;
const footnoteLine=/^\[\^([\w-]+)\]:\s+(.+)$/;
const inlineManuscript=/\\([\\*`_~^+#\[\]])|`([^`\n]+)`|\[\^([\w-]+)\]|(!?)\[([^\]\n]*)\]\(([^\s)]+)\)|\*\*\*([^*\n]+)\*\*\*|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|__([^_\n]+)__|_([^_\n]+)_|~~([^~\n]+)~~|\+\+([^+\n]+)\+\+|==([^=\n]+)==|\^([\w+-]+)\^|~([\w+-]+)~/g;
const manuscriptSlug=value=>String(value).toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'')||'section';
function manuscriptInline(text,notes,prefix,depth=0){
 if(depth>3)return esc(text);
 let output='', offset=0;
 const nested=value=>manuscriptInline(value,notes,prefix,depth+1);
 for(const token of text.matchAll(inlineManuscript)){
  output+=esc(text.slice(offset,token.index));
  const [,escaped,code,note,image,label,url,boldItalic,bold,italic,boldAlt,italicAlt,strike,under,mark,superText,subText]=token;
  if(escaped!==undefined) output+=esc(escaped);
  else if(code!==undefined) output+='<code>'+esc(code)+'</code>';
  else if(note!==undefined) output+=notes.has(note)?'<sup><a href="#'+prefix+'note-'+esc(note)+'">'+esc(note)+'</a></sup>':esc(token[0]);
  else if(image){
   output+=/^\/manuscript-assets\/[a-f0-9]{64}\.(?:png|jpg|gif)$/.test(url)?
    '<img class="manuscript-image" src="'+esc(url)+'" alt="'+esc(label)+'" loading="lazy">':esc(token[0]);
  }else if(label!==undefined){
   const safe=/^(https?:\/\/|mailto:)[^\s]+$/i.test(url);
   const anchor=/^#[\w-]+$/.test(url);
   output+=safe||anchor?'<a href="'+(anchor?'#'+prefix+esc(url.slice(1)):esc(url))+'" '+(safe?'target="_blank" rel="noopener noreferrer"':'')+'>'+nested(label)+'</a>':esc(token[0]);
  }else if(boldItalic!==undefined)output+='<strong><em>'+nested(boldItalic)+'</em></strong>';
  else {
   const pair=[['strong',bold??boldAlt],['em',italic??italicAlt],['del',strike],['u',under],['mark',mark],['sup',superText],['sub',subText]].find(([,value])=>value!==undefined);
   output+='<'+pair[0]+'>'+nested(pair[1])+'</'+pair[0]+'>';
  }
  offset=token.index+token[0].length;
 }
 return output+esc(text.slice(offset));
}
function manuscriptHeadings(text){
 let offset=0,isCode=false;
 const heads=[];
 for(const source of text.split('\n')){
  if(/^\s*```/.test(source))isCode=!isCode;
  else if(!isCode){
   const heading=source.match(headingLine);
   if(heading)heads.push({at:offset,length:source.length,level:heading[1].length,text:heading[2]});
  }
  offset+=source.length+1;
 }
 return heads;
}
function manuscriptHtml(text,namespace=''){
 const prefix=namespace?manuscriptSlug(namespace)+'-':'';
 const lines=String(text??'').replace(/\r\n?/g,'\n').split('\n');
 const notes=new Map(), footnoteRows=new Set();
 const anchorCounts=new Map();
 let noteCode=false;
 for(const [index,line] of lines.entries()){
  if(/^\s*```/.test(line)){noteCode=!noteCode;continue;}
  const note=!noteCode&&line.match(footnoteLine);
  if(note){notes.set(note[1],note[2]);footnoteRows.add(index);}
 }
 const inline=value=>manuscriptInline(value,notes,prefix);
 const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim());
 const tableStart=index=>/\|/.test(lines[index]||'')&&/^\s*\|?\s*:?-{3,}:?\s*\|(?:\s*:?-{3,}:?\s*\|?)+\s*$/.test(lines[index+1]||'');
 const special=index=>headingLine.test(lines[index])||manuscriptDivider.test(lines[index])||manuscriptList.test(lines[index])||
  /^\s*(?:>|\x60\x60\x60)/.test(lines[index])||footnoteRows.has(index)||tableStart(index);
 let i=0, html='';
 while(i<lines.length){
  const line=lines[i];
  if(!line.trim()||footnoteRows.has(i)){i++;continue;}
  const heading=line.match(headingLine),code=line.match(/^\s*```\s*([\w+-]*)\s*$/);
  if(code){
   const body=[];i++;
   while(i<lines.length&&!/^\s*```\s*$/.test(lines[i]))body.push(lines[i++]);
   if(i<lines.length)i++;
   html+='<pre><code'+(code[1]?' data-language="'+esc(code[1])+'"':'')+'>'+esc(body.join('\n'))+'</code></pre>';
  }else if(heading){
   const level=heading[1].length, slug=manuscriptSlug(heading[2]), used=(anchorCounts.get(slug)||0)+1;
   anchorCounts.set(slug,used);
   html+='<h'+level+' id="'+prefix+slug+(used>1?'-'+used:'')+'">'+inline(heading[2])+'</h'+level+'>';
   i++;
  }else if(manuscriptDivider.test(line)){
   html+='<hr class="manuscript-divider">';i++;
  }else if(tableStart(i)){
   const header=cells(line);i+=2;
   let rows='';
   while(i<lines.length&&/\|/.test(lines[i])&&lines[i].trim()){
    const row=cells(lines[i++]);rows+='<tr>'+header.map((_,j)=>'<td>'+inline(row[j]||'')+'</td>').join('')+'</tr>';
   }
   html+='<div class="manuscript-table"><table><thead><tr>'+header.map(x=>'<th>'+inline(x)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
  }else if(/^\s*>/.test(line)){
   const group=[];const emphasis=/^\s*>!/.test(line);
   while(i<lines.length&&/^\s*>/.test(lines[i]))group.push(lines[i++].replace(/^\s*>!?\s?/,''));
   html+='<blockquote'+(emphasis?' class="manuscript-pullquote"':'')+'>'+group.join('\n').split(/\n\n/).map(p=>'<p>'+inline(p).replace(/\n/g,'<br>')+'</p>').join('')+'</blockquote>';
  }else if(manuscriptList.test(line)){
   const first=line.match(manuscriptList);
   const ordered=/\d/.test(first[1]), tag=ordered?'ol':'ul';
   const start=ordered?parseInt(first[1],10):1;
   let items='';
   while(i<lines.length){
    const next=lines[i].match(manuscriptList);
    if(!next||/\d/.test(next[1])!==ordered)break;
    const task=next[2].match(/^\[([ xX])\]\s+(.*)$/);
    items+='<li'+(task?' class="manuscript-task"':'')+'>'+(task?'<input type="checkbox" disabled '+(task[1]!==' '?'checked ':'')+'aria-label="'+(task[1]!==' '?'Completed item':'Incomplete item')+'"> '+inline(task[2]):inline(next[2]))+'</li>';
    i++;
   }
   html+='<'+tag+(start!==1?' start="'+start+'"':'')+'>'+items+'</'+tag+'>';
  }else{
   const group=[line];i++;
   while(i<lines.length&&lines[i].trim()&&!special(i))group.push(lines[i++]);
   html+='<p>'+inline(group.join('\n')).replace(/\n/g,'<br>')+'</p>';
  }
 }
 if(notes.size)html+='<section class="manuscript-footnotes" aria-label="Footnotes"><ol>'+[...notes].map(([n,value])=>
  '<li id="'+prefix+'note-'+esc(n)+'"><strong>'+esc(n)+'</strong> '+inline(value)+'</li>').join('')+'</ol></section>';
 return html;
}
function renderedManuscript(page,prefix='page-'+page.id){
 return page.markup==='manuscript'?'<div class="prose manuscript-rendered">'+manuscriptHtml(page.body,prefix)+'</div>':
  '<p class="prose">'+esc(page.body)+'</p>';
}
